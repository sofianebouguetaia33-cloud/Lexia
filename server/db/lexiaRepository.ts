import crypto from 'node:crypto';
import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import { DEMO_CASES } from '../../src/data/demoCases.ts';
import { db, isPostgresConfigured } from '../../src/db/index.ts';
import {
  auditLogs,
  cabinetInvitations,
  cabinetMembers,
  cabinets,
  caseAnalyses,
  caseDeadlines,
  caseDocuments,
  caseHistory,
  caseTasks,
  cases,
  conversationMessages,
  conversations,
  documentVersions,
  legalSourceSnapshots,
  passwordResetTokens,
  rgpdIncidents,
  rgpdRequests,
  rolesPermissions,
  userSessions,
  users,
} from '../../src/db/schema.ts';
import type {
  ActivityItem,
  AnalysisReport,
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
  LegalCase,
  LexiaRole,
  PerformanceMetrics,
  ProfessionalIdentityBundle,
  SecurityAuditLogEntry,
  UserProfile,
} from '../../src/types/lexia.ts';
import { logStructured } from '../observability/logger.ts';
import {
  buildCabinetScopedObjectKey,
  getObjectStorageProvider,
} from '../storage/documentStorage.ts';

function dbError(label: string, error: unknown): Error {
  logStructured('error', 'db_query_failed', {
    label,
    message: error instanceof Error ? error.message : String(error),
  });
  return new Error(`Erreur de base de données (${label}).`, { cause: error });
}

const DEFAULT_ROLES: Array<{
  role: LexiaRole;
  weight: number;
  label: string;
  permissions: string[];
}> = [
  {
    role: 'associe',
    weight: 4,
    label: 'Associé(e)',
    permissions: [
      'cases:read',
      'cases:write',
      'cases:delete',
      'documents:upload',
      'documents:download',
      'documents:delete',
      'ai:analyze',
      'ai:draft',
      'security:audit',
      'cabinet:admin',
      'rgpd:manage',
    ],
  },
  {
    role: 'collaborateur',
    weight: 3,
    label: 'Avocat collaborateur',
    permissions: [
      'cases:read',
      'cases:write',
      'documents:upload',
      'documents:download',
      'ai:analyze',
      'ai:draft',
    ],
  },
  {
    role: 'juriste',
    weight: 2,
    label: 'Juriste',
    permissions: [
      'cases:read',
      'cases:write',
      'documents:upload',
      'documents:download',
      'ai:analyze',
      'ai:draft',
    ],
  },
  {
    role: 'assistant',
    weight: 1,
    label: 'Assistant(e)',
    permissions: ['cases:read', 'documents:upload', 'documents:download', 'deadlines:manage'],
  },
];

let rolesSeeded = false;

export async function ensureRolesSeeded(): Promise<void> {
  if (rolesSeeded || !isPostgresConfigured()) return;
  try {
    for (const r of DEFAULT_ROLES) {
      await db
        .insert(rolesPermissions)
        .values({
          role: r.role,
          weight: r.weight,
          label: r.label,
          permissions: r.permissions,
        })
        .onConflictDoNothing({ target: rolesPermissions.role });
    }
    rolesSeeded = true;
  } catch (error) {
    throw dbError('seed_roles', error);
  }
}

export async function seedDemoCasesIntoCabinet(cabinetId: string): Promise<number> {
  const storage = getObjectStorageProvider();
  let added = 0;

  for (const demo of DEMO_CASES) {
    const existing = await db
      .select({ id: cases.id })
      .from(cases)
      .where(and(eq(cases.id, demo.id), eq(cases.cabinetId, cabinetId)))
      .limit(1);
    if (existing.length > 0) continue;

    // Évite collision PK si un autre cabinet a déjà le même ID démo : préfixer hors cab-principal
    const scopedId = cabinetId === 'cab-principal' ? demo.id : `${cabinetId}-${demo.id}`;
    const alreadyScoped = await db
      .select({ id: cases.id })
      .from(cases)
      .where(eq(cases.id, scopedId))
      .limit(1);
    if (alreadyScoped.length > 0) continue;

    await db.insert(cases).values({
      id: scopedId,
      cabinetId,
      reference: demo.reference,
      title: demo.title,
      domain: demo.domain,
      secondaryDomains: demo.secondaryDomains || [],
      jurisdiction: demo.jurisdiction,
      description: demo.description,
      status: demo.status,
      isDemo: true,
      createdAt: new Date(demo.createdAt),
      updatedAt: new Date(demo.updatedAt),
    });

    for (const doc of demo.documents) {
      const docId = cabinetId === 'cab-principal' ? doc.id : `${cabinetId}-${doc.id}`;
      const buf = Buffer.from(doc.extractedText, 'utf-8');
      const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
      const objectKey = buildCabinetScopedObjectKey({
        cabinetId,
        caseId: scopedId,
        docId,
        version: 1,
        fileName: doc.name,
      });
      const storedMeta = await storage.putObject({
        objectKey,
        body: buf,
        mimeType: 'text/plain',
        cabinetId,
        sha256,
      });

      await db.insert(caseDocuments).values({
        id: docId,
        caseId: scopedId,
        cabinetId,
        name: doc.name,
        type: doc.type,
        category: doc.category || 'autre',
        sizeBytes: buf.length,
        mimeType: storedMeta.mimeType,
        sha256: storedMeta.sha256,
        objectKey: storedMeta.objectKey,
        storageProvider: storedMeta.storageProvider,
        currentVersion: 1,
        extractedText: doc.extractedText,
        extractionNote: doc.extractionNote || null,
        injectionWarnings: doc.injectionWarnings || [],
        addedAt: new Date(doc.addedAt),
      });

      await db.insert(documentVersions).values({
        id: `ver-${docId}-v1`,
        documentId: docId,
        cabinetId,
        versionNumber: 1,
        objectKey: storedMeta.objectKey,
        storageProvider: storedMeta.storageProvider,
        sizeBytes: buf.length,
        sha256: storedMeta.sha256,
        mimeType: storedMeta.mimeType,
      });
    }

    for (const dl of demo.deadlines) {
      const dlId = cabinetId === 'cab-principal' ? dl.id : `${cabinetId}-${dl.id}`;
      await db.insert(caseDeadlines).values({
        id: dlId,
        caseId: scopedId,
        cabinetId,
        title: dl.title,
        dueDate: dl.dueDate,
        category: dl.category,
        sourceDoc: dl.sourceDoc || null,
        done: dl.done,
        notes: dl.notes || null,
      });
    }
    added += 1;
  }

  return added;
}

let cabPrincipalBootDemoSynced = false;

export async function ensureCabinetExists(
  cabinetId: string,
  name?: string,
  barreau?: string
): Promise<typeof cabinets.$inferSelect> {
  if (!isPostgresConfigured()) {
    throw new Error('PostgreSQL non configuré.');
  }
  await ensureRolesSeeded();
  try {
    const existing = await db
      .select()
      .from(cabinets)
      .where(eq(cabinets.id, cabinetId))
      .limit(1);
    if (existing.length > 0) {
      if (cabinetId === 'cab-principal' && !cabPrincipalBootDemoSynced) {
        cabPrincipalBootDemoSynced = true;
        const erasures = await db
          .select({ id: rgpdRequests.id })
          .from(rgpdRequests)
          .where(
            and(eq(rgpdRequests.cabinetId, cabinetId), eq(rgpdRequests.requestType, 'erasure'))
          )
          .limit(1);
        if (erasures.length === 0) {
          await seedDemoCasesIntoCabinet(cabinetId).catch(() => undefined);
        }
      }
      return existing[0];
    }

    const inserted = await db
      .insert(cabinets)
      .values({
        id: cabinetId,
        name:
          name?.trim() ||
          (cabinetId === 'cab-principal' ? 'Cabinet Principal (Démo)' : `Cabinet ${cabinetId}`),
        barreau: barreau?.trim() || 'Barreau de Paris',
        passwordProtectionEnabled: process.env.LEXIA_REQUIRE_PASSWORD === 'true',
      })
      .onConflictDoNothing({ target: cabinets.id })
      .returning();

    const row =
      inserted[0] ||
      (await db.select().from(cabinets).where(eq(cabinets.id, cabinetId)).limit(1))[0];

    if (cabinetId === 'cab-principal') {
      const erasures = await db
        .select({ id: rgpdRequests.id })
        .from(rgpdRequests)
        .where(
          and(eq(rgpdRequests.cabinetId, cabinetId), eq(rgpdRequests.requestType, 'erasure'))
        )
        .limit(1);
      if (erasures.length === 0) {
        await seedDemoCasesIntoCabinet(cabinetId);
      }
    }

    return row;
  } catch (error) {
    throw dbError('ensure_cabinet', error);
  }
}

export async function listCabinetsDb(): Promise<CabinetWorkspace[]> {
  try {
    await ensureCabinetExists('cab-principal');
    const rows = await db.select().from(cabinets).orderBy(cabinets.createdAt);
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      barreau: r.barreau,
      retentionDays: r.retentionDays,
      requireMfa: r.requireMfa,
      passwordProtectionEnabled: r.passwordProtectionEnabled,
      createdAt: r.createdAt.toISOString(),
    }));
  } catch (error) {
    throw dbError('list_cabinets', error);
  }
}

