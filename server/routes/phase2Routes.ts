import crypto from 'node:crypto';
import type express from 'express';
import { isPostgresConfigured } from '../../src/db/index.ts';
import type { CaseDocument, LexiaRole } from '../../src/types/lexia.ts';
import {
  acceptCabinetInvitationDb,
  addAdminTaskDb,
  addCaseDocumentDb,
  addDeadlineDb,
  appendCaseChatMessagesDb,
  appendConversationMessagesDb,
  clearCaseChatDb,
  createCabinetDb,
  createCabinetInvitationDb,
  createCaseDb,
  createConversationDb,
  createRgpdIncidentDb,
  deleteCaseDb,
  deleteConversationDb,
  ensureCabinetExists,
  exportCabinetBundleDb,
  getCaseByIdDb,
  getCaseDocumentDb,
  getProfessionalIdentityBundleDb,
  getUserSessionDb,
  listActivitiesDb,
  listCabinetInvitationsDb,
  listCabinetMembersDb,
  listCabinetsDb,
  listCasesForCabinetDb,
  listConversationsDb,
  listDocumentVersionsDb,
  listLegalSourceSnapshotsDb,
  listRgpdIncidentsDb,
  purgeCabinetDataRgpdDb,
  recordCaseHistoryDb,
  removeAdminTaskDb,
  removeDeadlineDb,
  removeDocumentDb,
  revokeCabinetMemberDb,
  seedDemoCasesIntoCabinet,
  toggleAdminTaskDb,
  toggleDeadlineDb,
  updateCabinetIdentityDb,
  updateCabinetMemberRoleDb,
  updateCabinetRetentionDb,
  updateCaseDetailsDb,
  updateConversationDb,
  updateDocumentCategoryDb,
  updateUserProfessionalProfileDb,
} from '../db/lexiaRepository.ts';
import { extractDocumentTextServer } from '../documentExtractor.ts';
import {
  getAllLegalConnectorsDescriptors,
  searchOfficialLegalConnectors,
} from '../legal/legalConnectors.ts';
import {
  formatPrometheusMetrics,
  getOperationalMetricsSnapshot,
} from '../observability/logger.ts';
import { buildOidcAuthorizeUrl, exchangeOidcAuthorizationCode, getOidcDescriptor } from '../security/oidcProvider.ts';
import {
  authorizeCabinetRequestAsync,
  confirmPasswordResetDb,
  extractBearerToken,
  getCabinetAuditLogsAsync,
  isPasswordProtectionEnabledDb,
  issuePreviewEphemeralSession,
  issueSignedDocumentDownloadToken,
  loginCabinetCredentials,
  loginWithFirebaseTokenDb,
  logoutSessionDb,
  recordAuditLog,
  refreshSessionDb,
  registerCabinetCredentials,
  requestPasswordResetDb,
  setupTotpMfaForSessionDb,
  verifyAndEnableTotpMfaDb,
  verifySessionToken,
  verifySignedDocumentDownloadToken,
} from '../security/securityManager.ts';
import {
  getObjectStorageProvider,
  getObjectStorageStatus,
  validateUploadedFileBuffer,
} from '../storage/documentStorage.ts';
import { buildZipArchive } from '../utils/zipBuilder.ts';

function clientMeta(req: express.Request) {
  return {
    ipAddress: req.ip || req.socket?.remoteAddress || undefined,
    userAgent: typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : undefined,
  };
}

function sendRouteError(res: express.Response, err: unknown, status = 500) {
  const message = err instanceof Error ? err.message : 'Erreur serveur.';
  res.status(status).json({ error: message });
}

