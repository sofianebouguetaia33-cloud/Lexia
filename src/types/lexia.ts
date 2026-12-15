export type LegalDomain = string;

export type CaseStatus = 'nouveau' | 'en_analyse' | 'analysé' | 'rapport_prêt';

export type DocumentCategory =
  | 'contrat'
  | 'correspondance'
  | 'preuve'
  | 'procédure'
  | 'facture_finance'
  | 'administratif'
  | 'autre';

export type SupportedDocumentType = 'pdf' | 'docx' | 'txt' | 'image' | 'manuel';

export interface CaseDocument {
  id: string;
  name: string;
  type: SupportedDocumentType;
  sizeBytes: number;
  addedAt: string;
  category?: DocumentCategory;
  extractedText: string;
  extractionNote?: string;
  injectionWarnings?: string[];
  sha256?: string;
  currentVersion?: number;
  storageProvider?: 's3' | 'local_encrypted';
}

export interface EpistemicItem {
  statement: string;
  sourceDoc: string;
  sourceQuote: string;
  pageHint?: string;
  verificationNote?: string;
}

export interface TimelineEvent {
  date: string;
  event: string;
  sourceDoc: string;
  sourceQuote: string;
  pageHint?: string;
  status: 'établi' | 'allégué' | 'incertain';
}

export interface ContradictionItem {
  summary: string;
  elementA: {
    doc: string;
    quote: string;
  };
  elementB: {
    doc: string;
    quote: string;
  };
  impact: string;
}

export interface UnfoundInfoItem {
  topic: string;
  reason: string;
}

export interface IncompleteDocItem {
  docName: string;
  issue: string;
  impactOnConclusions: string;
}

export interface CaseAnalysis {
  analyzedAt: string;
  summary: string;
  detectedDomains?: {
    primaryDomain: string;
    secondaryDomains: string[];
    suggestedJurisdiction: string;
  };
  establishedFacts: EpistemicItem[];
  allegedFacts: EpistemicItem[];
  hypotheses: EpistemicItem[];
  deductions: EpistemicItem[];
  timeline: TimelineEvent[];
  contradictions: ContradictionItem[];
  incompleteDocuments: IncompleteDocItem[];
  unfoundInfo: UnfoundInfoItem[];
  missingInfo: string[];
  officialVerificationWarnings: string[];
  entities: {
    parties: string[];
    jurisdictions: string[];
    amounts: string[];
    keyDates: string[];
  };
  limitations: string[];
  metrics?: PerformanceMetrics;
}

export type StrategicAngle =
  | 'defense_client'
  | 'analyse_critique_independante'
  | 'anticipation_adverse';

export interface CaseStrategyAnalysis {
  generatedAt: string;
  angle: StrategicAngle;
  angleLabel: string;
  summary: string;
  pertinentFacts: EpistemicItem[];
  legalQuestions: string[];
  potentiallyApplicableRules: Array<{
    rule: string;
    branch: string;
    temporalNote: string;
    verificationTarget: string;
  }>;
  favorableArguments: Array<{
    argument: string;
    legalBasisOrFact: string;
    strength: 'fort' | 'modéré';
  }>;
  unfavorableArguments: Array<{
    argument: string;
    riskLevel: 'élevé' | 'modéré' | 'faible';
    countermeasure: string;
  }>;
  opponentAnticipatedArguments: Array<{
    argument: string;
    expectedProofOrBasis: string;
    recommendedRebuttal: string;
  }>;
  caseWeaknesses: string[];
  missingProofElements: Array<{
    element: string;
    whyCritical: string;
    howToObtain: string;
  }>;
  legalRisks: Array<{
    risk: string;
    severity: 'critique' | 'modéré' | 'faible';
    mitigation: string;
  }>;
  workstreamsToExplore: Array<{
    title: string;
    priority: 'prioritaire' | 'secondaire' | 'optionnel';
    actionDetail: string;
  }>;
  limitations: string[];
  metrics?: PerformanceMetrics;
}

export type ModelRoutingTier = 'fast' | 'balanced' | 'deep';

export interface PerformanceTimingStep {
  step: string;
  durationMs: number;
}

export interface PerformanceRagStats {
  totalDocs: number;
  totalChunks: number;
  selectedChunks: number;
  originalChars: number;
  sentChars: number;
  reductionPct: number;
  retrievalMs: number;
}

