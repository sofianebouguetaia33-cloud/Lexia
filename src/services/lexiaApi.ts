import type {
  AnalysisReport,
  AuthSessionInfo,
  CabinetWorkspace,
  CaseAdminTask,
  CaseAnalysis,
  CaseDeadline,
  CaseDocument,
  CaseStrategyAnalysis,
  ChatAttachment,
  ChatMessage,
  ChatSourceLink,
  ConversationThread,
  DocumentCategory,
  DraftDocumentType,
  LegalCase,
  LegalDraftResult,
  LegalResearchResult,
  LexiaRole,
  PerformanceMetrics,
  ProfessionalIdentityBundle,
  ProfessionalIdentityUpdatePayload,
  SecurityAuditLogEntry,
  StrategicAngle,
  SupportedDocumentType,
  SystemArchitectureStatus,
  TechnicalLevel,
  UserProfile,
} from '../types/lexia';

let currentCabinetId = 'cab-principal';
let currentAuthToken = '';
let currentRole: LexiaRole = 'associe';
let currentFullName = 'Me Camille Delacroix';
let currentEmail = 'c.delacroix@cabinet-demo.fr';
let sessionListeners: Array<(session: AuthSessionInfo | null) => void> = [];

export function subscribeAuthSession(listener: (session: AuthSessionInfo | null) => void) {
  sessionListeners.push(listener);
  return () => {
    sessionListeners = sessionListeners.filter((l) => l !== listener);
  };
}

function emitSession(session: AuthSessionInfo | null) {
  for (const listener of sessionListeners) {
    listener(session);
  }
}

export function setApiCabinetId(cabinetId: string) {
  const next = cabinetId || 'cab-principal';
  if (next !== currentCabinetId) {
    currentCabinetId = next;
    currentAuthToken = '';
    emitSession(null);
  }
}

export function setApiUserIdentity(identity: {
  role: LexiaRole;
  fullName: string;
  email: string;
}) {
  const changed = identity.role !== currentRole;
  currentRole = identity.role;
  currentFullName = identity.fullName;
  currentEmail = identity.email;
  if (changed) {
    currentAuthToken = '';
  }
}

export function clearMemoryAuthToken() {
  currentAuthToken = '';
  emitSession(null);
}

export interface ProgressStatusEvent {
  step: string;
  label: string;
  elapsedMs?: number;
}

let pendingTokenPromise: Promise<string> | null = null;

async function ensureSessionToken(): Promise<string> {
  if (currentAuthToken) return currentAuthToken;
  if (pendingTokenPromise) return pendingTokenPromise;

  pendingTokenPromise = (async () => {
    const statusRes = await fetch('/api/auth/status', {
      headers: { 'X-Lexia-Cabinet-Id': currentCabinetId },
    });
    const statusData = (await statusRes.json().catch(() => ({}))) as {
      passwordProtectionEnabled?: boolean;
    };

    if (statusData.passwordProtectionEnabled) {
      throw new LexiaApiError(
        'Ce cabinet est protégé par mot de passe. Connectez-vous dans Paramètres > Cabinets & RGPD ou via la fenêtre de session.',
        401,
        'PASSWORD_REQUIRED'
      );
    }

    const res = await fetch('/api/auth/preview-session', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Lexia-Cabinet-Id': currentCabinetId,
      },
      body: JSON.stringify({
        cabinetId: currentCabinetId,
        role: currentRole,
        fullName: currentFullName,
        email: currentEmail,
      }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      token?: string;
      session?: AuthSessionInfo;
      error?: string;
      code?: string;
      retryAfter?: number;
    };
    if (!res.ok || !data.token || !data.session) {
      const retryHeader = res.headers.get('Retry-After');
      const retrySec = retryHeader ? Number(retryHeader) : data.retryAfter;
      throw new LexiaApiError(
        data.error || 'Authentification requise.',
        res.status,
        data.code,
        retrySec
      );
    }
    currentAuthToken = data.token;
    emitSession(data.session);
    return currentAuthToken;
  })();

  try {
    return await pendingTokenPromise;
  } finally {
    pendingTokenPromise = null;
  }
}

