import { ThinkingLevel } from '@google/genai';
import zlib from 'node:zlib';
import { selectModelRoute } from './modelRouter.ts';
import { pdfExtractCache, sha256Hex } from './perfCache.ts';
import { getActiveAIProvider } from './providers/aiProvider.ts';
import { scanPromptInjection } from './security/securityManager.ts';

export interface DocumentExtractionResult {
  text: string;
  extractionNote: string;
  detectedFormat: 'pdf' | 'docx' | 'txt' | 'image';
  injectionWarnings: string[];
}

function decodeXmlEntities(xml: string): string {
  return xml
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCharCode(Number(dec)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&amp;/g, '&');
}

function extractTextFromWordXml(xml: string): string {
  // Préserve les sauts de paragraphe (<w:p>), cellules de tableau (<w:tc>) et retours ligne (<w:br/>)
  const normalized = xml
    .replace(/<w:br\b[^>]*\/>/g, '\n')
    .replace(/<w:tab\b[^>]*\/>/g, '\t')
    .replace(/<\/w:tc>/g, ' | ')
    .replace(/<\/w:p>/g, '\n')
    .replace(/<[^>]+>/g, '');
  return decodeXmlEntities(normalized)
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Parseur ZIP natif sans dépendance externe (lecture du Central Directory PK\x01\x02)
 * compatible avec tous les fichiers .docx (Word, LibreOffice, Google Docs, y compris data descriptors).
 */
export function extractDocxBufferText(buffer: Buffer): string {
  // Recherche de End of Central Directory (PK\x05\x06) depuis la fin du buffer
  let eocdOffset = -1;
  const minOffset = Math.max(0, buffer.length - 65557);
  for (let i = buffer.length - 22; i >= minOffset; i--) {
    if (
      buffer[i] === 0x50 &&
      buffer[i + 1] === 0x4b &&
      buffer[i + 2] === 0x05 &&
      buffer[i + 3] === 0x06
    ) {
      eocdOffset = i;
      break;
    }
  }

  if (eocdOffset === -1) {
    throw new Error('Fichier DOCX invalide ou corrompu (signature ZIP introuvable).');
  }

  const cdEntriesCount = buffer.readUInt16LE(eocdOffset + 10);
  const cdOffset = buffer.readUInt32LE(eocdOffset + 16);
  let cursor = cdOffset;
  const xmlParts: Array<{ order: number; content: string }> = [];

  for (let idx = 0; idx < cdEntriesCount && cursor + 46 <= buffer.length; idx++) {
    if (
      buffer[cursor] !== 0x50 ||
      buffer[cursor + 1] !== 0x4b ||
      buffer[cursor + 2] !== 0x01 ||
      buffer[cursor + 3] !== 0x02
    ) {
      break;
    }
    const compressionMethod = buffer.readUInt16LE(cursor + 10);
    const compressedSize = buffer.readUInt32LE(cursor + 20);
    const fileNameLength = buffer.readUInt16LE(cursor + 28);
    const extraLength = buffer.readUInt16LE(cursor + 30);
    const commentLength = buffer.readUInt16LE(cursor + 32);
    const localHeaderOffset = buffer.readUInt32LE(cursor + 42);

    const fileName = buffer
      .subarray(cursor + 46, cursor + 46 + fileNameLength)
      .toString('utf-8');
    cursor += 46 + fileNameLength + extraLength + commentLength;

    const isWordPart =
      fileName === 'word/document.xml' ||
      /^word\/(header|footer)\d*\.xml$/i.test(fileName) ||
      fileName === 'word/footnotes.xml';

    if (!isWordPart) continue;
    if (
      localHeaderOffset + 30 > buffer.length ||
      buffer[localHeaderOffset] !== 0x50 ||
      buffer[localHeaderOffset + 1] !== 0x4b ||
      buffer[localHeaderOffset + 2] !== 0x03 ||
      buffer[localHeaderOffset + 3] !== 0x04
    ) {
      continue;
    }

    const localNameLen = buffer.readUInt16LE(localHeaderOffset + 26);
    const localExtraLen = buffer.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const compressedSlice = buffer.subarray(dataStart, dataStart + compressedSize);

    let xmlBuf: Buffer;
    if (compressionMethod === 0) {
      xmlBuf = compressedSlice;
    } else if (compressionMethod === 8) {
      xmlBuf = zlib.inflateRawSync(compressedSlice);
    } else {
      continue;
    }

    const extracted = extractTextFromWordXml(xmlBuf.toString('utf-8'));
    if (extracted) {
      const order =
        fileName.includes('header')
          ? 0
          : fileName === 'word/document.xml'
            ? 1
            : 2;
      xmlParts.push({ order, content: extracted });
    }
  }

  xmlParts.sort((a, b) => a.order - b.order);
  const fullText = xmlParts.map((p) => p.content).join('\n\n').trim();
  if (!fullText) {
    throw new Error('Aucun texte lisible trouvé dans ce document DOCX (document vide ou protégé).');
  }
  return fullText;
}

function unescapePdfString(s: string): string {
  return s
    .replace(/\\n/g, '\n')
    .replace(/\\r/g, '\r')
    .replace(/\\t/g, '\t')
    .replace(/\\\(/g, '(')
    .replace(/\\\)/g, ')')
    .replace(/\\\\/g, '\\');
}

function decodePdfLiteralStrings(raw: string): string {
  const chunks: string[] = [];
  const regex = /\(([^()\\]*(?:\\.[^()\\]*)*)\)\s*(?:Tj|'|")|\[(.*?)\]\s*TJ/gs;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(raw)) !== null) {
    if (match[1] !== undefined) {
      chunks.push(unescapePdfString(match[1]));
    } else if (match[2] !== undefined) {
      const inner = match[2];
      const strRegex = /\(([^()\\]*(?:\\.[^()\\]*)*)\)/g;
      let innerMatch: RegExpExecArray | null;
      const lineParts: string[] = [];
      while ((innerMatch = strRegex.exec(inner)) !== null) {
        lineParts.push(unescapePdfString(innerMatch[1]));
      }
      if (lineParts.length > 0) chunks.push(lineParts.join(''));
    }
  }
  return chunks.join(' ').replace(/\s{2,}/g, ' ').trim();
}

export function tryQuickPdfBufferExtract(buffer: Buffer): string {
  const latin1 = buffer.toString('latin1');
  const collected: string[] = [];
  let pageNumber = 1;

  const direct = decodePdfLiteralStrings(latin1);
  if (direct.length > 40) {
    collected.push(`[Page ${pageNumber}]\n${direct}`);
    pageNumber += 1;
  }

  const streamRegex = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  let streamMatch: RegExpExecArray | null;
  while ((streamMatch = streamRegex.exec(latin1)) !== null) {
    const rawStream = Buffer.from(streamMatch[1], 'latin1');
    try {
      const inflated = zlib.inflateSync(rawStream).toString('latin1');
      const txt = decodePdfLiteralStrings(inflated);
      if (txt.length > 12) {
        collected.push(`[Page ${pageNumber}]\n${txt}`);
        pageNumber += 1;
      }
    } catch {
      // Non-deflated or binary image/font stream
    }
  }

  return collected
    .join('\n\n')
    .replace(/[^\x20-\x7E\xA0-\xFF\n\r\t€’«»–—[\]]/g, ' ')
    .replace(/\s{3,}/g, ' ')
    .trim();
}

function isHighQualityLocalPdfText(text: string): boolean {
  if (text.length < 320) return false;
  const words = text.match(/[a-zA-ZÀ-ÿ]{3,}/g) || [];
  const alphaRatio = text.replace(/[^a-zA-ZÀ-ÿ0-9\s.,;:'’"()\-€/%[\]]/g, '').length / text.length;
  return words.length >= 45 && alphaRatio >= 0.88;
}

const IMAGE_MIME_MAP: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
};

export async function extractDocumentTextServer(input: {
  name: string;
  mimeType?: string;
  base64?: string;
  textContent?: string;
}): Promise<DocumentExtractionResult> {
  const lowerName = input.name.toLowerCase();
  const mime = (input.mimeType || '').toLowerCase();

  if (typeof input.textContent === 'string') {
    const trimmed = input.textContent.trim();
    if (!trimmed) {
      throw new Error('Le fichier texte importé est vide.');
    }
    return {
      text: trimmed,
      extractionNote: 'Texte brut extrait directement depuis le fichier TXT.',
      detectedFormat: 'txt',
      injectionWarnings: scanPromptInjection(trimmed),
    };
  }

  if (!input.base64) {
    throw new Error('Aucun contenu exploitable fourni pour le document.');
  }

  const buffer = Buffer.from(input.base64, 'base64');
  if (buffer.byteLength === 0) {
    throw new Error('Le fichier importé est vide (0 octet).');
  }

  // 1. DOCX
  const isDocx =
    lowerName.endsWith('.docx') ||
    mime.includes('wordprocessingml.document');

  if (isDocx) {
    const contentHash = sha256Hex(buffer);
    const cached = pdfExtractCache.get(`docx:${contentHash}`);
    if (cached) {
      return {
        text: cached.text,
        extractionNote: `${cached.extractionNote} (cache serveur)`,
        detectedFormat: 'docx',
        injectionWarnings: scanPromptInjection(cached.text),
      };
    }

    const docxText = extractDocxBufferText(buffer);
    const note = 'Texte extrait nativement depuis la structure XML du fichier DOCX.';
    pdfExtractCache.set(`docx:${contentHash}`, { text: docxText, extractionNote: note });
    return {
      text: docxText,
      extractionNote: note,
      detectedFormat: 'docx',
      injectionWarnings: scanPromptInjection(docxText),
    };
  }

  // 2. Images scannées (PNG, JPG, JPEG, WEBP) via OCR multimodal
  const matchedImgExt = Object.keys(IMAGE_MIME_MAP).find((ext) => lowerName.endsWith(ext));
  const isImage = Boolean(matchedImgExt) || mime.startsWith('image/');
  if (isImage) {
    const imgMime = matchedImgExt ? IMAGE_MIME_MAP[matchedImgExt] : mime || 'image/jpeg';
    const contentHash = sha256Hex(buffer);
    const cached = pdfExtractCache.get(`img:${contentHash}`);
    if (cached) {
      return {
        text: cached.text,
        extractionNote: `${cached.extractionNote} (cache serveur)`,
        detectedFormat: 'image',
        injectionWarnings: scanPromptInjection(cached.text),
      };
    }

    const provider = getActiveAIProvider();
    if (!provider.isConfigured || !provider.getCapabilities().multimodalOcr) {
      throw new Error(
        "L'extraction OCR d'images/scans nécessite GEMINI_API_KEY configuré côté serveur."
      );
    }

    const route = selectModelRoute('pdf_ocr', { totalChars: buffer.byteLength });
    const extracted = await provider.ocrDocument({
      model: route.model,
      thinkingLevel: route.thinkingLevel,
      mimeType: imgMime,
      base64Data: input.base64,
      prompt:
        'Transcris intégralement et fidèlement le texte visible sur cette image/scan de pièce juridique en français (en-têtes, dates, montants, noms, tampons, signatures manuscrites si lisibles). Ne résume pas. Indique [ILLISIBLE] si un passage est flou.',
    });

    if (!extracted) {
      throw new Error("Aucun texte lisible n'a pu être extrait de cette image.");
    }

    const note = `Texte extrait par OCR multimodal (${route.model}).`;
    pdfExtractCache.set(`img:${contentHash}`, { text: extracted, extractionNote: note });
    return {
      text: extracted,
      extractionNote: note,
      detectedFormat: 'image',
      injectionWarnings: scanPromptInjection(extracted),
    };
  }

  // 3. PDF
  const isPdf = lowerName.endsWith('.pdf') || mime.includes('pdf');
  if (!isPdf) {
    const decoded = buffer.toString('utf-8').trim();
    if (!decoded) throw new Error('Le fichier importé ne contient aucun texte lisible.');
    return {
      text: decoded,
      extractionNote: 'Texte décodé en UTF-8.',
      detectedFormat: 'txt',
      injectionWarnings: scanPromptInjection(decoded),
    };
  }

  const contentHash = sha256Hex(buffer);
  const cached = pdfExtractCache.get(contentHash);
  if (cached) {
    return {
      text: cached.text,
      extractionNote: `${cached.extractionNote} (cache serveur)`,
      detectedFormat: 'pdf',
      injectionWarnings: scanPromptInjection(cached.text),
    };
  }

  const localText = tryQuickPdfBufferExtract(buffer);
  if (isHighQualityLocalPdfText(localText)) {
    const note = 'Texte extrait instantanément depuis la couche texte native du PDF (avec repères de page).';
    pdfExtractCache.set(contentHash, { text: localText, extractionNote: note });
    return {
      text: localText,
      extractionNote: note,
      detectedFormat: 'pdf',
      injectionWarnings: scanPromptInjection(localText),
    };
  }

  const hasReadableWords = /[a-zA-ZÀ-ÿ]{3,}/.test(localText) && localText.length >= 120;
  const provider = getActiveAIProvider();

  if (provider.isConfigured && provider.getCapabilities().multimodalOcr) {
    const route = selectModelRoute('pdf_ocr', { totalChars: buffer.byteLength });
    try {
      const extracted = await provider.ocrDocument({
        model: route.model,
        thinkingLevel: route.thinkingLevel ?? ThinkingLevel.MINIMAL,
        mimeType: 'application/pdf',
        base64Data: input.base64,
        prompt:
          'Transcris intégralement et fidèlement le texte de ce PDF en français en insérant des repères [Page 1], [Page 2]... au début de chaque page. Préserve structure, dates, montants, noms et références. Ne résume pas ; indique [ILLISIBLE] si besoin.',
      });
      if (extracted) {
        const note = `Texte extrait intégralement du PDF (${route.model}).`;
        pdfExtractCache.set(contentHash, { text: extracted, extractionNote: note });
        return {
          text: extracted,
          extractionNote: note,
          detectedFormat: 'pdf',
          injectionWarnings: scanPromptInjection(extracted),
        };
      }
    } catch (err) {
      if (hasReadableWords) {
        const note = 'Texte extrait localement du flux PDF.';
        pdfExtractCache.set(contentHash, { text: localText, extractionNote: note });
        return {
          text: localText,
          extractionNote: note,
          detectedFormat: 'pdf',
          injectionWarnings: scanPromptInjection(localText),
        };
      }
      throw err;
    }
  }

  if (hasReadableWords) {
    const note = 'Texte extrait localement du flux PDF.';
    pdfExtractCache.set(contentHash, { text: localText, extractionNote: note });
    return {
      text: localText,
      extractionNote: note,
      detectedFormat: 'pdf',
      injectionWarnings: scanPromptInjection(localText),
    };
  }

  throw new Error(
    "Impossible d'extraire le texte de ce PDF (PDF scanné ou encodage complexe). Vérifiez GEMINI_API_KEY pour l'extraction OCR PDF."
  );
}