export interface PerformanceMetrics {
  totalMs: number;
  modelUsed: string;
  routingTier: ModelRoutingTier;
  routingReason: string;
  cacheHit?: boolean;
  ttftMs?: number;
  estimatedInputTokens?: number;
  estimatedOutputTokens?: number;
  estimatedCostEur?: number;
  timings: PerformanceTimingStep[];
  ragStats?: PerformanceRagStats;
}

export interface TraceabilityEntry {
  id: string;
  claim: string;
  category:
    | 'fait_établi'
    | 'déclaration'
    | 'hypothèse'
    | 'déduction'
    | 'contradiction';
  sourceDoc: string;
  sourceQuote: string;
  pageHint?: string;
  verifiedInText?: boolean;
}

export interface CriticalReviewAudit {
  secondPassPerformed: boolean;
  absenceOfProofConfusionChecked: boolean;
  incompleteDocConclusionsAvoided: boolean;
  speculativeClaimsFlagged: string[];
  unresolvedContradictions: string[];
  epistemicSeparationVerified: boolean;
  overallReliabilityNote: string;
}

export interface AnalysisReport {
  generatedAt: string;
  title: string;
  sections: {
    I_identification: string;
    II_faits_etablis: string;
    III_declarations_parties: string;
    IV_chronologie: string;
    V_contradictions_incoherences: string;
    VI_qualification_juridique: string;
    VII_questions_droit_applicables: string;
    VIII_points_forts_risques: string;
    IX_pieces_manquantes_verifications: string;
    X_axes_strategie_action: string;
    XI_limites_analyse: string;
  };
  criticalReview: CriticalReviewAudit;
  traceabilityIndex: TraceabilityEntry[];
  metrics?: PerformanceMetrics;
}

export interface CaseDeadline {
  id: string;
  title: string;
  dueDate: string;
  category:
    | 'procédure'
    | 'prescription'
    | 'audience'
    | 'contractuel'
    | 'administratif';
  sourceDoc?: string;
  done: boolean;
  notes?: string;
}

export interface CaseAdminTask {
  id: string;
  title: string;
  assigneeRole: LexiaRole;
  priority: 'haute' | 'normale' | 'basse';
  requiresHumanValidation: boolean;
  done: boolean;
  createdAt: string;
}

export interface ChatAttachment {
  id: string;
  name: string;
  type: 'pdf' | 'docx' | 'txt' | 'image';
  sizeBytes: number;
  extractedText: string;
  injectionWarnings?: string[];
}

export interface ChatSourceLink {
  title: string;
  category: string;
  url?: string;
  kind: 'code_ou_texte' | 'jurisprudence' | 'portail_officiel' | 'piece_dossier';
  note?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  attachments?: ChatAttachment[];
  sources?: ChatSourceLink[];
  metrics?: PerformanceMetrics;
}

export interface LegalCase {
  id: string;
  reference: string;
  title: string;
  domain: LegalDomain;
  secondaryDomains?: string[];
  jurisdiction: string;
  description: string;
  status: CaseStatus;
  createdAt: string;
  updatedAt: string;
  isDemo?: boolean;
  documents: CaseDocument[];
  deadlines: CaseDeadline[];
  adminTasks?: CaseAdminTask[];
  analysis: CaseAnalysis | null;
  report: AnalysisReport | null;
  strategy?: CaseStrategyAnalysis | null;
  chatHistory: ChatMessage[];
}

export interface ConversationThread {
  id: string;
  title: string;
  mode: 'general' | 'research' | 'case' | 'drafting';
  linkedCaseId?: string;
  legalDomain?: string;
  messages: ChatMessage[];
  createdAt: string;
  updatedAt: string;
}

export interface ActivityItem {
  id: string;
  caseId: string;
  caseTitle: string;
  type:
    | 'case_created'
    | 'doc_added'
    | 'analysis_run'
    | 'report_generated'
    | 'strategy_run'
    | 'research_run'
    | 'draft_generated'
    | 'chat_message'
    | 'admin_task';
  label: string;
  createdAt: string;
}

export interface CabinetWorkspace {
  id: string;
  name: string;
  legalForm?: string;
  barreau: string;
  address?: string;
  postalCode?: string;
  city?: string;
  phone?: string;
  email?: string;
  toque?: string;
  website?: string;
  siren?: string;
  logoDataUrl?: string;
  additionalMentions?: string;
  retentionDays?: number;
  requireMfa?: boolean;
  passwordProtectionEnabled?: boolean;
  createdAt: string;
}

export type LexiaRole = 'associe' | 'collaborateur' | 'juriste' | 'assistant';

export interface UserProfile {
  fullName: string;
  professionalTitle?: string;
  barreau: string;
  email: string;
  professionalEmail?: string;
  phone?: string;
  address?: string;
  toque?: string;
  defaultDomain: string;
  role: LexiaRole;
}