export async function initializeCabinetSession(overrideRole?: LexiaRole): Promise<AuthSessionInfo | null> {
  if (overrideRole) {
    currentRole = overrideRole;
    currentAuthToken = '';
  }
  try {
    const statusRes = await fetch('/api/auth/status', {
      headers: {
        'X-Lexia-Cabinet-Id': currentCabinetId,
        ...(currentAuthToken ? { Authorization: `Bearer ${currentAuthToken}` } : {}),
      },
    });
    const statusData = (await statusRes.json().catch(() => ({}))) as {
      authenticated?: boolean;
      passwordProtectionEnabled?: boolean;
      session?: AuthSessionInfo | null;
    };
    if (statusData.authenticated && statusData.session) {
      emitSession(statusData.session);
      return statusData.session;
    }
    if (statusData.passwordProtectionEnabled) {
      emitSession(null);
      return null;
    }
    await ensureSessionToken();
    return null;
  } catch {
    return null;
  }
}

export async function registerCabinetPassword(input: {
  fullName: string;
  email: string;
  role: LexiaRole;
  password: string;
}): Promise<AuthSessionInfo> {
  const res = await fetch('/api/auth/register-credentials', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Lexia-Cabinet-Id': currentCabinetId,
    },
    body: JSON.stringify({ ...input, cabinetId: currentCabinetId }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    token?: string;
    session?: AuthSessionInfo;
    error?: string;
  };
  if (!res.ok || !data.token || !data.session) {
    throw new Error(data.error || 'Erreur lors de la création des identifiants.');
  }
  currentAuthToken = data.token;
  emitSession(data.session);
  return data.session;
}

export async function loginCabinetSession(input: {
  email: string;
  password: string;
}): Promise<AuthSessionInfo> {
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Lexia-Cabinet-Id': currentCabinetId,
    },
    body: JSON.stringify({ ...input, cabinetId: currentCabinetId }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    token?: string;
    session?: AuthSessionInfo;
    error?: string;
  };
  if (!res.ok || !data.token || !data.session) {
    throw new Error(data.error || 'Identifiants invalides.');
  }
  currentAuthToken = data.token;
  emitSession(data.session);
  return data.session;
}

export async function fetchSecurityAuditLogs(): Promise<SecurityAuditLogEntry[]> {
  const token = await ensureSessionToken();
  const res = await fetch('/api/security/audit-logs', {
    headers: {
      'X-Lexia-Cabinet-Id': currentCabinetId,
      Authorization: `Bearer ${token}`,
    },
  });
  const data = (await res.json().catch(() => ({}))) as {
    logs?: SecurityAuditLogEntry[];
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || "Impossible de lire le journal d'audit.");
  }
  return data.logs || [];
}

export class LexiaApiError extends Error {
  status: number;
  code?: string;
  retryAfter?: number;

  constructor(message: string, status: number, code?: string, retryAfter?: number) {
    super(message);
    this.name = 'LexiaApiError';
    this.status = status;
    this.code = code;
    this.retryAfter = retryAfter;
  }
}

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const token = await ensureSessionToken();
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Lexia-Cabinet-Id': currentCabinetId,
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as {
    error?: string;
    code?: string;
    retryAfter?: number;
  };
  if (!res.ok) {
    if (res.status === 401) currentAuthToken = '';
    const retryHeader = res.headers.get('Retry-After');
    const retrySec = retryHeader ? Number(retryHeader) : data.retryAfter;
    throw new LexiaApiError(
      typeof data?.error === 'string' && data.error
        ? data.error
        : `Erreur serveur (${res.status}).`,
      res.status,
      data?.code,
      retrySec
    );
  }
  return data as T;
}

