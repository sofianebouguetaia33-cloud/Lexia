import { relations } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const rolesPermissions = pgTable('roles_permissions', {
  role: text('role').primaryKey(), // associe | collaborateur | juriste | assistant
  weight: integer('weight').notNull(),
  label: text('label').notNull(),
  permissions: jsonb('permissions').$type<string[]>().notNull().default([]),
});

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull().unique(),
  fullName: text('full_name').notNull(),
  professionalTitle: text('professional_title').notNull().default('Maître'),
  barreau: text('barreau').notNull().default('Barreau non précisé'),
  professionalEmail: text('professional_email'),
  phone: text('phone'),
  address: text('address'),
  toque: text('toque'),
  defaultDomain: text('default_domain').notNull().default('Automatique'),
  passwordHash: text('password_hash'),
  passwordSalt: text('password_salt'),
  authProvider: text('auth_provider').notNull().default('local'), // firebase | oidc | local | preview
  mfaEnabled: boolean('mfa_enabled').notNull().default(false),
  mfaSecretEnc: text('mfa_secret_enc'),
  mfaRecoveryHashes: jsonb('mfa_recovery_hashes').$type<string[]>().notNull().default([]),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const cabinets = pgTable('cabinets', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  legalForm: text('legal_form'),
  barreau: text('barreau').notNull(),
  address: text('address'),
  postalCode: text('postal_code'),
  city: text('city'),
  phone: text('phone'),
  email: text('email'),
  website: text('website'),
  siren: text('siren'),
  toque: text('toque'),
  logoDataUrl: text('logo_data_url'),
  additionalMentions: text('additional_mentions'),
  retentionDays: integer('retention_days').notNull().default(1825),
  requireMfa: boolean('require_mfa').notNull().default(false),
  passwordProtectionEnabled: boolean('password_protection_enabled').notNull().default(false),
  oidcConfig: jsonb('oidc_config').$type<{
    enabled: boolean;
    issuerUrl?: string;
    clientId?: string;
    providerLabel?: string;
  } | null>(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const cabinetMembers = pgTable(
  'cabinet_members',
  {
    id: serial('id').primaryKey(),
    cabinetId: text('cabinet_id')
      .notNull()
      .references(() => cabinets.id, { onDelete: 'cascade' }),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    role: text('role')
      .notNull()
      .references(() => rolesPermissions.role),
    status: text('status').notNull().default('active'), // active | revoked
    invitedByUserId: integer('invited_by_user_id'),
    joinedAt: timestamp('joined_at').defaultNow().notNull(),
    revokedAt: timestamp('revoked_at'),
  },
  (table) => [uniqueIndex('cabinet_members_cab_user_idx').on(table.cabinetId, table.userId)]
);

export const cabinetInvitations = pgTable(
  'cabinet_invitations',
  {
    id: text('id').primaryKey(),
    cabinetId: text('cabinet_id')
      .notNull()
      .references(() => cabinets.id, { onDelete: 'cascade' }),
    email: text('email').notNull(),
    role: text('role')
      .notNull()
      .references(() => rolesPermissions.role),
    tokenHash: text('token_hash').notNull().unique(),
    invitedByUserId: integer('invited_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    status: text('status').notNull().default('pending'), // pending | accepted | revoked | expired
    expiresAt: timestamp('expires_at').notNull(),
    acceptedAt: timestamp('accepted_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('cabinet_invitations_cab_idx').on(table.cabinetId)]
);

export const userSessions = pgTable(
  'user_sessions',
  {
    id: text('id').primaryKey(), // sid
    cabinetId: text('cabinet_id')
      .notNull()
      .references(() => cabinets.id, { onDelete: 'cascade' }),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    role: text('role').notNull(),
    authMode: text('auth_mode').notNull(), // preview_ephemeral | password_protected | firebase_oidc | oidc
    refreshTokenHash: text('refresh_token_hash').notNull(),
    mfaVerified: boolean('mfa_verified').notNull().default(false),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    expiresAt: timestamp('expires_at').notNull(),
    revokedAt: timestamp('revoked_at'),
    lastRefreshedAt: timestamp('last_refreshed_at').defaultNow().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('user_sessions_user_cab_idx').on(table.userId, table.cabinetId)]
);

export const passwordResetTokens = pgTable('password_reset_tokens', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  tokenHash: text('token_hash').notNull().unique(),
  expiresAt: timestamp('expires_at').notNull(),
  usedAt: timestamp('used_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const cases = pgTable(
  'cases',
  {
    id: text('id').primaryKey(),
    cabinetId: text('cabinet_id')
      .notNull()
      .references(() => cabinets.id, { onDelete: 'cascade' }),
    createdByUserId: integer('created_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    reference: text('reference').notNull(),
    title: text('title').notNull(),
    domain: text('domain').notNull(),
    secondaryDomains: jsonb('secondary_domains').$type<string[]>().notNull().default([]),
    jurisdiction: text('jurisdiction').notNull(),
    description: text('description').notNull(),
    status: text('status').notNull().default('nouveau'),
    isDemo: boolean('is_demo').notNull().default(false),
    retentionUntil: timestamp('retention_until'),
    deletedAt: timestamp('deleted_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('cases_cabinet_idx').on(table.cabinetId)]
);

export const caseDocuments = pgTable(
  'case_documents',
  {
    id: text('id').primaryKey(),
    caseId: text('case_id')
      .notNull()
      .references(() => cases.id, { onDelete: 'cascade' }),
    cabinetId: text('cabinet_id')
      .notNull()
      .references(() => cabinets.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    type: text('type').notNull(),
    category: text('category'),
    sizeBytes: integer('size_bytes').notNull(),
    mimeType: text('mime_type').notNull().default('text/plain'),
    sha256: text('sha256'),
    objectKey: text('object_key'),
    storageProvider: text('storage_provider').notNull().default('local_encrypted'),
    currentVersion: integer('current_version').notNull().default(1),
    extractedText: text('extracted_text').notNull(),
    extractionNote: text('extraction_note'),
    injectionWarnings: jsonb('injection_warnings').$type<string[]>().notNull().default([]),
    retentionUntil: timestamp('retention_until'),
    deletedAt: timestamp('deleted_at'),
    addedAt: timestamp('added_at').defaultNow().notNull(),
  },
  (table) => [
    index('case_documents_case_idx').on(table.caseId),
    index('case_documents_cab_idx').on(table.cabinetId),
  ]
);

export const documentVersions = pgTable(
  'document_versions',
  {
    id: text('id').primaryKey(),
    documentId: text('document_id')
      .notNull()
      .references(() => caseDocuments.id, { onDelete: 'cascade' }),
    cabinetId: text('cabinet_id')
      .notNull()
      .references(() => cabinets.id, { onDelete: 'cascade' }),
    versionNumber: integer('version_number').notNull(),
    objectKey: text('object_key').notNull(),
    storageProvider: text('storage_provider').notNull(),
    sizeBytes: integer('size_bytes').notNull(),
    sha256: text('sha256').notNull(),
    mimeType: text('mime_type').notNull(),
    uploadedByUserId: integer('uploaded_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('doc_versions_doc_idx').on(table.documentId)]
);

export const caseAnalyses = pgTable(
  'case_analyses',
  {
    id: text('id').primaryKey(),
    caseId: text('case_id')
      .notNull()
      .references(() => cases.id, { onDelete: 'cascade' }),
    cabinetId: text('cabinet_id')
      .notNull()
      .references(() => cabinets.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull(), // analysis | report | strategy
    angle: text('angle'),
    payload: jsonb('payload').notNull(),
    createdByUserId: integer('created_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('case_analyses_case_kind_idx').on(table.caseId, table.kind)]
);

export const caseDeadlines = pgTable(
  'case_deadlines',
  {
    id: text('id').primaryKey(),
    caseId: text('case_id')
      .notNull()
      .references(() => cases.id, { onDelete: 'cascade' }),
    cabinetId: text('cabinet_id')
      .notNull()
      .references(() => cabinets.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    dueDate: text('due_date').notNull(),
    category: text('category').notNull(),
    sourceDoc: text('source_doc'),
    done: boolean('done').notNull().default(false),
    notes: text('notes'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('case_deadlines_case_idx').on(table.caseId)]
);

export const caseTasks = pgTable(
  'case_tasks',
  {
    id: text('id').primaryKey(),
    caseId: text('case_id')
      .notNull()
      .references(() => cases.id, { onDelete: 'cascade' }),
    cabinetId: text('cabinet_id')
      .notNull()
      .references(() => cabinets.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    assigneeRole: text('assignee_role').notNull(),
    priority: text('priority').notNull(),
    requiresHumanValidation: boolean('requires_human_validation').notNull().default(true),
    done: boolean('done').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('case_tasks_case_idx').on(table.caseId)]
);

export const conversations = pgTable(
  'conversations',
  {
    id: text('id').primaryKey(),
    cabinetId: text('cabinet_id')
      .notNull()
      .references(() => cabinets.id, { onDelete: 'cascade' }),
    userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
    linkedCaseId: text('linked_case_id').references(() => cases.id, { onDelete: 'set null' }),
    title: text('title').notNull(),
    mode: text('mode').notNull().default('general'),
    legalDomain: text('legal_domain'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('conversations_cab_idx').on(table.cabinetId)]
);

export const conversationMessages = pgTable(
  'conversation_messages',
  {
    id: text('id').primaryKey(),
    conversationId: text('conversation_id').references(() => conversations.id, {
      onDelete: 'cascade',
    }),
    caseId: text('case_id').references(() => cases.id, { onDelete: 'cascade' }),
    cabinetId: text('cabinet_id')
      .notNull()
      .references(() => cabinets.id, { onDelete: 'cascade' }),
    role: text('role').notNull(), // user | assistant
    content: text('content').notNull(),
    attachments: jsonb('attachments').$type<unknown[]>(),
    sources: jsonb('sources').$type<unknown[]>(),
    metrics: jsonb('metrics'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('conv_msgs_conv_idx').on(table.conversationId),
    index('conv_msgs_case_idx').on(table.caseId),
  ]
);

export const caseHistory = pgTable(
  'case_history',
  {
    id: text('id').primaryKey(),
    cabinetId: text('cabinet_id')
      .notNull()
      .references(() => cabinets.id, { onDelete: 'cascade' }),
    caseId: text('case_id'),
    caseTitle: text('case_title').notNull(),
    actorUserId: integer('actor_user_id').references(() => users.id, { onDelete: 'set null' }),
    actorRole: text('actor_role').notNull().default('associe'),
    type: text('type').notNull(),
    label: text('label').notNull(),
    diffSummary: jsonb('diff_summary'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('case_history_cab_idx').on(table.cabinetId)]
);

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: text('id').primaryKey(),
    cabinetId: text('cabinet_id').notNull(),
    userId: text('user_id').notNull(),
    userRole: text('user_role').notNull(),
    action: text('action').notNull(),
    outcome: text('outcome').notNull(),
    detail: text('detail').notNull(),
    ipAddress: text('ip_address'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('audit_logs_cab_idx').on(table.cabinetId)]
);

export const rgpdRequests = pgTable('rgpd_requests', {
  id: text('id').primaryKey(),
  cabinetId: text('cabinet_id')
    .notNull()
    .references(() => cabinets.id, { onDelete: 'cascade' }),
  requestedByUserId: integer('requested_by_user_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  requestType: text('request_type').notNull(), // export_zip | export_json | erasure | retention_update
  status: text('status').notNull().default('completed'),
  detail: text('detail').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const rgpdIncidents = pgTable('rgpd_incidents', {
  id: text('id').primaryKey(),
  cabinetId: text('cabinet_id')
    .notNull()
    .references(() => cabinets.id, { onDelete: 'cascade' }),
  severity: text('severity').notNull(), // critique | majeure | mineure
  title: text('title').notNull(),
  description: text('description').notNull(),
  cnilNotificationRequired: boolean('cnil_notification_required').notNull().default(false),
  status: text('status').notNull().default('ouvert'), // ouvert | en_cours | cloture
  reportedByUserId: integer('reported_by_user_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  detectedAt: timestamp('detected_at').defaultNow().notNull(),
  resolvedAt: timestamp('resolved_at'),
});

export const legalSourceSnapshots = pgTable('legal_source_snapshots', {
  id: text('id').primaryKey(),
  connectorId: text('connector_id').notNull(),
  queryHash: text('query_hash').notNull(),
  queryText: text('query_text').notNull(),
  factsDate: text('facts_date'),
  officialUrl: text('official_url').notNull(),
  status: text('status').notNull(),
  hitsPayload: jsonb('hits_payload').notNull(),
  checkedAt: timestamp('checked_at').defaultNow().notNull(),
});

export const cabinetsRelations = relations(cabinets, ({ many }) => ({
  members: many(cabinetMembers),
  cases: many(cases),
  conversations: many(conversations),
}));

export const casesRelations = relations(cases, ({ one, many }) => ({
  cabinet: one(cabinets, {
    fields: [cases.cabinetId],
    references: [cabinets.id],
  }),
  documents: many(caseDocuments),
  deadlines: many(caseDeadlines),
  tasks: many(caseTasks),
  analyses: many(caseAnalyses),
}));