export function registerPhase2Routes(app: express.Application): void {
  // ==================== AUTH, SESSIONS, MFA, OIDC & PASSWORD RESET ====================

  app.get('/api/auth/status', async (req, res) => {
    const cabinetId = String(req.headers['x-lexia-cabinet-id'] || 'cab-principal').trim();
    const token = extractBearerToken(req);
    const session = verifySessionToken(token);
    const pwEnabled = await isPasswordProtectionEnabledDb(cabinetId);

    let dbValid = Boolean(session);
    let mfaVerified = session?.mfaVerified ?? true;
    if (session?.sessionId && isPostgresConfigured()) {
      try {
        const dbSess = await getUserSessionDb(session.sessionId);
        if (!dbSess || dbSess.revokedAt || dbSess.expiresAt.getTime() < Date.now()) {
          dbValid = false;
        } else {
          mfaVerified = dbSess.mfaVerified;
        }
      } catch {
        // Garde la validité cryptographique si erreur transitoire
      }
    }

    const active = dbValid && session && session.cabinetId === cabinetId;
    res.json({
      authenticated: Boolean(active),
      cabinetId,
      passwordProtectionEnabled: pwEnabled,
      oidc: getOidcDescriptor(),
      session: active && session
        ? {
            authenticated: true,
            sessionId: session.sessionId,
            userId: session.userId,
            fullName: session.fullName,
            email: session.email,
            role: session.role,
            cabinetId: session.cabinetId,
            authMode: session.authMode,
            passwordProtectionEnabled: pwEnabled,
            mfaVerified,
            mfaRequired: Boolean(session.mfaRequired && !mfaVerified),
          }
        : null,
    });
  });

  app.post('/api/auth/preview-session', async (req, res) => {
    try {
      const cabinetId = String(
        req.body?.cabinetId || req.headers['x-lexia-cabinet-id'] || 'cab-principal'
      ).trim();
      const role = (req.body?.role || 'associe') as LexiaRole;
      const allowedRoles: LexiaRole[] = ['associe', 'collaborateur', 'juriste', 'assistant'];
      const safeRole: LexiaRole = allowedRoles.includes(role) ? role : 'associe';
      const result = await issuePreviewEphemeralSession({
        cabinetId,
        fullName: req.body?.fullName,
        email: req.body?.email,
        role: safeRole,
        ...clientMeta(req),
      });
      res.json(result);
    } catch (err) {
      res.status(403).json({
        error: err instanceof Error ? err.message : 'Authentification requise.',
      });
    }
  });

  app.post('/api/auth/register-credentials', async (req, res) => {
    try {
      const cabinetId = String(
        req.body?.cabinetId || req.headers['x-lexia-cabinet-id'] || 'cab-principal'
      ).trim();
      const { fullName, email, role, password } = req.body || {};
      if (!email || !password) {
        res.status(400).json({ error: 'Email et mot de passe requis.' });
        return;
      }
      const allowedRoles: LexiaRole[] = ['associe', 'collaborateur', 'juriste', 'assistant'];
      const safeRole: LexiaRole = allowedRoles.includes(role) ? role : 'associe';
      const result = await registerCabinetCredentials({
        cabinetId,
        fullName: String(fullName || 'Avocat'),
        email: String(email),
        role: safeRole,
        password: String(password),
        ...clientMeta(req),
      });
      res.json(result);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Impossible de configurer les identifiants.',
      });
    }
  });

  app.post('/api/auth/login', async (req, res) => {
    try {
      const cabinetId = String(
        req.body?.cabinetId || req.headers['x-lexia-cabinet-id'] || 'cab-principal'
      ).trim();
      const { email, password, totpCode } = req.body || {};
      if (!email || !password) {
        res.status(400).json({ error: 'Email et mot de passe requis.' });
        return;
      }
      const result = await loginCabinetCredentials({
        cabinetId,
        email: String(email),
        password: String(password),
        totpCode: totpCode ? String(totpCode) : undefined,
        ...clientMeta(req),
      });
      res.json(result);
    } catch (err) {
      res.status(401).json({
        error: err instanceof Error ? err.message : 'Identifiants invalides.',
      });
    }
  });

  app.post('/api/auth/firebase', async (req, res) => {
    try {
      const cabinetId = String(
        req.body?.cabinetId || req.headers['x-lexia-cabinet-id'] || 'cab-principal'
      ).trim();
      const { idToken } = req.body || {};
      if (!idToken || typeof idToken !== 'string') {
        res.status(400).json({ error: 'Jeton Firebase ID manquant.' });
        return;
      }
      const result = await loginWithFirebaseTokenDb({
        idToken,
        cabinetId,
        ...clientMeta(req),
      });
      res.json(result);
    } catch (err) {
      res.status(401).json({
        error: err instanceof Error ? err.message : 'Échec de vérification Firebase Auth.',
      });
    }
  });

  app.post('/api/auth/refresh', async (req, res) => {
    try {
      const cabinetId = String(
        req.body?.cabinetId || req.headers['x-lexia-cabinet-id'] || 'cab-principal'
      ).trim();
      const { sessionId, refreshToken } = req.body || {};
      if (!sessionId || !refreshToken) {
        res.status(400).json({ error: 'sessionId et refreshToken requis.' });
        return;
      }
      const result = await refreshSessionDb({
        sessionId: String(sessionId),
        refreshToken: String(refreshToken),
        cabinetId,
      });
      res.json(result);
    } catch (err) {
      res.status(401).json({
        error: err instanceof Error ? err.message : 'Renouvellement impossible.',
      });
    }
  });

  app.post('/api/auth/logout', async (req, res) => {
    const session = await authorizeCabinetRequestAsync(req, res, {
      actionName: 'auth.logout',
      allowUnverifiedMfa: true,
    });
    if (!session) return;
    await logoutSessionDb(session);
    res.json({ loggedOut: true });
  });

  app.post('/api/auth/mfa/setup', async (req, res) => {
    const session = await authorizeCabinetRequestAsync(req, res, {
      actionName: 'auth.mfa_setup',
      allowUnverifiedMfa: true,
    });
    if (!session) return;
    try {
      const setup = await setupTotpMfaForSessionDb(session);
      res.json(setup);
    } catch (err) {
      sendRouteError(res, err, 400);
    }
  });

  app.post('/api/auth/mfa/verify', async (req, res) => {
    const session = await authorizeCabinetRequestAsync(req, res, {
      actionName: 'auth.mfa_verify',
      allowUnverifiedMfa: true,
    });
    if (!session) return;
    try {
      const { code } = req.body || {};
      if (!code) {
        res.status(400).json({ error: 'Code TOTP requis.' });
        return;
      }
      const result = await verifyAndEnableTotpMfaDb(session, String(code));
      res.json(result);
    } catch (err) {
      sendRouteError(res, err, 400);
    }
  });

  app.post('/api/auth/password-reset/request', async (req, res) => {
    try {
      const { email } = req.body || {};
      if (!email || typeof email !== 'string') {
        res.status(400).json({ error: 'Adresse courriel requise.' });
        return;
      }
      const result = await requestPasswordResetDb(email);
      res.json(result);
    } catch (err) {
      sendRouteError(res, err, 400);
    }
  });

  app.post('/api/auth/password-reset/confirm', async (req, res) => {
    try {
      const { token, newPassword } = req.body || {};
      if (!token || !newPassword) {
        res.status(400).json({ error: 'Jeton et nouveau mot de passe requis.' });
        return;
      }
      await confirmPasswordResetDb(String(token), String(newPassword));
      res.json({ reset: true });
    } catch (err) {
      sendRouteError(res, err, 400);
    }
  });

  app.get('/api/auth/oidc/authorize', async (req, res) => {
    try {
      const cabinetId = String(req.headers['x-lexia-cabinet-id'] || req.query.cabinetId || 'cab-principal');
      const result = await buildOidcAuthorizeUrl(cabinetId);
      res.json(result);
    } catch (err) {
      res.status(501).json({
        error: err instanceof Error ? err.message : 'OIDC externe non configuré.',
        oidc: getOidcDescriptor(),
      });
    }
  });

  app.get('/api/auth/oidc/callback', async (req, res) => {
    try {
      const code = String(req.query.code || '');
      const state = String(req.query.state || '');
      if (!code || !state) {
        res.status(400).json({ error: 'Paramètres OIDC code/state manquants.' });
        return;
      }
      const profile = await exchangeOidcAuthorizationCode({ code, state });
      res.json({ verified: true, profile });
    } catch (err) {
      sendRouteError(res, err, 400);
    }
  });

  app.get('/api/security/audit-logs', async (req, res) => {
    const session = await authorizeCabinetRequestAsync(req, res, {
      minRole: 'associe',
      isAiCall: false,
      actionName: 'security.audit_logs',
    });
    if (!session) return;
    const logs = await getCabinetAuditLogsAsync(session.cabinetId);
    res.json({
      cabinetId: session.cabinetId,
      logs,
    });
  });

  // ==================== IDENTITÉ PROFESSIONNELLE (AVOCAT & CABINET) ====================

  app.get('/api/profile/professional', async (req, res) => {
    const session = await authorizeCabinetRequestAsync(req, res, {
      minRole: 'assistant',
      actionName: 'profile.professional_get',
    });
    if (!session) return;
    try {
      if (!isPostgresConfigured()) {
        res.json({
          lawyerProfile: {
            fullName: session.fullName,
            professionalTitle: 'Maître',
            barreau: 'Barreau non précisé',
            email: session.email,
            defaultDomain: 'Automatique',
            role: session.role,
          },
          cabinetIdentity: {
            id: session.cabinetId,
            name: 'Cabinet',
            barreau: 'Barreau non précisé',
            createdAt: new Date().toISOString(),
          },
          permissions: {
            canEditCabinet: session.role === 'associe',
            canEditLawyer: true,
          },
          persistedInDb: false,
        });
        return;
      }

      const bundle = await getProfessionalIdentityBundleDb(
        session.cabinetId,
        session.dbUserId,
        {
          role: session.role,
          fullName: session.fullName,
          email: session.email,
        }
      );
      res.json(bundle);
    } catch (err) {
      sendRouteError(res, err, 500);
    }
  });

  app.put('/api/profile/professional', async (req, res) => {
    const session = await authorizeCabinetRequestAsync(req, res, {
      minRole: 'assistant',
      actionName: 'profile.professional_update',
    });
    if (!session) return;

    try {
      if (!isPostgresConfigured()) {
        res.status(503).json({
          error: 'Base PostgreSQL requise pour enregistrer le profil professionnel.',
        });
        return;
      }

      const body = (req.body || {}) as {
        lawyerProfile?: Record<string, unknown>;
        cabinetIdentity?: Record<string, unknown>;
      };

      const hasCabinetPatch =
        Boolean(body.cabinetIdentity) &&
        typeof body.cabinetIdentity === 'object' &&
        Object.keys(body.cabinetIdentity).length > 0;

      if (hasCabinetPatch && session.role !== 'associe') {
        recordAuditLog({
          cabinetId: session.cabinetId,
          userId: session.userId,
          userRole: session.role,
          action: 'profile.cabinet_identity_update',
          outcome: 'denied',
          detail: `Tentative de modification de l'identité du cabinet par un rôle ${session.role}`,
          ...clientMeta(req),
        });
        res.status(403).json({
          error:
            "Permissions insuffisantes : seul un associé peut modifier les informations partagées du cabinet.",
        });
        return;
      }

      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

      if (body.lawyerProfile && typeof body.lawyerProfile === 'object') {
        if (!session.dbUserId) {
          res.status(400).json({ error: 'Utilisateur non persisté en base pour ce profil.' });
          return;
        }
        const lp = body.lawyerProfile;
        if (lp.professionalEmail && String(lp.professionalEmail).trim()) {
          if (!emailRegex.test(String(lp.professionalEmail).trim())) {
            res.status(400).json({ error: "Format d'e-mail professionnel de l'avocat invalide." });
            return;
          }
        }
        await updateUserProfessionalProfileDb(
          session.dbUserId,
          {
            fullName: typeof lp.fullName === 'string' ? lp.fullName : undefined,
            professionalTitle:
              lp.professionalTitle === null
                ? null
                : typeof lp.professionalTitle === 'string'
                ? lp.professionalTitle
                : undefined,
            barreau: typeof lp.barreau === 'string' ? lp.barreau : undefined,
            professionalEmail:
              lp.professionalEmail === null
                ? null
                : typeof lp.professionalEmail === 'string'
                ? lp.professionalEmail
                : undefined,
            phone: lp.phone === null ? null : typeof lp.phone === 'string' ? lp.phone : undefined,
            address:
              lp.address === null ? null : typeof lp.address === 'string' ? lp.address : undefined,
            toque: lp.toque === null ? null : typeof lp.toque === 'string' ? lp.toque : undefined,
            defaultDomain: typeof lp.defaultDomain === 'string' ? lp.defaultDomain : undefined,
          },
          session.role
        );
      }

      if (hasCabinetPatch && body.cabinetIdentity) {
        const ci = body.cabinetIdentity;
        if (ci.email && String(ci.email).trim() && !emailRegex.test(String(ci.email).trim())) {
          res.status(400).json({ error: "Format d'e-mail du cabinet invalide." });
          return;
        }
        if (ci.website && String(ci.website).trim()) {
          const rawUrl = String(ci.website).trim();
          const candidateUrl = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
          try {
            const parsed = new URL(candidateUrl);
            if (!['http:', 'https:'].includes(parsed.protocol)) {
              res.status(400).json({ error: 'URL de site internet invalide.' });
              return;
            }
          } catch {
            res.status(400).json({ error: 'URL de site internet invalide.' });
            return;
          }
        }
        if (ci.logoDataUrl !== undefined && ci.logoDataUrl !== null && ci.logoDataUrl !== '') {
          const logoStr = String(ci.logoDataUrl).trim();
          if (logoStr.length > 750_000) {
            res.status(400).json({
              error: 'Le logo est trop volumineux (taille maximale recommandée : 500 Ko).',
            });
            return;
          }
          if (!/^data:image\/(png|jpeg|jpg);base64,[A-Za-z0-9+/=]+$/.test(logoStr)) {
            res.status(400).json({
              error: 'Format de logo non supporté : utilisez uniquement une image PNG ou JPEG.',
            });
            return;
          }
        }
        if (ci.siren && String(ci.siren).trim()) {
          const cleanDigits = String(ci.siren).replace(/\s+/g, '');
          if (!/^\d{9}(\d{5})?$/.test(cleanDigits)) {
            res.status(400).json({
              error: 'Numéro SIREN/SIRET invalide (9 chiffres pour un SIREN ou 14 pour un SIRET).',
            });
            return;
          }
        }

        const normalizedWebsite =
          ci.website === null
            ? null
            : typeof ci.website === 'string'
            ? ci.website.trim()
              ? /^https?:\/\//i.test(ci.website.trim())
                ? ci.website.trim()
                : `https://${ci.website.trim()}`
              : null
            : undefined;

        await updateCabinetIdentityDb(session.cabinetId, {
          name: typeof ci.name === 'string' ? ci.name : undefined,
          legalForm:
            ci.legalForm === null ? null : typeof ci.legalForm === 'string' ? ci.legalForm : undefined,
          barreau: typeof ci.barreau === 'string' ? ci.barreau : undefined,
          address: ci.address === null ? null : typeof ci.address === 'string' ? ci.address : undefined,
          postalCode:
            ci.postalCode === null ? null : typeof ci.postalCode === 'string' ? ci.postalCode : undefined,
          city: ci.city === null ? null : typeof ci.city === 'string' ? ci.city : undefined,
          phone: ci.phone === null ? null : typeof ci.phone === 'string' ? ci.phone : undefined,
          email: ci.email === null ? null : typeof ci.email === 'string' ? ci.email : undefined,
          website: normalizedWebsite,
          siren: ci.siren === null ? null : typeof ci.siren === 'string' ? ci.siren : undefined,
          toque: ci.toque === null ? null : typeof ci.toque === 'string' ? ci.toque : undefined,
          logoDataUrl:
            ci.logoDataUrl === null
              ? null
              : typeof ci.logoDataUrl === 'string'
              ? ci.logoDataUrl.trim() || null
              : undefined,
          additionalMentions:
            ci.additionalMentions === null
              ? null
              : typeof ci.additionalMentions === 'string'
              ? ci.additionalMentions
              : undefined,
        });
      }

      const updatedBundle = await getProfessionalIdentityBundleDb(
        session.cabinetId,
        session.dbUserId,
        {
          role: session.role,
          fullName: session.fullName,
          email: session.email,
        }
      );
      res.json(updatedBundle);
    } catch (err) {
      sendRouteError(res, err, 500);
    }
  });

  app.delete('/api/profile/professional/logo', async (req, res) => {
    const session = await authorizeCabinetRequestAsync(req, res, {
      minRole: 'associe',
      actionName: 'profile.cabinet_logo_delete',
    });
    if (!session) return;
    try {
      if (!isPostgresConfigured()) {
        res.status(503).json({ error: 'Base PostgreSQL requise.' });
        return;
      }
      await updateCabinetIdentityDb(session.cabinetId, { logoDataUrl: null });
      const bundle = await getProfessionalIdentityBundleDb(
        session.cabinetId,
        session.dbUserId,
        {
          role: session.role,
          fullName: session.fullName,
          email: session.email,
        }
      );
      res.json(bundle);
    } catch (err) {
      sendRouteError(res, err, 500);
    }
  });

  // ==================== CABINETS, MEMBRES & INVITATIONS ====================

  app.get('/api/cabinets', async (_req, res) => {
    if (!isPostgresConfigured()) {
      res.json({ cabinets: [] });
      return;
    }
    try {
      const list = await listCabinetsDb();
      res.json({ cabinets: list });
    } catch (err) {
      sendRouteError(res, err, 500);
    }
  });

  app.post('/api/cabinets', async (req, res) => {
    const session = await authorizeCabinetRequestAsync(req, res, {
      minRole: 'assistant',
      actionName: 'cabinets.create',
    });
    if (!session) return;
    try {
      const { name, barreau } = req.body || {};
      if (!name || typeof name !== 'string') {
        res.status(400).json({ error: 'Nom du cabinet requis.' });
        return;
      }
      const created = await createCabinetDb({
        name,
        barreau: String(barreau || 'Barreau non précisé'),
        creatorUserId: session.dbUserId,
      });
      res.status(201).json({ cabinet: created });
    } catch (err) {
      sendRouteError(res, err, 500);
    }
  });

  app.get('/api/cabinets/:cabinetId/members', async (req, res) => {
    const session = await authorizeCabinetRequestAsync(req, res, {
      minRole: 'collaborateur',
      actionName: 'cabinets.list_members',
    });
    if (!session) return;
    try {
      const members = await listCabinetMembersDb(session.cabinetId);
      const invitations = await listCabinetInvitationsDb(session.cabinetId);
      res.json({ members, invitations });
    } catch (err) {
      sendRouteError(res, err, 500);
    }
  });

  app.patch('/api/cabinets/:cabinetId/members/:userId/role', async (req, res) => {
    const session = await authorizeCabinetRequestAsync(req, res, {
      minRole: 'associe',
      actionName: 'cabinets.update_member_role',
    });
    if (!session) return;
    try {
      const targetUserId = Number(req.params.userId);
      const role = req.body?.role as LexiaRole;
      const allowed: LexiaRole[] = ['associe', 'collaborateur', 'juriste', 'assistant'];
      if (!Number.isFinite(targetUserId) || !allowed.includes(role)) {
        res.status(400).json({ error: 'userId ou rôle invalide.' });
        return;
      }
      const updated = await updateCabinetMemberRoleDb(session.cabinetId, targetUserId, role);
      if (!updated) {
        res.status(404).json({ error: 'Membre introuvable dans ce cabinet.' });
        return;
      }
      res.json({ member: updated });
    } catch (err) {
      sendRouteError(res, err, 500);
    }
  });

  app.delete('/api/cabinets/:cabinetId/members/:userId', async (req, res) => {
    const session = await authorizeCabinetRequestAsync(req, res, {
      minRole: 'associe',
      actionName: 'cabinets.revoke_member',
    });
    if (!session) return;
    try {
      const targetUserId = Number(req.params.userId);
      if (!Number.isFinite(targetUserId)) {
        res.status(400).json({ error: 'userId invalide.' });
        return;
      }
      const revoked = await revokeCabinetMemberDb(session.cabinetId, targetUserId);
      if (!revoked) {
        res.status(404).json({ error: 'Membre introuvable.' });
        return;
      }
      res.json({ revoked: true, member: revoked });
    } catch (err) {
      sendRouteError(res, err, 500);
    }
  });

  app.post('/api/cabinets/:cabinetId/invitations', async (req, res) => {
    const session = await authorizeCabinetRequestAsync(req, res, {
      minRole: 'associe',
      actionName: 'cabinets.create_invitation',
    });
    if (!session) return;
    try {
      const { email, role } = req.body || {};
      const allowed: LexiaRole[] = ['associe', 'collaborateur', 'juriste', 'assistant'];
      if (!email || !allowed.includes(role)) {
        res.status(400).json({ error: 'Courriel et rôle valide requis.' });
        return;
      }
      const created = await createCabinetInvitationDb({
        cabinetId: session.cabinetId,
        email: String(email),
        role,
        invitedByUserId: session.dbUserId,
      });
      res.status(201).json(created);
    } catch (err) {
      sendRouteError(res, err, 500);
    }
  });

  app.post('/api/invitations/accept', async (req, res) => {
    const session = await authorizeCabinetRequestAsync(req, res, {
      actionName: 'cabinets.accept_invitation',
    });
    if (!session) return;
    try {
      const { inviteToken } = req.body || {};
      if (!inviteToken || !session.dbUserId) {
        res.status(400).json({ error: "Jeton d'invitation et compte persisté requis." });
        return;
      }
      const accepted = await acceptCabinetInvitationDb({
        inviteToken: String(inviteToken),
        userId: session.dbUserId,
        userEmail: session.email,
      });
      res.json({ accepted: true, ...accepted });
    } catch (err) {
      sendRouteError(res, err, 400);
    }
  });

  // ==================== DOSSIERS, PIÈCES, STOCKAGE S3 & VERSIONS ====================

  app.get('/api/cases', async (req, res) => {
    const session = await authorizeCabinetRequestAsync(req, res, {
      minRole: 'assistant',
      actionName: 'cases.list',
    });
    if (!session) return;
    try {
      const list = await listCasesForCabinetDb(session.cabinetId);
      const activities = await listActivitiesDb(session.cabinetId);
      res.json({ cases: list, activities });
    } catch (err) {
      sendRouteError(res, err, 500);
    }
  });

  app.post('/api/cases', async (req, res) => {
    const session = await authorizeCabinetRequestAsync(req, res, {
      minRole: 'juriste',
      actionName: 'cases.create',
    });
    if (!session) return;
    try {
      const { title, reference, domain, secondaryDomains, jurisdiction, description } =
        req.body || {};
      if (!title || !domain) {
        res.status(400).json({ error: 'Intitulé et domaine du dossier requis.' });
        return;
      }
      const created = await createCaseDb({
        cabinetId: session.cabinetId,
        actorUserId: session.dbUserId,
        actorRole: session.role,
        title: String(title),
        reference: reference ? String(reference) : undefined,
        domain: String(domain),
        secondaryDomains: Array.isArray(secondaryDomains) ? secondaryDomains : [],
        jurisdiction: String(jurisdiction || 'Tribunal judiciaire'),
        description: String(description || ''),
      });
      res.status(201).json({ legalCase: created });
    } catch (err) {
      sendRouteError(res, err, 500);
    }
  });

  app.post('/api/cases/restore-demo', async (req, res) => {
    const session = await authorizeCabinetRequestAsync(req, res, {
      minRole: 'associe',
      actionName: 'cases.restore_demo',
    });
    if (!session) return;
    try {
      await ensureCabinetExists(session.cabinetId);
      const added = await seedDemoCasesIntoCabinet(session.cabinetId);
      const list = await listCasesForCabinetDb(session.cabinetId);
      res.json({ added, cases: list });
    } catch (err) {
      sendRouteError(res, err, 500);
    }
  });

  app.get('/api/cases/:caseId', async (req, res) => {
    const session = await authorizeCabinetRequestAsync(req, res, {
      minRole: 'assistant',
      actionName: 'cases.get',
    });
    if (!session) return;
    try {
      const legalCase = await getCaseByIdDb(session.cabinetId, req.params.caseId);
      if (!legalCase) {
        res.status(404).json({ error: 'Dossier introuvable dans ce cabinet.' });
        return;
      }
      res.json({ legalCase });
    } catch (err) {
      sendRouteError(res, err, 500);
    }
  });

  app.patch('/api/cases/:caseId', async (req, res) => {
    const session = await authorizeCabinetRequestAsync(req, res, {
      minRole: 'juriste',
      actionName: 'cases.update',
    });
    if (!session) return;
    try {
      const updated = await updateCaseDetailsDb({
        cabinetId: session.cabinetId,
        caseId: req.params.caseId,
        actorUserId: session.dbUserId,
        actorRole: session.role,
        patch: req.body || {},
      });
      if (!updated) {
        res.status(404).json({ error: 'Dossier introuvable dans ce cabinet.' });
        return;
      }
      res.json({ legalCase: updated });
    } catch (err) {
      sendRouteError(res, err, 500);
    }
  });

  app.delete('/api/cases/:caseId', async (req, res) => {
    const session = await authorizeCabinetRequestAsync(req, res, {
      minRole: 'associe',
      actionName: 'cases.delete',
    });
    if (!session) return;
    try {
      const ok = await deleteCaseDb(session.cabinetId, req.params.caseId);
      if (!ok) {
        res.status(404).json({ error: 'Dossier introuvable dans ce cabinet.' });
        return;
      }
      res.json({ deleted: true });
    } catch (err) {
      sendRouteError(res, err, 500);
    }
  });

  app.post('/api/cases/:caseId/documents', async (req, res) => {
    const session = await authorizeCabinetRequestAsync(req, res, {
      minRole: 'assistant',
      actionName: 'documents.upload',
    });
    if (!session) return;
    try {
      const { id, name, type, mimeType, base64, textContent, category, extractedText, extractionNote, injectionWarnings } =
        req.body || {};
      if (!name || typeof name !== 'string') {
        res.status(400).json({ error: 'Nom de pièce manquant.' });
        return;
      }

      let rawBuffer: Buffer;
      if (base64 && typeof base64 === 'string') {
        rawBuffer = Buffer.from(base64, 'base64');
      } else {
        rawBuffer = Buffer.from(String(textContent ?? extractedText ?? ''), 'utf-8');
      }

      const validated = validateUploadedFileBuffer({
        fileName: name,
        mimeType: typeof mimeType === 'string' ? mimeType : undefined,
        buffer: rawBuffer,
      });

      let finalExtractedText = typeof extractedText === 'string' ? extractedText : '';
      let finalNote = typeof extractionNote === 'string' ? extractionNote : '';
      let finalWarnings: string[] = Array.isArray(injectionWarnings) ? injectionWarnings : [];
      let detectedType = (type || 'txt') as CaseDocument['type'];

      if (!finalExtractedText) {
        const extracted = await extractDocumentTextServer({
          name,
          mimeType: validated.normalizedMimeType,
          base64: base64 ? String(base64) : undefined,
          textContent: textContent ? String(textContent) : undefined,
        });
        finalExtractedText = extracted.text;
        finalNote = extracted.extractionNote;
        finalWarnings = extracted.injectionWarnings;
        detectedType = extracted.detectedFormat;
      }

      const docInput: CaseDocument = {
        id:
          typeof id === 'string' && id.trim()
            ? id.trim()
            : `doc-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`,
        name: name.trim(),
        type: detectedType,
        sizeBytes: rawBuffer.length,
        addedAt: new Date().toISOString(),
        category,
        extractedText: finalExtractedText,
        extractionNote: finalNote,
        injectionWarnings: finalWarnings,
      };

      const saved = await addCaseDocumentDb({
        cabinetId: session.cabinetId,
        caseId: req.params.caseId,
        actorUserId: session.dbUserId,
        actorRole: session.role,
        doc: docInput,
        rawBuffer,
        mimeType: validated.normalizedMimeType,
      });

      if (!saved) {
        res.status(404).json({ error: 'Dossier introuvable dans ce cabinet.' });
        return;
      }
      res.status(201).json({ document: saved });
    } catch (err) {
      sendRouteError(res, err, 400);
    }
  });

  app.patch('/api/cases/:caseId/documents/:docId', async (req, res) => {
    const session = await authorizeCabinetRequestAsync(req, res, {
      minRole: 'assistant',
      actionName: 'documents.update_category',
    });
    if (!session) return;
    try {
      const ok = await updateDocumentCategoryDb(
        session.cabinetId,
        req.params.caseId,
        req.params.docId,
        req.body?.category
      );
      if (!ok) {
        res.status(404).json({ error: 'Pièce introuvable dans ce cabinet.' });
        return;
      }
      res.json({ updated: true });
    } catch (err) {
      sendRouteError(res, err, 500);
    }
  });

  app.delete('/api/cases/:caseId/documents/:docId', async (req, res) => {
    const session = await authorizeCabinetRequestAsync(req, res, {
      minRole: 'collaborateur',
      actionName: 'documents.delete',
    });
    if (!session) return;
    try {
      const ok = await removeDocumentDb(session.cabinetId, req.params.caseId, req.params.docId);
      if (!ok) {
        res.status(404).json({ error: 'Pièce introuvable dans ce cabinet.' });
        return;
      }
      res.json({ deleted: true });
    } catch (err) {
      sendRouteError(res, err, 500);
    }
  });

  app.get('/api/documents/:docId/versions', async (req, res) => {
    const session = await authorizeCabinetRequestAsync(req, res, {
      minRole: 'assistant',
      actionName: 'documents.versions',
    });
    if (!session) return;
    try {
      const doc = await getCaseDocumentDb(session.cabinetId, req.params.docId);
      if (!doc) {
        res.status(404).json({ error: 'Pièce introuvable dans ce cabinet.' });
        return;
      }
      const versions = await listDocumentVersionsDb(session.cabinetId, req.params.docId);
      res.json({ versions });
    } catch (err) {
      sendRouteError(res, err, 500);
    }
  });

  app.post('/api/documents/:docId/download-link', async (req, res) => {
    const session = await authorizeCabinetRequestAsync(req, res, {
      minRole: 'assistant',
      actionName: 'documents.download_link',
    });
    if (!session) return;
    try {
      const doc = await getCaseDocumentDb(session.cabinetId, req.params.docId);
      if (!doc || !doc.objectKey) {
        res.status(404).json({ error: 'Pièce introuvable dans ce cabinet.' });
        return;
      }
      const storage = getObjectStorageProvider();
      if (storage.kind === 's3' && storage.getPresignedDownloadUrl) {
        const url = await storage.getPresignedDownloadUrl(doc.objectKey, doc.name, 120);
        res.json({ url, expiresInSeconds: 120, provider: 's3' });
        return;
      }
      const dlToken = issueSignedDocumentDownloadToken({
        cabinetId: session.cabinetId,
        docId: doc.id,
        userId: session.userId,
        version: doc.currentVersion,
        ttlSeconds: 120,
      });
      res.json({
        url: `/api/documents/${encodeURIComponent(doc.id)}/download?dl=${encodeURIComponent(dlToken)}`,
        expiresInSeconds: 120,
        provider: 'local_encrypted',
      });
    } catch (err) {
      sendRouteError(res, err, 500);
    }
  });

  app.get('/api/documents/:docId/download', async (req, res) => {
    try {
      let authorizedCabinetId = '';
      const dlQuery = typeof req.query.dl === 'string' ? req.query.dl : '';

      if (dlQuery) {
        const parsed = verifySignedDocumentDownloadToken(dlQuery);
        if (!parsed || parsed.docId !== req.params.docId) {
          recordAuditLog({
            cabinetId: 'unknown',
            userId: 'signed_url',
            userRole: 'assistant',
            action: 'documents.download',
            outcome: 'denied',
            detail: 'Jeton temporaire de téléchargement expiré ou invalide',
          });
          res.status(403).json({ error: 'Lien de téléchargement expiré ou invalide.' });
          return;
        }
        authorizedCabinetId = parsed.cabinetId;
      } else {
        const session = await authorizeCabinetRequestAsync(req, res, {
          minRole: 'assistant',
          actionName: 'documents.download',
        });
        if (!session) return;
        authorizedCabinetId = session.cabinetId;
      }

      const doc = await getCaseDocumentDb(authorizedCabinetId, req.params.docId);
      if (!doc || !doc.objectKey) {
        res.status(404).json({ error: 'Pièce introuvable dans ce cabinet.' });
        return;
      }

      const storage = getObjectStorageProvider();
      const buffer = await storage.getObjectBuffer(doc.objectKey);
      const actualSha = crypto.createHash('sha256').update(buffer).digest('hex');
      if (doc.sha256 && actualSha !== doc.sha256) {
        res.status(500).json({ error: "Échec de vérification d'intégrité SHA-256 de la pièce." });
        return;
      }

      res.setHeader('Content-Type', doc.mimeType || 'application/octet-stream');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${doc.name.replace(/["\r\n]/g, '_')}"`
      );
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'no-store');
      res.send(buffer);
    } catch (err) {
      sendRouteError(res, err, 500);
    }
  });

  // ==================== ÉCHÉANCES, TÂCHES & CHAT DOSSIER ====================

  app.post('/api/cases/:caseId/deadlines', async (req, res) => {
    const session = await authorizeCabinetRequestAsync(req, res, {
      minRole: 'assistant',
      actionName: 'deadlines.add',
    });
    if (!session) return;
    try {
      const created = await addDeadlineDb(session.cabinetId, req.params.caseId, req.body);
      if (!created) {
        res.status(404).json({ error: 'Dossier introuvable.' });
        return;
      }
      res.status(201).json({ deadline: created });
    } catch (err) {
      sendRouteError(res, err, 500);
    }
  });

  app.patch('/api/cases/:caseId/deadlines/:dlId/toggle', async (req, res) => {
    const session = await authorizeCabinetRequestAsync(req, res, {
      minRole: 'assistant',
      actionName: 'deadlines.toggle',
    });
    if (!session) return;
    const ok = await toggleDeadlineDb(session.cabinetId, req.params.caseId, req.params.dlId);
    if (!ok) {
      res.status(404).json({ error: 'Échéance introuvable.' });
      return;
    }
    res.json({ toggled: true });
  });

  app.delete('/api/cases/:caseId/deadlines/:dlId', async (req, res) => {
    const session = await authorizeCabinetRequestAsync(req, res, {
      minRole: 'assistant',
      actionName: 'deadlines.delete',
    });
    if (!session) return;
    const ok = await removeDeadlineDb(session.cabinetId, req.params.caseId, req.params.dlId);
    if (!ok) {
      res.status(404).json({ error: 'Échéance introuvable.' });
      return;
    }
    res.json({ deleted: true });
  });

  app.post('/api/cases/:caseId/tasks', async (req, res) => {
    const session = await authorizeCabinetRequestAsync(req, res, {
      minRole: 'assistant',
      actionName: 'tasks.add',
    });
    if (!session) return;
    try {
      const created = await addAdminTaskDb(
        session.cabinetId,
        req.params.caseId,
        req.body,
        session.dbUserId,
        session.role
      );
      if (!created) {
        res.status(404).json({ error: 'Dossier introuvable.' });
        return;
      }
      res.status(201).json({ task: created });
    } catch (err) {
      sendRouteError(res, err, 500);
    }
  });

  app.patch('/api/cases/:caseId/tasks/:taskId/toggle', async (req, res) => {
    const session = await authorizeCabinetRequestAsync(req, res, {
      minRole: 'assistant',
      actionName: 'tasks.toggle',
    });
    if (!session) return;
    const ok = await toggleAdminTaskDb(session.cabinetId, req.params.caseId, req.params.taskId);
    if (!ok) {
      res.status(404).json({ error: 'Tâche introuvable.' });
      return;
    }
    res.json({ toggled: true });
  });

  app.delete('/api/cases/:caseId/tasks/:taskId', async (req, res) => {
    const session = await authorizeCabinetRequestAsync(req, res, {
      minRole: 'assistant',
      actionName: 'tasks.delete',
    });
    if (!session) return;
    const ok = await removeAdminTaskDb(session.cabinetId, req.params.caseId, req.params.taskId);
    if (!ok) {
      res.status(404).json({ error: 'Tâche introuvable.' });
      return;
    }
    res.json({ deleted: true });
  });

  app.post('/api/cases/:caseId/chat-messages', async (req, res) => {
    const session = await authorizeCabinetRequestAsync(req, res, {
      minRole: 'juriste',
      actionName: 'cases.chat_persist',
    });
    if (!session) return;
    const ok = await appendCaseChatMessagesDb(
      session.cabinetId,
      req.params.caseId,
      Array.isArray(req.body?.messages) ? req.body.messages : []
    );
    if (!ok) {
      res.status(404).json({ error: 'Dossier introuvable.' });
      return;
    }
    res.json({ saved: true });
  });

  app.delete('/api/cases/:caseId/chat-messages', async (req, res) => {
    const session = await authorizeCabinetRequestAsync(req, res, {
      minRole: 'juriste',
      actionName: 'cases.chat_clear',
    });
    if (!session) return;
    await clearCaseChatDb(session.cabinetId, req.params.caseId);
    res.json({ cleared: true });
  });

  // ==================== CONVERSATIONS & ACTIVITÉS ====================

  app.get('/api/conversations', async (req, res) => {
    const session = await authorizeCabinetRequestAsync(req, res, {
      minRole: 'assistant',
      actionName: 'conversations.list',
    });
    if (!session) return;
    try {
      const list = await listConversationsDb(session.cabinetId);
      res.json({ conversations: list });
    } catch (err) {
      sendRouteError(res, err, 500);
    }
  });

  app.post('/api/conversations', async (req, res) => {
    const session = await authorizeCabinetRequestAsync(req, res, {
      minRole: 'assistant',
      actionName: 'conversations.create',
    });
    if (!session) return;
    try {
      const created = await createConversationDb({
        id: req.body?.id,
        cabinetId: session.cabinetId,
        userId: session.dbUserId,
        title: req.body?.title,
        mode: req.body?.mode,
        linkedCaseId: req.body?.linkedCaseId,
        legalDomain: req.body?.legalDomain,
      });
      res.status(201).json({ conversation: created });
    } catch (err) {
      sendRouteError(res, err, 500);
    }
  });

  app.patch('/api/conversations/:convId', async (req, res) => {
    const session = await authorizeCabinetRequestAsync(req, res, {
      minRole: 'assistant',
      actionName: 'conversations.update',
    });
    if (!session) return;
    try {
      const updated = await updateConversationDb(
        session.cabinetId,
        req.params.convId,
        req.body || {}
      );
      if (!updated) {
        res.status(404).json({ error: 'Conversation introuvable dans ce cabinet.' });
        return;
      }
      res.json({ conversation: updated });
    } catch (err) {
      sendRouteError(res, err, 500);
    }
  });

  app.delete('/api/conversations/:convId', async (req, res) => {
    const session = await authorizeCabinetRequestAsync(req, res, {
      minRole: 'assistant',
      actionName: 'conversations.delete',
    });
    if (!session) return;
    try {
      const ok = await deleteConversationDb(session.cabinetId, req.params.convId);
      if (!ok) {
        res.status(404).json({ error: 'Conversation introuvable dans ce cabinet.' });
        return;
      }
      res.json({ deleted: true });
    } catch (err) {
      sendRouteError(res, err, 500);
    }
  });

  app.post('/api/conversations/:convId/messages', async (req, res) => {
    const session = await authorizeCabinetRequestAsync(req, res, {
      minRole: 'assistant',
      actionName: 'conversations.append_messages',
    });
    if (!session) return;
    try {
      const ok = await appendConversationMessagesDb(
        session.cabinetId,
        req.params.convId,
        Array.isArray(req.body?.messages) ? req.body.messages : [],
        req.body?.autoTitle
      );
      if (!ok) {
        res.status(404).json({ error: 'Conversation introuvable dans ce cabinet.' });
        return;
      }
      res.json({ saved: true });
    } catch (err) {
      sendRouteError(res, err, 500);
    }
  });

  app.post('/api/activities', async (req, res) => {
    const session = await authorizeCabinetRequestAsync(req, res, {
      minRole: 'assistant',
      actionName: 'activities.record',
    });
    if (!session) return;
    try {
      const activity = await recordCaseHistoryDb({
        cabinetId: session.cabinetId,
        caseId: req.body?.caseId,
        caseTitle: String(req.body?.caseTitle || 'Dossier'),
        actorUserId: session.dbUserId,
        actorRole: session.role,
        type: String(req.body?.type || 'research_run'),
        label: String(req.body?.label || 'Activité enregistrée'),
      });
      res.status(201).json({ activity });
    } catch (err) {
      sendRouteError(res, err, 500);
    }
  });

  // ==================== RGPD, PORTABILITÉ ZIP, RÉTENTION & INCIDENTS ====================

  app.get('/api/rgpd/export', async (req, res) => {
    const session = await authorizeCabinetRequestAsync(req, res, {
      minRole: 'associe',
      actionName: 'rgpd.export',
    });
    if (!session) return;
    try {
      const format = req.query.format === 'zip' ? 'zip' : 'json';
      const bundle = await exportCabinetBundleDb(session.cabinetId, session.dbUserId, format);
      if (format === 'zip') {
        const entries = [
          {
            path: 'manifest.json',
            content: JSON.stringify(
              {
                exportedAt: bundle.exportedAt,
                cabinet: bundle.cabinet,
                casesCount: bundle.cases.length,
                conversationsCount: bundle.conversations.length,
              },
              null,
              2
            ),
          },
          {
            path: 'cases/all_cases.json',
            content: JSON.stringify(bundle.cases, null, 2),
          },
          {
            path: 'conversations/threads.json',
            content: JSON.stringify(bundle.conversations, null, 2),
          },
          {
            path: 'security/audit_logs.json',
            content: JSON.stringify(bundle.auditLogs, null, 2),
          },
          ...bundle.cases.flatMap((c) =>
            c.documents.map((d) => ({
              path: `documents/${c.reference}/${d.name}.txt`,
              content: d.extractedText || '',
            }))
          ),
        ];
        const zipBuf = buildZipArchive(entries);
        res.setHeader('Content-Type', 'application/zip');
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="LEXIA_RGPD_${session.cabinetId}_${new Date().toISOString().slice(0, 10)}.zip"`
        );
        res.send(zipBuf);
        return;
      }
      res.json(bundle);
    } catch (err) {
      sendRouteError(res, err, 500);
    }
  });

  app.post('/api/rgpd/erasure', async (req, res) => {
    const session = await authorizeCabinetRequestAsync(req, res, {
      minRole: 'associe',
      actionName: 'rgpd.erasure',
    });
    if (!session) return;
    try {
      const result = await purgeCabinetDataRgpdDb(session.cabinetId, session.dbUserId);
      res.json({ erased: true, ...result });
    } catch (err) {
      sendRouteError(res, err, 500);
    }
  });

  app.patch('/api/rgpd/retention', async (req, res) => {
    const session = await authorizeCabinetRequestAsync(req, res, {
      minRole: 'associe',
      actionName: 'rgpd.retention',
    });
    if (!session) return;
    try {
      const days = Number(req.body?.retentionDays);
      if (!Number.isFinite(days) || days < 30) {
        res.status(400).json({ error: 'Durée de conservation invalide (minimum 30 jours).' });
        return;
      }
      const updated = await updateCabinetRetentionDb(session.cabinetId, days, session.dbUserId);
      res.json(updated);
    } catch (err) {
      sendRouteError(res, err, 500);
    }
  });

  app.get('/api/rgpd/incidents', async (req, res) => {
    const session = await authorizeCabinetRequestAsync(req, res, {
      minRole: 'associe',
      actionName: 'rgpd.incidents_list',
    });
    if (!session) return;
    try {
      const incidents = await listRgpdIncidentsDb(session.cabinetId);
      res.json({ incidents });
    } catch (err) {
      sendRouteError(res, err, 500);
    }
  });

  app.post('/api/rgpd/incidents', async (req, res) => {
    const session = await authorizeCabinetRequestAsync(req, res, {
      minRole: 'associe',
      actionName: 'rgpd.incidents_create',
    });
    if (!session) return;
    try {
      const { severity, title, description, cnilNotificationRequired } = req.body || {};
      if (!title || !description) {
        res.status(400).json({ error: "Titre et description de l'incident requis." });
        return;
      }
      const incident = await createRgpdIncidentDb({
        cabinetId: session.cabinetId,
        severity: severity || 'majeure',
        title: String(title),
        description: String(description),
        cnilNotificationRequired: Boolean(cnilNotificationRequired),
        reportedByUserId: session.dbUserId,
      });
      res.status(201).json({ incident });
    } catch (err) {
      sendRouteError(res, err, 500);
    }
  });

  // ==================== CONNECTEURS OFFICIELS & MÉTRIQUES ====================

  app.post('/api/legal-sources/search', async (req, res) => {
    const session = await authorizeCabinetRequestAsync(req, res, {
      minRole: 'juriste',
      actionName: 'legal_sources.search',
    });
    if (!session) return;
    try {
      const { query, connectorIds, factsDate } = req.body || {};
      if (!query || typeof query !== 'string') {
        res.status(400).json({ error: 'Requête juridique manquante.' });
        return;
      }
      const results = await searchOfficialLegalConnectors(query, {
        connectorIds: Array.isArray(connectorIds) ? connectorIds : undefined,
        factsDate: typeof factsDate === 'string' ? factsDate : undefined,
      });
      res.json({
        descriptors: getAllLegalConnectorsDescriptors(),
        results,
      });
    } catch (err) {
      sendRouteError(res, err, 500);
    }
  });

  app.get('/api/legal-sources/snapshots', async (req, res) => {
    const session = await authorizeCabinetRequestAsync(req, res, {
      minRole: 'juriste',
      actionName: 'legal_sources.snapshots',
    });
    if (!session) return;
    const snapshots = await listLegalSourceSnapshotsDb(25);
    res.json({ snapshots });
  });

  app.get('/api/metrics', async (req, res) => {
    const metricsToken = process.env.METRICS_BEARER_TOKEN?.trim();
    const bearer = extractBearerToken(req);
    if (metricsToken && bearer === metricsToken) {
      if (req.query.format === 'prometheus') {
        res.setHeader('Content-Type', 'text/plain; version=0.0.4; charset=utf-8');
        res.send(formatPrometheusMetrics());
        return;
      }
      res.json({
        metrics: getOperationalMetricsSnapshot(),
        storage: getObjectStorageStatus(),
        databaseConfigured: isPostgresConfigured(),
      });
      return;
    }

    const session = await authorizeCabinetRequestAsync(req, res, {
      minRole: 'associe',
      actionName: 'system.metrics',
    });
    if (!session) return;

    if (req.query.format === 'prometheus') {
      res.setHeader('Content-Type', 'text/plain; version=0.0.4; charset=utf-8');
      res.send(formatPrometheusMetrics());
      return;
    }
    res.json({
      metrics: getOperationalMetricsSnapshot(),
      storage: getObjectStorageStatus(),
      databaseConfigured: isPostgresConfigured(),
    });
  });
}
