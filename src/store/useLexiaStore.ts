import { useCallback, useEffect, useState } from 'react';
import { DEMO_CASES } from '../data/demoCases';
import {
  addAdminTaskApi,
  addDeadlineApi,
  appendConversationMessagesApi,
  clearCaseChatApi,
  createCabinetApi,
  createCaseApi,
  createConversationApi,
  deleteCabinetLogoApi,
  deleteCaseApi,
  deleteConversationApi,
  fetchCabinetsApi,
  fetchCasesApi,
  fetchConversationsApi,
  fetchProfessionalIdentityApi,
  initializeCabinetSession,
  persistCaseChatApi,
  purgeCabinetRgpdApi,
  recordActivityApi,
  removeAdminTaskApi,
  removeDeadlineApi,
  removeDocumentApi,
  restoreDemoCasesApi,
  setApiCabinetId,
  setApiUserIdentity,
  subscribeAuthSession,
  toggleAdminTaskApi,
  toggleDeadlineApi,
  updateCabinetRetentionApi as _updateCabinetRetentionApi,
  updateCaseDetailsApi,
  updateConversationApi,
  updateDocumentCategoryApi,
  updateProfessionalIdentityApi,
  uploadCaseDocumentApi,
} from '../services/lexiaApi';
import type {
  ActivityItem,
  AnalysisReport,
  AuthSessionInfo,
  CabinetWorkspace,
  CaseAdminTask,
  CaseAnalysis,
  CaseDeadline,
  CaseDocument,
  CaseStrategyAnalysis,
  ChatMessage,
  ConversationThread,
  DocumentCategory,
  LegalCase,
  LegalDomain,
  ProfessionalIdentityBundle,
  UserProfile,
} from '../types/lexia';

const CABINETS_KEY = 'lexia_cabinets_v2';
const ACTIVE_CABINET_KEY = 'lexia_active_cabinet_v2';
const PROFILE_KEY = 'lexia_user_profile_v2';

function cabinetCasesKey(cabinetId: string) {
  return `lexia_cases_${cabinetId}_v2`;
}

function cabinetConvsKey(cabinetId: string) {
  return `lexia_conversations_${cabinetId}_v2`;
}

function cabinetActivityKey(cabinetId: string) {
  return `lexia_activity_${cabinetId}_v2`;
}

const DEFAULT_CABINETS: CabinetWorkspace[] = [
  {
    id: 'cab-principal',
    name: 'Cabinet Principal (Démo)',
    barreau: 'Barreau de Paris',
    createdAt: '2025-01-10T09:00:00.000Z',
  },
];

const DEFAULT_PROFILE: UserProfile = {
  fullName: 'Me Camille Delacroix',
  professionalTitle: 'Maître',
  barreau: 'Barreau de Paris',
  email: 'c.delacroix@cabinet-demo.fr',
  defaultDomain: 'Automatique',
  role: 'associe',
};

function safeReadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWriteJson(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

export function useLexiaStore() {
  const [cabinets, setCabinets] = useState<CabinetWorkspace[]>(() =>
    safeReadJson(CABINETS_KEY, DEFAULT_CABINETS)
  );
  const [activeCabinetId, setActiveCabinetId] = useState<string>(() =>
    localStorage.getItem(ACTIVE_CABINET_KEY) || DEFAULT_CABINETS[0].id
  );
  const [userProfile, setUserProfile] = useState<UserProfile>(() => ({
    ...DEFAULT_PROFILE,
    ...safeReadJson<Partial<UserProfile>>(PROFILE_KEY, DEFAULT_PROFILE),
  }));
  const [authSession, setAuthSession] = useState<AuthSessionInfo | null>(null);
  const [professionalPermissions, setProfessionalPermissions] = useState<{
    canEditCabinet: boolean;
    canEditLawyer: boolean;
  }>({ canEditCabinet: true, canEditLawyer: true });

  const [cases, setCases] = useState<LegalCase[]>(() => DEMO_CASES);
  const [conversations, setConversations] = useState<ConversationThread[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string>('');
  const [activities, setActivities] = useState<ActivityItem[]>([]);

  const activeCabinet =
    cabinets.find((c) => c.id === activeCabinetId) || cabinets[0] || DEFAULT_CABINETS[0];

  const applyProfessionalBundle = useCallback((bundle: ProfessionalIdentityBundle) => {
    setCabinets((prev) => {
      const exists = prev.some((c) => c.id === bundle.cabinetIdentity.id);
      if (!exists) return [...prev, bundle.cabinetIdentity];
      return prev.map((c) =>
        c.id === bundle.cabinetIdentity.id ? { ...c, ...bundle.cabinetIdentity } : c
      );
    });
    if (bundle.persistedInDb) {
      setUserProfile(bundle.lawyerProfile);
    }
    setProfessionalPermissions(bundle.permissions);
  }, []);

  const refreshProfessionalIdentity = useCallback(async () => {
    try {
      const bundle = await fetchProfessionalIdentityApi();
      applyProfessionalBundle(bundle);
      return bundle;
    } catch {
      return null;
    }
  }, [applyProfessionalBundle]);

  useEffect(() => {
    const unsub = subscribeAuthSession((sess) => {
      setAuthSession(sess);
      if (sess?.authenticated) {
        void refreshProfessionalIdentity();
      }
    });
    return unsub;
  }, [refreshProfessionalIdentity]);

  // Charger cabinets, cas, conversations et identité professionnelle depuis PostgreSQL
  const loadCabinetData = useCallback(
    async (cabId: string) => {
      try {
        const cabs = await fetchCabinetsApi();
        if (cabs.length > 0) setCabinets(cabs);
      } catch {
        // Ignorer si échec réseau transitoire
      }

      try {
        const [{ cases: fetchedCases, activities: fetchedActs }, fetchedConvs, profBundle] =
          await Promise.all([
            fetchCasesApi(),
            fetchConversationsApi(),
            fetchProfessionalIdentityApi().catch(() => null),
          ]);
        setCases(fetchedCases.length > 0 ? fetchedCases : cabId === 'cab-principal' ? DEMO_CASES : []);
        setActivities(fetchedActs);
        setConversations(fetchedConvs);
        setActiveConversationId('');
        if (profBundle) {
          applyProfessionalBundle(profBundle);
        }
      } catch {
        if (cabId === 'cab-principal') {
          setCases(DEMO_CASES);
        }
      }
    },
    [applyProfessionalBundle]
  );

  useEffect(() => {
    setApiCabinetId(activeCabinet.id);
    localStorage.setItem(ACTIVE_CABINET_KEY, activeCabinet.id);
    void initializeCabinetSession();
    void loadCabinetData(activeCabinet.id);
  }, [activeCabinet.id, loadCabinetData]);

  useEffect(() => {
    setApiUserIdentity({
      role: userProfile.role || 'associe',
      fullName: userProfile.fullName,
      email: userProfile.email,
    });
  }, [userProfile.role, userProfile.fullName, userProfile.email]);

  useEffect(() => {
    safeWriteJson(PROFILE_KEY, userProfile);
  }, [userProfile]);

  const switchCabinet = useCallback(
    (cabinetId: string) => {
      setActiveCabinetId(cabinetId);
      setApiCabinetId(cabinetId);
      void loadCabinetData(cabinetId);
    },
    [loadCabinetData]
  );

  const createCabinet = useCallback(async (name: string, barreau: string) => {
    try {
      const created = await createCabinetApi(name, barreau);
      setCabinets((prev) => [...prev, created]);
      setActiveCabinetId(created.id);
      setApiCabinetId(created.id);
      setCases([]);
      setConversations([]);
      setActivities([]);
      setActiveConversationId('');
    } catch {
      const id = `cab-${Date.now().toString(36)}`;
      const next: CabinetWorkspace = {
        id,
        name: name.trim(),
        barreau: barreau.trim() || 'Barreau non précisé',
        createdAt: new Date().toISOString(),
      };
      setCabinets((prev) => [...prev, next]);
      setActiveCabinetId(id);
      setApiCabinetId(id);
      setCases([]);
      setConversations([]);
      setActivities([]);
      setActiveConversationId('');
    }
  }, []);

  const purgeActiveCabinetCases = useCallback(async () => {
    try {
      await purgeCabinetRgpdApi();
      setCases([]);
      setActivities([]);
    } catch {
      setCases([]);
      setActivities([]);
    }
  }, []);

  const updateUserProfile = useCallback((patch: Partial<UserProfile>) => {
    setUserProfile((prev) => ({ ...prev, ...patch }));
  }, []);

  const saveProfessionalIdentity = useCallback(
    async (payload: Parameters<typeof updateProfessionalIdentityApi>[0]) => {
      const updated = await updateProfessionalIdentityApi(payload);
      applyProfessionalBundle(updated);
      return updated;
    },
    [applyProfessionalBundle]
  );

  const deleteCabinetLogo = useCallback(async () => {
    const updated = await deleteCabinetLogoApi();
    applyProfessionalBundle(updated);
    return updated;
  }, [applyProfessionalBundle]);

  const logActivity = useCallback((item: Omit<ActivityItem, 'id' | 'createdAt'>) => {
    const next: ActivityItem = {
      ...item,
      id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      createdAt: new Date().toISOString(),
    };
    setActivities((prev) => [next, ...prev].slice(0, 80));
    void recordActivityApi(item).catch(() => {});
  }, []);

  const createConversation = useCallback(
    (input?: {
      title?: string;
      mode?: ConversationThread['mode'];
      linkedCaseId?: string;
      legalDomain?: string;
    }): ConversationThread => {
      const now = new Date().toISOString();
      const fallback: ConversationThread = {
        id: `conv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title: input?.title?.trim() || 'Nouvelle consultation',
        mode: input?.mode || 'general',
        linkedCaseId: input?.linkedCaseId,
        legalDomain: input?.legalDomain,
        messages: [],
        createdAt: now,
        updatedAt: now,
      };
      setConversations((prev) => [fallback, ...prev]);
      setActiveConversationId(fallback.id);
      void createConversationApi(input)
        .then((created) => {
          setConversations((prev) => prev.map((c) => (c.id === fallback.id ? created : c)));
          setActiveConversationId(created.id);
        })
        .catch(() => {});
      return fallback;
    },
    []
  );

  const renameConversation = useCallback(async (convId: string, title: string) => {
    const clean = title.trim();
    if (!clean) return;
    setConversations((prev) =>
      prev.map((c) =>
        c.id === convId ? { ...c, title: clean, updatedAt: new Date().toISOString() } : c
      )
    );
    await updateConversationApi(convId, { title: clean }).catch(() => {});
  }, []);

  const deleteConversation = useCallback(
    async (convId: string) => {
      setConversations((prev) => prev.filter((c) => c.id !== convId));
      if (activeConversationId === convId) {
        setActiveConversationId('');
      }
      await deleteConversationApi(convId).catch(() => {});
    },
    [activeConversationId]
  );

  const updateConversationContext = useCallback(
    async (
      convId: string,
      patch: Partial<Pick<ConversationThread, 'mode' | 'linkedCaseId' | 'legalDomain' | 'title'>>
    ) => {
      setConversations((prev) =>
        prev.map((c) =>
          c.id === convId ? { ...c, ...patch, updatedAt: new Date().toISOString() } : c
        )
      );
      await updateConversationApi(convId, patch).catch(() => {});
    },
    []
  );

  const appendConversationMessages = useCallback(
    async (convId: string, newMessages: ChatMessage[], autoTitle?: string) => {
      setConversations((prev) =>
        prev.map((c) => {
          if (c.id !== convId) return c;
          const shouldRename =
            autoTitle && (c.title === 'Nouvelle consultation' || c.messages.length === 0);
          return {
            ...c,
            title: shouldRename ? autoTitle : c.title,
            messages: [...c.messages, ...newMessages],
            updatedAt: new Date().toISOString(),
          };
        })
      );
      await appendConversationMessagesApi(convId, newMessages, autoTitle).catch(() => {});
    },
    []
  );

  const createCase = useCallback(
    (input: {
      title: string;
      reference?: string;
      domain: LegalDomain;
      secondaryDomains?: string[];
      jurisdiction: string;
      description: string;
    }): LegalCase => {
      const now = new Date().toISOString();
      const autoRef = `LEX-${new Date().getFullYear()}-${String(cases.length + 101)}`;
      const fallback: LegalCase = {
        id: `case-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        reference: input.reference?.trim() || autoRef,
        title: input.title.trim(),
        domain: input.domain,
        secondaryDomains: input.secondaryDomains || [],
        jurisdiction: input.jurisdiction.trim() || 'Tribunal judiciaire',
        description: input.description.trim(),
        status: 'nouveau',
        createdAt: now,
        updatedAt: now,
        documents: [],
        deadlines: [],
        adminTasks: [],
        analysis: null,
        report: null,
        strategy: null,
        chatHistory: [],
      };
      setCases((prev) => [fallback, ...prev]);
      logActivity({
        caseId: fallback.id,
        caseTitle: fallback.title,
        type: 'case_created',
        label: 'Dossier créé',
      });
      void createCaseApi(input)
        .then((created) => {
          setCases((prev) => prev.map((c) => (c.id === fallback.id ? created : c)));
        })
        .catch(() => {});
      return fallback;
    },
    [cases.length, logActivity]
  );

  const updateCaseDetails = useCallback(
    async (
      caseId: string,
      patch: Partial<
        Pick<
          LegalCase,
          'title' | 'reference' | 'domain' | 'secondaryDomains' | 'jurisdiction' | 'description'
        >
      >
    ) => {
      setCases((prev) =>
        prev.map((c) =>
          c.id === caseId ? { ...c, ...patch, updatedAt: new Date().toISOString() } : c
        )
      );
      await updateCaseDetailsApi(caseId, patch).catch(() => {});
    },
    []
  );

  const deleteCase = useCallback(async (caseId: string) => {
    setCases((prev) => prev.filter((c) => c.id !== caseId));
    await deleteCaseApi(caseId).catch(() => {});
  }, []);

  const restoreDemoCases = useCallback(async () => {
    try {
      const restored = await restoreDemoCasesApi();
      if (restored.length > 0) {
        setCases(restored);
        return;
      }
    } catch {
      // Fallback local
    }
    setCases((prev) => {
      const existingIds = new Set(prev.map((c) => c.id));
      const toAdd = DEMO_CASES.filter((d) => !existingIds.has(d.id));
      return [...prev, ...toAdd];
    });
  }, []);

  const addDocument = useCallback(
    async (
      caseId: string,
      docOrFile: CaseDocument | File,
      options?: { extractedText?: string; category?: DocumentCategory }
    ) => {
      if (docOrFile instanceof File) {
        try {
          const uploadedDoc = await uploadCaseDocumentApi(caseId, docOrFile, options);
          setCases((prev) =>
            prev.map((c) => {
              if (c.id !== caseId) return c;
              return {
                ...c,
                documents: [...c.documents, uploadedDoc],
                updatedAt: new Date().toISOString(),
              };
            })
          );
          const target = cases.find((c) => c.id === caseId);
          if (target) {
            logActivity({
              caseId,
              caseTitle: target.title,
              type: 'doc_added',
              label: `Pièce ajoutée : ${uploadedDoc.name}`,
            });
          }
          return;
        } catch (err) {
          throw err;
        }
      }

      const doc = docOrFile;
      setCases((prev) =>
        prev.map((c) => {
          if (c.id !== caseId) return c;
          return {
            ...c,
            documents: [...c.documents, doc],
            updatedAt: new Date().toISOString(),
          };
        })
      );
      const target = cases.find((c) => c.id === caseId);
      if (target) {
        logActivity({
          caseId,
          caseTitle: target.title,
          type: 'doc_added',
          label: `Pièce ajoutée : ${doc.name}`,
        });
      }
    },
    [cases, logActivity]
  );

  const updateDocumentCategory = useCallback(
    async (caseId: string, docId: string, category: DocumentCategory) => {
      setCases((prev) =>
        prev.map((c) => {
          if (c.id !== caseId) return c;
          return {
            ...c,
            documents: c.documents.map((d) => (d.id === docId ? { ...d, category } : d)),
            updatedAt: new Date().toISOString(),
          };
        })
      );
      await updateDocumentCategoryApi(caseId, docId, category).catch(() => {});
    },
    []
  );

  const removeDocument = useCallback(async (caseId: string, docId: string) => {
    setCases((prev) =>
      prev.map((c) => {
        if (c.id !== caseId) return c;
        return {
          ...c,
          documents: c.documents.filter((d) => d.id !== docId),
          updatedAt: new Date().toISOString(),
        };
      })
    );
    await removeDocumentApi(caseId, docId).catch(() => {});
  }, []);

  const addDeadline = useCallback(
    async (caseId: string, dl: Omit<CaseDeadline, 'id' | 'done'>) => {
      try {
        const created = await addDeadlineApi(caseId, dl);
        setCases((prev) =>
          prev.map((c) =>
            c.id === caseId
              ? { ...c, deadlines: [...c.deadlines, created], updatedAt: new Date().toISOString() }
              : c
          )
        );
      } catch {
        const next: CaseDeadline = {
          ...dl,
          id: `dl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          done: false,
        };
        setCases((prev) =>
          prev.map((c) =>
            c.id === caseId
              ? { ...c, deadlines: [...c.deadlines, next], updatedAt: new Date().toISOString() }
              : c
          )
        );
      }
    },
    []
  );

  const mergeExtractedDeadlines = useCallback(
    async (
      caseId: string,
      extracted: Array<Omit<CaseDeadline, 'id' | 'done'>>,
      classifications: Array<{ docId: string; category: DocumentCategory }>
    ) => {
      for (const dl of extracted) {
        await addDeadline(caseId, dl).catch(() => {});
      }
      for (const cl of classifications) {
        await updateDocumentCategory(caseId, cl.docId, cl.category).catch(() => {});
      }
    },
    [addDeadline, updateDocumentCategory]
  );

  const toggleDeadlineStatus = useCallback(async (caseId: string, dlId: string) => {
    setCases((prev) =>
      prev.map((c) =>
        c.id === caseId
          ? {
              ...c,
              deadlines: c.deadlines.map((d) => (d.id === dlId ? { ...d, done: !d.done } : d)),
              updatedAt: new Date().toISOString(),
            }
          : c
      )
    );
    await toggleDeadlineApi(caseId, dlId).catch(() => {});
  }, []);

  const removeDeadline = useCallback(async (caseId: string, dlId: string) => {
    setCases((prev) =>
      prev.map((c) =>
        c.id === caseId
          ? {
              ...c,
              deadlines: c.deadlines.filter((d) => d.id !== dlId),
              updatedAt: new Date().toISOString(),
            }
          : c
      )
    );
    await removeDeadlineApi(caseId, dlId).catch(() => {});
  }, []);

  const addAdminTask = useCallback(
    async (caseId: string, task: Omit<CaseAdminTask, 'id' | 'done' | 'createdAt'>) => {
      try {
        const created = await addAdminTaskApi(caseId, task);
        setCases((prev) =>
          prev.map((c) =>
            c.id === caseId
              ? {
                  ...c,
                  adminTasks: [...(c.adminTasks || []), created],
                  updatedAt: new Date().toISOString(),
                }
              : c
          )
        );
      } catch {
        const next: CaseAdminTask = {
          ...task,
          id: `tsk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          done: false,
          createdAt: new Date().toISOString(),
        };
        setCases((prev) =>
          prev.map((c) =>
            c.id === caseId
              ? {
                  ...c,
                  adminTasks: [...(c.adminTasks || []), next],
                  updatedAt: new Date().toISOString(),
                }
              : c
          )
        );
      }
      const target = cases.find((c) => c.id === caseId);
      if (target) {
        logActivity({
          caseId,
          caseTitle: target.title,
          type: 'admin_task',
          label: `Diligence planifiée : ${task.title}`,
        });
      }
    },
    [cases, logActivity]
  );

  const toggleAdminTask = useCallback(async (caseId: string, taskId: string) => {
    setCases((prev) =>
      prev.map((c) =>
        c.id === caseId
          ? {
              ...c,
              adminTasks: (c.adminTasks || []).map((t) =>
                t.id === taskId ? { ...t, done: !t.done } : t
              ),
              updatedAt: new Date().toISOString(),
            }
          : c
      )
    );
    await toggleAdminTaskApi(caseId, taskId).catch(() => {});
  }, []);

  const removeAdminTask = useCallback(async (caseId: string, taskId: string) => {
    setCases((prev) =>
      prev.map((c) =>
        c.id === caseId
          ? {
              ...c,
              adminTasks: (c.adminTasks || []).filter((t) => t.id !== taskId),
              updatedAt: new Date().toISOString(),
            }
          : c
      )
    );
    await removeAdminTaskApi(caseId, taskId).catch(() => {});
  }, []);

  const setAnalysis = useCallback(
    (caseId: string, analysis: CaseAnalysis) => {
      setCases((prev) =>
        prev.map((c) => {
          if (c.id !== caseId) return c;
          return {
            ...c,
            analysis,
            status: c.report ? 'rapport_prêt' : 'analysé',
            updatedAt: new Date().toISOString(),
          };
        })
      );
      const target = cases.find((c) => c.id === caseId);
      if (target) {
        logActivity({
          caseId,
          caseTitle: target.title,
          type: 'analysis_run',
          label: 'Analyse documentaire sourcée effectuée',
        });
      }
    },
    [cases, logActivity]
  );

  const setReport = useCallback(
    (caseId: string, report: AnalysisReport) => {
      setCases((prev) =>
        prev.map((c) => {
          if (c.id !== caseId) return c;
          return {
            ...c,
            report,
            status: 'rapport_prêt',
            updatedAt: new Date().toISOString(),
          };
        })
      );
      const target = cases.find((c) => c.id === caseId);
      if (target) {
        logActivity({
          caseId,
          caseTitle: target.title,
          type: 'report_generated',
          label: 'Rapport complet I–XI généré et audité',
        });
      }
    },
    [cases, logActivity]
  );

  const setStrategy = useCallback(
    (caseId: string, strategy: CaseStrategyAnalysis) => {
      setCases((prev) =>
        prev.map((c) =>
          c.id === caseId ? { ...c, strategy, updatedAt: new Date().toISOString() } : c
        )
      );
      const target = cases.find((c) => c.id === caseId);
      if (target) {
        logActivity({
          caseId,
          caseTitle: target.title,
          type: 'strategy_run',
          label: `Stratégie contentieuse (${strategy.angleLabel})`,
        });
      }
    },
    [cases, logActivity]
  );

  const appendChatMessages = useCallback(async (caseId: string, msgs: ChatMessage[]) => {
    setCases((prev) =>
      prev.map((c) =>
        c.id === caseId
          ? {
              ...c,
              chatHistory: [...c.chatHistory, ...msgs],
              updatedAt: new Date().toISOString(),
            }
          : c
      )
    );
    await persistCaseChatApi(caseId, msgs).catch(() => {});
  }, []);

  const clearChatHistory = useCallback(async (caseId: string) => {
    setCases((prev) =>
      prev.map((c) =>
        c.id === caseId ? { ...c, chatHistory: [], updatedAt: new Date().toISOString() } : c
      )
    );
    await clearCaseChatApi(caseId).catch(() => {});
  }, []);

  return {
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
  };
}