export async function createCabinetDb(input: {
  id?: string;
  name: string;
  barreau: string;
  creatorUserId?: number;
}): Promise<CabinetWorkspace> {
  try {
    await ensureRolesSeeded();
    const id = input.id || `cab-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`;
    const [created] = await db
      .insert(cabinets)
      .values({
        id,
        name: input.name.trim(),
        barreau: input.barreau.trim() || 'Barreau non précisé',
      })
      .returning();

    if (input.creatorUserId) {
      await db
        .insert(cabinetMembers)
        .values({
          cabinetId: created.id,
          userId: input.creatorUserId,
          role: 'associe',
          status: 'active',
        })
        .onConflictDoNothing();
    }

    return {
      id: created.id,
      name: created.name,
      barreau: created.barreau,
      retentionDays: created.retentionDays,
      requireMfa: created.requireMfa,
      passwordProtectionEnabled: created.passwordProtectionEnabled,
      createdAt: created.createdAt.toISOString(),
    };
  } catch (error) {
    throw dbError('create_cabinet', error);
  }
}

function normalizeOptionalText(val: unknown, maxLen = 400): string | null | undefined {
  if (val === undefined) return undefined;
  if (val === null) return null;
  const trimmed = String(val).trim();
  if (!trimmed) return null;
  return trimmed.slice(0, maxLen);
}

export function mapCabinetRowToWorkspace(
  r: typeof cabinets.$inferSelect,
  includePrivateIdentity: boolean
): CabinetWorkspace {
  const base: CabinetWorkspace = {
    id: r.id,
    name: r.name,
    barreau: r.barreau,
    retentionDays: r.retentionDays,
    requireMfa: r.requireMfa,
    passwordProtectionEnabled: r.passwordProtectionEnabled,
    createdAt: r.createdAt.toISOString(),
  };
  if (!includePrivateIdentity) {
    return base;
  }
  return {
    ...base,
    legalForm: r.legalForm || undefined,
    address: r.address || undefined,
    postalCode: r.postalCode || undefined,
    city: r.city || undefined,
    phone: r.phone || undefined,
    email: r.email || undefined,
    website: r.website || undefined,
    siren: r.siren || undefined,
    toque: r.toque || undefined,
    logoDataUrl: r.logoDataUrl || undefined,
    additionalMentions: r.additionalMentions || undefined,
  };
}

export function mapUserRowToProfile(
  row: typeof users.$inferSelect,
  role: LexiaRole
): UserProfile {
  return {
    fullName: row.fullName,
    professionalTitle: row.professionalTitle || 'Maître',
    barreau: row.barreau,
    email: row.email,
    professionalEmail: row.professionalEmail || undefined,
    phone: row.phone || undefined,
    address: row.address || undefined,
    toque: row.toque || undefined,
    defaultDomain: row.defaultDomain || 'Automatique',
    role,
  };
}

export async function upsertUserDb(input: {
  uid: string;
  email: string;
  fullName: string;
  barreau?: string;
  defaultDomain?: string;
  authProvider?: string;
  passwordHash?: string | null;
  passwordSalt?: string | null;
}): Promise<typeof users.$inferSelect> {
  try {
    const cleanEmail = input.email.trim().toLowerCase();
    const isPreview = input.authProvider === 'preview';

    if (isPreview) {
      const existingByUid = await db
        .select()
        .from(users)
        .where(eq(users.uid, input.uid))
        .limit(1);
      if (existingByUid.length > 0) {
        const [touched] = await db
          .update(users)
          .set({ updatedAt: new Date() })
          .where(eq(users.id, existingByUid[0].id))
          .returning();
        return touched;
      }
    }

    const existingByEmail = await db
      .select()
      .from(users)
      .where(eq(users.email, cleanEmail))
      .limit(1);

    if (existingByEmail.length > 0) {
      const existing = existingByEmail[0];
      const [updated] = await db
        .update(users)
        .set({
          fullName: isPreview
            ? existing.fullName
            : input.fullName.trim() || existing.fullName,
          ...(!isPreview && input.barreau ? { barreau: input.barreau } : {}),
          ...(!isPreview && input.defaultDomain ? { defaultDomain: input.defaultDomain } : {}),
          ...(input.passwordHash ? { passwordHash: input.passwordHash } : {}),
          ...(input.passwordSalt ? { passwordSalt: input.passwordSalt } : {}),
          updatedAt: new Date(),
        })
        .where(eq(users.id, existing.id))
        .returning();
      return updated;
    }

    const [created] = await db
      .insert(users)
      .values({
        uid: input.uid,
        email: cleanEmail,
        fullName: input.fullName.trim() || 'Avocat',
        barreau: input.barreau || 'Barreau non précisé',
        defaultDomain: input.defaultDomain || 'Automatique',
        authProvider: input.authProvider || 'local',
        passwordHash: input.passwordHash ?? null,
        passwordSalt: input.passwordSalt ?? null,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email: cleanEmail,
          ...(isPreview ? {} : { fullName: input.fullName.trim() || 'Avocat' }),
          updatedAt: new Date(),
        },
      })
      .returning();

    return created;
  } catch (error) {
    throw dbError('upsert_user', error);
  }
}

export async function getUserByEmailDb(email: string) {
  try {
    const rows = await db
      .select()
      .from(users)
      .where(eq(users.email, email.trim().toLowerCase()))
      .limit(1);
    return rows[0] || null;
  } catch (error) {
    throw dbError('get_user_by_email', error);
  }
}

export async function getUserByIdDb(userId: number) {
  try {
    const rows = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    return rows[0] || null;
  } catch (error) {
    throw dbError('get_user_by_id', error);
  }
}

export async function getCabinetByIdDb(cabinetId: string): Promise<CabinetWorkspace | null> {
  try {
    const rows = await db
      .select()
      .from(cabinets)
      .where(eq(cabinets.id, cabinetId))
      .limit(1);
    if (!rows[0]) return null;
    return mapCabinetRowToWorkspace(rows[0], true);
  } catch (error) {
    throw dbError('get_cabinet_by_id', error);
  }
}

export async function updateCabinetIdentityDb(
  cabinetId: string,
  patch: {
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
  }
): Promise<CabinetWorkspace | null> {
  try {
    await ensureCabinetExists(cabinetId);
    const updates: Record<string, unknown> = { updatedAt: new Date() };
    if (patch.name !== undefined && patch.name.trim()) {
      updates.name = patch.name.trim().slice(0, 200);
    }
    if (patch.barreau !== undefined) {
      updates.barreau = patch.barreau.trim().slice(0, 160) || 'Barreau non précisé';
    }
    if (patch.legalForm !== undefined) updates.legalForm = normalizeOptionalText(patch.legalForm, 80);
    if (patch.address !== undefined) updates.address = normalizeOptionalText(patch.address, 400);
    if (patch.postalCode !== undefined) updates.postalCode = normalizeOptionalText(patch.postalCode, 30);
    if (patch.city !== undefined) updates.city = normalizeOptionalText(patch.city, 120);
    if (patch.phone !== undefined) updates.phone = normalizeOptionalText(patch.phone, 60);
    if (patch.email !== undefined) updates.email = normalizeOptionalText(patch.email, 200);
    if (patch.website !== undefined) updates.website = normalizeOptionalText(patch.website, 250);
    if (patch.siren !== undefined) updates.siren = normalizeOptionalText(patch.siren, 40);
    if (patch.toque !== undefined) updates.toque = normalizeOptionalText(patch.toque, 60);
    if (patch.additionalMentions !== undefined) {
      updates.additionalMentions = normalizeOptionalText(patch.additionalMentions, 1200);
    }
    if (patch.logoDataUrl !== undefined) {
      updates.logoDataUrl = patch.logoDataUrl ? patch.logoDataUrl : null;
    }

    const [updated] = await db
      .update(cabinets)
      .set(updates)
      .where(eq(cabinets.id, cabinetId))
      .returning();

    return updated ? mapCabinetRowToWorkspace(updated, true) : null;
  } catch (error) {
    throw dbError('update_cabinet_identity', error);
  }
}

export async function updateUserProfessionalProfileDb(
  userId: number,
  patch: {
    fullName?: string;
    professionalTitle?: string | null;
    barreau?: string;
    professionalEmail?: string | null;
    phone?: string | null;
    address?: string | null;
    toque?: string | null;
    defaultDomain?: string;
  },
  role: LexiaRole
): Promise<UserProfile | null> {
  try {
    const updates: Record<string, unknown> = { updatedAt: new Date() };
    if (patch.fullName !== undefined && patch.fullName.trim()) {
      updates.fullName = patch.fullName.trim().slice(0, 180);
    }
    if (patch.professionalTitle !== undefined) {
      const cleanTitle = normalizeOptionalText(patch.professionalTitle, 60);
      updates.professionalTitle = cleanTitle || 'Maître';
    }
    if (patch.barreau !== undefined) {
      updates.barreau = patch.barreau.trim().slice(0, 160) || 'Barreau non précisé';
    }
    if (patch.professionalEmail !== undefined) {
      updates.professionalEmail = normalizeOptionalText(patch.professionalEmail, 200);
    }
    if (patch.phone !== undefined) updates.phone = normalizeOptionalText(patch.phone, 60);
    if (patch.address !== undefined) updates.address = normalizeOptionalText(patch.address, 400);
    if (patch.toque !== undefined) updates.toque = normalizeOptionalText(patch.toque, 60);
    if (patch.defaultDomain !== undefined && patch.defaultDomain.trim()) {
      updates.defaultDomain = patch.defaultDomain.trim().slice(0, 120);
    }

    const [updated] = await db
      .update(users)
      .set(updates)
      .where(eq(users.id, userId))
      .returning();

    return updated ? mapUserRowToProfile(updated, role) : null;
  } catch (error) {
    throw dbError('update_user_professional_profile', error);
  }
}

