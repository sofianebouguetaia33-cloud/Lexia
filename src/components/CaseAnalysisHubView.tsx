import React, { useEffect, useState } from 'react';
import {
  FileSpreadsheet,
  FileText,
  FolderOpen,
  FolderPlus,
  SearchCheck,
} from 'lucide-react';
import { analyzeLegalCase, generateCaseReport } from '../services/lexiaApi';
import type { AnalysisReport, CaseAnalysis, CaseDocument, LegalCase } from '../types/lexia';
import { AnalysisTab } from './workspace/AnalysisTab';
import { DocumentsTab } from './workspace/DocumentsTab';
import { ReportTab } from './workspace/ReportTab';
import {
  SourcePassageDrawer,
  type SourceInspectionTarget,
} from './workspace/SourcePassageDrawer';

interface CaseAnalysisHubViewProps {
  cases: LegalCase[];
  initialCaseId: string;
  onSelectCaseId: (caseId: string) => void;
  onNewCase: () => void;
  onOpenFullWorkspace: (caseId: string) => void;
  onAddDocument: (caseId: string, doc: CaseDocument) => void;
  onRemoveDocument: (caseId: string, docId: string) => void;
  onSaveAnalysis: (caseId: string, analysis: CaseAnalysis) => void;
  onSaveReport: (caseId: string, report: AnalysisReport) => void;
}

type HubSubTab = 'analysis' | 'report' | 'documents';

