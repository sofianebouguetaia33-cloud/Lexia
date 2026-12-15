import React, { useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { Menu, MessageSquarePlus } from 'lucide-react';
import { AssistantView } from './components/AssistantView';
import { CaseAnalysisHubView } from './components/CaseAnalysisHubView';
import { CasesListView } from './components/CasesListView';
import { CaseWorkspace, type WorkspaceTab } from './components/CaseWorkspace';
import { ConfirmDeleteModal } from './components/ConfirmDeleteModal';
import { DashboardView } from './components/DashboardView';
import { LegalDraftingView } from './components/LegalDraftingView';
import { LegalResearchView } from './components/LegalResearchView';
import { NewCaseModal } from './components/NewCaseModal';
import { PilotEvaluationView } from './components/PilotEvaluationView';
import { SettingsAndAccountView } from './components/SettingsAndAccountView';
import { Sidebar, type NavSection } from './components/Sidebar';
import { LexiaEmblem } from './components/ui/LexiaEmblem';
import { useToast } from './components/ui/ToastProvider';
import { useLexiaStore } from './store/useLexiaStore';
import type { DraftDocumentType, LegalCase } from './types/lexia';

type AppRoute = NavSection | 'workspace';

export default function App() {
  const {
    cabinets,
    activeCabinet,
    authSession,
    professionalPermissions,
    switchCabinet,
    createCabinet,
    purgeActiveCabinetCases,
    userProfile,
    updateUserProfile,
    saveProfessionalIdentity,
    deleteCabinetLogo,
    refreshProfessionalIdentity,
    conversations,
    activeConversationId,
    setActiveConversationId,
    createConversation,
    renameConversation,
    deleteConversation,
    updateConversationContext,
    appendConversationMessages,
    cases,
    activities,
    logActivity,
    createCase,
    updateCaseDetails,
    deleteCase,
    restoreDemoCases,
    addDocument,
    updateDocumentCategory,
    removeDocument,
    addDeadline,
    mergeExtractedDeadlines,
    toggleDeadlineStatus,
    removeDeadline,
    addAdminTask,
    toggleAdminTask,
    removeAdminTask,
    setAnalysis,
    setReport,
    setStrategy,
    appendChatMessages,
    clearChatHistory,
  } = useLexiaStore();
  const { notify } = useToast();

  const [route, setRoute] = useState<AppRoute>('dashboard');
  const [activeCaseId, setActiveCaseId] = useState<string>(cases[0]?.id || '');
  const [workspaceTab, setWorkspaceTab] = useState<WorkspaceTab>('documents');
  const [draftInitialDocType, setDraftInitialDocType] =
    useState<DraftDocumentType>('consultation_note');
  const [isNewCaseOpen, setIsNewCaseOpen] = useState(false);
  const [casePendingDelete, setCasePendingDelete] = useState<LegalCase | null>(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const activeCase = cases.find((c) => c.id === activeCaseId) || null;
  const activeConversation =
    conversations.find((c) => c.id === activeConversationId) || null;

  const sidebarSection: NavSection = route === 'workspace' ? 'cases' : route;

  const handleNewConversation = () => {
    setActiveConversationId('');
    setRoute('assistant');
  };

  const handleSelectConversation = (convId: string) => {
    setActiveConversationId(convId);
    setRoute('assistant');
  };

  const openCaseWorkspace = (caseId: string, initialTab: WorkspaceTab = 'documents') => {
    setActiveCaseId(caseId);
    setWorkspaceTab(initialTab);
    setRoute('workspace');
    setMobileMenuOpen(false);
  };

  const openCaseAnalysis = (caseId: string) => {
    setActiveCaseId(caseId);
    setRoute('analysis');
    setMobileMenuOpen(false);
  };

  const openResearch = (caseId?: string) => {
    if (caseId !== undefined) setActiveCaseId(caseId);
    setRoute('research');
    setMobileMenuOpen(false);
  };

  const openDrafting = (caseId?: string, docType: DraftDocumentType = 'consultation_note') => {
    if (caseId !== undefined) setActiveCaseId(caseId);
    setDraftInitialDocType(docType);
    setRoute('drafting');
    setMobileMenuOpen(false);
  };

  const handleConfirmDelete = (caseId: string) => {
    deleteCase(caseId);
    setCasePendingDelete(null);
    if (activeCaseId === caseId) {
      setRoute('cases');
    }
  };

  const getMobileTitle = (): string => {
    switch (route) {
      case 'dashboard':
        return 'Tableau de bord';
      case 'assistant':
        return activeConversation?.title || 'Assistant juridique';
      case 'research':
        return 'Recherche juridique';
      case 'analysis':
        return 'Analyse de dossiers';
      case 'drafting':
        return 'Rédaction juridique';
      case 'cases':
        return 'Mes dossiers';
      case 'workspace':
        return activeCase ? activeCase.reference : 'Dossier';
      case 'pilot':
        return 'Pilote & Évaluation';
      case 'settings':
        return 'Paramètres';
      case 'account':
        return 'Sécurité & RGPD';
      default:
        return 'LEXIA';
    }
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-[#080B14] text-[#F1F5F9]">
          <Sidebar
            currentSection={sidebarSection}
            onSelectSection={(sec) => setRoute(sec)}
            onNewConversation={handleNewConversation}
            conversations={conversations}
            activeConversationId={activeConversationId}
            onSelectConversation={handleSelectConversation}
            onRenameConversation={renameConversation}
            onDeleteConversation={deleteConversation}
            userProfile={userProfile}
            activeCabinet={activeCabinet}
            collapsed={sidebarCollapsed}
            onToggleCollapse={() => setSidebarCollapsed((v) => !v)}
            mobileOpen={mobileMenuOpen}
            onCloseMobile={() => setMobileMenuOpen(false)}
          />

          <div
            className={`flex min-h-screen flex-col transition-[padding] duration-200 ${
              sidebarCollapsed ? 'lg:pl-[72px]' : 'lg:pl-[268px]'
            }`}
          >
            {/* Barre mobile uniquement */}
            <header className="no-print sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-[#243149] bg-[#0D1220]/95 px-4 backdrop-blur-md lg:hidden">
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(true)}
                  className="rounded-xl p-2 text-[#94A3B8] hover:bg-[#172136] hover:text-white"
                  aria-label="Ouvrir le menu"
                >
                  <Menu className="h-5 w-5" />
                </button>
                <div className="flex items-center gap-2 min-w-0">
                  <LexiaEmblem size="sm" />
                  <span className="font-display text-sm font-bold text-[#F8FAFC] shrink-0">
                    LEXIA
                  </span>
                  <span className="text-[#36496B] shrink-0" aria-hidden="true">
                    /
                  </span>
                  <span className="truncate text-xs font-medium text-[#94A3B8]">
                    {getMobileTitle()}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={handleNewConversation}
                className="rounded-xl p-2 text-blue-400 hover:bg-[#172136] hover:text-blue-300"
                title="Nouvelle conversation"
                aria-label="Nouvelle conversation"
              >
                <MessageSquarePlus className="h-5 w-5" />
              </button>
            </header>

            {/* Zone principale */}
            {route === 'assistant' ? (
              <main className="flex flex-1 flex-col">
                <AssistantView
                  cases={cases}
                  activeConversation={activeConversation}
                  onCreateConversation={createConversation}
                  onUpdateConversationContext={updateConversationContext}
                  onAppendConversationMessages={appendConversationMessages}
                  onNewConversation={handleNewConversation}
                  onOpenCaseWorkspace={(id) => openCaseWorkspace(id)}
                  onNavigateSection={(sec) => setRoute(sec)}
                />
              </main>
            ) : (
              <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-8 sm:py-8">
                <AnimatePresence mode="wait">
                  <motion.div
                    key={route === 'workspace' ? `workspace-${activeCase?.id || 'none'}` : route}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                  >
                    {route === 'dashboard' && (
                      <DashboardView
                        cases={cases}
                        activities={activities}
                        activeCabinet={activeCabinet}
                        userProfile={userProfile}
                        onNewCase={() => setIsNewCaseOpen(true)}
                        onOpenAssistant={() => setRoute('assistant')}
                        onOpenCase={(id, tab) => openCaseWorkspace(id, tab)}
                        onNavigateCases={() => setRoute('cases')}
                      />
                    )}

                    {route === 'research' && (
                      <LegalResearchView
                        cases={cases}
                        initialCaseId={activeCase?.id || ''}
                        onResearchCompleted={(caseId, q) => {
                          const target = cases.find((c) => c.id === caseId);
                          if (target) {
                            logActivity({
                              caseId,
                              caseTitle: target.title,
                              type: 'research_run',
                              label: `Recherche juridique : ${q.slice(0, 60)}`,
                            });
                          }
                        }}
                      />
                    )}

                    {route === 'analysis' && (
                      <CaseAnalysisHubView
                        cases={cases}
                        initialCaseId={activeCase?.id || ''}
                        onSelectCaseId={setActiveCaseId}
                        onNewCase={() => setIsNewCaseOpen(true)}
                        onOpenFullWorkspace={(id) => openCaseWorkspace(id)}
                        onAddDocument={addDocument}
                        onRemoveDocument={removeDocument}
                        onSaveAnalysis={setAnalysis}
                        onSaveReport={setReport}
                      />
                    )}

                    {route === 'drafting' && (
                      <LegalDraftingView
                        cases={cases}
                        initialCaseId={activeCase?.id || ''}
                        initialDocType={draftInitialDocType}
                        activeCabinet={activeCabinet}
                        userProfile={userProfile}
                        canEditCabinet={professionalPermissions.canEditCabinet}
                        onSaveProfessionalIdentity={saveProfessionalIdentity}
                        onOpenSettings={() => setRoute('settings')}
                        onSaveLetterToCase={async (caseId, file, extractedText) => {
                          await addDocument(caseId, file, {
                            extractedText,
                            category: 'correspondance',
                          });
                        }}
                        onDraftGenerated={(caseId, title) => {
                          const target = cases.find((c) => c.id === caseId);
                          if (target) {
                            logActivity({
                              caseId,
                              caseTitle: target.title,
                              type: 'draft_generated',
                              label: `Projet rédigé : ${title}`,
                            });
                          }
                        }}
                      />
                    )}

                    {route === 'cases' && (
                      <CasesListView
                        cases={cases}
                        onNewCase={() => setIsNewCaseOpen(true)}
                        onOpenCase={(id) => openCaseWorkspace(id)}
                        onOpenCaseAnalysis={openCaseAnalysis}
                        onRequestDeleteCase={setCasePendingDelete}
                        onRestoreDemoCases={restoreDemoCases}
                      />
                    )}

                    {route === 'pilot' && (
                      <PilotEvaluationView
                        cases={cases}
                        onLoadDemoCase={() => {
                          const demo = cases.find((c) => c.isDemo) || cases[0];
                          if (demo) openCaseWorkspace(demo.id, 'analysis');
                          else notify('Aucun dossier de démo disponible.', 'info');
                        }}
                        onResetDemo={() => {
                          restoreDemoCases();
                          notify('Données de démonstration réinitialisées.', 'success');
                        }}
                      />
                    )}

                    {route === 'workspace' &&
                      (activeCase ? (
                        <CaseWorkspace
                          key={activeCase.id}
                          legalCase={activeCase}
                          activeTab={workspaceTab}
                          onChangeTab={setWorkspaceTab}
                          onBack={() => setRoute('cases')}
                          onUpdateDetails={(patch) => updateCaseDetails(activeCase.id, patch)}
                          onAddDocument={(doc) => addDocument(activeCase.id, doc)}
                          onRemoveDocument={(docId) => removeDocument(activeCase.id, docId)}
                          onUpdateDocumentCategory={(docId, category) =>
                            updateDocumentCategory(activeCase.id, docId, category)
                          }
                          onAddDeadline={(dl) => addDeadline(activeCase.id, dl)}
                          onMergeExtractedDeadlines={(extracted, cats) =>
                            mergeExtractedDeadlines(activeCase.id, extracted, cats)
                          }
                          onToggleDeadline={(dlId) => toggleDeadlineStatus(activeCase.id, dlId)}
                          onRemoveDeadline={(dlId) => removeDeadline(activeCase.id, dlId)}
                          onAddAdminTask={(task) => addAdminTask(activeCase.id, task)}
                          onToggleAdminTask={(taskId) => toggleAdminTask(activeCase.id, taskId)}
                          onRemoveAdminTask={(taskId) => removeAdminTask(activeCase.id, taskId)}
                          onSaveAnalysis={(analysis) => setAnalysis(activeCase.id, analysis)}
                          onSaveReport={(report) => setReport(activeCase.id, report)}
                          onSaveStrategy={(strategy) => setStrategy(activeCase.id, strategy)}
                          onAppendChatMessages={(msgs) =>
                            appendChatMessages(activeCase.id, msgs)
                          }
                          onClearChatHistory={() => clearChatHistory(activeCase.id)}
                          onRequestDelete={() => setCasePendingDelete(activeCase)}
                          onOpenResearchForCase={() => openResearch(activeCase.id)}
                          onOpenDraftingForCase={(docType) =>
                            openDrafting(activeCase.id, docType)
                          }
                        />
                      ) : (
                        <CasesListView
                          cases={cases}
                          onNewCase={() => setIsNewCaseOpen(true)}
                          onOpenCase={(id) => openCaseWorkspace(id)}
                          onOpenCaseAnalysis={openCaseAnalysis}
                          onRequestDeleteCase={setCasePendingDelete}
                          onRestoreDemoCases={restoreDemoCases}
                        />
                      ))}

                    {(route === 'settings' || route === 'account') && (
                      <SettingsAndAccountView
                        initialTab={route === 'settings' ? 'settings' : 'account'}
                        userProfile={userProfile}
                        authSession={authSession}
                        canEditCabinet={professionalPermissions.canEditCabinet}
                        onUpdateProfile={updateUserProfile}
                        onSaveProfessionalIdentity={saveProfessionalIdentity}
                        onDeleteCabinetLogo={deleteCabinetLogo}
                        onRefreshProfessionalIdentity={refreshProfessionalIdentity}
                        cabinets={cabinets}
                        activeCabinet={activeCabinet}
                        cases={cases}
                        onSwitchCabinet={(id) => {
                          switchCabinet(id);
                          setActiveCaseId('');
                          setRoute('dashboard');
                        }}
                        onCreateCabinet={(name, barreau) => {
                          createCabinet(name, barreau);
                          setActiveCaseId('');
                          setRoute('dashboard');
                        }}
                        onPurgeActiveCabinet={purgeActiveCabinetCases}
                      />
                    )}
                  </motion.div>
                </AnimatePresence>
              </main>
            )}
          </div>

          {/* Modales */}
          <NewCaseModal
            isOpen={isNewCaseOpen}
            onClose={() => setIsNewCaseOpen(false)}
            onCreate={(input) => {
              const created = createCase(input);
              openCaseWorkspace(created.id, 'documents');
            }}
          />

          <ConfirmDeleteModal
            targetCase={casePendingDelete}
            onCancel={() => setCasePendingDelete(null)}
            onConfirm={handleConfirmDelete}
          />
        </div>
    </MotionConfig>
  );
}