export async function getProfessionalIdentityBundleDb(
  cabinetId: string,
  dbUserId: number | undefined,
  sessionContext: {
    role: LexiaRole;
    fullName: string;
    email: string;
  }
): Promise<ProfessionalIdentityBundle> {
  try {
    await ensureCabinetExists(cabinetId);
    const cab = await getCabinetByIdDb(cabinetId);
    if (!cab) {
      throw new Error('Cabinet introuvable.');
    }

    let lawyerProfile: UserProfile = {
      fullName: sessionContext.fullName,
      professionalTitle: 'Maître',
      barreau: cab.barreau,
      email: sessionContext.email,
      defaultDomain: 'Automatique',
      role: sessionContext.role,
    };

    if (dbUserId) {
      const userRow = await getUserByIdDb(dbUserId);
      if (userRow) {
        lawyerProfile = mapUserRowToProfile(userRow, sessionContext.role);
      }
    }

    return {
      lawyerProfile,
      cabinetIdentity: cab,
      permissions: {
        canEditCabinet: sessionContext.role === 'associe',
        canEditLawyer: true,
      },
      persistedInDb: true,
    };
  } catch (error) {
    throw dbError('get_professional_identity_bundle', error);
  }
}

export async function setCabinetPasswordProtectionDb(cabinetId: string, enabled: boolean) {
  try {
    await db
      .update(cabinets)
      .set({ passwordProtectionEnabled: enabled, updatedAt: new Date() })
      .where(eq(cabinets.id, cabinetId));
  } catch (error) {
    throw dbError('set_cabinet_pw_protection', error);
  }
}

export async function upsertCabinetMemberDb(input: {
  cabinetId: string;
  userId: number;
  role: LexiaRole;
  invitedByUserId?: number;
}) {
  try {
    await ensureCabinetExists(input.cabinetId);
    const [row] = await db
      .insert(cabinetMembers)
      .values({
        cabinetId: input.cabinetId,
        userId: input.userId,
        role: input.role,
        status: 'active',
        invitedByUserId: input.invitedByUserId ?? null,
      })
      .onConflictDoUpdate({
        target: [cabinetMembers.cabinetId, cabinetMembers.userId],
        set: {
          role: input.role,
          status: 'active',
          revokedAt: null,
        },
      })
      .returning();
    return row;
  } catch (error) {
    throw dbError('upsert_cabinet_member', error);
  }
}

export async function getCabinetMembershipDb(cabinetId: string, userId: number) {
  try {
    const rows = await db
      .select()
      .from(cabinetMembers)
      .where(
        and(eq(cabinetMembers.cabinetId, cabinetId), eq(cabinetMembers.userId, userId))
      )
      .limit(1);
    return rows[0] || null;
  } catch (error) {
    throw dbError('get_cabinet_membership', error);
  }
}

export async function listCabinetMembersDb(cabinetId: string) {
  try {
    const rows = await db
      .select({
        memberId: cabinetMembers.id,
        userId: users.id,
        uid: users.uid,
        fullName: users.fullName,
        email: users.email,
        barreau: users.barreau,
        role: cabinetMembers.role,
        status: cabinetMembers.status,
        mfaEnabled: users.mfaEnabled,
        authProvider: users.authProvider,
        joinedAt: cabinetMembers.joinedAt,
        revokedAt: cabinetMembers.revokedAt,
      })
      .from(cabinetMembers)
      .innerJoin(users, eq(cabinetMembers.userId, users.id))
      .where(eq(cabinetMembers.cabinetId, cabinetId))
      .orderBy(cabinetMembers.joinedAt);

    return rows.map((r) => ({
      ...r,
      joinedAt: r.joinedAt.toISOString(),
      revokedAt: r.revokedAt ? r.revokedAt.toISOString() : null,
    }));
  } catch (error) {
    throw dbError('list_cabinet_members', error);
  }
}

export async function updateCabinetMemberRoleDb(
  cabinetId: string,
  targetUserId: number,
  role: LexiaRole
) {
  try {
    const [updated] = await db
      .update(cabinetMembers)
      .set({ role })
      .where(
        and(eq(cabinetMembers.cabinetId, cabinetId), eq(cabinetMembers.userId, targetUserId))
      )
      .returning();
    return updated || null;
  } catch (error) {
    throw dbError('update_member_role', error);
  }
}

export async function revokeCabinetMemberDb(cabinetId: string, targetUserId: number) {
  try {
    const [updated] = await db
      .update(cabinetMembers)
      .set({ status: 'revoked', revokedAt: new Date() })
      .where(
        and(eq(cabinetMembers.cabinetId, cabinetId), eq(cabinetMembers.userId, targetUserId))
      )
      .returning();
    await db
      .update(userSessions)
      .set({ revokedAt: new Date() })
      .where(
        and(
          eq(userSessions.cabinetId, cabinetId),
          eq(userSessions.userId, targetUserId),
          isNull(userSessions.revokedAt)
        )
      );
    return updated || null;
  } catch (error) {
    throw dbError('revoke_cabinet_member', error);
  }
}