export const CaseAnalysisHubView: React.FC<CaseAnalysisHubViewProps> = ({
  cases,
  initialCaseId,
  onSelectCaseId,
  onNewCase,
  onOpenFullWorkspace,
  onAddDocument,
  onRemoveDocument,
  onSaveAnalysis,
  onSaveReport,
}) => {
  const [selectedId, setSelectedId] = useState<string>(initialCaseId || cases[0]?.id || '');
  const [subTab, setSubTab] = useState<HubSubTab>('analysis');
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisProgress, setAnalysisProgress] = useState<{ label: string; elapsedMs?: number } | null>(null);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [isGeneratingReport, setIsGeneratingReport] = useState(false);
  const [reportProgress, setReportProgress] = useState<{ label: string; elapsedMs?: number } | null>(null);
  const [reportError, setReportError] = useState<string | null>(null);
  const [sourceInspection, setSourceInspection] = useState<SourceInspectionTarget | null>(null);
  const [highlightedDocId, setHighlightedDocId] = useState<string | null>(null);

  useEffect(() => {
    if (initialCaseId && cases.some((c) => c.id === initialCaseId)) {
      setSelectedId(initialCaseId);
    } else if (!cases.some((c) => c.id === selectedId) && cases[0]) {
      setSelectedId(cases[0].id);
    }
  }, [initialCaseId, cases, selectedId]);

  const activeCase = cases.find((c) => c.id === selectedId) || null;
  const hasContext = Boolean(
    activeCase && (activeCase.documents.length > 0 || activeCase.description.trim().length > 0)
  );

  const handleRunAnalysis = async () => {
    if (!activeCase) return;
    setAnalysisError(null);
    setIsAnalyzing(true);
    setAnalysisProgress({ label: 'Initialisation de l’analyse RAG...' });
    setSubTab('analysis');
    try {
      const result = await analyzeLegalCase(activeCase, {
        onProgress: (evt) => setAnalysisProgress({ label: evt.label, elapsedMs: evt.elapsedMs }),
      });
      onSaveAnalysis(activeCase.id, result);
    } catch (err) {
      setAnalysisError(
        err instanceof Error ? err.message : "Erreur lors de l'analyse documentaire."
      );
    } finally {
      setIsAnalyzing(false);
      setAnalysisProgress(null);
    }
  };

  const handleGenerateReport = async () => {
    if (!activeCase) return;
    setReportError(null);
    setIsGeneratingReport(true);
    setReportProgress({ label: 'Préparation des passages justificatifs...' });
    setSubTab('report');
    try {
      const report = await generateCaseReport(activeCase, {
        onProgress: (evt) => setReportProgress({ label: evt.label, elapsedMs: evt.elapsedMs }),
      });
      onSaveReport(activeCase.id, report);
    } catch (err) {
      setReportError(
        err instanceof Error ? err.message : 'Erreur lors de la génération du rapport.'
      );
    } finally {
      setIsGeneratingReport(false);
      setReportProgress(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 border-b border-[#243149] pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium text-blue-400">
            Extraction, chronologie, contradictions & contrôle critique
          </p>
          <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight text-[#F8FAFC]">
            Analyse de dossiers
          </h1>
          <p className="mt-1 text-sm text-[#94A3B8]">
            Sélectionnez un dossier pour analyser ses pièces PDF, DOCX, TXT et scans, vérifier
            chaque passage source et produire un rapport critique en 11 sections.
          </p>
        </div>

        <button
          type="button"
          onClick={onNewCase}
          className="inline-flex items-center gap-2 rounded-xl border border-[#243149] bg-[#121A2B] px-3.5 py-2 text-xs font-medium text-[#E2E8F0] transition-colors hover:border-[#36496B] hover:bg-[#172136] hover:text-white whitespace-nowrap shrink-0"
        >
          <FolderPlus className="h-4 w-4 text-blue-400" />
          <span>Nouveau dossier</span>
        </button>
      </div>

      {cases.length === 0 ? (
        <div className="rounded-2xl border border-[#243149] bg-[#121A2B] px-6 py-12 text-center">
          <p className="text-sm font-semibold text-[#F8FAFC]">Aucun dossier disponible</p>
          <p className="mt-1 text-xs text-[#94A3B8]">
            Créez un dossier juridique pour importer vos pièces et lancer une analyse documentaire.
          </p>
          <button
            type="button"
            onClick={onNewCase}
            className="mt-4 inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-xs font-medium text-white shadow-[0_0_20px_rgba(37,99,235,0.28)] hover:bg-blue-500"
          >
            <FolderPlus className="h-4 w-4" />
            <span>Créer un dossier</span>
          </button>
        </div>
      ) : (
        <>
          {/* Sélecteur de dossier & onglets d'analyse */}
          <div className="space-y-4 rounded-2xl border border-[#243149] bg-[#121A2B] p-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-1 flex-col gap-1.5 sm:max-w-lg">
                <label htmlFor="hub-case-select" className="text-xs font-medium text-[#94A3B8]">
                  Dossier sélectionné
                </label>
                <select
                  id="hub-case-select"
                  value={selectedId}
                  onChange={(e) => {
                    setSelectedId(e.target.value);
                    onSelectCaseId(e.target.value);
                    setAnalysisError(null);
                    setReportError(null);
                  }}
                  className="w-full rounded-xl border border-[#243149] bg-[#0D1220] px-3 py-2 text-xs font-medium text-[#F1F5F9] focus:border-blue-500/60 focus:outline-none"
                >
                  {cases.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.reference} — {c.title} ({c.domain})
                    </option>
                  ))}
                </select>
              </div>

              {activeCase && (
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onOpenFullWorkspace(activeCase.id)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#243149] bg-[#0D1220] px-3 py-2 text-xs font-medium text-[#CBD5E1] transition-colors hover:border-[#36496B] hover:text-white whitespace-nowrap"
                  >
                    <FolderOpen className="h-3.5 w-3.5 text-blue-400" />
                    <span>Espace complet du dossier</span>
                  </button>
                </div>
              )}
            </div>

            {activeCase && (
              <div className="flex flex-wrap items-center gap-1.5 border-t border-[#243149] pt-3">
                <button
                  type="button"
                  onClick={() => setSubTab('analysis')}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    subTab === 'analysis'
                      ? 'bg-blue-600 text-white shadow-[0_0_16px_rgba(37,99,235,0.25)]'
                      : 'text-[#94A3B8] hover:bg-[#172136] hover:text-white'
                  }`}
                >
                  <SearchCheck className="h-3.5 w-3.5" />
                  <span>Analyse documentaire</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSubTab('report')}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    subTab === 'report'
                      ? 'bg-blue-600 text-white shadow-[0_0_16px_rgba(37,99,235,0.25)]'
                      : 'text-[#94A3B8] hover:bg-[#172136] hover:text-white'
                  }`}
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                  <span>Rapport complet (I à XI)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSubTab('documents')}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    subTab === 'documents'
                      ? 'bg-blue-600 text-white shadow-[0_0_16px_rgba(37,99,235,0.25)]'
                      : 'text-[#94A3B8] hover:bg-[#172136] hover:text-white'
                  }`}
                >
                  <FileText className="h-3.5 w-3.5" />
                  <span>Pièces du dossier ({activeCase.documents.length})</span>
                </button>
              </div>
            )}
          </div>

          {activeCase && subTab === 'analysis' && (
            <AnalysisTab
              analysis={activeCase.analysis}
              hasDocumentsOrDescription={hasContext}
              isAnalyzing={isAnalyzing}
              progressStatus={analysisProgress}
              error={analysisError}
              onRunAnalysis={() => void handleRunAnalysis()}
              onInspectSource={setSourceInspection}
            />
          )}

          {activeCase && subTab === 'report' && (
            <ReportTab
              legalCase={activeCase}
              isGenerating={isGeneratingReport}
              progressStatus={reportProgress}
              error={reportError}
              onGenerateReport={() => void handleGenerateReport()}
              onInspectSource={setSourceInspection}
            />
          )}

          {activeCase && subTab === 'documents' && (
            <DocumentsTab
              documents={activeCase.documents}
              selectedDocIdOverride={highlightedDocId}
              onAddDocument={(doc) => onAddDocument(activeCase.id, doc)}
              onRemoveDocument={(docId) => onRemoveDocument(activeCase.id, docId)}
            />
          )}

          {activeCase && (
            <SourcePassageDrawer
              target={sourceInspection}
              documents={activeCase.documents}
              caseDescription={activeCase.description}
              onClose={() => setSourceInspection(null)}
              onSelectDocInWorkspace={(docId) => {
                setHighlightedDocId(docId);
                setSubTab('documents');
              }}
            />
          )}
        </>
      )}
    </div>
  );
};
