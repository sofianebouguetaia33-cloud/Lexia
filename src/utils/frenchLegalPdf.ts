import { jsPDF } from 'jspdf';
import type { ProfessionalLetterHeader } from '../types/lexia';

/**
 * Normalise les chaînes de caractères pour garantir un rendu propre dans les polices standards PDF
 * tout en préservant l'intégralité des accents français (é, è, ê, à, â, ç, ù, û, î, ï, ô).
 */
export function sanitizeFrenchPdfText(text: string): string {
  if (!text) return '';
  return text
    .replace(/[’‘`´]/g, "'")
    .replace(/[“”«»]/g, '"')
    .replace(/—/g, ' - ')
    .replace(/–/g, '-')
    .replace(/…/g, '...')
    .replace(/\u00A0/g, ' ')
    .replace(/œ/g, 'oe')
    .replace(/Œ/g, 'Oe')
    .replace(/æ/g, 'ae')
    .replace(/Æ/g, 'Ae');
}

export function formatLawyerDisplayName(title?: string, fullName?: string): string {
  const cleanName = (fullName || '').trim();
  const cleanTitle = (title || '').trim();
  if (!cleanName) return '[À COMPLÉTER : Nom de l’avocat]';
  if (!cleanTitle) return cleanName;
  if (/^(ma[îi]tre|me\.?)\b/i.test(cleanName)) return cleanName;
  return `${cleanTitle} ${cleanName}`;
}

export interface GenerateLegalPdfOptions {
  header: ProfessionalLetterHeader;
  bodyText: string;
  filename?: string;
}

/**
 * Génère un document PDF A4 professionnel destiné aux avocats français :
 * - Format A4 (210 x 297 mm), marges 20 mm
 * - En-tête cabinet (logo PNG/JPEG optionnel, forme juridique, barreau, adresse, CP/ville, téléphone, email, site web, toque, SIREN)
 * - Lieu/date et bloc destinataire dimensionné dynamiquement
 * - Références (Nos réf. / Dossier / Vos réf. / Mode d'envoi)
 * - Objet mis en évidence
 * - Corps structuré avec gestion de la pagination ligne par ligne et en-tête de suite
 * - Signature avocat (titre, nom, barreau, coordonnées individuelles éventuelles), pièces jointes et mentions légales/déontologiques + pagination Page X / Y
 */
export function generateProfessionalLetterPdf(options: GenerateLegalPdfOptions): jsPDF {
  const { header, bodyText } = options;
  const doc = new jsPDF({
    unit: 'mm',
    format: 'a4',
    orientation: 'portrait',
  });

  const pageWidth = 210;
  const pageHeight = 297;
  const marginLeft = 20;
  const marginRight = 20;
  const contentWidth = pageWidth - marginLeft - marginRight; // 170 mm
  const marginBottom = 24;

  const primaryNavy = [13, 18, 32] as const;
  const legalGold = [180, 140, 70] as const;
  const textDark = [30, 41, 59] as const;
  const textMuted = [100, 116, 139] as const;

  let currentY = 20;
  const leftColWidth = 88;

  // ==================== LOGO CABINET OPTIONNEL ====================
  if (header.logoDataUrl && header.logoDataUrl.startsWith('data:image/')) {
    try {
      const imgFormat = header.logoDataUrl.includes('image/png') ? 'PNG' : 'JPEG';
      doc.addImage(header.logoDataUrl, imgFormat, marginLeft, currentY - 4, 16, 16);
      currentY += 15;
    } catch {
      // Ignore invalid image data gracefully
    }
  }

  // ==================== EN-TÊTE DU CABINET (HAUT GAUCHE) ====================
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(...primaryNavy);
  const cabTitle = header.cabinetName || '[À COMPLÉTER : Nom du cabinet]';
  const cabHeading = header.cabinetLegalForm ? `${cabTitle} — ${header.cabinetLegalForm}` : cabTitle;
  const cabNameLines = doc.splitTextToSize(
    sanitizeFrenchPdfText(cabHeading).toUpperCase(),
    leftColWidth
  );
  doc.text(cabNameLines, marginLeft, currentY);
  currentY += cabNameLines.length * 4.5;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...legalGold);
  const barreauLines = doc.splitTextToSize(
    sanitizeFrenchPdfText(header.cabinetBarreau || '[À COMPLÉTER : Barreau d’inscription]'),
    leftColWidth
  );
  doc.text(barreauLines, marginLeft, currentY);
  currentY += barreauLines.length * 3.8;

  doc.setFontSize(8);
  doc.setTextColor(...textMuted);
  if (header.cabinetAddress) {
    const cabAddrLines = doc.splitTextToSize(sanitizeFrenchPdfText(header.cabinetAddress), leftColWidth);
    doc.text(cabAddrLines, marginLeft, currentY);
    currentY += cabAddrLines.length * 3.5;
  }
  const postalCity = [header.cabinetPostalCode, header.cabinetCity].filter(Boolean).join(' ').trim();
  if (postalCity) {
    const postalLines = doc.splitTextToSize(sanitizeFrenchPdfText(postalCity), leftColWidth);
    doc.text(postalLines, marginLeft, currentY);
    currentY += postalLines.length * 3.5;
  }

  const contactParts: string[] = [];
  if (header.cabinetPhone) contactParts.push(`Tél. : ${header.cabinetPhone}`);
  if (header.cabinetEmail) contactParts.push(header.cabinetEmail);
  if (contactParts.length > 0) {
    const contactLines = doc.splitTextToSize(sanitizeFrenchPdfText(contactParts.join(' · ')), leftColWidth);
    doc.text(contactLines, marginLeft, currentY);
    currentY += contactLines.length * 3.5;
  }
  if (header.cabinetWebsite) {
    const webLines = doc.splitTextToSize(sanitizeFrenchPdfText(header.cabinetWebsite), leftColWidth);
    doc.text(webLines, marginLeft, currentY);
    currentY += webLines.length * 3.5;
  }

  const regParts: string[] = [];
  if (header.cabinetToque) regParts.push(`Toque : ${header.cabinetToque}`);
  if (header.cabinetSiren) regParts.push(`SIREN : ${header.cabinetSiren}`);
  if (regParts.length > 0) {
    const regLines = doc.splitTextToSize(sanitizeFrenchPdfText(regParts.join(' · ')), leftColWidth);
    doc.text(regLines, marginLeft, currentY);
    currentY += regLines.length * 3.5;
  }

  // ==================== LIEU ET DATE (HAUT DROITE) ====================
  const rightColX = 115;
  const rightColWidth = pageWidth - marginRight - rightColX; // 75 mm
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(...textDark);
  const formattedDate =
    header.letterDate ||
    new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
  const resolvedCity = header.letterCity || header.cabinetCity || '[À COMPLÉTER : Ville]';
  const cityAndDate = `${resolvedCity}, le ${formattedDate}`;
  const dateLines = doc.splitTextToSize(sanitizeFrenchPdfText(cityAndDate), rightColWidth);
  doc.text(dateLines, rightColX, 20);

  // ==================== CADRE DESTINATAIRE (HAUT DROITE) ====================
  const recipientY = 24 + dateLines.length * 4.5;
  const recipientNameLines = doc.splitTextToSize(
    sanitizeFrenchPdfText(header.recipientName || '[À COMPLÉTER : Destinataire]'),
    rightColWidth - 2
  );
  const recipientQualityLines = header.recipientQuality
    ? doc.splitTextToSize(sanitizeFrenchPdfText(header.recipientQuality), rightColWidth - 2)
    : [];
  const recipientAddrLines = doc.splitTextToSize(
    sanitizeFrenchPdfText(header.recipientAddress || '[À COMPLÉTER : Adresse du destinataire]'),
    rightColWidth - 2
  );

  const boxHeight =
    6 +
    recipientNameLines.length * 4.2 +
    recipientQualityLines.length * 3.8 +
    recipientAddrLines.length * 4.0 +
    3;

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(rightColX - 2, recipientY - 2, rightColWidth + 4, boxHeight, 1.5, 1.5, 'FD');

  let rCursorY = recipientY + 2.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...primaryNavy);
  doc.text(recipientNameLines, rightColX, rCursorY);
  rCursorY += recipientNameLines.length * 4.2;

  if (recipientQualityLines.length > 0) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8.5);
    doc.setTextColor(...textMuted);
    doc.text(recipientQualityLines, rightColX, rCursorY);
    rCursorY += recipientQualityLines.length * 3.8;
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...textDark);
  doc.text(recipientAddrLines, rightColX, rCursorY);

  // ==================== LIGNE DE SÉPARATION & RÉFÉRENCES ====================
  const sepY = Math.max(currentY + 3, 46);
  doc.setDrawColor(...legalGold);
  doc.setLineWidth(0.4);
  doc.line(marginLeft, sepY, marginLeft + 35, sepY);

  let refsY = sepY + 6;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...textMuted);
  doc.text('NOS RÉF. :', marginLeft, refsY);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...textDark);
  const ourRefText = header.ourReference || `${header.caseReference || '[À COMPLÉTER : Réf. dossier]'}`;
  const ourRefLines = doc.splitTextToSize(sanitizeFrenchPdfText(ourRefText), 68);
  doc.text(ourRefLines, marginLeft + 20, refsY);
  refsY += ourRefLines.length * 3.8;

  if (header.clientName) {
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...textMuted);
    doc.text('DOSSIER :', marginLeft, refsY);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...textDark);
    const clientLines = doc.splitTextToSize(sanitizeFrenchPdfText(header.clientName), 68);
    doc.text(clientLines, marginLeft + 20, refsY);
    refsY += clientLines.length * 3.8;
  }

  if (header.yourReference) {
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...textMuted);
    doc.text('VOS RÉF. :', marginLeft, refsY);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...textDark);
    doc.text(sanitizeFrenchPdfText(header.yourReference), marginLeft + 20, refsY);
    refsY += 3.8;
  }

  if (header.transmissionMode) {
    refsY += 1.5;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...primaryNavy);
    doc.text(sanitizeFrenchPdfText(header.transmissionMode.toUpperCase()), marginLeft, refsY);
    refsY += 4;
  }

  // ==================== OBJET DU COURRIER ====================
  const objetY = Math.max(refsY + 6, recipientY + boxHeight + 6);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...primaryNavy);
  const objetPrefix = 'OBJET : ';
  doc.text(objetPrefix, marginLeft, objetY);

  const prefixWidth = doc.getTextWidth(objetPrefix);
  const subjectLines = doc.splitTextToSize(
    sanitizeFrenchPdfText(header.letterSubject || '[À COMPLÉTER : Objet du courrier]'),
    contentWidth - prefixWidth
  );
  doc.text(subjectLines, marginLeft + prefixWidth, objetY);

  currentY = objetY + subjectLines.length * 4.5 + 6;

  // ==================== HELPER SAUT DE PAGE PROPRE ====================
  const ensurePageSpace = (neededMm: number) => {
    if (currentY + neededMm > pageHeight - marginBottom) {
      doc.addPage();
      currentY = 25;
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(7.5);
      doc.setTextColor(...textMuted);
      doc.text(
        sanitizeFrenchPdfText(`${header.cabinetName || 'Cabinet'} — Réf. ${header.caseReference || ''}`),
        marginLeft,
        15
      );
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.2);
      doc.line(marginLeft, 17, marginLeft + contentWidth, 17);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      doc.setTextColor(...textDark);
    }
  };

  // ==================== CORPS DU COURRIER ====================
  const rawParagraphs = bodyText.split(/\n\s*\n/);
  const lineHeight = 4.8;

  for (const para of rawParagraphs) {
    const trimmed = para.trim();
    if (!trimmed) continue;

    const isSalutation = /^(madame|monsieur|cher confr[eè]re|ma[iî]tre|madame le juge|monsieur le juge|messieurs)/i.test(trimmed) && trimmed.length < 90;
    const isHeading = /^#{1,4}\s+/.test(trimmed) || (/^\*\*[^*]+\*\*$/.test(trimmed) && trimmed.length < 110);
    const isBullet = /^[-*•]\s+/.test(trimmed);

    const cleanPara = trimmed.replace(/^#{1,4}\s+/, '').replace(/\*\*/g, '');

    if (isHeading) {
      currentY += 1.5;
      ensurePageSpace(8);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(...primaryNavy);
    } else {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      doc.setTextColor(...textDark);
    }

    const indent = isSalutation || isHeading ? 0 : isBullet ? 6 : 0;
    const lines = doc.splitTextToSize(sanitizeFrenchPdfText(cleanPara), contentWidth - indent) as string[];

    for (const line of lines) {
      ensurePageSpace(lineHeight + 2);
      doc.text(line, marginLeft + indent, currentY);
      currentY += lineHeight;
    }

    currentY += isSalutation ? 4 : 3;
  }

  // ==================== BLOC SIGNATURE (BAS DROITE) ====================
  ensurePageSpace(34);
  currentY += 5;

  const signatureX = 115;
  const sigWidth = pageWidth - marginRight - signatureX;
  const bodyAlreadyHasPolite = /salutations|sentiments d[eé]vou[eé]s|bien cordialement|votre bien d[eé]vou[eé]/i.test(
    bodyText.slice(-260)
  );
  if (header.politeFormula && !bodyAlreadyHasPolite) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(...textDark);
    const pfLines = doc.splitTextToSize(sanitizeFrenchPdfText(header.politeFormula), sigWidth);
    doc.text(pfLines, signatureX, currentY);
    currentY += pfLines.length * 4.2 + 2;
  }

  const displayLawyer = formatLawyerDisplayName(header.lawyerTitle, header.lawyerName);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...primaryNavy);
  const sigNameLines = doc.splitTextToSize(sanitizeFrenchPdfText(displayLawyer), sigWidth);
  doc.text(sigNameLines, signatureX, currentY);
  currentY += sigNameLines.length * 4.2;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...textMuted);
  const subtitle =
    header.lawyerTitle && !/^(ma[îi]tre|me\.?)$/i.test(header.lawyerTitle.trim())
      ? header.lawyerTitle
      : 'Avocat à la Cour';
  doc.text(sanitizeFrenchPdfText(subtitle), signatureX, currentY);
  currentY += 3.8;

  if (header.lawyerBarreau) {
    doc.text(sanitizeFrenchPdfText(header.lawyerBarreau), signatureX, currentY);
    currentY += 3.8;
  }

  const lawyerContactParts: string[] = [];
  if (header.lawyerPhone && header.lawyerPhone !== header.cabinetPhone) {
    lawyerContactParts.push(`Tél. : ${header.lawyerPhone}`);
  }
  if (header.lawyerEmail && header.lawyerEmail !== header.cabinetEmail) {
    lawyerContactParts.push(header.lawyerEmail);
  }
  if (header.lawyerToque && header.lawyerToque !== header.cabinetToque) {
    lawyerContactParts.push(`Toque : ${header.lawyerToque}`);
  }
  if (lawyerContactParts.length > 0) {
    doc.setFontSize(7.5);
    const lcLines = doc.splitTextToSize(sanitizeFrenchPdfText(lawyerContactParts.join(' · ')), sigWidth);
    doc.text(lcLines, signatureX, currentY);
    currentY += lcLines.length * 3.4;
  }
  if (header.lawyerAddress && header.lawyerAddress !== header.cabinetAddress) {
    doc.setFontSize(7.5);
    const laLines = doc.splitTextToSize(sanitizeFrenchPdfText(header.lawyerAddress), sigWidth);
    doc.text(laLines, signatureX, currentY);
    currentY += laLines.length * 3.4;
  }

  // ==================== PIÈCES JOINTES (EN BAS À GAUCHE) ====================
  if (header.enclosures && header.enclosures.length > 0) {
    ensurePageSpace(14);
    const pjY = currentY + 4;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...textMuted);
    doc.text('P.J. :', marginLeft, pjY);
    doc.setFont('helvetica', 'normal');
    const pjText = header.enclosures.join(' ; ');
    const pjLines = doc.splitTextToSize(sanitizeFrenchPdfText(pjText), 88);
    doc.text(pjLines, marginLeft + 10, pjY);
  }

  // ==================== PAGINATION ET BAS DE PAGE DÉONTOLOGIQUE ====================
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    const footerY = pageHeight - 11;
    const legalLineParts: string[] = [];
    if (header.cabinetName) {
      legalLineParts.push(
        header.cabinetLegalForm ? `${header.cabinetName} (${header.cabinetLegalForm})` : header.cabinetName
      );
    }
    if (header.cabinetSiren) legalLineParts.push(`SIREN ${header.cabinetSiren}`);
    if (header.cabinetAdditionalMentions) legalLineParts.push(header.cabinetAdditionalMentions);

    if (legalLineParts.length > 0) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.8);
      doc.setTextColor(...textMuted);
      const legalLine = sanitizeFrenchPdfText(legalLineParts.join(' — '));
      const trimmedLegal = legalLine.length > 125 ? `${legalLine.slice(0, 122)}...` : legalLine;
      doc.text(trimmedLegal, marginLeft, footerY - 5);
    }

    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.2);
    doc.line(marginLeft, footerY - 3.5, marginLeft + contentWidth, footerY - 3.5);

    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7);
    doc.setTextColor(...textMuted);
    doc.text(
      sanitizeFrenchPdfText(
        "Correspondance couverte par le secret professionnel de l'avocat (art. 66-5 de la loi du 31 décembre 1971)"
      ),
      marginLeft,
      footerY
    );

    doc.setFont('helvetica', 'normal');
    doc.text(`Page ${i} / ${totalPages}`, marginLeft + contentWidth, footerY, { align: 'right' });
  }

  return doc;
}

export function downloadLetterPdf(options: GenerateLegalPdfOptions): void {
  const doc = generateProfessionalLetterPdf(options);
  const safeRef = (options.header.caseReference || 'Courrier').replace(/[^a-zA-Z0-9_-]/g, '_');
  const filename = options.filename || `LEXIA_${safeRef}_${Date.now()}.pdf`;
  doc.save(filename);
}

export function getLetterPdfBlob(options: GenerateLegalPdfOptions): Blob {
  const doc = generateProfessionalLetterPdf(options);
  return doc.output('blob');
}