export interface ProfessionalIdentityBundle {
  lawyerProfile: UserProfile;
  cabinetIdentity: CabinetWorkspace;
  permissions: {
    canEditCabinet: boolean;
    canEditLawyer: boolean;
  };
  persistedInDb: boolean;
}

export interface ProfessionalIdentityUpdatePayload {
  lawyerProfile?: {
    fullName?: string;
    professionalTitle?: string | null;
    barreau?: string;
    professionalEmail?: string | null;
    phone?: string | null;
    address?: string | null;
    toque?: string | null;
    defaultDomain?: string;
  };
  cabinetIdentity?: {
    name?: string;
    legalForm?: string | null;
    barreau?: string;
    address?: string | null;
    postalCode?: string | null;
    city?: string | null;
    phone?: string | null;
    email?: string | null;
    website?: string | null;
    siren?: string | null;
    toque?: string | null;
    logoDataUrl?: string | null;
    additionalMentions?: string | null;
  };
}

export interface AuthSessionInfo {
  authenticated: boolean;
  sessionId?: string;
  userId: string;
  fullName: string;
  email: string;
  role: LexiaRole;
  cabinetId: string;
  authMode: 'preview_ephemeral' | 'password_protected' | 'firebase_oidc' | 'oidc';
  passwordProtectionEnabled: boolean;
  mfaEnabled?: boolean;
  mfaVerified?: boolean;
  mfaRequired?: boolean;
  expiresAt?: string;
}

export interface CabinetMemberInfo {
  memberId: number;
  userId: number;
  uid: string;
  fullName: string;
  email: string;
  barreau: string;
  role: LexiaRole;
  status: string;
  mfaEnabled: boolean;
  authProvider: string;
  joinedAt: string;
  revokedAt: string | null;
}

export interface CabinetInvitationInfo {
  id: string;
  cabinetId: string;
  email: string;
  role: LexiaRole;
  status: string;
  expiresAt: string;
  acceptedAt: string | null;
  createdAt: string;
}

export interface RgpdIncidentItem {
  id: string;
  cabinetId: string;
  severity: 'critique' | 'majeure' | 'mineure';
  title: string;
  description: string;
  cnilNotificationRequired: boolean;
  status: string;
  detectedAt: string;
  resolvedAt: string | null;
}

export interface SecurityAuditLogEntry {
  id: string;
  timestamp: string;
  cabinetId: string;
  userId: string;
  userRole: LexiaRole;
  action: string;
  outcome: 'allowed' | 'denied' | 'warning';
  detail: string;
}

export interface ConsumptionMetrics {
  totalRequests: number;
  totalInputTokensEst: number;
  totalOutputTokensEst: number;
  totalEstimatedCostEur: number;
  dailyQuotaEur: number;
  remainingBudgetEur: number;
  byTier: Record<ModelRoutingTier, number>;
}

export type DraftDocumentType =
  // Courriers professionnels d'avocat
  | 'courrier_ouverture_dossier'
  | 'courrier_confirmation_prise_en_charge'
  | 'courrier_demande_pieces'
  | 'courrier_accuse_reception'
  | 'courrier_suivi_procedure'
  | 'courrier_reponse_client'
  | 'courrier_mise_en_demeure'
  | 'courrier_confrere'
  | 'courrier_administration'
  | 'courrier_transmission_documents'
  | 'courrier_cloture_dossier'
  | 'courrier_personnalise'
  // Actes et documents juridiques généraux
  | 'courrier_professionnel'
  | 'courrier_reponse'
  | 'projet_contrat_clause'
  | 'conclusions_acte'
  | 'consultation_note'
  | 'synthese_dossier'
  | 'compte_rendu_entretien'
  | 'courrier_administratif';

export interface ProfessionalLetterHeader {
  cabinetName: string;
  cabinetLegalForm?: string;
  cabinetBarreau: string;
  cabinetAddress?: string;
  cabinetPostalCode?: string;
  cabinetCity?: string;
  cabinetPhone?: string;
  cabinetEmail?: string;
  cabinetWebsite?: string;
  cabinetSiren?: string;
  cabinetToque?: string;
  cabinetAdditionalMentions?: string;
  logoDataUrl?: string;
  lawyerName: string;
  lawyerTitle?: string;
  lawyerBarreau: string;
  lawyerPhone?: string;
  lawyerEmail?: string;
  lawyerAddress?: string;
  lawyerToque?: string;
  clientName: string;
  caseReference: string;
  caseTitle?: string;
  recipientName: string;
  recipientAddress: string;
  recipientQuality?: string;
  letterDate: string;
  letterCity: string;
  letterSubject: string;
  ourReference?: string;
  yourReference?: string;
  transmissionMode?: string;
  politeFormula?: string;
  enclosures?: string[];
}

