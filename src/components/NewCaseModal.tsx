import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Loader2, Sparkles, X } from 'lucide-react';
import { COMMON_JURISDICTIONS, FRENCH_LEGAL_DOMAINS } from '../data/legalDomains';
import { detectLegalDomain } from '../services/lexiaApi';
import type { LegalDomain } from '../types/lexia';

interface NewCaseModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreate: (input: {
    title: string;
    reference?: string;
    domain: LegalDomain;
    secondaryDomains?: string[];
    jurisdiction: string;
    description: string;
  }) => void;
}

export const NewCaseModal: React.FC<NewCaseModalProps> = ({ isOpen, onClose, onCreate }) => {
  const [title, setTitle] = useState('');
  const [reference, setReference] = useState('');
  const [domain, setDomain] = useState<LegalDomain>(FRENCH_LEGAL_DOMAINS[0]);
  const [secondaryDomains, setSecondaryDomains] = useState<string[]>([]);
  const [jurisdiction, setJurisdiction] = useState('Tribunal judiciaire');
  const [description, setDescription] = useState('');
  const [error, setError] = useState('');
  const [isDetecting, setIsDetecting] = useState(false);
  const [detectionNote, setDetectionNote] = useState<string | null>(null);

  const handleAutoDetect = async () => {
    const combined = `${title} ${description}`.trim();
    if (combined.length < 8) {
      setError(
        'Saisissez un intitulé ou un bref exposé des faits pour détecter automatiquement le domaine.'
      );
      return;
    }
    setError('');
    setIsDetecting(true);
    try {
      const res = await detectLegalDomain(combined);
      setDomain(res.primaryDomain);
      setSecondaryDomains(res.secondaryDomains || []);
      if (res.suggestedJurisdiction) {
        setJurisdiction(res.suggestedJurisdiction);
      }
      setDetectionNote(res.rationale);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la détection automatique.');
    } finally {
      setIsDetecting(false);
    }
  };

  const toggleSecondaryDomain = (d: string) => {
    if (d === domain) return;
    setSecondaryDomains((prev) =>
      prev.includes(d) ? prev.filter((item) => item !== d) : [...prev, d]
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Veuillez saisir un intitulé pour le dossier.');
      return;
    }
    onCreate({
      title,
      reference,
      domain,
      secondaryDomains,
      jurisdiction,
      description,
    });
    setTitle('');
    setReference('');
    setDomain(FRENCH_LEGAL_DOMAINS[0]);
    setSecondaryDomains([]);
    setJurisdiction('Tribunal judiciaire');
    setDescription('');
    setError('');
    setDetectionNote(null);
    onClose();
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#080B14]/80 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="new-case-title"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[#243149] bg-[#121A2B] shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#243149] px-6 py-4">
              <div>
                <h2 id="new-case-title" className="font-display text-lg font-semibold text-[#F8FAFC]">
                  Nouveau dossier juridique
                </h2>
                <p className="mt-0.5 text-xs text-[#94A3B8]">
                  Toutes branches du droit français (mono-branche ou multi-branches). Utilisez des
                  données fictives pour les tests.
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl p-2 text-[#94A3B8] transition-colors hover:bg-[#172136] hover:text-white"
                aria-label="Fermer la fenêtre"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4 px-6 py-5">
              {error && (
                <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
                  {error}
                </div>
              )}

              <div>
                <label htmlFor="case-title" className="block text-sm font-medium text-[#E2E8F0]">
                  Intitulé du dossier <span className="text-rose-400">*</span>
                </label>
                <input
                  id="case-title"
                  type="text"
                  value={title}
                  onChange={(e) => {
                    setTitle(e.target.value);
                    if (error) setError('');
                  }}
                  placeholder="Ex. Mme X c/ SAS Alpha (Licenciement & non-concurrence)"
                  className="mt-1.5 w-full rounded-xl border border-[#243149] bg-[#0D1220] px-3.5 py-2 text-sm text-[#F1F5F9] placeholder:text-[#64748B] focus:border-blue-500/60 focus:outline-none"
                  autoFocus
                />
              </div>

              <div>
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="case-desc" className="block text-sm font-medium text-[#E2E8F0]">
                    Description et exposé initial des faits
                  </label>
                  <button
                    type="button"
                    disabled={isDetecting}
                    onClick={() => void handleAutoDetect()}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-400 hover:text-blue-300 hover:underline disabled:opacity-50"
                  >
                    {isDetecting ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5" />
                    )}
                    <span>Détecter automatiquement le domaine</span>
                  </button>
                </div>
                <textarea
                  id="case-desc"
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Résumez les faits, les parties, la date des événements et les enjeux juridiques..."
                  className="mt-1.5 w-full rounded-xl border border-[#243149] bg-[#0D1220] px-3.5 py-2 text-sm text-[#F1F5F9] placeholder:text-[#64748B] focus:border-blue-500/60 focus:outline-none"
                />
                {detectionNote && (
                  <p className="mt-1.5 rounded-xl border border-[#243149] bg-[#0D1220] px-3 py-2 text-xs text-[#94A3B8]">
                    {detectionNote}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="case-domain" className="block text-sm font-medium text-[#E2E8F0]">
                    Domaine principal
                  </label>
                  <select
                    id="case-domain"
                    value={domain}
                    onChange={(e) => setDomain(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-[#243149] bg-[#0D1220] px-3.5 py-2 text-sm text-[#F1F5F9] focus:border-blue-500/60 focus:outline-none"
                  >
                    {FRENCH_LEGAL_DOMAINS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="case-ref" className="block text-sm font-medium text-[#E2E8F0]">
                    Référence interne
                  </label>
                  <input
                    id="case-ref"
                    type="text"
                    value={reference}
                    onChange={(e) => setReference(e.target.value)}
                    placeholder="Générée automatiquement si vide"
                    className="mt-1.5 w-full rounded-xl border border-[#243149] bg-[#0D1220] px-3.5 py-2 font-mono text-sm text-[#F1F5F9] placeholder:font-sans placeholder:text-[#64748B] focus:border-blue-500/60 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="case-jurisdiction"
                  className="block text-sm font-medium text-[#E2E8F0]"
                >
                  Juridiction pressentie ou saisie
                </label>
                <input
                  id="case-jurisdiction"
                  list="common-jurisdictions"
                  type="text"
                  value={jurisdiction}
                  onChange={(e) => setJurisdiction(e.target.value)}
                  placeholder="Ex. Conseil de prud'hommes, Tribunal administratif, Tribunal correctionnel..."
                  className="mt-1.5 w-full rounded-xl border border-[#243149] bg-[#0D1220] px-3.5 py-2 text-sm text-[#F1F5F9] placeholder:text-[#64748B] focus:border-blue-500/60 focus:outline-none"
                />
                <datalist id="common-jurisdictions">
                  {COMMON_JURISDICTIONS.map((j) => (
                    <option key={j} value={j} />
                  ))}
                </datalist>
              </div>

              <div>
                <p className="text-xs font-medium text-[#CBD5E1]">
                  Branches connexes (optionnel — dossier multi-branches)
                </p>
                <div className="mt-1.5 flex max-h-28 flex-wrap gap-1.5 overflow-y-auto rounded-xl border border-[#243149] bg-[#0D1220] p-2.5">
                  {FRENCH_LEGAL_DOMAINS.filter((d) => d !== domain).map((d) => {
                    const selected = secondaryDomains.includes(d);
                    return (
                      <button
                        key={d}
                        type="button"
                        onClick={() => toggleSecondaryDomain(d)}
                        className={`rounded-lg px-2.5 py-1 text-xs transition-colors ${
                          selected
                            ? 'bg-blue-600 text-white'
                            : 'border border-[#243149] bg-[#121A2B] text-[#94A3B8] hover:text-white'
                        }`}
                      >
                        {d}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 border-t border-[#243149] pt-4">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl border border-[#243149] bg-[#0D1220] px-4 py-2 text-sm font-medium text-[#CBD5E1] transition-colors hover:border-[#36496B] hover:text-white whitespace-nowrap shrink-0"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-medium text-white shadow-[0_0_20px_rgba(37,99,235,0.28)] transition-colors hover:bg-blue-500 whitespace-nowrap shrink-0"
                >
                  Créer le dossier
                </button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