export async function createCabinetInvitationDb(input: {
  cabinetId: string;
  email: string;
  role: LexiaRole;
  invitedByUserId?: number;
  expiresHours?: number;
}) {
  try {
    await ensureCabinetExists(input.cabinetId);
    const rawToken = crypto.randomBytes(24).toString('base64url');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const id = `inv-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
    const expiresAt = new Date(Date.now() + (input.expiresHours || 168) * 3600_000);

    const [created] = await db
      .insert(cabinetInvitations)
      .values({
        id,
        cabinetId: input.cabinetId,
        email: input.email.trim().toLowerCase(),
        role: input.role,
        tokenHash,
        invitedByUserId: input.invitedByUserId ?? null,
        status: 'pending',
        expiresAt,
      })
      .returning();

    return {
      invitation: {
        id: created.id,
        cabinetId: created.cabinetId,
        email: created.email,
        role: created.role as LexiaRole,
        status: created.status,
        expiresAt: created.expiresAt.toISOString(),
        createdAt: created.createdAt.toISOString(),
      },
      inviteToken: rawToken,
    };
  } catch (error) {
    throw dbError('create_invitation', error);
  }
}

export async function listCabinetInvitationsDb(cabinetId: string) {
  try {
    const rows = await db
      .select()
      .from(cabinetInvitations)
      .where(eq(cabinetInvitations.cabinetId, cabinetId))
      .orderBy(desc(cabinetInvitations.createdAt));

    return rows.map((r) => ({
      id: r.id,
      cabinetId: r.cabinetId,
      email: r.email,
      role: r.role as LexiaRole,
      status:
        r.status === 'pending' && r.expiresAt.getTime() < Date.now() ? 'expired' : r.status,
      expiresAt: r.expiresAt.toISOString(),
      acceptedAt: r.acceptedAt ? r.acceptedAt.toISOString() : null,
      createdAt: r.createdAt.toISOString(),
    }));
  } catch (error) {
    throw dbError('list_invitations', error);
  }
}

export async function acceptCabinetInvitationDb(input: {
  inviteToken: string;
  userId: number;
  userEmail: string;
}) {
  try {
    const tokenHash = crypto.createHash('sha256').update(input.inviteToken.trim()).digest('hex');
    const rows = await db
      .select()
      .from(cabinetInvitations)
      .where(eq(cabinetInvitations.tokenHash, tokenHash))
      .limit(1);
    const inv = rows[0];
    if (!inv || inv.status !== 'pending') {
      throw new Error('Invitation invalide ou déjà utilisée.');
    }
    if (inv.expiresAt.getTime() < Date.now()) {
      await db
        .update(cabinetInvitations)
        .set({ status: 'expired' })
        .where(eq(cabinetInvitations.id, inv.id));
      throw new Error('Invitation expirée.');
    }
    if (inv.email.toLowerCase() !== input.userEmail.trim().toLowerCase()) {
      throw new Error("L'adresse courriel ne correspond pas à l'invitation.");
    }

    await upsertCabinetMemberDb({
      cabinetId: inv.cabinetId,
      userId: input.userId,
      role: inv.role as LexiaRole,
      invitedByUserId: inv.invitedByUserId ?? undefined,
    });

    await db
      .update(cabinetInvitations)
      .set({ status: 'accepted', acceptedAt: new Date() })
      .where(eq(cabinetInvitations.id, inv.id));

    return { cabinetId: inv.cabinetId, role: inv.role as LexiaRole };
  } catch (error) {
    if (error instanceof Error && error.message.includes('Invitation')) throw error;
    throw dbError('accept_invitation', error);
  }
}

// ==================== SESSIONS PERSISTANTES & MFA ====================

export async function createUserSessionDb(input: {
  sessionId: string;
  cabinetId: string;
  userId: number;
  role: LexiaRole;
  authMode: string;
  mfaVerified: boolean;
  ttlMs: number;
  ipAddress?: string;
  userAgent?: string;
}): Promise<{ refreshToken: string; expiresAt: Date }> {
  try {
    const refreshToken = crypto.randomBytes(32).toString('base64url');
    const refreshTokenHash = crypto.createHash('sha256').update(refreshToken).digest('hex');
    const expiresAt = new Date(Date.now() + input.ttlMs);

    await db.insert(userSessions).values({
      id: input.sessionId,
      cabinetId: input.cabinetId,
      userId: input.userId,
      role: input.role,
      authMode: input.authMode,
      refreshTokenHash,
      mfaVerified: input.mfaVerified,
      ipAddress: input.ipAddress || null,
      userAgent: input.userAgent?.slice(0, 180) || null,
      expiresAt,
    });

    return { refreshToken, expiresAt };
  } catch (error) {
    throw dbError('create_session', error);
  }
}

export async function getUserSessionDb(sessionId: string) {
  try {
    const rows = await db
      .select()
      .from(userSessions)
      .where(eq(userSessions.id, sessionId))
      .limit(1);
    return rows[0] || null;
  } catch (error) {
    throw dbError('get_session', error);
  }
}

export async function rotateUserSessionDb(
  sessionId: string,
  providedRefreshToken: string,
  newTtlMs: number
): Promise<{
  session: typeof userSessions.$inferSelect;
  user: typeof users.$inferSelect;
  newRefreshToken: string;
} | null> {
  try {
    const existing = await getUserSessionDb(sessionId);
    if (!existing || existing.revokedAt || existing.expiresAt.getTime() < Date.now()) {
      return null;
    }
    const providedHash = crypto
      .createHash('sha256')
      .update(providedRefreshToken.trim())
      .digest('hex');
    if (
      providedHash.length !== existing.refreshTokenHash.length ||
      !crypto.timingSafeEqual(Buffer.from(providedHash), Buffer.from(existing.refreshTokenHash))
    ) {
      return null;
    }

    const user = await getUserByIdDb(existing.userId);
    if (!user || !user.isActive) return null;

    const newRefreshToken = crypto.randomBytes(32).toString('base64url');
    const newHash = crypto.createHash('sha256').update(newRefreshToken).digest('hex');
    const [updated] = await db
      .update(userSessions)
      .set({
        refreshTokenHash: newHash,
        expiresAt: new Date(Date.now() + newTtlMs),
        lastRefreshedAt: new Date(),
      })
      .where(eq(userSessions.id, sessionId))
      .returning();

    return { session: updated, user, newRefreshToken };
  } catch (error) {
    throw dbError('rotate_session', error);
  }
}

export async function markSessionMfaVerifiedDb(sessionId: string) {
  try {
    await db
      .update(userSessions)
      .set({ mfaVerified: true })
      .where(eq(userSessions.id, sessionId));
  } catch (error) {
    throw dbError('mark_session_mfa', error);
  }
}

export async function revokeUserSessionDb(sessionId: string) {
  try {
    await db
      .update(userSessions)
      .set({ revokedAt: new Date() })
      .where(eq(userSessions.id, sessionId));
  } catch (error) {
    throw dbError('revoke_session', error);
  }
}

export async function revokeAllUserSessionsDb(userId: number) {
  try {
    await db
      .update(userSessions)
      .set({ revokedAt: new Date() })
      .where(and(eq(userSessions.userId, userId), isNull(userSessions.revokedAt)));
  } catch (error) {
    throw dbError('revoke_all_user_sessions', error);
  }
}

export async function updateUserMfaDb(
  userId: number,
  input: { mfaEnabled: boolean; mfaSecretEnc: string | null; mfaRecoveryHashes?: string[] }
) {
  try {
    await db
      .update(users)
      .set({
        mfaEnabled: input.mfaEnabled,
        mfaSecretEnc: input.mfaSecretEnc,
        ...(input.mfaRecoveryHashes ? { mfaRecoveryHashes: input.mfaRecoveryHashes } : {}),
        updatedAt: new Date(),
      })
      .where(eq(users.id, userId));
  } catch (error) {
    throw dbError('update_user_mfa', error);
  }
}

export async function createPasswordResetTokenDb(userId: number): Promise<string> {
  try {
    const rawToken = crypto.randomBytes(24).toString('base64url');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const expiresAt = new Date(Date.now() + 15 * 60_000);
    await db.insert(passwordResetTokens).values({
      userId,
      tokenHash,
      expiresAt,
    });
    return rawToken;
  } catch (error) {
    throw dbError('create_pw_reset', error);
  }
}

export async function consumePasswordResetTokenDb(
  rawToken: string,
  newPasswordHash: string,
  newPasswordSalt: string
): Promise<number> {
  try {
    const tokenHash = crypto.createHash('sha256').update(rawToken.trim()).digest('hex');
    const rows = await db
      .select()
      .from(passwordResetTokens)
      .where(eq(passwordResetTokens.tokenHash, tokenHash))
      .limit(1);
    const tok = rows[0];
    if (!tok || tok.usedAt || tok.expiresAt.getTime() < Date.now()) {
      throw new Error('Jeton de réinitialisation invalide ou expiré.');
    }

    await db
      .update(passwordResetTokens)
      .set({ usedAt: new Date() })
      .where(eq(passwordResetTokens.id, tok.id));

    await db
      .update(users)
      .set({
        passwordHash: newPasswordHash,
        passwordSalt: newPasswordSalt,
        updatedAt: new Date(),
      })
      .where(eq(users.id, tok.userId));

    await revokeAllUserSessionsDb(tok.userId);
    return tok.userId;
  } catch (error) {
    if (error instanceof Error && error.message.includes('Jeton de réinitialisation')) throw error;
    throw dbError('consume_pw_reset', error);
  }
}

// ==================== AUDIT LOGS & HISTORIQUE ====================

export async function insertAuditLogDb(entry: SecurityAuditLogEntry & { ipAddress?: string }) {
  if (!isPostgresConfigured()) return;
  try {
    await db.insert(auditLogs).values({
      id: entry.id,
      cabinetId: entry.cabinetId,
      userId: entry.userId,
      userRole: entry.userRole,
      action: entry.action,
      outcome: entry.outcome,
      detail: entry.detail,
      ipAddress: entry.ipAddress || null,
      createdAt: new Date(entry.timestamp),
    });
  } catch (error) {
    logStructured('warn', 'audit_log_db_insert_failed', {
      message: error instanceof Error ? error.message : String(error),
    });
  }
}

export async function listAuditLogsDb(
  cabinetId: string,
  limit = 80
): Promise<SecurityAuditLogEntry[]> {
  try {
    const rows = await db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.cabinetId, cabinetId))
      .orderBy(desc(auditLogs.createdAt))
      .limit(limit);
    return rows.map((r) => ({
      id: r.id,
      timestamp: r.createdAt.toISOString(),
      cabinetId: r.cabinetId,
      userId: r.userId,
      userRole: r.userRole as LexiaRole,
      action: r.action,
      outcome: r.outcome as SecurityAuditLogEntry['outcome'],
      detail: r.detail,
    }));
  } catch (error) {
    throw dbError('list_audit_logs', error);
  }
}

export async function recordCaseHistoryDb(input: {
  cabinetId: string;
  caseId?: string;
  caseTitle: string;
  actorUserId?: number;
  actorRole: LexiaRole;
  type: ActivityItem['type'] | string;
  label: string;
  diffSummary?: Record<string, unknown>;
}): Promise<ActivityItem> {
  try {
    await ensureCabinetExists(input.cabinetId);
    const id = `act-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`;
    const [row] = await db
      .insert(caseHistory)
      .values({
        id,
        cabinetId: input.cabinetId,
        caseId: input.caseId || null,
        caseTitle: input.caseTitle,
        actorUserId: input.actorUserId ?? null,
        actorRole: input.actorRole,
        type: input.type,
        label: input.label,
        diffSummary: input.diffSummary ?? null,
      })
      .returning();

    return {
      id: row.id,
      caseId: row.caseId || '',
      caseTitle: row.caseTitle,
      type: row.type as ActivityItem['type'],
      label: row.label,
      createdAt: row.createdAt.toISOString(),
    };
  } catch (error) {
    throw dbError('record_case_history', error);
  }
}

export async function listActivitiesDb(cabinetId: string, limit = 80): Promise<ActivityItem[]> {
  try {
    const rows = await db
      .select()
      .from(caseHistory)
      .where(eq(caseHistory.cabinetId, cabinetId))
      .orderBy(desc(caseHistory.createdAt))
      .limit(limit);
    return rows.map((r) => ({
      id: r.id,
      caseId: r.caseId || '',
      caseTitle: r.caseTitle,
      type: r.type as ActivityItem['type'],
      label: r.label,
      createdAt: r.createdAt.toISOString(),
    }));
  } catch (error) {
    throw dbError('list_activities', error);
  }
}

// ==================== DOSSIERS, PIÈCES, ANALYSES, DÉLAIS ====================

async function hydrateCases(
  cabinetId: string,
  caseRows: Array<typeof cases.$inferSelect>
): Promise<LegalCase[]> {
  if (caseRows.length === 0) return [];

  const [docRows, dlRows, taskRows, analysisRows, chatRows] = await Promise.all([
    db
      .select()
      .from(caseDocuments)
      .where(and(eq(caseDocuments.cabinetId, cabinetId), isNull(caseDocuments.deletedAt)))
      .orderBy(caseDocuments.addedAt),
    db
      .select()
      .from(caseDeadlines)
      .where(eq(caseDeadlines.cabinetId, cabinetId))
      .orderBy(caseDeadlines.dueDate),
    db
      .select()
      .from(caseTasks)
      .where(eq(caseTasks.cabinetId, cabinetId))
      .orderBy(caseTasks.createdAt),
    db
      .select()
      .from(caseAnalyses)
      .where(eq(caseAnalyses.cabinetId, cabinetId))
      .orderBy(desc(caseAnalyses.createdAt)),
    db
      .select()
      .from(conversationMessages)
      .where(eq(conversationMessages.cabinetId, cabinetId))
      .orderBy(conversationMessages.createdAt),
  ]);

  return caseRows.map((c) => {
    const docs: CaseDocument[] = docRows
      .filter((d) => d.caseId === c.id)
      .map((d) => ({
        id: d.id,
        name: d.name,
        type: d.type as CaseDocument['type'],
        sizeBytes: d.sizeBytes,
        addedAt: d.addedAt.toISOString(),
        category: (d.category as DocumentCategory) || undefined,
        extractedText: d.extractedText,
        extractionNote: d.extractionNote || undefined,
        injectionWarnings: d.injectionWarnings || [],
        sha256: d.sha256 || undefined,
        currentVersion: d.currentVersion,
        storageProvider: d.storageProvider as CaseDocument['storageProvider'],
      }));

    const deadlines: CaseDeadline[] = dlRows
      .filter((dl) => dl.caseId === c.id)
      .map((dl) => ({
        id: dl.id,
        title: dl.title,
        dueDate: dl.dueDate,
        category: dl.category as CaseDeadline['category'],
        sourceDoc: dl.sourceDoc || undefined,
        done: dl.done,
        notes: dl.notes || undefined,
      }));

    const adminTasks: CaseAdminTask[] = taskRows
      .filter((t) => t.caseId === c.id)
      .map((t) => ({
        id: t.id,
        title: t.title,
        assigneeRole: t.assigneeRole as LexiaRole,
        priority: t.priority as CaseAdminTask['priority'],
        requiresHumanValidation: t.requiresHumanValidation,
        done: t.done,
        createdAt: t.createdAt.toISOString(),
      }));

    const latestAnalysis = analysisRows.find((a) => a.caseId === c.id && a.kind === 'analysis');
    const latestReport = analysisRows.find((a) => a.caseId === c.id && a.kind === 'report');
    const latestStrategy = analysisRows.find((a) => a.caseId === c.id && a.kind === 'strategy');

    const chatHistory: ChatMessage[] = chatRows
      .filter((m) => m.caseId === c.id)
      .map((m) => ({
        id: m.id,
        role: m.role as 'user' | 'assistant',
        content: m.content,
        createdAt: m.createdAt.toISOString(),
        attachments: (m.attachments as ChatAttachment[] | null) || undefined,
        sources: (m.sources as ChatSourceLink[] | null) || undefined,
        metrics: (m.metrics as PerformanceMetrics | null) || undefined,
      }));

    return {
      id: c.id,
      reference: c.reference,
      title: c.title,
      domain: c.domain,
      secondaryDomains: c.secondaryDomains || [],
      jurisdiction: c.jurisdiction,
      description: c.description,
      status: c.status as LegalCase['status'],
      createdAt: c.createdAt.toISOString(),
      updatedAt: c.updatedAt.toISOString(),
      isDemo: c.isDemo,
      documents: docs,
      deadlines,
      adminTasks,
      analysis: (latestAnalysis?.payload as CaseAnalysis) || null,
      report: (latestReport?.payload as AnalysisReport) || null,
      strategy: (latestStrategy?.payload as CaseStrategyAnalysis) || null,
      chatHistory,
    };
  });
}

export async function listCasesForCabinetDb(cabinetId: string): Promise<LegalCase[]> {
  try {
    await ensureCabinetExists(cabinetId);
    const rows = await db
      .select()
      .from(cases)
      .where(and(eq(cases.cabinetId, cabinetId), isNull(cases.deletedAt)))
      .orderBy(desc(cases.updatedAt));
    return hydrateCases(cabinetId, rows);
  } catch (error) {
    throw dbError('list_cases', error);
  }
}

export async function getCaseByIdDb(cabinetId: string, caseId: string): Promise<LegalCase | null> {
  try {
    const rows = await db
      .select()
      .from(cases)
      .where(and(eq(cases.id, caseId), eq(cases.cabinetId, cabinetId), isNull(cases.deletedAt)))
      .limit(1);
    if (rows.length === 0) return null;
    const hydrated = await hydrateCases(cabinetId, rows);
    return hydrated[0] || null;
  } catch (error) {
    throw dbError('get_case_by_id', error);
  }
}

export async function createCaseDb(input: {
  cabinetId: string;
  actorUserId?: number;
  actorRole: LexiaRole;
  title: string;
  reference?: string;
  domain: string;
  secondaryDomains?: string[];
  jurisdiction: string;
  description: string;
}): Promise<LegalCase> {
  try {
    const cab = await ensureCabinetExists(input.cabinetId);
    const countRows = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(cases)
      .where(eq(cases.cabinetId, input.cabinetId));
    const count = countRows[0]?.count || 0;
    const autoRef = `LEX-${new Date().getFullYear()}-${String(count + 101)}`;
    const id = `case-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`;
    const retentionUntil = new Date(Date.now() + cab.retentionDays * 86_400_000);

    const [created] = await db
      .insert(cases)
      .values({
        id,
        cabinetId: input.cabinetId,
        createdByUserId: input.actorUserId ?? null,
        reference: input.reference?.trim() || autoRef,
        title: input.title.trim(),
        domain: input.domain,
        secondaryDomains: input.secondaryDomains || [],
        jurisdiction: input.jurisdiction.trim() || 'Tribunal judiciaire',
        description: input.description.trim(),
        status: 'nouveau',
        retentionUntil,
      })
      .returning();

    await recordCaseHistoryDb({
      cabinetId: input.cabinetId,
      caseId: created.id,
      caseTitle: created.title,
      actorUserId: input.actorUserId,
      actorRole: input.actorRole,
      type: 'case_created',
      label: 'Dossier créé et persisté en base PostgreSQL',
    });

    const full = await getCaseByIdDb(input.cabinetId, created.id);
    if (!full) throw new Error('Dossier introuvable après création.');
    return full;
  } catch (error) {
    throw dbError('create_case', error);
  }
}

export async function updateCaseDetailsDb(input: {
  cabinetId: string;
  caseId: string;
  actorUserId?: number;
  actorRole: LexiaRole;
  patch: Partial<
    Pick<
      LegalCase,
      'title' | 'reference' | 'domain' | 'secondaryDomains' | 'jurisdiction' | 'description'
    >
  >;
}): Promise<LegalCase | null> {
  try {
    const [updated] = await db
      .update(cases)
      .set({
        ...(input.patch.title !== undefined ? { title: input.patch.title.trim() } : {}),
        ...(input.patch.reference !== undefined ? { reference: input.patch.reference.trim() } : {}),
        ...(input.patch.domain !== undefined ? { domain: input.patch.domain } : {}),
        ...(input.patch.secondaryDomains !== undefined
          ? { secondaryDomains: input.patch.secondaryDomains }
          : {}),
        ...(input.patch.jurisdiction !== undefined
          ? { jurisdiction: input.patch.jurisdiction.trim() }
          : {}),
        ...(input.patch.description !== undefined
          ? { description: input.patch.description.trim() }
          : {}),
        updatedAt: new Date(),
      })
      .where(
        and(eq(cases.id, input.caseId), eq(cases.cabinetId, input.cabinetId), isNull(cases.deletedAt))
      )
      .returning();

    if (!updated) return null;

    await recordCaseHistoryDb({
      cabinetId: input.cabinetId,
      caseId: updated.id,
      caseTitle: updated.title,
      actorUserId: input.actorUserId,
      actorRole: input.actorRole,
      type: 'case_updated',
      label: 'Métadonnées du dossier mises à jour',
      diffSummary: { fields: Object.keys(input.patch) },
    });

    return getCaseByIdDb(input.cabinetId, updated.id);
  } catch (error) {
    throw dbError('update_case_details', error);
  }
}

export async function deleteCaseDb(cabinetId: string, caseId: string): Promise<boolean> {
  try {
    const docs = await db
      .select()
      .from(caseDocuments)
      .where(and(eq(caseDocuments.caseId, caseId), eq(caseDocuments.cabinetId, cabinetId)));
    const versions = await db
      .select()
      .from(documentVersions)
      .where(eq(documentVersions.cabinetId, cabinetId));
    const docIds = new Set(docs.map((d) => d.id));
    const storage = getObjectStorageProvider();
    for (const v of versions) {
      if (docIds.has(v.documentId)) {
        await storage.deleteObject(v.objectKey).catch(() => undefined);
      }
    }

    const deleted = await db
      .delete(cases)
      .where(and(eq(cases.id, caseId), eq(cases.cabinetId, cabinetId)))
      .returning({ id: cases.id });
    return deleted.length > 0;
  } catch (error) {
    throw dbError('delete_case', error);
  }
}

export async function addCaseDocumentDb(input: {
  cabinetId: string;
  caseId: string;
  actorUserId?: number;
  actorRole: LexiaRole;
  doc: CaseDocument;
  rawBuffer?: Buffer;
  mimeType?: string;
}): Promise<CaseDocument | null> {
  try {
    const targetCase = await db
      .select()
      .from(cases)
      .where(
        and(eq(cases.id, input.caseId), eq(cases.cabinetId, input.cabinetId), isNull(cases.deletedAt))
      )
      .limit(1);
    if (targetCase.length === 0) return null;

    const storage = getObjectStorageProvider();
    const rawBuf = input.rawBuffer || Buffer.from(input.doc.extractedText || '', 'utf-8');
    const sha256 = crypto.createHash('sha256').update(rawBuf).digest('hex');

    // Vérifier si une pièce portant le même nom existe déjà -> nouvelle version !
    const existingDocRows = await db
      .select()
      .from(caseDocuments)
      .where(
        and(
          eq(caseDocuments.caseId, input.caseId),
          eq(caseDocuments.cabinetId, input.cabinetId),
          eq(caseDocuments.name, input.doc.name),
          isNull(caseDocuments.deletedAt)
        )
      )
      .limit(1);

    const docId = existingDocRows[0]?.id || input.doc.id;
    const nextVersion = existingDocRows[0] ? existingDocRows[0].currentVersion + 1 : 1;

    const objectKey = buildCabinetScopedObjectKey({
      cabinetId: input.cabinetId,
      caseId: input.caseId,
      docId,
      version: nextVersion,
      fileName: input.doc.name,
    });

    const stored = await storage.putObject({
      objectKey,
      body: rawBuf,
      mimeType: input.mimeType || 'text/plain',
      cabinetId: input.cabinetId,
      sha256,
    });

    if (existingDocRows[0]) {
      await db
        .update(caseDocuments)
        .set({
          sizeBytes: stored.sizeBytes,
          mimeType: stored.mimeType,
          sha256: stored.sha256,
          objectKey: stored.objectKey,
          storageProvider: stored.storageProvider,
          currentVersion: nextVersion,
          extractedText: input.doc.extractedText,
          extractionNote: input.doc.extractionNote || null,
          injectionWarnings: input.doc.injectionWarnings || [],
        })
        .where(eq(caseDocuments.id, docId));
    } else {
      await db.insert(caseDocuments).values({
        id: docId,
        caseId: input.caseId,
        cabinetId: input.cabinetId,
        name: input.doc.name,
        type: input.doc.type,
        category: input.doc.category || null,
        sizeBytes: stored.sizeBytes,
        mimeType: stored.mimeType,
        sha256: stored.sha256,
        objectKey: stored.objectKey,
        storageProvider: stored.storageProvider,
        currentVersion: 1,
        extractedText: input.doc.extractedText,
        extractionNote: input.doc.extractionNote || null,
        injectionWarnings: input.doc.injectionWarnings || [],
        retentionUntil: targetCase[0].retentionUntil,
      });
    }

    await db.insert(documentVersions).values({
      id: `ver-${docId}-v${nextVersion}-${crypto.randomBytes(2).toString('hex')}`,
      documentId: docId,
      cabinetId: input.cabinetId,
      versionNumber: nextVersion,
      objectKey: stored.objectKey,
      storageProvider: stored.storageProvider,
      sizeBytes: stored.sizeBytes,
      sha256: stored.sha256,
      mimeType: stored.mimeType,
      uploadedByUserId: input.actorUserId ?? null,
    });

    await db
      .update(cases)
      .set({ updatedAt: new Date() })
      .where(and(eq(cases.id, input.caseId), eq(cases.cabinetId, input.cabinetId)));

    await recordCaseHistoryDb({
      cabinetId: input.cabinetId,
      caseId: input.caseId,
      caseTitle: targetCase[0].title,
      actorUserId: input.actorUserId,
      actorRole: input.actorRole,
      type: 'doc_added',
      label: `Pièce ajoutée (v${nextVersion}) : ${input.doc.name}`,
    });

    return {
      ...input.doc,
      id: docId,
      sizeBytes: stored.sizeBytes,
      sha256: stored.sha256,
      currentVersion: nextVersion,
      storageProvider: stored.storageProvider,
    };
  } catch (error) {
    throw dbError('add_case_document', error);
  }
}

export async function getCaseDocumentDb(cabinetId: string, docId: string) {
  try {
    const rows = await db
      .select()
      .from(caseDocuments)
      .where(
        and(
          eq(caseDocuments.id, docId),
          eq(caseDocuments.cabinetId, cabinetId),
          isNull(caseDocuments.deletedAt)
        )
      )
      .limit(1);
    return rows[0] || null;
  } catch (error) {
    throw dbError('get_case_document', error);
  }
}

export async function listDocumentVersionsDb(cabinetId: string, docId: string) {
  try {
    const rows = await db
      .select()
      .from(documentVersions)
      .where(
        and(eq(documentVersions.documentId, docId), eq(documentVersions.cabinetId, cabinetId))
      )
      .orderBy(desc(documentVersions.versionNumber));
    return rows.map((r) => ({
      id: r.id,
      versionNumber: r.versionNumber,
      sizeBytes: r.sizeBytes,
      sha256: r.sha256,
      mimeType: r.mimeType,
      storageProvider: r.storageProvider,
      createdAt: r.createdAt.toISOString(),
    }));
  } catch (error) {
    throw dbError('list_doc_versions', error);
  }
}

export async function updateDocumentCategoryDb(
  cabinetId: string,
  caseId: string,
  docId: string,
  category: DocumentCategory
): Promise<boolean> {
  try {
    const res = await db
      .update(caseDocuments)
      .set({ category })
      .where(
        and(
          eq(caseDocuments.id, docId),
          eq(caseDocuments.caseId, caseId),
          eq(caseDocuments.cabinetId, cabinetId)
        )
      )
      .returning({ id: caseDocuments.id });
    return res.length > 0;
  } catch (error) {
    throw dbError('update_doc_category', error);
  }
}

export async function removeDocumentDb(
  cabinetId: string,
  caseId: string,
  docId: string
): Promise<boolean> {
  try {
    const versions = await db
      .select()
      .from(documentVersions)
      .where(
        and(eq(documentVersions.documentId, docId), eq(documentVersions.cabinetId, cabinetId))
      );
    const storage = getObjectStorageProvider();
    for (const v of versions) {
      await storage.deleteObject(v.objectKey).catch(() => undefined);
    }
    const deleted = await db
      .delete(caseDocuments)
      .where(
        and(
          eq(caseDocuments.id, docId),
          eq(caseDocuments.caseId, caseId),
          eq(caseDocuments.cabinetId, cabinetId)
        )
      )
      .returning({ id: caseDocuments.id });
    return deleted.length > 0;
  } catch (error) {
    throw dbError('remove_document', error);
  }
}

export async function saveCaseAnalysisPayloadDb(input: {
  cabinetId: string;
  caseId: string;
  kind: 'analysis' | 'report' | 'strategy';
  angle?: string;
  payload: unknown;
  actorUserId?: number;
  actorRole: LexiaRole;
  label: string;
  activityType: ActivityItem['type'];
}): Promise<boolean> {
  try {
    const targetCase = await db
      .select()
      .from(cases)
      .where(and(eq(cases.id, input.caseId), eq(cases.cabinetId, input.cabinetId)))
      .limit(1);
    if (targetCase.length === 0) return false;

    const id = `ana-${input.kind}-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`;
    await db.insert(caseAnalyses).values({
      id,
      caseId: input.caseId,
      cabinetId: input.cabinetId,
      kind: input.kind,
      angle: input.angle || null,
      payload: input.payload,
      createdByUserId: input.actorUserId ?? null,
    });

    const nextStatus =
      input.kind === 'report'
        ? 'rapport_prêt'
        : input.kind === 'analysis' && targetCase[0].status !== 'rapport_prêt'
          ? 'analysé'
          : targetCase[0].status;

    await db
      .update(cases)
      .set({ status: nextStatus, updatedAt: new Date() })
      .where(and(eq(cases.id, input.caseId), eq(cases.cabinetId, input.cabinetId)));

    await recordCaseHistoryDb({
      cabinetId: input.cabinetId,
      caseId: input.caseId,
      caseTitle: targetCase[0].title,
      actorUserId: input.actorUserId,
      actorRole: input.actorRole,
      type: input.activityType,
      label: input.label,
    });

    return true;
  } catch (error) {
    throw dbError('save_case_analysis_payload', error);
  }
}

export async function addDeadlineDb(
  cabinetId: string,
  caseId: string,
  dl: Omit<CaseDeadline, 'id' | 'done'>
): Promise<CaseDeadline | null> {
  try {
    const exists = await db
      .select({ id: cases.id })
      .from(cases)
      .where(and(eq(cases.id, caseId), eq(cases.cabinetId, cabinetId)))
      .limit(1);
    if (exists.length === 0) return null;

    const id = `dl-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`;
    const [row] = await db
      .insert(caseDeadlines)
      .values({
        id,
        caseId,
        cabinetId,
        title: dl.title,
        dueDate: dl.dueDate,
        category: dl.category,
        sourceDoc: dl.sourceDoc || null,
        done: false,
        notes: dl.notes || null,
      })
      .returning();

    return {
      id: row.id,
      title: row.title,
      dueDate: row.dueDate,
      category: row.category as CaseDeadline['category'],
      sourceDoc: row.sourceDoc || undefined,
      done: row.done,
      notes: row.notes || undefined,
    };
  } catch (error) {
    throw dbError('add_deadline', error);
  }
}

export async function toggleDeadlineDb(
  cabinetId: string,
  caseId: string,
  dlId: string
): Promise<boolean> {
  try {
    const existing = await db
      .select()
      .from(caseDeadlines)
      .where(
        and(
          eq(caseDeadlines.id, dlId),
          eq(caseDeadlines.caseId, caseId),
          eq(caseDeadlines.cabinetId, cabinetId)
        )
      )
      .limit(1);
    if (existing.length === 0) return false;
    await db
      .update(caseDeadlines)
      .set({ done: !existing[0].done })
      .where(eq(caseDeadlines.id, dlId));
    return true;
  } catch (error) {
    throw dbError('toggle_deadline', error);
  }
}

export async function removeDeadlineDb(
  cabinetId: string,
  caseId: string,
  dlId: string
): Promise<boolean> {
  try {
    const res = await db
      .delete(caseDeadlines)
      .where(
        and(
          eq(caseDeadlines.id, dlId),
          eq(caseDeadlines.caseId, caseId),
          eq(caseDeadlines.cabinetId, cabinetId)
        )
      )
      .returning({ id: caseDeadlines.id });
    return res.length > 0;
  } catch (error) {
    throw dbError('remove_deadline', error);
  }
}

export async function addAdminTaskDb(
  cabinetId: string,
  caseId: string,
  task: Omit<CaseAdminTask, 'id' | 'done' | 'createdAt'>,
  actorUserId?: number,
  actorRole: LexiaRole = 'associe'
): Promise<CaseAdminTask | null> {
  try {
    const targetCase = await db
      .select()
      .from(cases)
      .where(and(eq(cases.id, caseId), eq(cases.cabinetId, cabinetId)))
      .limit(1);
    if (targetCase.length === 0) return null;

    const id = `tsk-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`;
    const [row] = await db
      .insert(caseTasks)
      .values({
        id,
        caseId,
        cabinetId,
        title: task.title,
        assigneeRole: task.assigneeRole,
        priority: task.priority,
        requiresHumanValidation: task.requiresHumanValidation,
        done: false,
      })
      .returning();

    await recordCaseHistoryDb({
      cabinetId,
      caseId,
      caseTitle: targetCase[0].title,
      actorUserId,
      actorRole,
      type: 'admin_task',
      label: `Diligence planifiée : ${task.title}`,
    });

    return {
      id: row.id,
      title: row.title,
      assigneeRole: row.assigneeRole as LexiaRole,
      priority: row.priority as CaseAdminTask['priority'],
      requiresHumanValidation: row.requiresHumanValidation,
      done: row.done,
      createdAt: row.createdAt.toISOString(),
    };
  } catch (error) {
    throw dbError('add_admin_task', error);
  }
}

export async function toggleAdminTaskDb(
  cabinetId: string,
  caseId: string,
  taskId: string
): Promise<boolean> {
  try {
    const existing = await db
      .select()
      .from(caseTasks)
      .where(
        and(
          eq(caseTasks.id, taskId),
          eq(caseTasks.caseId, caseId),
          eq(caseTasks.cabinetId, cabinetId)
        )
      )
      .limit(1);
    if (existing.length === 0) return false;
    await db
      .update(caseTasks)
      .set({ done: !existing[0].done })
      .where(eq(caseTasks.id, taskId));
    return true;
  } catch (error) {
    throw dbError('toggle_admin_task', error);
  }
}

export async function removeAdminTaskDb(
  cabinetId: string,
  caseId: string,
  taskId: string
): Promise<boolean> {
  try {
    const res = await db
      .delete(caseTasks)
      .where(
        and(
          eq(caseTasks.id, taskId),
          eq(caseTasks.caseId, caseId),
          eq(caseTasks.cabinetId, cabinetId)
        )
      )
      .returning({ id: caseTasks.id });
    return res.length > 0;
  } catch (error) {
    throw dbError('remove_admin_task', error);
  }
}

export async function appendCaseChatMessagesDb(
  cabinetId: string,
  caseId: string,
  messages: ChatMessage[]
): Promise<boolean> {
  try {
    const exists = await db
      .select({ id: cases.id })
      .from(cases)
      .where(and(eq(cases.id, caseId), eq(cases.cabinetId, cabinetId)))
      .limit(1);
    if (exists.length === 0) return false;

    for (const m of messages) {
      await db
        .insert(conversationMessages)
        .values({
          id: m.id,
          caseId,
          cabinetId,
          role: m.role,
          content: m.content,
          attachments: m.attachments ?? null,
          sources: m.sources ?? null,
          metrics: m.metrics ?? null,
          createdAt: new Date(m.createdAt),
        })
        .onConflictDoNothing();
    }
    return true;
  } catch (error) {
    throw dbError('append_case_chat', error);
  }
}

export async function clearCaseChatDb(cabinetId: string, caseId: string): Promise<void> {
  try {
    await db
      .delete(conversationMessages)
      .where(
        and(eq(conversationMessages.caseId, caseId), eq(conversationMessages.cabinetId, cabinetId))
      );
  } catch (error) {
    throw dbError('clear_case_chat', error);
  }
}

// ==================== CONVERSATIONS PERSISTANTES ====================

export async function listConversationsDb(cabinetId: string): Promise<ConversationThread[]> {
  try {
    await ensureCabinetExists(cabinetId);
    const convRows = await db
      .select()
      .from(conversations)
      .where(eq(conversations.cabinetId, cabinetId))
      .orderBy(desc(conversations.updatedAt));
    if (convRows.length === 0) return [];

    const msgRows = await db
      .select()
      .from(conversationMessages)
      .where(eq(conversationMessages.cabinetId, cabinetId))
      .orderBy(conversationMessages.createdAt);

    return convRows.map((c) => ({
      id: c.id,
      title: c.title,
      mode: c.mode as ConversationThread['mode'],
      linkedCaseId: c.linkedCaseId || undefined,
      legalDomain: c.legalDomain || undefined,
      createdAt: c.createdAt.toISOString(),
      updatedAt: c.updatedAt.toISOString(),
      messages: msgRows
        .filter((m) => m.conversationId === c.id)
        .map((m) => ({
          id: m.id,
          role: m.role as 'user' | 'assistant',
          content: m.content,
          createdAt: m.createdAt.toISOString(),
          attachments: (m.attachments as ChatAttachment[] | null) || undefined,
          sources: (m.sources as ChatSourceLink[] | null) || undefined,
          metrics: (m.metrics as PerformanceMetrics | null) || undefined,
        })),
    }));
  } catch (error) {
    throw dbError('list_conversations', error);
  }
}

export async function createConversationDb(input: {
  id?: string;
  cabinetId: string;
  userId?: number;
  title?: string;
  mode?: ConversationThread['mode'];
  linkedCaseId?: string;
  legalDomain?: string;
}): Promise<ConversationThread> {
  try {
    await ensureCabinetExists(input.cabinetId);
    const id = input.id || `conv-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`;
    const [created] = await db
      .insert(conversations)
      .values({
        id,
        cabinetId: input.cabinetId,
        userId: input.userId ?? null,
        linkedCaseId: input.linkedCaseId || null,
        title: input.title?.trim() || 'Nouvelle consultation',
        mode: input.mode || 'general',
        legalDomain: input.legalDomain || null,
      })
      .returning();

    return {
      id: created.id,
      title: created.title,
      mode: created.mode as ConversationThread['mode'],
      linkedCaseId: created.linkedCaseId || undefined,
      legalDomain: created.legalDomain || undefined,
      messages: [],
      createdAt: created.createdAt.toISOString(),
      updatedAt: created.updatedAt.toISOString(),
    };
  } catch (error) {
    throw dbError('create_conversation', error);
  }
}

export async function updateConversationDb(
  cabinetId: string,
  convId: string,
  patch: Partial<Pick<ConversationThread, 'title' | 'mode' | 'linkedCaseId' | 'legalDomain'>>
): Promise<ConversationThread | null> {
  try {
    const [updated] = await db
      .update(conversations)
      .set({
        ...(patch.title !== undefined ? { title: patch.title.trim() } : {}),
        ...(patch.mode !== undefined ? { mode: patch.mode } : {}),
        ...(patch.linkedCaseId !== undefined ? { linkedCaseId: patch.linkedCaseId || null } : {}),
        ...(patch.legalDomain !== undefined ? { legalDomain: patch.legalDomain || null } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(conversations.id, convId), eq(conversations.cabinetId, cabinetId)))
      .returning();
    if (!updated) return null;

    const msgs = await db
      .select()
      .from(conversationMessages)
      .where(
        and(
          eq(conversationMessages.conversationId, convId),
          eq(conversationMessages.cabinetId, cabinetId)
        )
      )
      .orderBy(conversationMessages.createdAt);

    return {
      id: updated.id,
      title: updated.title,
      mode: updated.mode as ConversationThread['mode'],
      linkedCaseId: updated.linkedCaseId || undefined,
      legalDomain: updated.legalDomain || undefined,
      createdAt: updated.createdAt.toISOString(),
      updatedAt: updated.updatedAt.toISOString(),
      messages: msgs.map((m) => ({
        id: m.id,
        role: m.role as 'user' | 'assistant',
        content: m.content,
        createdAt: m.createdAt.toISOString(),
        attachments: (m.attachments as ChatAttachment[] | null) || undefined,
        sources: (m.sources as ChatSourceLink[] | null) || undefined,
        metrics: (m.metrics as PerformanceMetrics | null) || undefined,
      })),
    };
  } catch (error) {
    throw dbError('update_conversation', error);
  }
}

export async function appendConversationMessagesDb(
  cabinetId: string,
  convId: string,
  messages: ChatMessage[],
  autoTitle?: string
): Promise<boolean> {
  try {
    const convRows = await db
      .select()
      .from(conversations)
      .where(and(eq(conversations.id, convId), eq(conversations.cabinetId, cabinetId)))
      .limit(1);
    if (convRows.length === 0) return false;

    for (const m of messages) {
      await db
        .insert(conversationMessages)
        .values({
          id: m.id,
          conversationId: convId,
          cabinetId,
          role: m.role,
          content: m.content,
          attachments: m.attachments ?? null,
          sources: m.sources ?? null,
          metrics: m.metrics ?? null,
          createdAt: new Date(m.createdAt),
        })
        .onConflictDoNothing();
    }

    const nextTitle =
      autoTitle && convRows[0].title === 'Nouvelle consultation'
        ? autoTitle
        : convRows[0].title;

    await db
      .update(conversations)
      .set({ title: nextTitle, updatedAt: new Date() })
      .where(and(eq(conversations.id, convId), eq(conversations.cabinetId, cabinetId)));
    return true;
  } catch (error) {
    throw dbError('append_conversation_messages', error);
  }
}

export async function deleteConversationDb(cabinetId: string, convId: string): Promise<boolean> {
  try {
    const deleted = await db
      .delete(conversations)
      .where(and(eq(conversations.id, convId), eq(conversations.cabinetId, cabinetId)))
      .returning({ id: conversations.id });
    return deleted.length > 0;
  } catch (error) {
    throw dbError('delete_conversation', error);
  }
}

// ==================== RGPD & CONNECTEUR SNAPSHOTS ====================

export async function exportCabinetBundleDb(
  cabinetId: string,
  requestedByUserId?: number,
  format: 'json' | 'zip' = 'json'
) {
  try {
    const cabinet = await ensureCabinetExists(cabinetId);
    const [cabinetCases, cabinetConvs, activities, audits, members] = await Promise.all([
      listCasesForCabinetDb(cabinetId),
      listConversationsDb(cabinetId),
      listActivitiesDb(cabinetId, 200),
      listAuditLogsDb(cabinetId, 200),
      listCabinetMembersDb(cabinetId),
    ]);

    await db.insert(rgpdRequests).values({
      id: `rgpd-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`,
      cabinetId,
      requestedByUserId: requestedByUserId ?? null,
      requestType: format === 'zip' ? 'export_zip' : 'export_json',
      status: 'completed',
      detail: `Export portabilité (${cabinetCases.length} dossiers, ${cabinetConvs.length} conversations)`,
    });

    return {
      exportedAt: new Date().toISOString(),
      cabinet: {
        id: cabinet.id,
        name: cabinet.name,
        barreau: cabinet.barreau,
        retentionDays: cabinet.retentionDays,
      },
      membersCount: members.length,
      cases: cabinetCases,
      conversations: cabinetConvs,
      activities,
      auditLogs: audits,
    };
  } catch (error) {
    throw dbError('export_cabinet_bundle', error);
  }
}

export async function purgeCabinetDataRgpdDb(cabinetId: string, requestedByUserId?: number) {
  try {
    await ensureCabinetExists(cabinetId);
    const versions = await db
      .select()
      .from(documentVersions)
      .where(eq(documentVersions.cabinetId, cabinetId));

    const storage = getObjectStorageProvider();
    for (const v of versions) {
      await storage.deleteObject(v.objectKey).catch(() => undefined);
    }

    const deletedCases = await db
      .delete(cases)
      .where(eq(cases.cabinetId, cabinetId))
      .returning({ id: cases.id });
    await db.delete(conversations).where(eq(conversations.cabinetId, cabinetId));
    await db.delete(caseHistory).where(eq(caseHistory.cabinetId, cabinetId));

    await db.insert(rgpdRequests).values({
      id: `rgpd-del-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`,
      cabinetId,
      requestedByUserId: requestedByUserId ?? null,
      requestType: 'erasure',
      status: 'completed',
      detail: `Effacement RGPD exécuté (${deletedCases.length} dossiers et ${versions.length} versions de pièces détruites).`,
    });

    return {
      purgedCases: deletedCases.length,
      purgedObjectVersions: versions.length,
    };
  } catch (error) {
    throw dbError('purge_cabinet_rgpd', error);
  }
}

export async function updateCabinetRetentionDb(
  cabinetId: string,
  retentionDays: number,
  requestedByUserId?: number
) {
  try {
    const safeDays = Math.max(30, Math.min(3650, Math.round(retentionDays)));
    await ensureCabinetExists(cabinetId);
    await db
      .update(cabinets)
      .set({ retentionDays: safeDays, updatedAt: new Date() })
      .where(eq(cabinets.id, cabinetId));

    const newUntil = new Date(Date.now() + safeDays * 86_400_000);
    await db
      .update(cases)
      .set({ retentionUntil: newUntil })
      .where(eq(cases.cabinetId, cabinetId));
    await db
      .update(caseDocuments)
      .set({ retentionUntil: newUntil })
      .where(eq(caseDocuments.cabinetId, cabinetId));

    await db.insert(rgpdRequests).values({
      id: `rgpd-ret-${Date.now().toString(36)}`,
      cabinetId,
      requestedByUserId: requestedByUserId ?? null,
      requestType: 'retention_update',
      status: 'completed',
      detail: `Durée de conservation configurée à ${safeDays} jours.`,
    });

    return { retentionDays: safeDays, retentionUntil: newUntil.toISOString() };
  } catch (error) {
    throw dbError('update_cabinet_retention', error);
  }
}

export async function createRgpdIncidentDb(input: {
  cabinetId: string;
  severity: 'critique' | 'majeure' | 'mineure';
  title: string;
  description: string;
  cnilNotificationRequired: boolean;
  reportedByUserId?: number;
}) {
  try {
    await ensureCabinetExists(input.cabinetId);
    const id = `inc-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`;
    const [row] = await db
      .insert(rgpdIncidents)
      .values({
        id,
        cabinetId: input.cabinetId,
        severity: input.severity,
        title: input.title.trim(),
        description: input.description.trim(),
        cnilNotificationRequired: input.cnilNotificationRequired,
        status: 'ouvert',
        reportedByUserId: input.reportedByUserId ?? null,
      })
      .returning();

    return {
      ...row,
      detectedAt: row.detectedAt.toISOString(),
      resolvedAt: row.resolvedAt ? row.resolvedAt.toISOString() : null,
    };
  } catch (error) {
    throw dbError('create_rgpd_incident', error);
  }
}

export async function listRgpdIncidentsDb(cabinetId: string) {
  try {
    const rows = await db
      .select()
      .from(rgpdIncidents)
      .where(eq(rgpdIncidents.cabinetId, cabinetId))
      .orderBy(desc(rgpdIncidents.detectedAt));
    return rows.map((r) => ({
      ...r,
      detectedAt: r.detectedAt.toISOString(),
      resolvedAt: r.resolvedAt ? r.resolvedAt.toISOString() : null,
    }));
  } catch (error) {
    throw dbError('list_rgpd_incidents', error);
  }
}

export async function saveLegalSourceSnapshotDb(input: {
  connectorId: string;
  queryText: string;
  factsDate?: string;
  officialUrl: string;
  status: string;
  hitsPayload: unknown;
}) {
  if (!isPostgresConfigured()) return;
  try {
    const queryHash = crypto
      .createHash('sha256')
      .update(`${input.connectorId}|${input.queryText}|${input.factsDate || ''}`)
      .digest('hex');
    await db.insert(legalSourceSnapshots).values({
      id: `lss-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`,
      connectorId: input.connectorId,
      queryHash,
      queryText: input.queryText.slice(0, 300),
      factsDate: input.factsDate || null,
      officialUrl: input.officialUrl,
      status: input.status,
      hitsPayload: input.hitsPayload,
    });
  } catch {
    // Non-bloquant si DB indisponible
  }
}

export async function listLegalSourceSnapshotsDb(limit = 20) {
  if (!isPostgresConfigured()) return [];
  try {
    const rows = await db
      .select()
      .from(legalSourceSnapshots)
      .orderBy(desc(legalSourceSnapshots.checkedAt))
      .limit(limit);
    return rows.map((r) => ({
      ...r,
      checkedAt: r.checkedAt.toISOString(),
    }));
  } catch {
    return [];
  }
}
