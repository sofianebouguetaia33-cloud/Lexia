import React, { useEffect, useRef, useState } from 'react';
import {
  FilePlus2,
  FileText,
  Loader2,
  Plus,
  ShieldAlert,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { detectFileDocumentType, extractDocumentText } from '../../services/lexiaApi';
import type { CaseDocument } from '../../types/lexia';
import { useToast } from '../ui/ToastProvider';

interface DocumentsTabProps {
  documents: CaseDocument[];
  selectedDocIdOverride?: string | null;
  onAddDocument: (doc: CaseDocument) => void;
  onRemoveDocument: (docId: string) => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} Mo`;
}

export const DocumentsTab: React.FC<DocumentsTabProps> = ({
  documents,
  selectedDocIdOverride,
  onAddDocument,
  onRemoveDocument,
}) => {
  const { notify } = useToast();
  const [selectedDocId, setSelectedDocId] = useState<string>(documents[0]?.id || '');
  const [isDragging, setIsDragging] = useState(false);
  const [uploadingFiles, setUploadingFiles] = useState<string[]>([]);
  const isUploading = uploadingFiles.length > 0;
  const [uploadError, setUploadError] = useState<string | null>(null);

  const [showManualForm, setShowManualForm] = useState(false);
  const [manualName, setManualName] = useState('');
  const [manualText, setManualText] = useState('');

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (selectedDocIdOverride && documents.some((d) => d.id === selectedDocIdOverride)) {
      setSelectedDocId(selectedDocIdOverride);
    } else if (!documents.some((d) => d.id === selectedDocId)) {
      setSelectedDocId(documents[0]?.id || '');
    }
  }, [selectedDocIdOverride, documents, selectedDocId]);

  const activeDoc = documents.find((d) => d.id === selectedDocId) || null;

  const processFiles = async (files: FileList | File[]) => {
    const list = Array.from(files);
    if (list.length === 0) return;
    setUploadError(null);

    for (const file of list) {
      if (!detectFileDocumentType(file.name)) {
        setUploadError(
          `Format non supporté pour « ${file.name} ». Formats acceptés : PDF, DOCX, TXT, PNG, JPG, WEBP.`
        );
        return;
      }
    }

    setUploadingFiles(list.map((f) => f.name));
    try {
      let successCount = 0;
      let flaggedCount = 0;
      await Promise.all(
        list.map(async (file) => {
          try {
            const docType = detectFileDocumentType(file.name) || 'txt';
            const extracted = await extractDocumentText(file);
            if (extracted.injectionWarnings?.length) {
              flaggedCount += 1;
            }
            const doc: CaseDocument = {
              id: `doc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              name: file.name,
              type: docType,
              sizeBytes: file.size,
              addedAt: new Date().toISOString(),
              extractedText: extracted.text,
              extractionNote: extracted.extractionNote,
              injectionWarnings: extracted.injectionWarnings,
            };
            successCount += 1;
            onAddDocument(doc);
            setSelectedDocId(doc.id);
          } finally {
            setUploadingFiles((prev) => prev.filter((name) => name !== file.name));
          }
        })
      );
      if (successCount > 0) {
        notify(
          flaggedCount > 0
            ? `${successCount} pièce(s) importée(s) · alerte anti-injection sur ${flaggedCount} fichier(s).`
            : `${successCount} pièce(s) importée(s) et extraite(s).`,
          flaggedCount > 0 ? 'info' : 'success'
        );
      }
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "Erreur lors de l'import.");
    } finally {
      setUploadingFiles([]);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualName.trim() || !manualText.trim()) return;
    const doc: CaseDocument = {
      id: `doc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: manualName.trim().endsWith('.txt') ? manualName.trim() : `${manualName.trim()}.txt`,
      type: 'manuel',
      sizeBytes: new Blob([manualText]).size,
      addedAt: new Date().toISOString(),
      extractedText: manualText.trim(),
      extractionNote: 'Note ou extrait saisi manuellement.',
    };
    onAddDocument(doc);
    setSelectedDocId(doc.id);
    setManualName('');
    setManualText('');
    setShowManualForm(false);
    notify('Pièce textuelle ajoutée au dossier.', 'success');
  };

  return (
    <div className="space-y-6">
      {/* Zone d'importation multi-formats PDF / DOCX / TXT / Images */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          if (e.dataTransfer.files?.length) {
            void processFiles(e.dataTransfer.files);
          }
        }}
        className={`rounded-2xl border-2 border-dashed p-6 text-center transition-colors ${
          isDragging
            ? 'border-blue-500 bg-blue-500/10'
            : 'border-[#36496B] bg-[#121A2B] hover:border-blue-500/50'
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".pdf,.docx,.txt,.png,.jpg,.jpeg,.webp,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,image/png,image/jpeg,image/webp"
          multiple
          onChange={(e) => {
            if (e.target.files?.length) void processFiles(e.target.files);
          }}
          className="hidden"
        />

        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl border border-[#243149] bg-[#0D1220] text-blue-400">
          {isUploading ? (
            <Loader2 className="h-5 w-5 animate-spin" />
          ) : (
            <UploadCloud className="h-5 w-5" />
          )}
        </div>

        <p className="mt-3 text-sm font-semibold text-[#F8FAFC]">
          {isUploading
            ? `Extraction parallèle en cours (${uploadingFiles.length} fichier${uploadingFiles.length > 1 ? 's' : ''})...`
            : 'Déposez vos pièces PDF, DOCX, TXT ou scans (PNG/JPG)'}
        </p>
        <p className="mt-1 text-xs text-[#94A3B8]">
          Extraction multi-formats côté serveur avec repères de page, détection anti-injection et
          sans réentraînement.
        </p>

        {uploadingFiles.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
            {uploadingFiles.map((fname) => (
              <span
                key={fname}
                className="inline-flex items-center gap-1.5 rounded-lg border border-blue-500/35 bg-[#0D1220] px-2.5 py-1 font-mono text-[11px] text-blue-300"
              >
                <Loader2 className="h-3 w-3 animate-spin" />
                <span>{fname}</span>
              </span>
            ))}
          </div>
        )}

        <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
          <button
            type="button"
            disabled={isUploading}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-medium text-white shadow-[0_0_18px_rgba(37,99,235,0.28)] hover:bg-blue-500 disabled:opacity-50"
          >
            <FilePlus2 className="h-3.5 w-3.5" />
            <span>Sélectionner des fichiers</span>
          </button>

          <button
            type="button"
            onClick={() => setShowManualForm((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#243149] bg-[#0D1220] px-4 py-2 text-xs font-medium text-[#CBD5E1] hover:border-[#36496B] hover:text-white"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Saisir un texte manuellement</span>
          </button>
        </div>

        {uploadError && (
          <div className="mt-4 rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-200">
            {uploadError}
          </div>
        )}
      </div>

      {/* Formulaire texte manuel */}
      {showManualForm && (
        <form
          onSubmit={handleManualSubmit}
          className="space-y-3 rounded-2xl border border-[#243149] bg-[#121A2B] p-5"
        >
          <h3 className="text-sm font-semibold text-[#F8FAFC]">Ajouter une pièce ou note texte</h3>
          <div>
            <label htmlFor="manual-doc-name" className="block text-xs font-medium text-[#CBD5E1]">
              Nom de la pièce
            </label>
            <input
              id="manual-doc-name"
              type="text"
              value={manualName}
              onChange={(e) => setManualName(e.target.value)}
              placeholder="Ex. Courriel_Client_2025-01-12.txt"
              className="mt-1 w-full rounded-xl border border-[#243149] bg-[#0D1220] px-3 py-2 text-xs text-[#F1F5F9] placeholder:text-[#64748B] focus:border-blue-500/60 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="manual-doc-text" className="block text-xs font-medium text-[#CBD5E1]">
              Contenu textuel
            </label>
            <textarea
              id="manual-doc-text"
              rows={5}
              value={manualText}
              onChange={(e) => setManualText(e.target.value)}
              placeholder="Collez ici le contenu intégral de l'acte, du courriel ou du procès-verbal..."
              className="mt-1 w-full rounded-xl border border-[#243149] bg-[#0D1220] px-3 py-2 text-xs text-[#F1F5F9] placeholder:text-[#64748B] focus:border-blue-500/60 focus:outline-none"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowManualForm(false)}
              className="rounded-xl border border-[#243149] bg-[#0D1220] px-3.5 py-1.5 text-xs font-medium text-[#CBD5E1]"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={!manualName.trim() || !manualText.trim()}
              className="rounded-xl bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-45"
            >
              Enregistrer la pièce
            </button>
          </div>
        </form>
      )}

      {/* Liste + Lecteur */}
      {documents.length === 0 ? (
        <div className="rounded-2xl border border-[#243149] bg-[#121A2B] px-6 py-10 text-center text-xs text-[#94A3B8]">
          Aucune pièce importée dans ce dossier pour le moment.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-2 lg:col-span-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
              Pièces ({documents.length})
            </p>
            <div className="space-y-2">
              {documents.map((doc) => {
                const isSelected = doc.id === activeDoc?.id;
                const hasInjectionFlag = Boolean(doc.injectionWarnings?.length);
                return (
                  <div
                    key={doc.id}
                    className={`flex items-center justify-between gap-2 rounded-xl border p-3 transition-colors ${
                      isSelected
                        ? 'border-blue-500/50 bg-[#172238]'
                        : 'border-[#243149] bg-[#121A2B] hover:border-[#36496B]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedDocId(doc.id)}
                      className="flex flex-1 items-start gap-2.5 min-w-0 text-left"
                    >
                      <FileText
                        className={`mt-0.5 h-4 w-4 shrink-0 ${
                          hasInjectionFlag ? 'text-amber-400' : 'text-blue-400'
                        }`}
                      />
                      <div className="min-w-0">
                        <p className="truncate font-mono text-xs font-semibold text-[#F8FAFC]">
                          {doc.name}
                        </p>
                        <p className="mt-0.5 text-[11px] text-[#94A3B8] tabular-nums">
                          {doc.type.toUpperCase()} · {formatBytes(doc.sizeBytes)}
                          {doc.category ? ` · ${doc.category}` : ''}
                          {hasInjectionFlag ? ' · Alerte sécurité' : ''}
                        </p>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => onRemoveDocument(doc.id)}
                      className="rounded-lg p-1.5 text-[#64748B] hover:bg-rose-500/15 hover:text-rose-400 shrink-0"
                      title="Supprimer cette pièce"
                      aria-label={`Supprimer ${doc.name}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="rounded-2xl border border-[#243149] bg-[#121A2B] p-5 lg:col-span-8">
            {activeDoc ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#243149] pb-3">
                  <div className="min-w-0">
                    <h3 className="truncate font-mono text-sm font-semibold text-[#F8FAFC]">
                      {activeDoc.name}
                    </h3>
                    {activeDoc.extractionNote && (
                      <p className="mt-0.5 text-[11px] text-[#94A3B8]">
                        {activeDoc.extractionNote}
                      </p>
                    )}
                  </div>
                  <span className="font-mono text-[11px] text-[#94A3B8] tabular-nums">
                    {activeDoc.extractedText.length} caractères
                  </span>
                </div>

                {activeDoc.injectionWarnings && activeDoc.injectionWarnings.length > 0 && (
                  <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-amber-200">
                    <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                    <div>
                      <p className="font-semibold">
                        Tentative d’injection de prompt neutralisée dans cette pièce
                      </p>
                      <ul className="mt-1 list-disc pl-4 text-[11px]">
                        {activeDoc.injectionWarnings.map((w, i) => (
                          <li key={i}>{w}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                )}

                <pre className="mt-4 max-h-[460px] overflow-y-auto whitespace-pre-wrap rounded-xl border border-[#243149] bg-[#0D1220] p-4 font-mono text-xs leading-relaxed text-[#CBD5E1]">
                  {activeDoc.extractedText}
                </pre>
              </>
            ) : (
              <p className="text-xs text-[#94A3B8]">
                Sélectionnez une pièce pour consulter son texte extrait.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