async function consumeSse<TResult>(params: {
  url: string;
  body: unknown;
  signal?: AbortSignal;
  onStatus?: (evt: ProgressStatusEvent) => void;
  onChunk?: (text: string) => void;
}): Promise<TResult> {
  const token = await ensureSessionToken();
  const res = await fetch(params.url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Lexia-Cabinet-Id': currentCabinetId,
      Authorization: `Bearer ${token}`,
    },
    signal: params.signal,
    body: JSON.stringify(params.body),
  });

  if (!res.ok || !res.body) {
    if (res.status === 401) currentAuthToken = '';
    const errData = (await res.json().catch(() => ({}))) as {
      error?: string;
      code?: string;
      retryAfter?: number;
    };
    const retryHeader = res.headers.get('Retry-After');
    const retrySec = retryHeader ? Number(retryHeader) : errData.retryAfter;
    throw new LexiaApiError(
      errData?.error || `Erreur serveur (${res.status}).`,
      res.status,
      errData?.code,
      retrySec
    );
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let finalResult: TResult | undefined;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const blocks = buffer.split('\n\n');
    buffer = blocks.pop() || '';

    for (const block of blocks) {
      const dataLine = block.split('\n').find((l) => l.startsWith('data: '));
      if (!dataLine) continue;
      const rawJson = dataLine.slice(6).trim();
      if (!rawJson) continue;
      const evt = JSON.parse(rawJson) as Record<string, unknown>;
      if (evt.type === 'status') {
        params.onStatus?.({
          step: String(evt.step || ''),
          label: String(evt.label || ''),
          elapsedMs: typeof evt.elapsedMs === 'number' ? evt.elapsedMs : undefined,
        });
      } else if (evt.type === 'chunk' && typeof evt.text === 'string') {
        params.onChunk?.(evt.text);
      } else if (evt.type === 'result') {
        finalResult = evt.data as TResult;
      } else if (evt.type === 'done') {
        finalResult = evt as unknown as TResult;
      } else if (evt.type === 'error') {
        throw new LexiaApiError(
          typeof evt.error === 'string' ? evt.error : 'Erreur serveur IA.',
          typeof evt.status === 'number' ? evt.status : 500,
          typeof evt.code === 'string' ? evt.code : undefined,
          typeof evt.retryAfter === 'number' ? evt.retryAfter : undefined
        );
      }
    }
  }

  if (finalResult === undefined) {
    throw new Error('Flux SSE interrompu avant réception du résultat final.');
  }
  return finalResult;
}

export async function fetchSystemStatus(): Promise<SystemArchitectureStatus> {
  const res = await fetch('/api/system/status', {
    headers: { 'X-Lexia-Cabinet-Id': currentCabinetId },
  });
  if (!res.ok) throw new Error('Impossible de récupérer le statut système.');
  return (await res.json()) as SystemArchitectureStatus;
}

export function detectFileDocumentType(fileName: string): SupportedDocumentType | null {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.pdf')) return 'pdf';
  if (lower.endsWith('.docx')) return 'docx';
  if (lower.endsWith('.txt')) return 'txt';
  if (
    lower.endsWith('.png') ||
    lower.endsWith('.jpg') ||
    lower.endsWith('.jpeg') ||
    lower.endsWith('.webp')
  ) {
    return 'image';
  }
  return null;
}

export async function extractDocumentText(file: File): Promise<{
  text: string;
  extractionNote: string;
  detectedFormat: 'pdf' | 'docx' | 'txt' | 'image';
  injectionWarnings: string[];
}> {
  const lower = file.name.toLowerCase();
  const isTxt = lower.endsWith('.txt') || file.type === 'text/plain';
  if (isTxt) {
    const textContent = await file.text();
    return postJson('/api/documents/extract', {
      name: file.name,
      mimeType: file.type || 'text/plain',
      textContent,
    });
  }

  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  const base64 = btoa(binary);

  return postJson('/api/documents/extract', {
    name: file.name,
    mimeType: file.type || 'application/octet-stream',
    base64,
  });
}

export async function detectLegalDomain(text: string): Promise<{
  primaryDomain: string;
  secondaryDomains: string[];
  suggestedJurisdiction: string;
  rationale: string;
}> {
  return postJson('/api/domains/detect', { text });
}

export async function analyzeLegalCase(
  legalCase: LegalCase,
  options?: { onProgress?: (evt: ProgressStatusEvent) => void; signal?: AbortSignal }
): Promise<CaseAnalysis> {
  if (options?.onProgress) {
    return consumeSse<CaseAnalysis>({
      url: '/api/cases/analyze/stream',
      body: { legalCase },
      signal: options.signal,
      onStatus: options.onProgress,
    });
  }
  return postJson('/api/cases/analyze', { legalCase });
}

