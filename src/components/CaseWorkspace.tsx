import React, { useState } from 'react';
import {
  ArrowLeft,
  CalendarClock,
  Compass,
  FilePenLine,
  FileSpreadsheet,
  FileText,
  MessageSquare,
  Pencil,
  Search,
  SearchCheck,
  Trash2,
} from 'lucide-react';
import { COMMON_JURISDICTIONS, FRENCH_LEGAL_DOMAINS } from '../data/legalDomains';
import {
  analyzeCaseStrategy,
  analyzeLegalCase,
  generateCaseReport,
} from '../services/lexiaApi';
import type {
  AnalysisReport,
  CaseAdminTask,
  CaseAnalysis,
  CaseDeadline,
  CaseDocument,
  CaseStrategyAnalysis,
  ChatMessage,
  DocumentCategory,
  DraftDocumentType,
  LegalCase,
  StrategicAngle,
} from '../types/lexia';
import { AdminTab } from './workspace/AdminTab';
import { AnalysisTab } from './workspace/AnalysisTab';
import { ChatTab } from './workspace/ChatTab';
import { DocumentsTab } from './workspace/DocumentsTab';
import { ReportTab } from './workspace/ReportTab';
import {
  SourcePassageDrawer,
  type SourceInspectionTarget,
} from './workspace/SourcePassageDrawer';
import { StrategyTab } from './workspace/StrategyTab';

export type WorkspaceTab =
  | 'documents'
  | 'analysis'
  | 'report'
  | 'strategy'
  | 'chat'
  | 'admin';

interface CaseWorkspaceProps {
  legalCase: LegalCase;
  activeTab: WorkspaceTab;
  onChangeTab: (tab: WorkspaceTab) => void;
  onBack: () => void;
  onUpdateDetails: (
    patch: Partial<
      Pick<
        LegalCase,
        'title' | 'reference' | 'domain' | 'secondaryDomains' | 'jurisdiction' | 'description'
      >
    >
  ) => void;
  onAddDocument: (doc: CaseDocument) => void;
  onRemoveDocument: (docId: string) => void;
  onUpdateDocumentCategory: (docId: string, category: DocumentCategory) => void;
  onAddDeadline: (dl: Omit<CaseDeadline, 'id' | 'done'>) => void;
  onMergeExtractedDeadlines: (
    extracted: Array<Omit<CaseDeadline, 'id' | 'done'>>,
    classifications: Array<{ docId: string; category: DocumentCategory }>
  ) => void;
  onToggleDeadline: (dlId: string) => void;
  onRemoveDeadline: (dlId: string) => void;
  onAddAdminTask: (task: Omit<CaseAdminTask, 'id' | 'done' | 'createdAt'>) => void;
  onToggleAdminTask: (taskId: string) => void;
  onRemoveAdminTask: (taskId: string) => void;
  onSaveAnalysis: (analysis: CaseAnalysis) => void;
  onSaveReport: (report: AnalysisReport) => void;
  onSaveStrategy: (strategy: CaseStrategyAnalysis) => void;
  onAppendChatMessages: (msgs: ChatMessage[]) => void;
  onClearChatHistory: () => void;
  onRequestDelete: () => void;
  onOpenResearchForCase: () => void;
  onOpenDraftingForCase: (docType?: DraftDocumentType) => void;
}

