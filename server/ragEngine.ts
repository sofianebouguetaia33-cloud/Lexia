import type { CaseDocument, ChatAttachment, ChatMessage } from '../src/types/lexia.ts';
import { sha256Hex, TtlLruCache } from './perfCache.ts';
import { sanitizeAndWrapUntrustedDocument } from './security/securityManager.ts';

export interface DocumentChunk {
  id: string;
  docName: string;
  docType: string;
  docCategory?: string;
  chunkIndex: number;
  totalChunksInDoc: number;
  text: string;
  tokens: string[];
  charStart: number;
}

export interface RagRetrievalStats {
  totalDocs: number;
  totalChunks: number;
  selectedChunks: number;
  originalChars: number;
  sentChars: number;
  reductionPct: number;
  retrievalMs: number;
}

export interface RagContextResult {
  formattedContext: string;
  selectedDocNames: string[];
  stats: RagRetrievalStats;
}

/**
 * Interface prête pour l'intégration future d'un index vectoriel (ex. gemini-embedding-2 + base vectorielle cloisonnée).
 */
export interface RagVectorIndexInterface {
  readonly mode: 'bm25_in_memory' | 'vector_hybrid';
  indexDocument?(cabinetId: string, docName: string, chunks: DocumentChunk[]): Promise<void>;
  searchSimilar?(cabinetId: string, query: string, topK: number): Promise<DocumentChunk[]>;
}

const chunkCache = new TtlLruCache<DocumentChunk[]>('doc_chunks', 200, 60 * 60 * 1000);

const FRENCH_STOPWORDS = new Set([
  'alors', 'au', 'aucuns', 'aussi', 'autre', 'avant', 'avec', 'avoir', 'bon', 'car', 'ce',
  'cela', 'ces', 'ceux', 'chaque', 'ci', 'comme', 'comment', 'dans', 'des', 'du', 'dedans',
  'dehors', 'depuis', 'deux', 'devrait', 'doit', 'donc', 'dos', 'droite', 'début', 'elle',
  'elles', 'en', 'encore', 'essai', 'est', 'et', 'eu', 'fait', 'faites', 'fois', 'font',
  'force', 'haut', 'hors', 'ici', 'il', 'ils', 'je', 'juste', 'la', 'le', 'les', 'leur',
  'là', 'ma', 'maintenant', 'mais', 'mes', 'mine', 'moins', 'mon', 'mot', 'même', 'ni',
  'nommés', 'notre', 'nous', 'nouveaux', 'ou', 'où', 'par', 'parce', 'parole', 'pas',
  'personnes', 'peut', 'peu', 'pièce', 'plupart', 'pour', 'pourquoi', 'quand', 'que',
  'quel', 'quelle', 'quelles', 'quels', 'qui', 'sa', 'sans', 'ses', 'seulement', 'si',
  'sien', 'son', 'sont', 'sous', 'soyez', 'sujet', 'sur', 'ta', 'tandis', 'tellement',
  'tels', 'tes', 'ton', 'tous', 'tout', 'trop', 'très', 'tu', 'valeur', 'voie', 'voient',
  'vont', 'votre', 'vous', 'vu', 'ça', 'étaient', 'état', 'étions', 'été', 'être',
  'une', 'un', 'aux', 'cette', 'cet', 'dont', 'entre', 'vers', 'chez', 'plus', 'selon',
]);

export function tokenizeFrenchLegal(text: string): string[] {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9€.-]+/g, ' ')
    .split(/\s+/)
    .filter((tok) => tok.length >= 2 && !FRENCH_STOPWORDS.has(tok));
}

export function chunkLegalDocument(
  docName: string,
  docType: string,
  rawText: string,
  docCategory?: string,
  chunkSize = 950,
  overlap = 150
): DocumentChunk[] {
  const clean = (rawText || '').trim();
  if (!clean) return [];

  const cacheKey = sha256Hex(`${docName}|${chunkSize}|${overlap}|${clean}`);
  const cached = chunkCache.get(cacheKey);
  if (cached) return cached;

  const chunksRaw: Array<{ text: string; start: number }> = [];
  if (clean.length <= chunkSize) {
    chunksRaw.push({ text: clean, start: 0 });
  } else {
    let cursor = 0;
    while (cursor < clean.length) {
      let end = Math.min(clean.length, cursor + chunkSize);
      if (end < clean.length) {
        // Coupure propre sur fin de paragraphe ou phrase si possible
        const window = clean.slice(cursor, end);
        const lastBreak = Math.max(window.lastIndexOf('\n\n'), window.lastIndexOf('\n'), window.lastIndexOf('. '));
        if (lastBreak > chunkSize * 0.55) {
          end = cursor + lastBreak + 1;
        }
      }
      const slice = clean.slice(cursor, end).trim();
      if (slice.length > 0) {
        chunksRaw.push({ text: slice, start: cursor });
      }
      if (end >= clean.length) break;
      cursor = Math.max(cursor + 1, end - overlap);
    }
  }

  const result: DocumentChunk[] = chunksRaw.map((c, idx) => ({
    id: `${docName}#${idx + 1}`,
    docName,
    docType,
    docCategory,
    chunkIndex: idx,
    totalChunksInDoc: chunksRaw.length,
    text: c.text,
    tokens: tokenizeFrenchLegal(c.text),
    charStart: c.start,
  }));

  chunkCache.set(cacheKey, result);
  return result;
}

