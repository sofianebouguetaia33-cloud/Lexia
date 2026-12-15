import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertTriangle, X } from 'lucide-react';
import type { LegalCase } from '../types/lexia';

interface ConfirmDeleteModalProps {
  targetCase: LegalCase | null;
  onCancel: () => void;
  onConfirm: (caseId: string) => void;
}

export const ConfirmDeleteModal: React.FC<ConfirmDeleteModalProps> = ({
  targetCase,
  onCancel,
  onConfirm,
}) => {
  return (
    <AnimatePresence>
      {targetCase && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#080B14]/80 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-case-title"
          onClick={onCancel}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-[#243149] bg-[#121A2B] shadow-2xl"
          >
            <div className="flex items-start justify-between border-b border-[#243149] px-6 py-4">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-rose-500/30 bg-rose-500/15 text-rose-400">
                  <AlertTriangle className="h-5 w-5" />
                </div>
                <div>
                  <h2 id="delete-case-title" className="text-base font-semibold text-[#F8FAFC]">
                    Supprimer ce dossier ?
                  </h2>
                  <p className="text-xs text-[#94A3B8]">
                    {targetCase.isDemo ? 'Dossier de démonstration fictif' : 'Dossier enregistré'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onCancel}
                className="rounded-xl p-1.5 text-[#94A3B8] hover:bg-[#172136] hover:text-white"
                aria-label="Fermer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="px-6 py-4 text-sm text-[#CBD5E1]">
              <p>
                Vous êtes sur le point de supprimer définitivement le dossier{' '}
                <span className="font-semibold text-[#F8FAFC]">« {targetCase.title} »</span> ainsi que
                ses {targetCase.documents.length} pièce(s) et son historique d'analyse.
              </p>
              {targetCase.isDemo && (
                <p className="mt-2 text-xs text-[#94A3B8]">
                  Vous pourrez restaurer les dossiers de démonstration à tout moment depuis la vue
                  Dossiers.
                </p>
              )}
            </div>

            <div className="flex items-center justify-end gap-3 border-t border-[#243149] px-6 py-4">
              <button
                type="button"
                onClick={onCancel}
                className="rounded-xl border border-[#243149] bg-[#0D1220] px-4 py-2 text-sm font-medium text-[#CBD5E1] hover:border-[#36496B] hover:text-white whitespace-nowrap shrink-0"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={() => onConfirm(targetCase.id)}
                className="rounded-xl bg-rose-600 px-4 py-2 text-sm font-medium text-white hover:bg-rose-500 whitespace-nowrap shrink-0"
              >
                Supprimer le dossier
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