export async function generateCaseReport(
  legalCase: LegalCase,
  options?: { onProgress?: (evt: ProgressStatusEvent) => void; signal?: AbortSignal }
): Promise<AnalysisReport> {
  if (options?.onProgress) {
    return consumeSse<AnalysisReport>({
      url: '/api/cases/report/stream',
      body: { legalCase },
      signal: options.signal,
      onStatus: options.onProgress,
    });
  }
  return postJson('/api/cases/report', { legalCase });
}

export async function analyzeCaseStrategy(
  legalCase: LegalCase,
  angle: StrategicAngle,
  options?: { onProgress?: (evt: ProgressStatusEvent) => void; signal?: AbortSignal }
): Promise<CaseStrategyAnalysis> {
  if (options?.onProgress) {
    return consumeSse<CaseStrategyAnalysis>({
      url: '/api/cases/strategy/stream',
      body: { legalCase, angle },
      signal: options.signal,
      onStatus: options.onProgress,
    });
  }
  return postJson('/api/cases/strategy', { legalCase, angle });
}

export async function extractAdminDeadlines(legalCase: LegalCase): Promise<{
  deadlines: Array<Omit<CaseDeadline, 'id' | 'done'>>;
  classifications: Array<{ docId: string; category: DocumentCategory }>;
}> {
  return postJson('/api/cases/deadlines', { legalCase });
}

export async function chatWithCase(input: {
  legalCase: LegalCase;
  message: string;
  history: ChatMessage[];
}): Promise<{ reply: string; sources: ChatSourceLink[]; metrics?: PerformanceMetrics }> {
  return postJson('/api/cases/chat', input);
}

export async function streamCaseChat(input: {
  legalCase: LegalCase;
  message: string;
  history: ChatMessage[];
  signal?: AbortSignal;
  onStatus?: (evt: ProgressStatusEvent) => void;
  onChunk: (chunk: string) => void;
}): Promise<{ sources: ChatSourceLink[]; metrics?: PerformanceMetrics }> {
  const doneEvt = await consumeSse<{
    sources?: ChatSourceLink[];
    metrics?: PerformanceMetrics;
  }>({
    url: '/api/cases/chat/stream',
    body: {
      legalCase: input.legalCase,
      message: input.message,
      history: input.history,
    },
    signal: input.signal,
    onStatus: input.onStatus,
    onChunk: input.onChunk,
  });

  return {
    sources: doneEvt.sources || [],
    metrics: doneEvt.metrics,
  };
}

export async function runLegalResearch(
  input: {
    query: string;
    selectedDomain?: string;
    autoDetectDomain: boolean;
    factsDate?: string;
    decisionsToCompare?: string;
    legalCase?: LegalCase | null;
  },
  options?: { onProgress?: (evt: ProgressStatusEvent) => void; signal?: AbortSignal }
): Promise<LegalResearchResult> {
  if (options?.onProgress) {
    return consumeSse<LegalResearchResult>({
      url: '/api/research/stream',
      body: input,
      signal: options.signal,
      onStatus: options.onProgress,
    });
  }
  return postJson('/api/research', input);
}

export async function generateLegalDraft(
  input: {
    documentType: DraftDocumentType;
    technicalLevel: TechnicalLevel;
    selectedDomain?: string;
    instructions: string;
    legalCase?: LegalCase | null;
    letterMetadata?: import('../types/lexia').LetterMetadata | null;
  },
  options?: { onProgress?: (evt: ProgressStatusEvent) => void; signal?: AbortSignal }
): Promise<LegalDraftResult> {
  if (options?.onProgress) {
    return consumeSse<LegalDraftResult>({
      url: '/api/draft/stream',
      body: input,
      signal: options.signal,
      onStatus: options.onProgress,
    });
  }
  return postJson('/api/draft', input);
}