export function retrieveRelevantContext(params: {
  query: string;
  docs?: CaseDocument[];
  attachments?: ChatAttachment[];
  charBudget?: number;
  maxChunksPerDoc?: number;
}): RagContextResult {
  const startedAt = Date.now();
  const charBudget = params.charBudget ?? 14_000;
  const maxChunksPerDoc = params.maxChunksPerDoc ?? 4;

  const sources: Array<{ name: string; type: string; category?: string; text: string }> = [];
  for (const d of params.docs || []) {
    if (d.extractedText?.trim()) {
      sources.push({
        name: d.name,
        type: d.type,
        category: d.category,
        text: d.extractedText,
      });
    }
  }
  for (const a of params.attachments || []) {
    if (a.extractedText?.trim()) {
      sources.push({
        name: a.name,
        type: a.type,
        category: 'pièce_jointe',
        text: a.extractedText,
      });
    }
  }

  if (sources.length === 0) {
    return {
      formattedContext: 'Aucune pièce importée.',
      selectedDocNames: [],
      stats: {
        totalDocs: 0,
        totalChunks: 0,
        selectedChunks: 0,
        originalChars: 0,
        sentChars: 0,
        reductionPct: 0,
        retrievalMs: Date.now() - startedAt,
      },
    };
  }

  const originalChars = sources.reduce((sum, s) => sum + s.text.length, 0);
  const allChunks: DocumentChunk[] = [];
  for (const src of sources) {
    allChunks.push(...chunkLegalDocument(src.name, src.type, src.text, src.category));
  }

  // Si le corpus tient entièrement dans le budget, inutile de filtrer : fidélité intégrale sans surcoût.
  if (originalChars <= charBudget) {
    const formattedContext = sources
      .map((s, idx) => {
        const { wrappedText } = sanitizeAndWrapUntrustedDocument(s.name, s.text);
        return `=== PIÈCE ${idx + 1} : ${s.name} (${s.type}${s.category ? `, ${s.category}` : ''}) ===\n${wrappedText}`;
      })
      .join('\n\n');

    return {
      formattedContext,
      selectedDocNames: sources.map((s) => s.name),
      stats: {
        totalDocs: sources.length,
        totalChunks: allChunks.length,
        selectedChunks: allChunks.length,
        originalChars,
        sentChars: formattedContext.length,
        reductionPct: 0,
        retrievalMs: Date.now() - startedAt,
      },
    };
  }

  // Scoring BM25 + boost entités/dates/articles + garantie de couverture multi-documents
  const queryTokens = tokenizeFrenchLegal(params.query);
  const queryTerms = new Set(queryTokens);

  // Document frequency (DF) sur l'ensemble des segments
  const df = new Map<string, number>();
  for (const ch of allChunks) {
    const unique = new Set(ch.tokens);
    for (const tok of unique) {
      df.set(tok, (df.get(tok) || 0) + 1);
    }
  }

  const avgLen =
    allChunks.reduce((acc, ch) => acc + ch.tokens.length, 0) / Math.max(1, allChunks.length);
  const N = allChunks.length;
  const k1 = 1.4;
  const b = 0.65;

  // Extraction d'indices juridiques forts dans la requête (articles, dates, montants)
  const rawQueryNumbers = params.query.match(/\b\d{2,4}(?:-\d+)?\b/g) || [];
  const docNameMentioned = (docName: string) =>
    params.query
      .toLowerCase()
      .includes(docName.toLowerCase().replace(/\.(pdf|docx|txt|png|jpg|jpeg|webp)$/i, ''));

  const scored = allChunks.map((chunk) => {
    let score = 0;
    const tf = new Map<string, number>();
    for (const tok of chunk.tokens) {
      tf.set(tok, (tf.get(tok) || 0) + 1);
    }

    for (const qTok of queryTerms) {
      const freq = tf.get(qTok) || 0;
      if (freq === 0) continue;
      const docFreq = df.get(qTok) || 0;
      const idf = Math.log(1 + (N - docFreq + 0.5) / (docFreq + 0.5));
      const denom = freq + k1 * (1 - b + b * (chunk.tokens.length / Math.max(1, avgLen)));
      score += idf * ((freq * (k1 + 1)) / denom);
    }

    // Bonus sur chiffres/articles/dates correspondants
    for (const num of rawQueryNumbers) {
      if (chunk.text.includes(num)) score += 2.2;
    }

    // Bonus si le nom de la pièce est mentionné explicitement
    if (docNameMentioned(chunk.docName)) score += 3.5;

    // Léger bonus d'en-tête (premier passage de chaque document pour contexte d'identification)
    if (chunk.chunkIndex === 0) score += 0.65;

    return { chunk, score };
  });

  scored.sort((a, bItem) => bItem.score - a.score);

  // Sélection diversifiée dans la limite du budget
  const selected: DocumentChunk[] = [];
  const perDocCount = new Map<string, number>();
  let usedChars = 0;

  // Passe 1 : garantir au moins le passage le mieux scoré de chaque document tant qu'il y a du budget
  for (const src of sources) {
    const bestForDoc = scored.find((s) => s.chunk.docName === src.name);
    if (!bestForDoc) continue;
    const estLen = bestForDoc.chunk.text.length + 110;
    if (usedChars + estLen <= charBudget) {
      selected.push(bestForDoc.chunk);
      perDocCount.set(src.name, 1);
      usedChars += estLen;
    }
  }

  const selectedIds = new Set(selected.map((s) => s.id));

  // Passe 2 : compléter par pertinence décroissante avec plafond par document
  for (const item of scored) {
    if (selectedIds.has(item.chunk.id)) continue;
    const countForDoc = perDocCount.get(item.chunk.docName) || 0;
    if (countForDoc >= maxChunksPerDoc) continue;
    const estLen = item.chunk.text.length + 110;
    if (usedChars + estLen > charBudget) continue;

    selected.push(item.chunk);
    selectedIds.add(item.chunk.id);
    perDocCount.set(item.chunk.docName, countForDoc + 1);
    usedChars += estLen;
  }

  // Regrouper par document et trier dans l'ordre naturel de lecture
  const byDoc = new Map<string, DocumentChunk[]>();
  for (const ch of selected) {
    const arr = byDoc.get(ch.docName) || [];
    arr.push(ch);
    byDoc.set(ch.docName, arr);
  }

  const blocks: string[] = [];
  for (const [docName, chunks] of byDoc.entries()) {
    chunks.sort((a, bItem) => a.chunkIndex - bItem.chunkIndex);
    const meta = chunks[0];
    const header = `=== PIÈCE : ${docName} (${meta.docType}${meta.docCategory ? `, ${meta.docCategory}` : ''}) — ${chunks.length}/${meta.totalChunksInDoc} extrait(s) pertinent(s) ===`;
    const bodyRaw = chunks
      .map((c) => `[Extrait ${c.chunkIndex + 1}/${c.totalChunksInDoc}]\n${c.text}`)
      .join('\n\n[...]\n\n');
    const { wrappedText } = sanitizeAndWrapUntrustedDocument(docName, bodyRaw);
    blocks.push(`${header}\n${wrappedText}`);
  }

  const formattedContext = blocks.join('\n\n');
  const sentChars = formattedContext.length;
  const reductionPct =
    originalChars > 0 ? Math.max(0, Math.round(((originalChars - sentChars) / originalChars) * 100)) : 0;

  return {
    formattedContext,
    selectedDocNames: Array.from(byDoc.keys()),
    stats: {
      totalDocs: sources.length,
      totalChunks: allChunks.length,
      selectedChunks: selected.length,
      originalChars,
      sentChars,
      reductionPct,
      retrievalMs: Date.now() - startedAt,
    },
  };
}

/**
 * Compacte l'historique conversationnel en limitant les tours anciens et le volume total.
 */
export function compactConversationHistory(
  history: ChatMessage[],
  maxTurns = 6,
  maxTotalChars = 5_500
): string {
  if (!history || history.length === 0) return '';
  const recent = history.slice(-maxTurns);
  const selectedLines: string[] = [];
  let remaining = maxTotalChars;

  // Parcourir du plus récent au plus ancien pour conserver le contexte immédiat intact
  for (let i = recent.length - 1; i >= 0; i--) {
    const msg = recent[i];
    const prefix = msg.role === 'user' ? 'AVOCAT' : 'LEXIA';
    const maxPerMsg = i >= recent.length - 2 ? 2_000 : 850;
    const clipped =
      msg.content.length > maxPerMsg
        ? `${msg.content.slice(0, maxPerMsg)}… [tronqué]`
        : msg.content;
    const formatted = `${prefix} : ${clipped}`;
    if (formatted.length > remaining && selectedLines.length > 0) break;
    selectedLines.unshift(formatted);
    remaining -= formatted.length;
  }

  return selectedLines.join('\n\n');
}