export interface LetterMetadata {
  cabinetName?: string;
  cabinetLegalForm?: string;
  cabinetBarreau?: string;
  cabinetAddress?: string;
  cabinetPostalCode?: string;
  cabinetCity?: string;
  cabinetPhone?: string;
  cabinetEmail?: string;
  cabinetWebsite?: string;
  cabinetSiren?: string;
  cabinetToque?: string;
  cabinetAdditionalMentions?: string;
  logoDataUrl?: string;
  lawyerName?: string;
  lawyerTitle?: string;
  lawyerBarreau?: string;
  lawyerPhone?: string;
  lawyerEmail?: string;
  lawyerAddress?: string;
  lawyerToque?: string;
  clientName?: string;
  caseReference?: string;
  recipientName?: string;
  recipientAddress?: string;
  recipientQuality?: string;
  letterDate?: string;
  letterCity?: string;
  letterSubject?: string;
  transmissionMode?: string;
}

export type TechnicalLevel =
  | 'client_pedagogique'
  | 'professionnel_cabinet'
  | 'juridictionnel_technique';

export interface LegalDraftResult {
  title: string;
  documentType: DraftDocumentType;
  technicalLevel: TechnicalLevel;
  detectedDomains: string[];
  modelUsed: string;
  draftContent: string;
  placeholdersToComplete: string[];
  verificationChecklist: string[];
  limitations: string;
  letterHeader?: ProfessionalLetterHeader;
  metrics?: PerformanceMetrics;
}

export interface LegalResearchAxis {
  branch: string;
  sourceType: string;
  title: string;
  summary: string;
  officialTarget: string;
  officialSearchUrl: string;
  suggestedQuery: string;
  verificationRequired: string;
}

export interface LegalResearchResult {
  detectedDomains: {
    primaryDomain: string;
    secondaryDomains: string[];
    suggestedJurisdiction: string;
    rationale: string;
  };
  temporalAnalysis: {
    factsDateProvided?: string;
    applicableLawNotice: string;
    currentLawComparisonWarning: string;
  };
  researchAxes: LegalResearchAxis[];
  decisionComparison?: {
    comparisonSummary: string;
    convergences: string[];
    divergences: string[];
    scopeLimits: string;
  };
  strategicPoints: string[];
  limitationsAndWarnings: string[];
  metrics?: PerformanceMetrics;
}

export interface LegalConnectorDescriptor {
  id: string;
  name: string;
  category: string;
  status: 'ready_requires_credentials' | 'connected';
  description: string;
  baseUrl: string;
  requiredEnvVars: string[];
}

export interface SystemArchitectureStatus {
  status: string;
  database?: {
    engine: string;
    configured: boolean;
    persistenceMode: string;
  };
  objectStorage?: {
    provider: 's3' | 'local_encrypted';
    s3Configured: boolean;
    bucket: string | null;
    region: string | null;
    endpoint: string | null;
    encryptionAtRest: string;
    maxFileSizeMb: number;
    signedUrlTtlSeconds: number;
  };
  oidcAuth?: {
    configured: boolean;
    issuerUrl: string | null;
    clientId: string | null;
    redirectUri: string | null;
    mfaSupportedViaAcr: boolean;
    firebaseGoogleAuthConfigured: boolean;
  };
  aiProvider: {
    key: string;
    name: string;
    model: string;
    configured: boolean;
    availableProviders: string[];
  };
  privacyAndIsolation: {
    zeroModelTrainingGuarantee: string;
    tenantIsolationHeader: string;
    authEnforcement: string;
    promptInjectionGuard: string;
    storageHonestyNotice: string;
  };
  ragArchitecture: {
    status: string;
    activeMode?: string;
    description: string;
    supportedSources: string[];
  };
  modelRouter?: {
    fast: { model: string; thinking: string; usage: string };
    balanced: { model: string; thinking: string; usage: string };
    deep: { model: string; thinking: string; usage: string };
  };
  cacheMetrics?: {
    totalHits: number;
    totalMisses: number;
    caches: Array<{ name: string; entries: number; hits: number; misses: number }>;
  };
  consumption?: ConsumptionMetrics;
  legalConnectors: LegalConnectorDescriptor[];
}