export async function streamAssistantChat(input: {
  message: string;
  history: ChatMessage[];
  mode: 'general' | 'research' | 'case' | 'drafting';
  linkedCase?: LegalCase | null;
  attachments?: ChatAttachment[];
  legalDomain?: string;
  signal?: AbortSignal;
  onStatus?: (evt: ProgressStatusEvent) => void;
  onChunk: (chunk: string) => void;
}): Promise<{
  sources: ChatSourceLink[];
  suggestedTitle?: string;
  metrics?: PerformanceMetrics;
}> {
  const doneEvt = await consumeSse<{
    sources?: ChatSourceLink[];
    suggestedTitle?: string;
    metrics?: PerformanceMetrics;
  }>({
    url: '/api/assistant/chat/stream',
    body: {
      message: input.message,
      history: input.history,
      mode: input.mode,
      linkedCase: input.linkedCase,
      attachments: input.attachments,
      legalDomain: input.legalDomain,
    },
    signal: input.signal,
    onStatus: input.onStatus,
    onChunk: input.onChunk,
  });

  return {
    sources: doneEvt.sources || [],
    suggestedTitle: doneEvt.suggestedTitle,
    metrics: doneEvt.metrics,
  };
}

export async function fetchCabinetsApi(): Promise<CabinetWorkspace[]> {
  const res = await fetch('/api/cabinets');
  const data = (await res.json().catch(() => ({}))) as { cabinets?: CabinetWorkspace[] };
  return data.cabinets || [];
}

export async function createCabinetApi(name: string, barreau: string): Promise<CabinetWorkspace> {
  const token = await ensureSessionToken();
  const res = await fetch('/api/cabinets', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Lexia-Cabinet-Id': currentCabinetId,
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ name, barreau }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Erreur lors de la création du cabinet.');
  return data.cabinet;
}

