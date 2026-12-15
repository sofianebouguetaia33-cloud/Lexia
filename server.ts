import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isPostgresConfigured } from './src/db/index.ts';
import {
  analyzeCaseStrategyServer,
  analyzeLegalCaseServer,
  chatCaseServer,
  detectLegalDomainServer,
  extractAdminDeadlinesServer,
  extractDocumentTextServer,
  generateCaseReportServer,
  generateLegalDraftServer,
  getSystemArchitectureStatus,
  LEXIA_MODEL,
  runLegalResearchServer,
  streamAssistantChatServer,
  streamCaseChatServer,
} from './server/geminiService.ts';
import { saveCaseAnalysisPayloadDb } from './server/db/lexiaRepository.ts';
import {
  incrementAiMetric,
  logStructured,
  recordHttpMetric,
} from './server/observability/logger.ts';
import { getActiveAIProvider } from './server/providers/aiProvider.ts';
import { registerPhase2Routes } from './server/routes/phase2Routes.ts';
import { authorizeCabinetRequestAsync } from './server/security/securityManager.ts';
import { getObjectStorageStatus } from './server/storage/documentStorage.ts';
import type { StrategicAngle } from './src/types/lexia.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const app = express();
const parsedEnvPort = Number.parseInt(process.env.PORT || '3000', 10);
const PORT =
  Number.isFinite(parsedEnvPort) && parsedEnvPort > 0 && parsedEnvPort <= 65535
    ? parsedEnvPort
    : 3000;

app.set('trust proxy', true);
app.disable('x-powered-by');
app.use(express.json({ limit: '25mb' }));

interface IpRateRecord {
  authCount: number;
  apiCount: number;
  resetAt: number;
}
const requestIpCounts = new Map<string, IpRateRecord>();

setInterval(() => {
  const now = Date.now();
  for (const [ip, rec] of requestIpCounts.entries()) {
    if (now > rec.resetAt) {
      requestIpCounts.delete(ip);
    }
  }
}, 5 * 60_000).unref();

