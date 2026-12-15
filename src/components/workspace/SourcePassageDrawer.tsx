import React, { useMemo } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ExternalLink, FileText, Search, X } from 'lucide-react';
import type { CaseDocument } from '../../types/lexia';

export interface SourceInspectionTarget {
  sourceDoc: string;
  sourceQuote: string;
  claimTitle?: string;
  pageHint?: string;
}

interface SourcePassageDrawerProps {
  target: SourceInspectionTarget | null;
  documents: CaseDocument[];
  caseDescription: string;
  onClose: () => void;
  onSelectDocInWorkspace?: (docId: string) => void;
}

function renderHighlightedText(fullText: string, quote: string): React.ReactNode {
  const cleanQuote = (quote || '').trim();
  if (!cleanQuote || cleanQuote.length < 6) {
    return <span className="whitespace-pre-wrap">{fullText}</span>;
  }

  const lowerFull = fullText.toLowerCase();
  const lowerQuote = cleanQuote.toLowerCase();
  let idx = lowerFull.indexOf(lowerQuote);
  let matchLen = cleanQuote.length;

  if (idx === -1 && cleanQuote.length > 24) {
    const partial = lowerQuote.slice(0, 28);
    idx = lowerFull.indexOf(partial);
    matchLen = partial.length;
  }

  if (idx === -1) {
    return <span className="whitespace-pre-wrap">{fullText}</span>;
  }

  const before = fullText.slice(0, idx);
  const matched = fullText.slice(idx, idx + matchLen);
  const after = fullText.slice(idx + matchLen);

  return (
    <span className="whitespace-pre-wrap">
      {before}
      <mark className="rounded bg-blue-500/30 px-1 py-0.5 text-white ring-1 ring-blue-400/60">
        {matched}
      </mark>
      {after}
    </span>
  );
}

export const SourcePassageDrawer: React.FC<SourcePassageDrawerProps> = ({
  target,
  documents,
  caseDescription,
  onClose,
  onSelectDocInWorkspace,
}) => {
  const matchedDoc = useMemo(() => {
    if (!target) return null;
    const norm = target.sourceDoc.toLowerCase().trim();
    return (
      documents.find((d) => d.name.toLowerCase() === norm) ||
      documents.find(
        (d) =>
          d.name.toLowerCase().includes(norm) || norm.includes(d.name.toLowerCase())
      ) ||
      null
    );
  }, [target, documents]);

  const textToShow = matchedDoc
    ? matchedDoc.extractedText
    : caseDescription || 'Texte source non disponible dans les pièces actuellement importées.';

  return (
    <AnimatePresence>
      {target && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-50 flex justify-end bg-[#080B14]/75 backdrop-blur-xs"
          onClick={onClose}
        >
          <motion.aside
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="flex h-full w-full max-w-xl flex-col border-l border-[#243149] bg-[#121A2B] shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3 border-b border-[#243149] px-5 py-4">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs text-blue-400">
                  <Search className="h-3.5 w-3.5 shrink-0" />
                  <span className="font-medium">Traçabilité & Passage source</span>
                  {target.pageHint && (
                    <span className="font-mono text-[11px] text-emerald-400">
                      · {target.pageHint}
                    </span>
                  )}
                </div>
                <h3 className="mt-1 truncate font-mono text-sm font-semibold text-[#F8FAFC]">
                  {target.sourceDoc}
                </h3>
                {target.claimTitle && (
                  <p className="mt-1 text-xs leading-snug text-[#94A3B8]">{target.claimTitle}</p>
                )}
              </div>
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl p-1.5 text-[#94A3B8] hover:bg-[#172136] hover:text-white"
                aria-label="Fermer le panneau source"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="border-b border-[#243149] bg-[#0D1220] px-5 py-3">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                Passage cité
              </p>
              <p className="mt-1.5 rounded-xl border border-blue-500/30 bg-[#121A2B] px-3.5 py-2.5 text-xs leading-relaxed text-blue-100">
                « {target.sourceQuote || 'Citation non précisée'} »
              </p>
            </div>

            <div className="flex-1 overflow-y-auto p-5">
              <div className="mb-2.5 flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#CBD5E1]">
                  <FileText className="h-3.5 w-3.5 text-blue-400" />
                  <span>
                    {matchedDoc
                      ? `Texte extrait de ${matchedDoc.name}`
                      : 'Exposé initial / source contextuelle'}
                  </span>
                </span>
                {matchedDoc && onSelectDocInWorkspace && (
                  <button
                    type="button"
                    onClick={() => {
                      onSelectDocInWorkspace(matchedDoc.id);
                      onClose();
                    }}
                    className="inline-flex items-center gap-1 text-xs font-medium text-blue-400 hover:text-blue-300 hover:underline"
                  >
                    <span>Ouvrir dans Pièces</span>
                    <ExternalLink className="h-3 w-3" />
                  </button>
                )}
              </div>

              <div className="rounded-xl border border-[#243149] bg-[#0D1220] p-4 font-mono text-xs leading-relaxed text-[#CBD5E1]">
                {renderHighlightedText(textToShow, target.sourceQuote)}
              </div>
            </div>
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