export async function fetchCabinetMembersApi(cabinetId: string): Promise<{
  members: import('../types/lexia').CabinetMemberInfo[];
  invitations: import('../types/lexia').CabinetInvitationInfo[];
}> {
  const token = await ensureSessionToken();
  const res = await fetch(`/api/cabinets/${cabinetId}/members`, {
    headers: {
      'X-Lexia-Cabinet-Id': cabinetId,
      Authorization: `Bearer ${token}`,
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Impossible de lister les membres.');
  return {
    members: data.members || [],
    invitations: data.invitations || [],
  };
}

export async function updateCabinetMemberRoleApi(
  cabinetId: string,
  userId: number,
  role: LexiaRole
): Promise<void> {
  await postJson(`/api/cabinets/${cabinetId}/members/${userId}/role`, { role });
}

export async function revokeCabinetMemberApi(cabinetId: string, userId: number): Promise<void> {
  const token = await ensureSessionToken();
  const res = await fetch(`/api/cabinets/${cabinetId}/members/${userId}`, {
    method: 'DELETE',
    headers: {
      'X-Lexia-Cabinet-Id': cabinetId,
      Authorization: `Bearer ${token}`,
    },
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || 'Impossible de révoquer le membre.');
  }
}

export async function createCabinetInvitationApi(
  cabinetId: string,
  email: string,
  role: LexiaRole
): Promise<{ inviteToken: string }> {
  return postJson(`/api/cabinets/${cabinetId}/invitations`, { email, role });
}

export async function acceptCabinetInvitationApi(inviteToken: string): Promise<void> {
  await postJson('/api/invitations/accept', { inviteToken });
}

export async function fetchCasesApi(): Promise<{
  cases: LegalCase[];
  activities: import('../types/lexia').ActivityItem[];
}> {
  const token = await ensureSessionToken();
  const res = await fetch('/api/cases', {
    headers: {
      'X-Lexia-Cabinet-Id': currentCabinetId,
      Authorization: `Bearer ${token}`,
    },
  });
  const data = (await res.json().catch(() => ({}))) as {
    cases?: LegalCase[];
    activities?: import('../types/lexia').ActivityItem[];
    error?: string;
  };
  if (!res.ok) throw new Error(data.error || 'Impossible de charger les dossiers.');
  return {
    cases: data.cases || [],
    activities: data.activities || [],
  };
}

export async function createCaseApi(input: {
  title: string;
  reference?: string;
  domain: string;
  secondaryDomains?: string[];
  jurisdiction: string;
  description: string;
}): Promise<LegalCase> {
  const res = await postJson<{ legalCase: LegalCase }>('/api/cases', input);
  return res.legalCase;
}

export async function updateCaseDetailsApi(
  caseId: string,
  patch: Partial<
    Pick<
      LegalCase,
      'title' | 'reference' | 'domain' | 'secondaryDomains' | 'jurisdiction' | 'description'
    >
  >
): Promise<LegalCase> {
  const res = await postJson<{ legalCase: LegalCase }>(`/api/cases/${caseId}`, patch);
  return res.legalCase;
}

export async function deleteCaseApi(caseId: string): Promise<void> {
  const token = await ensureSessionToken();
  const res = await fetch(`/api/cases/${caseId}`, {
    method: 'DELETE',
    headers: {
      'X-Lexia-Cabinet-Id': currentCabinetId,
      Authorization: `Bearer ${token}`,
    },
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || 'Impossible de supprimer le dossier.');
  }
}

export async function restoreDemoCasesApi(): Promise<LegalCase[]> {
  const res = await postJson<{ cases: LegalCase[] }>('/api/cases/restore-demo', {});
  return res.cases || [];
}

export async function uploadCaseDocumentApi(
  caseId: string,
  file: File,
  options?: { extractedText?: string; category?: DocumentCategory }
): Promise<CaseDocument> {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  const base64 = btoa(binary);

  const res = await postJson<{ document: CaseDocument }>(`/api/cases/${caseId}/documents`, {
    name: file.name,
    mimeType: file.type || 'application/octet-stream',
    base64,
    ...(options?.extractedText ? { extractedText: options.extractedText } : {}),
    ...(options?.category ? { category: options.category } : {}),
  });
  return res.document;
}

export async function updateDocumentCategoryApi(
  caseId: string,
  docId: string,
  category: DocumentCategory
): Promise<void> {
  const token = await ensureSessionToken();
  await fetch(`/api/cases/${caseId}/documents/${docId}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      'X-Lexia-Cabinet-Id': currentCabinetId,
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ category }),
  });
}

export async function removeDocumentApi(caseId: string, docId: string): Promise<void> {
  const token = await ensureSessionToken();
  await fetch(`/api/cases/${caseId}/documents/${docId}`, {
    method: 'DELETE',
    headers: {
      'X-Lexia-Cabinet-Id': currentCabinetId,
      Authorization: `Bearer ${token}`,
    },
  });
}

export async function getDocumentDownloadLinkApi(docId: string): Promise<string> {
  const res = await postJson<{ url: string }>(`/api/documents/${docId}/download-link`, {});
  return res.url;
}

export async function fetchDocumentVersionsApi(docId: string): Promise<Array<{
  id: string;
  versionNumber: number;
  sizeBytes: number;
  sha256: string;
  mimeType: string;
  storageProvider: string;
  createdAt: string;
}>> {
  const token = await ensureSessionToken();
  const res = await fetch(`/api/documents/${docId}/versions`, {
    headers: {
      'X-Lexia-Cabinet-Id': currentCabinetId,
      Authorization: `Bearer ${token}`,
    },
  });
  const data = (await res.json().catch(() => ({}))) as { versions?: any[] };
  return data.versions || [];
}

export async function addDeadlineApi(
  caseId: string,
  dl: Omit<CaseDeadline, 'id' | 'done'>
): Promise<CaseDeadline> {
  const res = await postJson<{ deadline: CaseDeadline }>(`/api/cases/${caseId}/deadlines`, dl);
  return res.deadline;
}

export async function toggleDeadlineApi(caseId: string, dlId: string): Promise<void> {
  await postJson(`/api/cases/${caseId}/deadlines/${dlId}/toggle`, {});
}

export async function removeDeadlineApi(caseId: string, dlId: string): Promise<void> {
  const token = await ensureSessionToken();
  await fetch(`/api/cases/${caseId}/deadlines/${dlId}`, {
    method: 'DELETE',
    headers: {
      'X-Lexia-Cabinet-Id': currentCabinetId,
      Authorization: `Bearer ${token}`,
    },
  });
}

export async function addAdminTaskApi(
  caseId: string,
  task: Omit<CaseAdminTask, 'id' | 'done' | 'createdAt'>
): Promise<CaseAdminTask> {
  const res = await postJson<{ task: CaseAdminTask }>(`/api/cases/${caseId}/tasks`, task);
  return res.task;
}

export async function toggleAdminTaskApi(caseId: string, taskId: string): Promise<void> {
  await postJson(`/api/cases/${caseId}/tasks/${taskId}/toggle`, {});
}

export async function removeAdminTaskApi(caseId: string, taskId: string): Promise<void> {
  const token = await ensureSessionToken();
  await fetch(`/api/cases/${caseId}/tasks/${taskId}`, {
    method: 'DELETE',
    headers: {
      'X-Lexia-Cabinet-Id': currentCabinetId,
      Authorization: `Bearer ${token}`,
    },
  });
}

export async function persistCaseChatApi(caseId: string, messages: ChatMessage[]): Promise<void> {
  await postJson(`/api/cases/${caseId}/chat-messages`, { messages });
}

export async function clearCaseChatApi(caseId: string): Promise<void> {
  const token = await ensureSessionToken();
  await fetch(`/api/cases/${caseId}/chat-messages`, {
    method: 'DELETE',
    headers: {
      'X-Lexia-Cabinet-Id': currentCabinetId,
      Authorization: `Bearer ${token}`,
    },
  });
}

export async function fetchConversationsApi(): Promise<ConversationThread[]> {
  const token = await ensureSessionToken();
  const res = await fetch('/api/conversations', {
    headers: {
      'X-Lexia-Cabinet-Id': currentCabinetId,
      Authorization: `Bearer ${token}`,
    },
  });
  const data = (await res.json().catch(() => ({}))) as { conversations?: ConversationThread[] };
  return data.conversations || [];
}

export async function createConversationApi(input?: {
  id?: string;
  title?: string;
  mode?: ConversationThread['mode'];
  linkedCaseId?: string;
  legalDomain?: string;
}): Promise<ConversationThread> {
  const res = await postJson<{ conversation: ConversationThread }>('/api/conversations', input || {});
  return res.conversation;
}

export async function updateConversationApi(
  convId: string,
  patch: Partial<Pick<ConversationThread, 'title' | 'mode' | 'linkedCaseId' | 'legalDomain'>>
): Promise<ConversationThread> {
  const res = await postJson<{ conversation: ConversationThread }>(`/api/conversations/${convId}`, patch);
  return res.conversation;
}

export async function deleteConversationApi(convId: string): Promise<void> {
  const token = await ensureSessionToken();
  await fetch(`/api/conversations/${convId}`, {
    method: 'DELETE',
    headers: {
      'X-Lexia-Cabinet-Id': currentCabinetId,
      Authorization: `Bearer ${token}`,
    },
  });
}

export async function appendConversationMessagesApi(
  convId: string,
  messages: ChatMessage[],
  autoTitle?: string
): Promise<void> {
  await postJson(`/api/conversations/${convId}/messages`, { messages, autoTitle });
}

export async function recordActivityApi(activity: {
  caseId?: string;
  caseTitle: string;
  type: string;
  label: string;
}): Promise<void> {
  await postJson('/api/activities', activity);
}

export async function exportRgpdBundleApi(format: 'json' | 'zip'): Promise<Blob | unknown> {
  const token = await ensureSessionToken();
  const res = await fetch(`/api/rgpd/export?format=${format}`, {
    headers: {
      'X-Lexia-Cabinet-Id': currentCabinetId,
      Authorization: `Bearer ${token}`,
    },
  });
  if (!res.ok) throw new Error('Échec de l’export RGPD.');
  if (format === 'zip') {
    return res.blob();
  }
  return res.json();
}

export async function purgeCabinetRgpdApi(): Promise<void> {
  await postJson('/api/rgpd/erasure', {});
}

export async function updateCabinetRetentionApi(retentionDays: number): Promise<void> {
  const token = await ensureSessionToken();
  await fetch('/api/rgpd/retention', {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      'X-Lexia-Cabinet-Id': currentCabinetId,
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ retentionDays }),
  });
}

export async function fetchRgpdIncidentsApi(): Promise<import('../types/lexia').RgpdIncidentItem[]> {
  const token = await ensureSessionToken();
  const res = await fetch('/api/rgpd/incidents', {
    headers: {
      'X-Lexia-Cabinet-Id': currentCabinetId,
      Authorization: `Bearer ${token}`,
    },
  });
  const data = (await res.json().catch(() => ({}))) as { incidents?: any[] };
  return data.incidents || [];
}

export async function createRgpdIncidentApi(input: {
  severity: string;
  title: string;
  description: string;
  cnilNotificationRequired: boolean;
}): Promise<void> {
  await postJson('/api/rgpd/incidents', input);
}

export async function searchLegalConnectorsApi(
  query: string,
  options?: { connectorIds?: string[]; factsDate?: string }
): Promise<{
  descriptors: import('../types/lexia').LegalConnectorDescriptor[];
  results: any[];
}> {
  return postJson('/api/legal-sources/search', { query, ...options });
}

export async function fetchLegalSourceSnapshotsApi(): Promise<any[]> {
  const token = await ensureSessionToken();
  const res = await fetch('/api/legal-sources/snapshots', {
    headers: {
      'X-Lexia-Cabinet-Id': currentCabinetId,
      Authorization: `Bearer ${token}`,
    },
  });
  const data = (await res.json().catch(() => ({}))) as { snapshots?: any[] };
  return data.snapshots || [];
}

export async function setupMfaTotpApi(): Promise<{
  secretBase32: string;
  otpauthUri: string;
  recoveryCodes: string[];
}> {
  return postJson('/api/auth/mfa/setup', {});
}

export async function verifyMfaTotpApi(code: string): Promise<AuthSessionInfo> {
  const res = await postJson<{ session: AuthSessionInfo }>('/api/auth/mfa/verify', { code });
  return res.session;
}

export async function requestPasswordResetApi(email: string): Promise<{ devResetToken?: string }> {
  return postJson('/api/auth/password-reset/request', { email });
}

export async function confirmPasswordResetApi(token: string, newPassword: string): Promise<void> {
  await postJson('/api/auth/password-reset/confirm', { token, newPassword });
}

export async function loginWithFirebaseGoogleApi(idToken: string): Promise<AuthSessionInfo> {
  const res = await postJson<{ session: AuthSessionInfo }>('/api/auth/firebase', {
    idToken,
    cabinetId: currentCabinetId,
  });
  return res.session;
}

export async function logoutCabinetSessionApi(): Promise<void> {
  try {
    await postJson('/api/auth/logout', {});
  } finally {
    clearMemoryAuthToken();
  }
}

export async function fetchProfessionalIdentityApi(): Promise<ProfessionalIdentityBundle> {
  const token = await ensureSessionToken();
  const res = await fetch('/api/profile/professional', {
    headers: {
      'X-Lexia-Cabinet-Id': currentCabinetId,
      Authorization: `Bearer ${token}`,
    },
  });
  const data = (await res.json().catch(() => ({}))) as ProfessionalIdentityBundle & { error?: string };
  if (!res.ok) {
    throw new LexiaApiError(
      data.error || 'Impossible de charger le profil professionnel.',
      res.status
    );
  }
  return data;
}

export async function updateProfessionalIdentityApi(
  payload: ProfessionalIdentityUpdatePayload
): Promise<ProfessionalIdentityBundle> {
  const token = await ensureSessionToken();
  const res = await fetch('/api/profile/professional', {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      'X-Lexia-Cabinet-Id': currentCabinetId,
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as ProfessionalIdentityBundle & { error?: string };
  if (!res.ok) {
    throw new LexiaApiError(
      data.error || "Impossible d'enregistrer l'identité professionnelle.",
      res.status
    );
  }
  return data;
}

export async function deleteCabinetLogoApi(): Promise<ProfessionalIdentityBundle> {
  const token = await ensureSessionToken();
  const res = await fetch('/api/profile/professional/logo', {
    method: 'DELETE',
    headers: {
      'X-Lexia-Cabinet-Id': currentCabinetId,
      Authorization: `Bearer ${token}`,
    },
  });
  const data = (await res.json().catch(() => ({}))) as ProfessionalIdentityBundle & { error?: string };
  if (!res.ok) {
    throw new LexiaApiError(data.error || 'Impossible de supprimer le logo du cabinet.', res.status);
  }
  return data;
}