function globalRateLimiter(req: express.Request, res: express.Response, next: express.NextFunction) {
  // Ne jamais comptabiliser les assets statiques, bundles Vite ni le healthcheck dans le quota API
  if (!req.path.startsWith('/api/') || req.path === '/api/health') {
    return next();
  }

  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  let record = requestIpCounts.get(ip);
  if (!record || now > record.resetAt) {
    record = { authCount: 0, apiCount: 0, resetAt: now + 60_000 };
    requestIpCounts.set(ip, record);
  }

  if (req.path.startsWith('/api/auth')) {
    record.authCount += 1;
    if (record.authCount > 35) {
      const retryAfterSec = Math.max(1, Math.ceil((record.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        error: 'Trop de requêtes d’authentification. Veuillez patienter avant de réessayer.',
        code: 'RATE_LIMIT_AUTH',
        retryAfter: retryAfterSec,
      });
      return;
    }
  } else {
    record.apiCount += 1;
    if (record.apiCount > 150) {
      const retryAfterSec = Math.max(1, Math.ceil((record.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        error: 'Trop de requêtes réseau sur votre adresse IP. Veuillez patienter avant de réessayer.',
        code: 'RATE_LIMIT_GLOBAL',
        retryAfter: retryAfterSec,
      });
      return;
    }
  }

  next();
}
app.use(globalRateLimiter);

// En-têtes de sécurité HTTP & métriques techniques structurées
app.use((req, res, next) => {
  const started = Date.now();
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'geolocation=(), microphone=(), camera=()');
  res.on('finish', () => {
    const duration = Date.now() - started;
    recordHttpMetric(res.statusCode, duration);
    if (req.path.startsWith('/api/') && req.path !== '/api/health') {
      logStructured(res.statusCode >= 500 ? 'error' : 'info', 'http_request', {
        method: req.method,
        path: req.path,
        status: res.statusCode,
        durationMs: duration,
      });
    }
  });
  next();
});

function buildSseErrorPayload(err: unknown, fallback: string) {
  const message = err instanceof Error ? err.message : fallback;
  const isQuota =
    message.includes('Quota de requêtes') ||
    message.includes('RESOURCE_EXHAUSTED') ||
    (err as { status?: number })?.status === 429;
  return {
    type: 'error',
    error: message,
    ...(isQuota ? { code: 'GEMINI_QUOTA_EXCEEDED', status: 429, retryAfter: 15 } : {}),
  };
}

function handleApiError(res: express.Response, err: unknown, fallback: string) {
  const message = err instanceof Error ? err.message : fallback;
  const isQuota =
    message.includes('Quota de requêtes') ||
    message.includes('RESOURCE_EXHAUSTED') ||
    (err as { status?: number })?.status === 429;
  if (isQuota) {
    res.setHeader('Retry-After', '15');
    res.status(429).json({
      error: message,
      code: 'GEMINI_QUOTA_EXCEEDED',
      retryAfter: 15,
    });
    return;
  }
  const status =
    message.includes('Clé API Gemini manquante') || message.includes('OPENAI_API_KEY manquant')
      ? 503
      : 500;
  res.status(status).json({ error: message });
}

function initSse(res: express.Response) {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  let aborted = false;
  res.on('close', () => {
    aborted = true;
  });

  const sendEvent = (payload: Record<string, unknown>) => {
    if (aborted) return;
    res.write(`data: ${JSON.stringify(payload)}\n\n`);
  };

  return {
    isAborted: () => aborted,
    sendEvent,
  };
}

app.get('/api/health', (_req, res) => {
  const provider = getActiveAIProvider();
  res.json({
    status: 'ok',
    service: 'lexia',
    provider: provider.key,
    model: LEXIA_MODEL,
    configured: provider.isConfigured,
    databaseConfigured: isPostgresConfigured(),
    storageProvider: getObjectStorageStatus().provider,
  });
});

// ==================== ROUTES PHASE 2 (AUTH, DB, S3, RGPD, CONNECTEURS) ====================
registerPhase2Routes(app);

app.get('/api/system/status', (req, res) => {
  const cabinetId = String(req.headers['x-lexia-cabinet-id'] || 'cab-principal').trim();
  res.json(getSystemArchitectureStatus(cabinetId));
});

// ==================== EXTRACTION MULTI-FORMATS ====================

app.post('/api/documents/extract', async (req, res) => {
  const session = await authorizeCabinetRequestAsync(req, res, {
    minRole: 'assistant',
    isAiCall: false,
    actionName: 'documents.extract',
  });
  if (!session) return;

  try {
    const { name, mimeType, base64, textContent } = req.body || {};
    if (!name || typeof name !== 'string') {
      res.status(400).json({ error: 'Nom de fichier manquant.' });
      return;
    }
    const result = await extractDocumentTextServer({ name, mimeType, base64, textContent });
    res.json(result);
  } catch (err) {
    handleApiError(res, err, "Erreur lors de l'extraction du document.");
  }
});

app.post('/api/domains/detect', async (req, res) => {
  const session = await authorizeCabinetRequestAsync(req, res, {
    minRole: 'juriste',
    isAiCall: true,
    actionName: 'domains.detect',
  });
  if (!session) return;

  try {
    const { text } = req.body || {};
    if (!text || typeof text !== 'string') {
      res.status(400).json({ error: 'Texte manquant pour la qualification.' });
      return;
    }
    const result = await detectLegalDomainServer(text, session.cabinetId);
    res.json(result);
  } catch (err) {
    handleApiError(res, err, 'Erreur lors de la détection du domaine juridique.');
  }
});

// ==================== ANALYSE, RAPPORT & STRATÉGIE ====================

app.post('/api/cases/analyze', async (req, res) => {
  const session = await authorizeCabinetRequestAsync(req, res, {
    minRole: 'juriste',
    isAiCall: true,
    actionName: 'cases.analyze',
  });
  if (!session) return;

  try {
    const { legalCase } = req.body || {};
    if (!legalCase) {
      res.status(400).json({ error: 'Données du dossier manquantes.' });
      return;
    }
    incrementAiMetric();
    const result = await analyzeLegalCaseServer(legalCase, undefined, session.cabinetId);
    if (isPostgresConfigured() && legalCase.id) {
      await saveCaseAnalysisPayloadDb({
        cabinetId: session.cabinetId,
        caseId: legalCase.id,
        kind: 'analysis',
        payload: result,
        actorUserId: session.dbUserId,
        actorRole: session.role,
        label: 'Analyse documentaire sourcée effectuée',
        activityType: 'analysis_run',
      }).catch(() => false);
    }
    res.json(result);
  } catch (err) {
    handleApiError(res, err, "Erreur lors de l'analyse documentaire.");
  }
});

app.post('/api/cases/analyze/stream', async (req, res) => {
  const session = await authorizeCabinetRequestAsync(req, res, {
    minRole: 'juriste',
    isAiCall: true,
    actionName: 'cases.analyze_stream',
  });
  if (!session) return;

  const { legalCase } = req.body || {};
  if (!legalCase) {
    res.status(400).json({ error: 'Données du dossier manquantes.' });
    return;
  }
  incrementAiMetric();
  const { isAborted, sendEvent } = initSse(res);
  try {
    const result = await analyzeLegalCaseServer(
      legalCase,
      (evt) => sendEvent({ type: 'status', ...evt }),
      session.cabinetId
    );
    if (isPostgresConfigured() && legalCase.id) {
      await saveCaseAnalysisPayloadDb({
        cabinetId: session.cabinetId,
        caseId: legalCase.id,
        kind: 'analysis',
        payload: result,
        actorUserId: session.dbUserId,
        actorRole: session.role,
        label: 'Analyse documentaire sourcée effectuée',
        activityType: 'analysis_run',
      }).catch(() => false);
    }
    if (!isAborted()) {
      sendEvent({ type: 'result', data: result });
      res.end();
    }
  } catch (err) {
    if (!isAborted()) {
      sendEvent({
        type: 'error',
        error: err instanceof Error ? err.message : "Erreur lors de l'analyse documentaire.",
      });
      res.end();
    }
  }
});

app.post('/api/cases/report', async (req, res) => {
  const session = await authorizeCabinetRequestAsync(req, res, {
    minRole: 'juriste',
    isAiCall: true,
    actionName: 'cases.report',
  });
  if (!session) return;

  try {
    const { legalCase } = req.body || {};
    if (!legalCase) {
      res.status(400).json({ error: 'Données du dossier manquantes.' });
      return;
    }
    incrementAiMetric();
    const result = await generateCaseReportServer(legalCase, undefined, session.cabinetId);
    if (isPostgresConfigured() && legalCase.id) {
      await saveCaseAnalysisPayloadDb({
        cabinetId: session.cabinetId,
        caseId: legalCase.id,
        kind: 'report',
        payload: result,
        actorUserId: session.dbUserId,
        actorRole: session.role,
        label: 'Rapport complet I–XI généré et audité',
        activityType: 'report_generated',
      }).catch(() => false);
    }
    res.json(result);
  } catch (err) {
    handleApiError(res, err, 'Erreur lors de la génération du rapport.');
  }
});

app.post('/api/cases/report/stream', async (req, res) => {
  const session = await authorizeCabinetRequestAsync(req, res, {
    minRole: 'juriste',
    isAiCall: true,
    actionName: 'cases.report_stream',
  });
  if (!session) return;

  const { legalCase } = req.body || {};
  if (!legalCase) {
    res.status(400).json({ error: 'Données du dossier manquantes.' });
    return;
  }
  incrementAiMetric();
  const { isAborted, sendEvent } = initSse(res);
  try {
    const result = await generateCaseReportServer(
      legalCase,
      (evt) => sendEvent({ type: 'status', ...evt }),
      session.cabinetId
    );
    if (isPostgresConfigured() && legalCase.id) {
      await saveCaseAnalysisPayloadDb({
        cabinetId: session.cabinetId,
        caseId: legalCase.id,
        kind: 'report',
        payload: result,
        actorUserId: session.dbUserId,
        actorRole: session.role,
        label: 'Rapport complet I–XI généré et audité',
        activityType: 'report_generated',
      }).catch(() => false);
    }
    if (!isAborted()) {
      sendEvent({ type: 'result', data: result });
      res.end();
    }
  } catch (err) {
    if (!isAborted()) {
      sendEvent({
        type: 'error',
        error: err instanceof Error ? err.message : 'Erreur lors de la génération du rapport.',
      });
      res.end();
    }
  }
});

app.post('/api/cases/strategy', async (req, res) => {
  const session = await authorizeCabinetRequestAsync(req, res, {
    minRole: 'juriste',
    isAiCall: true,
    actionName: 'cases.strategy',
  });
  if (!session) return;

  try {
    const { legalCase, angle } = req.body || {};
    if (!legalCase) {
      res.status(400).json({ error: 'Données du dossier manquantes.' });
      return;
    }
    incrementAiMetric();
    const chosenAngle = (angle || 'analyse_critique_independante') as StrategicAngle;
    const result = await analyzeCaseStrategyServer(
      legalCase,
      chosenAngle,
      undefined,
      session.cabinetId
    );
    if (isPostgresConfigured() && legalCase.id) {
      await saveCaseAnalysisPayloadDb({
        cabinetId: session.cabinetId,
        caseId: legalCase.id,
        kind: 'strategy',
        angle: chosenAngle,
        payload: result,
        actorUserId: session.dbUserId,
        actorRole: session.role,
        label: `Stratégie contentieuse (${result.angleLabel})`,
        activityType: 'strategy_run',
      }).catch(() => false);
    }
    res.json(result);
  } catch (err) {
    handleApiError(res, err, "Erreur lors de l'analyse stratégique.");
  }
});

app.post('/api/cases/strategy/stream', async (req, res) => {
  const session = await authorizeCabinetRequestAsync(req, res, {
    minRole: 'juriste',
    isAiCall: true,
    actionName: 'cases.strategy_stream',
  });
  if (!session) return;

  const { legalCase, angle } = req.body || {};
  if (!legalCase) {
    res.status(400).json({ error: 'Données du dossier manquantes.' });
    return;
  }
  incrementAiMetric();
  const { isAborted, sendEvent } = initSse(res);
  try {
    const chosenAngle = (angle || 'analyse_critique_independante') as StrategicAngle;
    const result = await analyzeCaseStrategyServer(
      legalCase,
      chosenAngle,
      (evt) => sendEvent({ type: 'status', ...evt }),
      session.cabinetId
    );
    if (isPostgresConfigured() && legalCase.id) {
      await saveCaseAnalysisPayloadDb({
        cabinetId: session.cabinetId,
        caseId: legalCase.id,
        kind: 'strategy',
        angle: chosenAngle,
        payload: result,
        actorUserId: session.dbUserId,
        actorRole: session.role,
        label: `Stratégie contentieuse (${result.angleLabel})`,
        activityType: 'strategy_run',
      }).catch(() => false);
    }
    if (!isAborted()) {
      sendEvent({ type: 'result', data: result });
      res.end();
    }
  } catch (err) {
    if (!isAborted()) {
      sendEvent({
        type: 'error',
        error: err instanceof Error ? err.message : "Erreur lors de l'analyse stratégique.",
      });
      res.end();
    }
  }
});

app.post('/api/cases/deadlines', async (req, res) => {
  const session = await authorizeCabinetRequestAsync(req, res, {
    minRole: 'assistant',
    isAiCall: true,
    actionName: 'cases.deadlines',
  });
  if (!session) return;

  try {
    const { legalCase } = req.body || {};
    if (!legalCase) {
      res.status(400).json({ error: 'Données du dossier manquantes.' });
      return;
    }
    const result = await extractAdminDeadlinesServer(legalCase, session.cabinetId);
    res.json(result);
  } catch (err) {
    handleApiError(res, err, "Erreur lors de l'extraction des délais.");
  }
});

app.post('/api/cases/chat', async (req, res) => {
  const session = await authorizeCabinetRequestAsync(req, res, {
    minRole: 'juriste',
    isAiCall: true,
    actionName: 'cases.chat',
  });
  if (!session) return;

  try {
    const { legalCase, message, history } = req.body || {};
    if (!legalCase || !message) {
      res.status(400).json({ error: 'Dossier ou question manquante.' });
      return;
    }
    const result = await chatCaseServer({
      legalCase,
      message,
      history: Array.isArray(history) ? history : [],
      cabinetId: session.cabinetId,
    });
    res.json(result);
  } catch (err) {
    handleApiError(res, err, "Erreur lors de l'échange avec l'assistant.");
  }
});

app.post('/api/cases/chat/stream', async (req, res) => {
  const session = await authorizeCabinetRequestAsync(req, res, {
    minRole: 'juriste',
    isAiCall: true,
    actionName: 'cases.chat_stream',
  });
  if (!session) return;

  const { legalCase, message, history } = req.body || {};
  if (!legalCase || !message || typeof message !== 'string') {
    res.status(400).json({ error: 'Dossier ou question manquante.' });
    return;
  }
  const { isAborted, sendEvent } = initSse(res);
  try {
    const result = await streamCaseChatServer({
      legalCase,
      message,
      history: Array.isArray(history) ? history : [],
      cabinetId: session.cabinetId,
      isAborted,
      onStatus: (step, label) => sendEvent({ type: 'status', step, label }),
      onChunk: (text) => sendEvent({ type: 'chunk', text }),
    });
    if (!isAborted()) {
      sendEvent({
        type: 'done',
        sources: result.sources,
        metrics: result.metrics,
      });
      res.end();
    }
  } catch (err) {
    if (!isAborted()) {
      sendEvent(buildSseErrorPayload(err, "Erreur lors de l'échange dossier."));
      res.end();
    }
  }
});

app.post('/api/research', async (req, res) => {
  const session = await authorizeCabinetRequestAsync(req, res, {
    minRole: 'juriste',
    isAiCall: true,
    actionName: 'research.run',
  });
  if (!session) return;

  try {
    const {
      query,
      selectedDomain,
      autoDetectDomain,
      factsDate,
      decisionsToCompare,
      legalCase,
    } = req.body || {};
    if (!query || typeof query !== 'string') {
      res.status(400).json({ error: 'Requête juridique manquante.' });
      return;
    }
    const result = await runLegalResearchServer(
      {
        query,
        selectedDomain,
        autoDetectDomain: Boolean(autoDetectDomain),
        factsDate,
        decisionsToCompare,
        legalCase,
      },
      undefined,
      session.cabinetId
    );
    res.json(result);
  } catch (err) {
    handleApiError(res, err, 'Erreur lors de la recherche juridique.');
  }
});

app.post('/api/research/stream', async (req, res) => {
  const session = await authorizeCabinetRequestAsync(req, res, {
    minRole: 'juriste',
    isAiCall: true,
    actionName: 'research.stream',
  });
  if (!session) return;

  const {
    query,
    selectedDomain,
    autoDetectDomain,
    factsDate,
    decisionsToCompare,
    legalCase,
  } = req.body || {};
  if (!query || typeof query !== 'string') {
    res.status(400).json({ error: 'Requête juridique manquante.' });
    return;
  }
  const { isAborted, sendEvent } = initSse(res);
  try {
    const result = await runLegalResearchServer(
      {
        query,
        selectedDomain,
        autoDetectDomain: Boolean(autoDetectDomain),
        factsDate,
        decisionsToCompare,
        legalCase,
      },
      (evt) => sendEvent({ type: 'status', ...evt }),
      session.cabinetId
    );
    if (!isAborted()) {
      sendEvent({ type: 'result', data: result });
      res.end();
    }
  } catch (err) {
    if (!isAborted()) {
      sendEvent({
        type: 'error',
        error: err instanceof Error ? err.message : 'Erreur lors de la recherche juridique.',
      });
      res.end();
    }
  }
});

app.post('/api/draft', async (req, res) => {
  const session = await authorizeCabinetRequestAsync(req, res, {
    minRole: 'juriste',
    isAiCall: true,
    actionName: 'draft.run',
  });
  if (!session) return;

  try {
    const { documentType, technicalLevel, selectedDomain, instructions, legalCase, letterMetadata } =
      req.body || {};
    if (!documentType || !technicalLevel) {
      res.status(400).json({ error: 'Paramètres de rédaction incomplets.' });
      return;
    }
    const result = await generateLegalDraftServer(
      {
        documentType,
        technicalLevel,
        selectedDomain,
        instructions: instructions || '',
        legalCase,
        letterMetadata,
      },
      undefined,
      session.cabinetId
    );
    res.json(result);
  } catch (err) {
    handleApiError(res, err, 'Erreur lors de la rédaction juridique.');
  }
});

app.post('/api/draft/stream', async (req, res) => {
  const session = await authorizeCabinetRequestAsync(req, res, {
    minRole: 'juriste',
    isAiCall: true,
    actionName: 'draft.stream',
  });
  if (!session) return;

  const { documentType, technicalLevel, selectedDomain, instructions, legalCase, letterMetadata } =
    req.body || {};
  if (!documentType || !technicalLevel) {
    res.status(400).json({ error: 'Paramètres de rédaction incomplets.' });
    return;
  }
  const { isAborted, sendEvent } = initSse(res);
  try {
    const result = await generateLegalDraftServer(
      {
        documentType,
        technicalLevel,
        selectedDomain,
        instructions: instructions || '',
        legalCase,
        letterMetadata,
      },
      (evt) => sendEvent({ type: 'status', ...evt }),
      session.cabinetId
    );
    if (!isAborted()) {
      sendEvent({ type: 'result', data: result });
      res.end();
    }
  } catch (err) {
    if (!isAborted()) {
      sendEvent(buildSseErrorPayload(err, 'Erreur lors de la rédaction juridique.'));
      res.end();
    }
  }
});

app.post('/api/assistant/chat/stream', async (req, res) => {
  const session = await authorizeCabinetRequestAsync(req, res, {
    minRole: 'juriste',
    isAiCall: true,
    actionName: 'assistant.chat_stream',
  });
  if (!session) return;

  const { message, history, mode, linkedCase, attachments, legalDomain } = req.body || {};
  if (!message || typeof message !== 'string') {
    res.status(400).json({ error: 'Message manquant.' });
    return;
  }

  const { isAborted, sendEvent } = initSse(res);

  try {
    const result = await streamAssistantChatServer({
      message,
      history: Array.isArray(history) ? history : [],
      mode: mode || 'general',
      linkedCase: linkedCase || null,
      attachments: Array.isArray(attachments) ? attachments : [],
      legalDomain: legalDomain || 'Automatique',
      cabinetId: session.cabinetId,
      isAborted,
      onStatus: (step, label) => sendEvent({ type: 'status', step, label }),
      onChunk: (text) => {
        sendEvent({ type: 'chunk', text });
      },
    });
    if (!isAborted()) {
      sendEvent({
        type: 'done',
        sources: result.sources,
        suggestedTitle: result.suggestedTitle,
        metrics: result.metrics,
      });
      res.end();
    }
  } catch (err) {
    if (!isAborted()) {
      sendEvent(buildSseErrorPayload(err, "Erreur de l'assistant IA."));
      res.end();
    }
  }
});

async function ensureProductionFrontendBuild(
  distDir: string,
  distIndexPath: string
): Promise<boolean> {
  if (fs.existsSync(distIndexPath)) return true;
  const sourceEntry = path.join(__dirname, 'src', 'main.tsx');
  const htmlEntry = path.join(__dirname, 'index.html');
  if (!fs.existsSync(sourceEntry) || !fs.existsSync(htmlEntry)) {
    return false;
  }
  console.warn(
    `[LEXIA] ${distIndexPath} absent au démarrage production : exécution automatique de Vite build...`
  );
  const { build } = await import('vite');
  await build({
    root: __dirname,
    build: { outDir: distDir, emptyOutDir: true },
  });
  return fs.existsSync(distIndexPath);
}

async function startServer() {
  const distDir = path.join(__dirname, 'dist');
  const distIndexPath = path.join(distDir, 'index.html');
  const rootIndexPath = path.join(__dirname, 'index.html');

  const isProd =
    process.env.NODE_ENV === 'production' ||
    Boolean(process.env.K_SERVICE) ||
    process.env.npm_lifecycle_event === 'start';

  // Si le build de production est absent au démarrage, on le génère immédiatement
  if (!fs.existsSync(distIndexPath)) {
    await ensureProductionFrontendBuild(distDir, distIndexPath).catch((err) => {
      console.error('[LEXIA] Avertissement : échec du build frontend automatique au démarrage :', err);
    });
  }

  // Empêche toute route /api/* inconnue d'être interceptée par le fallback React SPA
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Route API introuvable.' });
  });

  if (!isProd && !fs.existsSync(distIndexPath)) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
    }

    app.get('*', (_req, res) => {
      if (fs.existsSync(distIndexPath)) {
        res.sendFile(distIndexPath);
      } else if (fs.existsSync(rootIndexPath)) {
        // Fallback ultime en mode source (Preview AI Studio)
        res.sendFile(rootIndexPath);
      } else {
        res.status(503).json({
          error: 'Build frontend indisponible (dist/index.html manquant).',
        });
      }
    });
  }

  const httpServer = app.listen(PORT, '0.0.0.0', () => {
    console.log(
      `LEXIA server listening on http://0.0.0.0:${PORT} (mode=${isProd ? 'production' : 'development'})`
    );
  });

  httpServer.on('error', (err) => {
    console.error('LEXIA HTTP server error:', err);
    process.exit(1);
  });

  const shutdown = (signal: string) => {
    console.log(`[LEXIA] Signal ${signal} reçu, arrêt propre du serveur...`);
    httpServer.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 5000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

process.on('unhandledRejection', (reason) => {
  console.error('[LEXIA] unhandledRejection:', reason);
});

if (process.env.LEXIA_SKIP_LISTEN !== '1') {
  startServer().catch((err) => {
    console.error('Failed to start LEXIA server:', err);
    process.exit(1);
  });
}