export const CaseWorkspace: React.FC<CaseWorkspaceProps> = ({
  legalCase,
  activeTab,
  onChangeTab,
  onBack,
  onUpdateDetails,
  onAddDocument,
  onRemoveDocument,
  onUpdateDocumentCategory,
  onAddDeadline,
  onMergeExtractedDeadlines,
  onToggleDeadline,
  onRemoveDeadline,
  onAddAdminTask,
  onToggleAdminTask,
  onRemoveAdminTask,
  onSaveAnalysis,
  onSaveReport,
  onSaveStrategy,
  onAppendChatMessages,
  onClearChatHistory,
  onRequestDelete,
  onOpenResearchForCase,
  onOpenDraftingForCase,
}) => {
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisProgress, setAnalysisProgress] = useState<{ label: string; elapsedMs?: number } | null>(null);
  const [analysisError, setAnalysisError] = useState<string | null>(null);

  const [isGeneratingReport, setIsGeneratingReport] = useState(false);
  const [reportProgress, setReportProgress] = useState<{ label: string; elapsedMs?: number } | null>(null);
  const [reportError, setReportError] = useState<string | null>(null);

  const [isRunningStrategy, setIsRunningStrategy] = useState(false);
  const [strategyProgress, setStrategyProgress] = useState<{ label: string; elapsedMs?: number } | null>(null);
  const [strategyError, setStrategyError] = useState<string | null>(null);

  const [sourceInspection, setSourceInspection] = useState<SourceInspectionTarget | null>(null);
  const [highlightedDocId, setHighlightedDocId] = useState<string | null>(null);

  const [isEditing, setIsEditing] = useState(false);
  const [editTitle, setEditTitle] = useState(legalCase.title);
  const [editDomain, setEditDomain] = useState(legalCase.domain);
  const [editJurisdiction, setEditJurisdiction] = useState(legalCase.jurisdiction);
  const [editDesc, setEditDesc] = useState(legalCase.description);

  const hasContext =
    legalCase.documents.length > 0 || legalCase.description.trim().length > 0;

  const handleRunAnalysis = async () => {
    setAnalysisError(null);
    setIsAnalyzing(true);
    setAnalysisProgress({ label: 'Initialisation de l’analyse RAG...' });
    try {
      const result = await analyzeLegalCase(legalCase, {
        onProgress: (evt) => setAnalysisProgress({ label: evt.label, elapsedMs: evt.elapsedMs }),
      });
      onSaveAnalysis(result);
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
    setReportError(null);
    setIsGeneratingReport(true);
    setReportProgress({ label: 'Préparation des passages justificatifs...' });
    try {
      const report = await generateCaseReport(legalCase, {
        onProgress: (evt) => setReportProgress({ label: evt.label, elapsedMs: evt.elapsedMs }),
      });
      onSaveReport(report);
    } catch (err) {
      setReportError(
        err instanceof Error ? err.message : 'Erreur lors de la génération du rapport.'
      );
    } finally {
      setIsGeneratingReport(false);
      setReportProgress(null);
    }
  };

  const handleRunStrategy = async (angle: StrategicAngle) => {
    setStrategyError(null);
    setIsRunningStrategy(true);
    setStrategyProgress({ label: 'Initialisation de l’analyse stratégique...' });
    try {
      const result = await analyzeCaseStrategy(legalCase, angle, {
        onProgress: (evt) => setStrategyProgress({ label: evt.label, elapsedMs: evt.elapsedMs }),
      });
      onSaveStrategy(result);
    } catch (err) {
      setStrategyError(
        err instanceof Error ? err.message : "Erreur lors de l'analyse stratégique."
      );
    } finally {
      setIsRunningStrategy(false);
      setStrategyProgress(null);
    }
  };

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTitle.trim()) return;
    onUpdateDetails({
      title: editTitle.trim(),
      domain: editDomain,
      jurisdiction: editJurisdiction.trim() || legalCase.jurisdiction,
      description: editDesc.trim(),
    });
    setIsEditing(false);
  };

  const TABS: Array<{
    id: WorkspaceTab;
    label: string;
    Icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'documents', label: `Pièces (${legalCase.documents.length})`, Icon: FileText },
    { id: 'analysis', label: 'Analyse sourcée', Icon: SearchCheck },
    { id: 'report', label: 'Rapport I–XI', Icon: FileSpreadsheet },
    { id: 'strategy', label: 'Stratégie', Icon: Compass },
    { id: 'chat', label: 'Assistant dossier', Icon: MessageSquare },
    {
      id: 'admin',
      label: `Délais & Tâches (${legalCase.deadlines.length + (legalCase.adminTasks?.length || 0)})`,
      Icon: CalendarClock,
    },
  ];

  return (
    <div className="space-y-6">
      {/* En-tête du dossier */}
      <div className="no-print rounded-2xl border border-[#243149] bg-[#121A2B] p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#94A3B8] hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Retour à Mes dossiers</span>
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onOpenResearchForCase}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#243149] bg-[#0D1220] px-3 py-1.5 text-xs font-medium text-[#CBD5E1] hover:border-blue-500/50 hover:text-white"
            >
              <Search className="h-3.5 w-3.5 text-blue-400" />
              <span>Recherche juridique</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenDraftingForCase('consultation_note')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#243149] bg-[#0D1220] px-3 py-1.5 text-xs font-medium text-[#CBD5E1] hover:border-blue-500/50 hover:text-white"
            >
              <FilePenLine className="h-3.5 w-3.5 text-violet-400" />
              <span>Rédiger un acte</span>
            </button>
            <button
              type="button"
              onClick={() => setIsEditing((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#243149] bg-[#0D1220] px-3 py-1.5 text-xs font-medium text-[#CBD5E1] hover:border-[#36496B] hover:text-white"
            >
              <Pencil className="h-3.5 w-3.5" />
              <span>Modifier</span>
            </button>
            <button
              type="button"
              onClick={onRequestDelete}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#243149] bg-[#0D1220] px-3 py-1.5 text-xs font-medium text-rose-400 hover:border-rose-500/40 hover:bg-rose-500/10"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Supprimer</span>
            </button>
          </div>
        </div>

        {isEditing ? (
          <form onSubmit={handleSaveEdit} className="space-y-3 border-t border-[#243149] pt-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <input
                type="text"
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                className="rounded-xl border border-[#243149] bg-[#0D1220] px-3 py-2 text-xs text-[#F1F5F9] focus:border-blue-500/60 focus:outline-none"
              />
              <select
                value={editDomain}
                onChange={(e) => setEditDomain(e.target.value)}
                className="rounded-xl border border-[#243149] bg-[#0D1220] px-3 py-2 text-xs text-[#F1F5F9] focus:border-blue-500/60 focus:outline-none"
              >
                {FRENCH_LEGAL_DOMAINS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
              <input
                type="text"
                list="ws-jurisdictions"
                value={editJurisdiction}
                onChange={(e) => setEditJurisdiction(e.target.value)}
                className="rounded-xl border border-[#243149] bg-[#0D1220] px-3 py-2 text-xs text-[#F1F5F9] focus:border-blue-500/60 focus:outline-none"
              />
              <datalist id="ws-jurisdictions">
                {COMMON_JURISDICTIONS.map((j) => (
                  <option key={j} value={j} />
                ))}
              </datalist>
            </div>
            <textarea
              rows={3}
              value={editDesc}
              onChange={(e) => setEditDesc(e.target.value)}
              className="w-full rounded-xl border border-[#243149] bg-[#0D1220] px-3 py-2 text-xs text-[#F1F5F9] focus:border-blue-500/60 focus:outline-none"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsEditing(false)}
                className="rounded-xl border border-[#243149] bg-[#0D1220] px-3.5 py-1.5 text-xs text-[#CBD5E1]"
              >
                Annuler
              </button>
              <button
                type="submit"
                className="rounded-xl bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-500"
              >
                Enregistrer
              </button>
            </div>
          </form>
        ) : (
          <div>
            <p className="font-mono text-xs text-blue-400">
              {legalCase.reference} · {legalCase.domain}
              {legalCase.secondaryDomains && legalCase.secondaryDomains.length > 0
                ? ` · ${legalCase.secondaryDomains.join(', ')}`
                : ''}{' '}
              · {legalCase.jurisdiction}
            </p>
            <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight text-[#F8FAFC]">
              {legalCase.title}
            </h1>
            {legalCase.description && (
              <p className="mt-2 text-sm leading-relaxed text-[#94A3B8]">
                {legalCase.description}
              </p>
            )}
          </div>
        )}

        {/* Onglets de l'espace de travail */}
        <div className="flex flex-wrap items-center gap-1.5 border-t border-[#243149] pt-4">
          {TABS.map(({ id, label, Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onChangeTab(id)}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-blue-600 text-white shadow-[0_0_16px_rgba(37,99,235,0.25)]'
                    : 'text-[#94A3B8] hover:bg-[#172136] hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Contenu onglet actif */}
      {activeTab === 'documents' && (
        <DocumentsTab
          documents={legalCase.documents}
          selectedDocIdOverride={highlightedDocId}
          onAddDocument={onAddDocument}
          onRemoveDocument={onRemoveDocument}
        />
      )}

      {activeTab === 'analysis' && (
        <AnalysisTab
          analysis={legalCase.analysis}
          hasDocumentsOrDescription={hasContext}
          isAnalyzing={isAnalyzing}
          progressStatus={analysisProgress}
          error={analysisError}
          onRunAnalysis={() => void handleRunAnalysis()}
          onInspectSource={setSourceInspection}
        />
      )}

      {activeTab === 'report' && (
        <ReportTab
          legalCase={legalCase}
          isGenerating={isGeneratingReport}
          progressStatus={reportProgress}
          error={reportError}
          onGenerateReport={() => void handleGenerateReport()}
          onInspectSource={setSourceInspection}
        />
      )}

      {activeTab === 'strategy' && (
        <StrategyTab
          strategy={legalCase.strategy}
          hasDocumentsOrDescription={hasContext}
          isRunning={isRunningStrategy}
          progressStatus={strategyProgress}
          error={strategyError}
          onRunStrategy={(angle) => void handleRunStrategy(angle)}
          onInspectSource={setSourceInspection}
        />
      )}

      {activeTab === 'chat' && (
        <ChatTab
          legalCase={legalCase}
          onAppendMessages={onAppendChatMessages}
          onClearHistory={onClearChatHistory}
        />
      )}

      {activeTab === 'admin' && (
        <AdminTab
          legalCase={legalCase}
          onAddDeadline={onAddDeadline}
          onMergeExtractedDeadlines={onMergeExtractedDeadlines}
          onToggleDeadline={onToggleDeadline}
          onRemoveDeadline={onRemoveDeadline}
          onAddAdminTask={onAddAdminTask}
          onToggleAdminTask={onToggleAdminTask}
          onRemoveAdminTask={onRemoveAdminTask}
          onUpdateDocumentCategory={onUpdateDocumentCategory}
        />
      )}

      <SourcePassageDrawer
        target={sourceInspection}
        documents={legalCase.documents}
        caseDescription={legalCase.description}
        onClose={() => setSourceInspection(null)}
        onSelectDocInWorkspace={(docId) => {
          setHighlightedDocId(docId);
          onChangeTab('documents');
        }}
      />
    </div>
  );
};
