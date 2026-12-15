import { Type } from '@google/genai';
import type {
  AnalysisReport,
  CaseAnalysis,
  CaseDeadline,
  CaseDocument,
  CaseStrategyAnalysis,
  ChatAttachment,
  ChatMessage,
  ChatSourceLink,
  DocumentCategory,
  DraftDocumentType,
  LegalCase,
  LegalDraftResult,
  LegalResearchResult,
  LetterMetadata,
  PerformanceMetrics,
  PerformanceTimingStep,
  ProfessionalLetterHeader,
  StrategicAngle,
  SystemArchitectureStatus,
  TechnicalLevel,
} from '../src/types/lexia.ts';
import { extractDocumentTextServer } from './documentExtractor.ts';
import {
  buildOfficialSearchUrl,
  getAllLegalConnectorsDescriptors,
} from './legal/legalConnectors.ts';
import { getFallbackModels, getModelRouterCatalog, selectModelRoute } from './modelRouter.ts';
import {
  domainDetectCache,
  getAllCacheStats,
  researchResultCache,
  sha256Hex,
} from './perfCache.ts';
import {
  estimateTokensAndCostEur,
  getActiveAIProvider,
  getAvailableProvidersList,
  type AIGenerateRequest,
} from './providers/aiProvider.ts';
import { compactConversationHistory, retrieveRelevantContext } from './ragEngine.ts';
import { isPostgresConfigured } from '../src/db/index.ts';
import { getOidcDescriptor } from './security/oidcProvider.ts';
import {
  ANTI_INJECTION_SYSTEM_DIRECTIVE,
  getCabinetConsumption,
  recordCabinetConsumption,
  sanitizeExternalUrl,
} from './security/securityManager.ts';
import { getObjectStorageStatus } from './storage/documentStorage.ts';

export const LEXIA_MODEL = process.env.LEXIA_DEEP_MODEL?.trim() || 'gemini-3.5-flash-lite';
export { extractDocumentTextServer };

export interface ProgressEventPayload {
  step: string;
  label: string;
  elapsedMs: number;
}

function formatProviderError(err: unknown): Error {
  const msg = err instanceof Error ? err.message : String(err);
  const status = (err as { status?: number })?.status;
  if (
    msg.includes('Clé API Gemini manquante') ||
    msg.includes('OPENAI_API_KEY manquant') ||
    msg.includes('Délai d’attente dépassé')
  ) {
    return new Error(msg);
  }
  if (status === 403 || msg.includes('API_KEY_INVALID') || msg.includes('PERMISSION_DENIED')) {
    return new Error(
      'Clé API IA invalide ou refusée côté serveur. Vérifiez vos secrets dans Settings > Secrets.'
    );
  }
  if (status === 429 || msg.includes('RESOURCE_EXHAUSTED')) {
    return new Error(
      'Quota de requêtes du fournisseur IA (Google Gemini) temporairement atteint. Veuillez patienter quelques secondes avant de réessayer.'
    );
  }
  if (status === 503 || msg.includes('UNAVAILABLE')) {
    return new Error('Service IA temporairement indisponible. Réessayez dans un instant.');
  }
  return new Error(msg || 'Erreur du moteur juridique IA.');
}

async function withTimeoutAndRetry<T>(
  label: string,
  timeoutMs: number,
  fn: () => Promise<T>,
  isAborted?: () => boolean,
  maxAttempts = 2
): Promise<T> {
  let lastErr: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    if (isAborted?.()) {
      throw new Error('Requête interrompue par l’utilisateur.');
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const timeoutPromise = new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(
            new Error(
              `Délai d’attente dépassé (${Math.round(timeoutMs / 1000)} s) lors de l’étape « ${label} ».`
            )
          );
        }, timeoutMs);
      });
      const result = await Promise.race([fn(), timeoutPromise]);
      if (timer) clearTimeout(timer);
      return result;
    } catch (err) {
      if (timer) clearTimeout(timer);
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      const status = (err as { status?: number })?.status;
      const isTransient =
        status === 429 ||
        status === 503 ||
        msg.includes('UNAVAILABLE') ||
        msg.includes('ECONNRESET') ||
        msg.includes('ETIMEDOUT');

      if (!isTransient || attempt === maxAttempts || isAborted?.()) {
        throw formatProviderError(err);
      }
      const retryAfterHeader =
        (err as { headers?: { get?: (h: string) => string } })?.headers?.get?.('retry-after') ||
        (err as { response?: { headers?: Record<string, string> } })?.response?.headers?.['retry-after'];
      let delayMs = 1500 * Math.pow(2, attempt - 1) + Math.floor(Math.random() * 600);
      if (retryAfterHeader) {
        const parsedSec = Number(retryAfterHeader);
        if (!isNaN(parsedSec)) {
          delayMs = Math.max(delayMs, parsedSec * 1000);
        }
      }
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }

  throw formatProviderError(lastErr);
}

function isFallbackableProviderError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  const status = (err as { status?: number })?.status;
  return (
    status === 503 ||
    status === 429 ||
    status === 404 ||
    msg.includes('UNAVAILABLE') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('temporairement indisponible') ||
    msg.includes('Quota de requêtes IA') ||
    msg.includes('Délai d’attente dépassé') ||
    msg.includes('no longer available')
  );
}

async function generateContentWithFallback(params: {
  request: AIGenerateRequest;
  timeoutMs: number;
  label: string;
}): Promise<{ text: string; modelUsed: string }> {
  const provider = getActiveAIProvider();
  const modelsToTry =
    provider.key === 'gemini' ? getFallbackModels(params.request.model) : [params.request.model];

  let lastErr: unknown;
  for (let i = 0; i < modelsToTry.length; i++) {
    const model = modelsToTry[i];
    const attempts = i === 0 ? 2 : 1;
    try {
      const res = await withTimeoutAndRetry(
        params.label,
        params.timeoutMs,
        () => provider.generateContent({ ...params.request, model }),
        undefined,
        attempts
      );
      return { text: res.text, modelUsed: model };
    } catch (err) {
      lastErr = err;
      if (i < modelsToTry.length - 1 && isFallbackableProviderError(err)) {
        continue;
      }
      throw formatProviderError(err);
    }
  }
  throw formatProviderError(lastErr);
}

async function generateStreamedText(params: {
  request: AIGenerateRequest;
  timeoutMs: number;
  label: string;
  isAborted?: () => boolean;
  onFirstToken?: (ttftMs: number) => void;
  onDelta?: (delta: string, totalChars: number) => void;
}): Promise<{ text: string; ttftMs: number; modelUsed: string }> {
  const provider = getActiveAIProvider();
  const modelsToTry =
    provider.key === 'gemini' ? getFallbackModels(params.request.model) : [params.request.model];
  const startedAt = Date.now();
  let ttftMs = 0;
  let fullText = '';
  let lastErr: unknown;

  for (let i = 0; i < modelsToTry.length; i++) {
    const model = modelsToTry[i];
    const attempts = i === 0 ? 2 : 1;
    try {
      const text = await withTimeoutAndRetry(
        params.label,
        params.timeoutMs,
        async () => {
          fullText = '';
          for await (const delta of provider.generateContentStream({ ...params.request, model })) {
            if (params.isAborted?.()) break;
            if (delta) {
              if (ttftMs === 0) {
                ttftMs = Date.now() - startedAt;
                params.onFirstToken?.(ttftMs);
              }
              fullText += delta;
              params.onDelta?.(delta, fullText.length);
            }
          }
          return fullText;
        },
        params.isAborted,
        attempts
      );
      return { text, ttftMs: ttftMs || Date.now() - startedAt, modelUsed: model };
    } catch (err) {
      lastErr = err;
      if (
        i < modelsToTry.length - 1 &&
        !params.isAborted?.() &&
        fullText.length === 0 &&
        isFallbackableProviderError(err)
      ) {
        continue;
      }
      throw formatProviderError(err);
    }
  }

  throw formatProviderError(lastErr);
}

function parseJsonResponse<T>(rawText: string | undefined, fallbackLabel: string): T {
  const text = (rawText || '').trim();
  if (!text) {
    throw new Error(`Réponse vide du moteur juridique (${fallbackLabel}).`);
  }
  const cleaned = text
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    throw new Error(`Format JSON invalide retourné par le moteur juridique (${fallbackLabel}).`);
  }
}

function trackMetricsUsage(params: {
  cabinetId?: string;
  tier: 'fast' | 'balanced' | 'deep';
  model: string;
  inputChars: number;
  outputChars: number;
}) {
  const usage = estimateTokensAndCostEur(params.inputChars, params.outputChars, params.model);
  if (params.cabinetId) {
    recordCabinetConsumption(
      params.cabinetId,
      params.tier,
      usage.estimatedInputTokens,
      usage.estimatedOutputTokens,
      usage.estimatedCostEur
    );
  }
  return usage;
}

export function extractPageHintForQuote(
  quote: string,
  sourceDoc: string,
  docs: CaseDocument[]
): string | undefined {
  const normalizedQuote = (quote || '').replace(/\s+/g, ' ').trim().toLowerCase();
  if (!normalizedQuote || normalizedQuote.length < 6) return undefined;
  const matchedDoc = docs.find(
    (d) =>
      d.name.toLowerCase() === sourceDoc.toLowerCase() ||
      d.name.toLowerCase().includes(sourceDoc.toLowerCase())
  );
  if (!matchedDoc) return undefined;

  const text = matchedDoc.extractedText || '';
  const lower = text.toLowerCase();
  let idx = lower.indexOf(normalizedQuote);
  if (idx === -1 && normalizedQuote.length > 24) {
    idx = lower.indexOf(normalizedQuote.slice(0, 28));
  }
  if (idx === -1) return undefined;

  const before = text.slice(0, idx);
  const pageMatches = [...before.matchAll(/\[Page\s+(\d+)\]/gi)];
  if (pageMatches.length > 0) {
    return `Page ${pageMatches[pageMatches.length - 1][1]}`;
  }
  const approxLine = before.split('\n').length;
  return `Ligne ~${approxLine}`;
}

export function verifyQuoteInCase(
  quote: string,
  sourceDoc: string,
  docs: CaseDocument[],
  description: string
): boolean {
  const normalizedQuote = quote.replace(/\s+/g, ' ').trim().toLowerCase();
  if (!normalizedQuote || normalizedQuote.length < 6) return false;
  const matchedDoc = docs.find(
    (d) =>
      d.name.toLowerCase() === sourceDoc.toLowerCase() ||
      d.name.toLowerCase().includes(sourceDoc.toLowerCase())
  );
  const haystack = matchedDoc
    ? matchedDoc.extractedText
    : `${description}\n${docs.map((d) => d.extractedText).join('\n')}`;
  const normalizedHaystack = haystack.replace(/\s+/g, ' ').toLowerCase();
  if (normalizedHaystack.includes(normalizedQuote)) return true;
  const snippet = normalizedQuote.slice(0, Math.min(36, normalizedQuote.length));
  return snippet.length >= 10 && normalizedHaystack.includes(snippet);
}

export async function detectLegalDomainServer(
  text: string,
  cabinetId?: string
): Promise<{
  primaryDomain: string;
  secondaryDomains: string[];
  suggestedJurisdiction: string;
  rationale: string;
}> {
  const key = sha256Hex(text.trim().slice(0, 4000));
  const cached = domainDetectCache.get(key);
  if (cached) return cached;

  const route = selectModelRoute('detect_domain', { query: text });
  const prompt = `Qualifie les branches du droit français concernées par l'exposé suivant :\n\n${text.slice(0, 4000)}`;

  const response = await generateContentWithFallback({
    label: 'Détection du domaine juridique',
    timeoutMs: route.timeoutMs,
    request: {
      model: route.model,
      contents: prompt,
      systemInstruction: `Tu es avocat généraliste en France. Identifie la branche principale du droit français, les branches connexes et la juridiction compétente pressentie. Réponds uniquement en JSON valide en français.\n${ANTI_INJECTION_SYSTEM_DIRECTIVE}`,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          primaryDomain: { type: Type.STRING },
          secondaryDomains: { type: Type.ARRAY, items: { type: Type.STRING } },
          suggestedJurisdiction: { type: Type.STRING },
          rationale: { type: Type.STRING },
        },
        required: ['primaryDomain', 'secondaryDomains', 'suggestedJurisdiction', 'rationale'],
      },
      thinkingLevel: route.thinkingLevel,
    },
  });

  trackMetricsUsage({
    cabinetId,
    tier: route.tier,
    model: response.modelUsed,
    inputChars: prompt.length,
    outputChars: response.text.length,
  });

  const parsed = parseJsonResponse<{
    primaryDomain: string;
    secondaryDomains: string[];
    suggestedJurisdiction: string;
    rationale: string;
  }>(response.text, 'detectLegalDomain');
  domainDetectCache.set(key, parsed);
  return parsed;
}

export async function analyzeLegalCaseServer(
  legalCase: LegalCase,
  onProgress?: (evt: ProgressEventPayload) => void,
  cabinetId?: string
): Promise<CaseAnalysis> {
  const startedAt = Date.now();
  const timings: PerformanceTimingStep[] = [];
  const emit = (step: string, label: string) =>
    onProgress?.({ step, label, elapsedMs: Date.now() - startedAt });

  emit('rag_context', 'Indexation et sélection des passages probants (RAG)...');
  const ragQuery = `${legalCase.title} ${legalCase.domain} ${legalCase.description} faits dates montants signatures contradictions annexes`;
  const rag = retrieveRelevantContext({
    query: ragQuery,
    docs: legalCase.documents,
    charBudget: 26_000,
    maxChunksPerDoc: 6,
  });
  timings.push({ step: 'Sélection RAG des pièces', durationMs: rag.stats.retrievalMs });

  const route = selectModelRoute('case_analysis', {
    docCount: legalCase.documents.length,
    totalChars: rag.stats.sentChars,
    query: legalCase.description,
  });
  emit('routing', `Routage modèle (${route.model} · palier ${route.tier})...`);

  const systemInstruction = `Tu es LEXIA, assistant juridique pour avocats en France (toutes branches du droit français).
${ANTI_INJECTION_SYSTEM_DIRECTIVE}
RÈGLES IMPÉRATIVES :
1. Chaque item (fait, déclaration, hypothèse, déduction, chronologie, contradiction) doit citer le NOM EXACT du fichier source (ou "Exposé initial du dossier"), un PASSAGE VERBATIM EXACT dans sourceQuote, et le repère de page (ex: "Page 2") dans pageHint s'il est visible.
2. Ne transforme jamais une déclaration unilatérale (courrier, mise en demeure, allégation) en fait établi : classe-la dans allegedFacts.
3. Sépare strictement : establishedFacts (pièces objectives concordantes) / allegedFacts / hypotheses / deductions.
4. Ne confonds jamais absence de preuve et preuve d'une absence.
5. Signale dans incompleteDocuments tout acte non signé, partiel ou sans AR, sans conclusion définitive.
6. Liste dans unfoundInfo / missingInfo ce qui manque au dossier.
7. N'invente aucune référence documentaire, article ou arrêt ; place les textes à vérifier dans officialVerificationWarnings.
8. Réponds exclusivement en JSON valide en français.`;

  const prompt = `DOSSIER : ${legalCase.title} (${legalCase.reference}) | ${legalCase.domain} | ${legalCase.jurisdiction}
EXPOSÉ INITIAL :
${legalCase.description || 'Non renseigné.'}

PIÈCES DU DOSSIER :
${rag.formattedContext}`;

  const genStart = Date.now();
  emit('ai_reasoning', 'Analyse probatoire et croisement des pièces en cours...');

  let ttftReported = false;
  const { text, ttftMs } = await generateStreamedText({
    timeoutMs: route.timeoutMs,
    label: 'Analyse documentaire sourcée',
    onFirstToken: () => {
      if (!ttftReported) {
        ttftReported = true;
        emit('streaming', 'Structuration des faits, contradictions et chronologie...');
      }
    },
    request: {
      model: route.model,
      contents: prompt,
      systemInstruction,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          summary: { type: Type.STRING },
          detectedDomains: {
            type: Type.OBJECT,
            properties: {
              primaryDomain: { type: Type.STRING },
              secondaryDomains: { type: Type.ARRAY, items: { type: Type.STRING } },
              suggestedJurisdiction: { type: Type.STRING },
            },
            required: ['primaryDomain', 'secondaryDomains', 'suggestedJurisdiction'],
          },
          establishedFacts: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                statement: { type: Type.STRING },
                sourceDoc: { type: Type.STRING },
                sourceQuote: { type: Type.STRING },
                pageHint: { type: Type.STRING },
                verificationNote: { type: Type.STRING },
              },
              required: ['statement', 'sourceDoc', 'sourceQuote'],
            },
          },
          allegedFacts: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                statement: { type: Type.STRING },
                sourceDoc: { type: Type.STRING },
                sourceQuote: { type: Type.STRING },
                pageHint: { type: Type.STRING },
                verificationNote: { type: Type.STRING },
              },
              required: ['statement', 'sourceDoc', 'sourceQuote'],
            },
          },
          hypotheses: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                statement: { type: Type.STRING },
                sourceDoc: { type: Type.STRING },
                sourceQuote: { type: Type.STRING },
                pageHint: { type: Type.STRING },
                verificationNote: { type: Type.STRING },
              },
              required: ['statement', 'sourceDoc', 'sourceQuote'],
            },
          },
          deductions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                statement: { type: Type.STRING },
                sourceDoc: { type: Type.STRING },
                sourceQuote: { type: Type.STRING },
                pageHint: { type: Type.STRING },
                verificationNote: { type: Type.STRING },
              },
              required: ['statement', 'sourceDoc', 'sourceQuote'],
            },
          },
          timeline: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                date: { type: Type.STRING },
                event: { type: Type.STRING },
                sourceDoc: { type: Type.STRING },
                sourceQuote: { type: Type.STRING },
                pageHint: { type: Type.STRING },
                status: { type: Type.STRING },
              },
              required: ['date', 'event', 'sourceDoc', 'sourceQuote', 'status'],
            },
          },
          contradictions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                summary: { type: Type.STRING },
                elementA: {
                  type: Type.OBJECT,
                  properties: { doc: { type: Type.STRING }, quote: { type: Type.STRING } },
                  required: ['doc', 'quote'],
                },
                elementB: {
                  type: Type.OBJECT,
                  properties: { doc: { type: Type.STRING }, quote: { type: Type.STRING } },
                  required: ['doc', 'quote'],
                },
                impact: { type: Type.STRING },
              },
              required: ['summary', 'elementA', 'elementB', 'impact'],
            },
          },
          incompleteDocuments: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                docName: { type: Type.STRING },
                issue: { type: Type.STRING },
                impactOnConclusions: { type: Type.STRING },
              },
              required: ['docName', 'issue', 'impactOnConclusions'],
            },
          },
          unfoundInfo: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                topic: { type: Type.STRING },
                reason: { type: Type.STRING },
              },
              required: ['topic', 'reason'],
            },
          },
          missingInfo: { type: Type.ARRAY, items: { type: Type.STRING } },
          officialVerificationWarnings: { type: Type.ARRAY, items: { type: Type.STRING } },
          entities: {
            type: Type.OBJECT,
            properties: {
              parties: { type: Type.ARRAY, items: { type: Type.STRING } },
              jurisdictions: { type: Type.ARRAY, items: { type: Type.STRING } },
              amounts: { type: Type.ARRAY, items: { type: Type.STRING } },
              keyDates: { type: Type.ARRAY, items: { type: Type.STRING } },
            },
            required: ['parties', 'jurisdictions', 'amounts', 'keyDates'],
          },
          limitations: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: [
          'summary',
          'establishedFacts',
          'allegedFacts',
          'hypotheses',
          'deductions',
          'timeline',
          'contradictions',
          'incompleteDocuments',
          'unfoundInfo',
          'missingInfo',
          'officialVerificationWarnings',
          'entities',
          'limitations',
        ],
      },
      thinkingLevel: route.thinkingLevel,
    },
  });
  timings.push({ step: `Analyse IA (${route.model})`, durationMs: Date.now() - genStart });

  emit('verification', 'Validation des citations sources et repères de page...');
  const verifStart = Date.now();
  const parsed = parseJsonResponse<Omit<CaseAnalysis, 'analyzedAt'>>(text, 'analyzeLegalCase');

  const enrichEpistemic = <T extends { sourceDoc: string; sourceQuote: string; pageHint?: string }>(
    items: T[] | undefined
  ): T[] =>
    (items || []).map((it) => ({
      ...it,
      pageHint: it.pageHint || extractPageHintForQuote(it.sourceQuote, it.sourceDoc, legalCase.documents),
    }));

  const normalizeTimelineStatus = (s: string): 'établi' | 'allégué' | 'incertain' => {
    const low = (s || '').toLowerCase();
    if (low.includes('établi')) return 'établi';
    if (low.includes('allégu')) return 'allégué';
    return 'incertain';
  };
  timings.push({ step: 'Validation et normalisation', durationMs: Date.now() - verifStart });

  const usage = trackMetricsUsage({
    cabinetId,
    tier: route.tier,
    model: route.model,
    inputChars: prompt.length + systemInstruction.length,
    outputChars: text.length,
  });

  const metrics: PerformanceMetrics = {
    totalMs: Date.now() - startedAt,
    modelUsed: route.model,
    routingTier: route.tier,
    routingReason: route.reason,
    ttftMs,
    ...usage,
    timings,
    ragStats: rag.stats,
  };

  return {
    ...parsed,
    analyzedAt: new Date().toISOString(),
    establishedFacts: enrichEpistemic(parsed.establishedFacts),
    allegedFacts: enrichEpistemic(parsed.allegedFacts),
    hypotheses: enrichEpistemic(parsed.hypotheses),
    deductions: enrichEpistemic(parsed.deductions),
    timeline: enrichEpistemic(parsed.timeline).map((t) => ({
      ...t,
      status: normalizeTimelineStatus(t.status),
    })),
    metrics,
  };
}

function summarizeExistingAnalysis(analysis: CaseAnalysis | null): string {
  if (!analysis) return '';
  const compact = {
    summary: analysis.summary,
    establishedFacts: analysis.establishedFacts.slice(0, 8),
    allegedFacts: analysis.allegedFacts.slice(0, 8),
    contradictions: analysis.contradictions.slice(0, 5),
    incompleteDocuments: analysis.incompleteDocuments,
    unfoundInfo: analysis.unfoundInfo,
  };
  return `\n\nSYNTHÈSE D'ANALYSE EXISTANTE :\n${JSON.stringify(compact).slice(0, 7_000)}`;
}

export async function generateCaseReportServer(
  legalCase: LegalCase,
  onProgress?: (evt: ProgressEventPayload) => void,
  cabinetId?: string
): Promise<AnalysisReport> {
  const startedAt = Date.now();
  const timings: PerformanceTimingStep[] = [];
  const emit = (step: string, label: string) =>
    onProgress?.({ step, label, elapsedMs: Date.now() - startedAt });

  emit('rag_context', 'Sélection RAG des passages justificatifs...');
  const rag = retrieveRelevantContext({
    query: `${legalCase.title} ${legalCase.domain} ${legalCase.description} faits dates montants contradictions pièces manquantes stratégie`,
    docs: legalCase.documents,
    charBudget: 24_000,
    maxChunksPerDoc: 6,
  });
  timings.push({ step: 'Sélection RAG des pièces', durationMs: rag.stats.retrievalMs });

  const pass1Route = selectModelRoute('case_report_pass1', {
    docCount: legalCase.documents.length,
    totalChars: rag.stats.sentChars,
  });
  const pass2Route = selectModelRoute('case_report_pass2', {
    docCount: legalCase.documents.length,
    totalChars: rag.stats.sentChars,
  });

  const existingAnalysisText = summarizeExistingAnalysis(legalCase.analysis);

  const pass1Prompt = `Rédige un rapport d'analyse juridique complet en 11 sections (I à XI) :
DOSSIER : ${legalCase.title} (${legalCase.reference}) | ${legalCase.domain} | ${legalCase.jurisdiction}
DESCRIPTION : ${legalCase.description || 'Non renseignée'}

PIÈCES :
${rag.formattedContext}${existingAnalysisText}`;

  const pass1System = `Tu es LEXIA, assistant juridique expert en droit français.
${ANTI_INJECTION_SYSTEM_DIRECTIVE}
Produis un rapport rigoureux en 11 sections (Markdown clair) et un traceabilityIndex.
Règles impératives :
- Absence de preuve ≠ preuve d'absence ; aucune conclusion définitive sur document incomplet.
- Chaque conclusion doit découler des passages cités (nom exact du fichier + extrait verbatim court).
- Séparer faits établis (II), déclarations (III), chronologie (IV), contradictions (V), qualification (VI), questions de droit sans inventer d'articles (VII), risques (VIII), pièces manquantes & vérifications Légifrance/Judilibre/ArianeWeb (IX), stratégie (X), et limites de l'analyse (XI).`;

  emit('pass1', `Passe 1 : rédaction des 11 sections (${pass1Route.model})...`);
  const pass1Start = Date.now();
  const pass1Stream = await generateStreamedText({
    timeoutMs: pass1Route.timeoutMs,
    label: 'Rédaction du rapport I–XI (Passe 1)',
    onFirstToken: () => emit('pass1_stream', 'Passe 1 : structuration des sections I à XI...'),
    request: {
      model: pass1Route.model,
      contents: pass1Prompt,
      systemInstruction: pass1System,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          sections: {
            type: Type.OBJECT,
            properties: {
              I_identification: { type: Type.STRING },
              II_faits_etablis: { type: Type.STRING },
              III_declarations_parties: { type: Type.STRING },
              IV_chronologie: { type: Type.STRING },
              V_contradictions_incoherences: { type: Type.STRING },
              VI_qualification_juridique: { type: Type.STRING },
              VII_questions_droit_applicables: { type: Type.STRING },
              VIII_points_forts_risques: { type: Type.STRING },
              IX_pieces_manquantes_verifications: { type: Type.STRING },
              X_axes_strategie_action: { type: Type.STRING },
              XI_limites_analyse: { type: Type.STRING },
            },
            required: [
              'I_identification',
              'II_faits_etablis',
              'III_declarations_parties',
              'IV_chronologie',
              'V_contradictions_incoherences',
              'VI_qualification_juridique',
              'VII_questions_droit_applicables',
              'VIII_points_forts_risques',
              'IX_pieces_manquantes_verifications',
              'X_axes_strategie_action',
              'XI_limites_analyse',
            ],
          },
          traceabilityIndex: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.STRING },
                claim: { type: Type.STRING },
                category: { type: Type.STRING },
                sourceDoc: { type: Type.STRING },
                sourceQuote: { type: Type.STRING },
              },
              required: ['id', 'claim', 'category', 'sourceDoc', 'sourceQuote'],
            },
          },
        },
        required: ['title', 'sections', 'traceabilityIndex'],
      },
      thinkingLevel: pass1Route.thinkingLevel,
    },
  });
  timings.push({ step: 'Passe 1 : rédaction I–XI', durationMs: Date.now() - pass1Start });

  const draftReport = parseJsonResponse<{
    title: string;
    sections: AnalysisReport['sections'];
    traceabilityIndex: Array<{
      id: string;
      claim: string;
      category: string;
      sourceDoc: string;
      sourceQuote: string;
    }>;
  }>(pass1Stream.text, 'reportPass1');

  emit('pass2', 'Passe 2 : seconde lecture critique & vérification verbatim des citations...');
  const pass2Start = Date.now();

  const pass2Prompt = `Effectue une SECONDE LECTURE CRITIQUE rigoureuse selon les 7 règles :
1. Absence de preuve ≠ preuve d'une absence.
2. Aucune conclusion définitive d'un document incomplet.
3. Lien logique strict conclusion / éléments cités.
4. Raisonnement spéculatif signalé.
5. Contradictions non résolues signalées.
6. Séparation stricte faits établis / déclarations / hypothèses / déductions.
7. Contrôle de la section XI « Limites de l'analyse ».

PROJET DE RAPPORT :
${JSON.stringify(draftReport.sections).slice(0, 16_000)}`;

  const normalizeCategory = (
    c: string
  ): 'fait_établi' | 'déclaration' | 'hypothèse' | 'déduction' | 'contradiction' => {
    const low = (c || '').toLowerCase();
    if (low.includes('établi')) return 'fait_établi';
    if (low.includes('déclar')) return 'déclaration';
    if (low.includes('hypoth')) return 'hypothèse';
    if (low.includes('contrad')) return 'contradiction';
    return 'déduction';
  };

  const [pass2Response, verifiedTraceability] = await Promise.all([
    generateContentWithFallback({
      label: 'Seconde lecture critique (Passe 2)',
      timeoutMs: pass2Route.timeoutMs,
      request: {
        model: pass2Route.model,
        contents: pass2Prompt,
        systemInstruction:
          'Tu es le relecteur critique interne de LEXIA. Audite sévèrement les conclusions avant remise à l’avocat. Réponds uniquement en JSON valide en français.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            absenceOfProofConfusionChecked: { type: Type.BOOLEAN },
            incompleteDocConclusionsAvoided: { type: Type.BOOLEAN },
            epistemicSeparationVerified: { type: Type.BOOLEAN },
            speculativeClaimsFlagged: { type: Type.ARRAY, items: { type: Type.STRING } },
            unresolvedContradictions: { type: Type.ARRAY, items: { type: Type.STRING } },
            overallReliabilityNote: { type: Type.STRING },
          },
          required: [
            'absenceOfProofConfusionChecked',
            'incompleteDocConclusionsAvoided',
            'epistemicSeparationVerified',
            'speculativeClaimsFlagged',
            'unresolvedContradictions',
            'overallReliabilityNote',
          ],
        },
        thinkingLevel: pass2Route.thinkingLevel,
      },
    }),
    Promise.resolve(
      (draftReport.traceabilityIndex || []).map((item, idx) => ({
        id: item.id || `tr-${idx + 1}`,
        claim: item.claim,
        category: normalizeCategory(item.category),
        sourceDoc: item.sourceDoc,
        sourceQuote: item.sourceQuote,
        pageHint: extractPageHintForQuote(item.sourceQuote, item.sourceDoc, legalCase.documents),
        verifiedInText: verifyQuoteInCase(
          item.sourceQuote,
          item.sourceDoc,
          legalCase.documents,
          legalCase.description
        ),
      }))
    ),
  ]);

  timings.push({
    step: 'Passe 2 : audit critique + vérification verbatim (parallèle)',
    durationMs: Date.now() - pass2Start,
  });

  const audit = parseJsonResponse<{
    absenceOfProofConfusionChecked: boolean;
    incompleteDocConclusionsAvoided: boolean;
    epistemicSeparationVerified: boolean;
    speculativeClaimsFlagged: string[];
    unresolvedContradictions: string[];
    overallReliabilityNote: string;
  }>(pass2Response.text, 'reportPass2');

  const usage = trackMetricsUsage({
    cabinetId,
    tier: pass1Route.tier,
    model: pass1Route.model,
    inputChars: pass1Prompt.length + pass2Prompt.length,
    outputChars: pass1Stream.text.length + pass2Response.text.length,
  });

  const metrics: PerformanceMetrics = {
    totalMs: Date.now() - startedAt,
    modelUsed: pass1Route.model,
    routingTier: pass1Route.tier,
    routingReason: `${pass1Route.reason} + audit ${pass2Route.model}`,
    ttftMs: pass1Stream.ttftMs,
    ...usage,
    timings,
    ragStats: rag.stats,
  };

  return {
    generatedAt: new Date().toISOString(),
    title: draftReport.title || `Rapport d'analyse juridique — ${legalCase.title}`,
    sections: draftReport.sections,
    criticalReview: {
      secondPassPerformed: true,
      ...audit,
    },
    traceabilityIndex: verifiedTraceability,
    metrics,
  };
}

const ANGLE_META: Record<StrategicAngle, { label: string; directive: string }> = {
  defense_client: {
    label: 'Défense des intérêts du client',
    directive:
      'Adopte l’angle de la défense stratégique du client : maximise les moyens recevables, sans masquer les fragilités probatoires ni flatter le client.',
  },
  analyse_critique_independante: {
    label: 'Analyse critique indépendante (sans complaisance)',
    directive:
      'Adopte une posture d’avocat-auditeur totalement neutre et exigeante : expose crûment les faiblesses, risques d’irrecevabilité ou de rejet et impasses probatoires.',
  },
  anticipation_adverse: {
    label: 'Anticipation de la stratégie adverse',
    directive:
      'Place-toi du point de vue du conseil de la partie adverse : identifie ses meilleurs moyens d’attaque/défense, les pièces qu’elle produira ou exigera, et les parades.',
  },
};

export async function analyzeCaseStrategyServer(
  legalCase: LegalCase,
  angle: StrategicAngle = 'analyse_critique_independante',
  onProgress?: (evt: ProgressEventPayload) => void,
  cabinetId?: string
): Promise<CaseStrategyAnalysis> {
  const startedAt = Date.now();
  const timings: PerformanceTimingStep[] = [];
  const emit = (step: string, label: string) =>
    onProgress?.({ step, label, elapsedMs: Date.now() - startedAt });

  emit('rag_context', 'Sélection RAG des pièces pertinentes pour la stratégie...');
  const rag = retrieveRelevantContext({
    query: `${legalCase.title} ${legalCase.domain} ${legalCase.description} preuve charge risque prescription compétence clause nullité préjudice`,
    docs: legalCase.documents,
    charBudget: 24_000,
    maxChunksPerDoc: 6,
  });
  timings.push({ step: 'Sélection RAG stratégique', durationMs: rag.stats.retrievalMs });

  const route = selectModelRoute('case_strategy', {
    docCount: legalCase.documents.length,
    totalChars: rag.stats.sentChars,
    query: legalCase.description,
  });
  emit('routing', `Modèle stratégique (${route.model} · palier ${route.tier})...`);

  const angleCfg = ANGLE_META[angle] || ANGLE_META.analyse_critique_independante;
  const existingAnalysisText = summarizeExistingAnalysis(legalCase.analysis);

  const systemInstruction = `Tu es LEXIA, directeur stratégique contentieux et conseil en droit français.
${ANTI_INJECTION_SYSTEM_DIRECTIVE}
ANGLE ANALYTIQUE IMPOSÉ : ${angleCfg.label} — ${angleCfg.directive}
RÈGLES IMPÉRATIVES :
1. Produis les 10 axes demandés de façon réaliste, pragmatique et sans complaisance.
2. Pour pertinentFacts, cite le nom exact du fichier source et un passage verbatim exact.
3. Pour potentiallyApplicableRules, n'invente JAMAIS un numéro d'article incertain : indique le principe/code pertinent, la note temporelle et le portail officiel à vérifier (Légifrance, Judilibre, ArianeWeb, EUR-Lex).
4. Ne confonds jamais absence de preuve et preuve d'absence.
5. Signale les faiblesses et pièces manquantes déterminantes pour la charge de la preuve.
6. Réponds exclusivement en JSON valide en français.`;

  const prompt = `DOSSIER : ${legalCase.title} (${legalCase.reference})
DOMAINE : ${legalCase.domain} | JURIDICTION : ${legalCase.jurisdiction}
EXPOSÉ INITIAL :
${legalCase.description || 'Non renseigné.'}

PIÈCES DU DOSSIER :
${rag.formattedContext}${existingAnalysisText}`;

  const genStart = Date.now();
  emit('ai_reasoning', `Construction de la matrice stratégique (${angleCfg.label})...`);

  const { text, ttftMs } = await generateStreamedText({
    timeoutMs: route.timeoutMs,
    label: 'Analyse stratégique à 3 angles',
    onFirstToken: () => emit('streaming', 'Évaluation des moyens, risques et parades adverses...'),
    request: {
      model: route.model,
      contents: prompt,
      systemInstruction,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          summary: { type: Type.STRING },
          pertinentFacts: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                statement: { type: Type.STRING },
                sourceDoc: { type: Type.STRING },
                sourceQuote: { type: Type.STRING },
              },
              required: ['statement', 'sourceDoc', 'sourceQuote'],
            },
          },
          legalQuestions: { type: Type.ARRAY, items: { type: Type.STRING } },
          potentiallyApplicableRules: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                rule: { type: Type.STRING },
                branch: { type: Type.STRING },
                temporalNote: { type: Type.STRING },
                verificationTarget: { type: Type.STRING },
              },
              required: ['rule', 'branch', 'temporalNote', 'verificationTarget'],
            },
          },
          favorableArguments: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                argument: { type: Type.STRING },
                legalBasisOrFact: { type: Type.STRING },
                strength: { type: Type.STRING },
              },
              required: ['argument', 'legalBasisOrFact', 'strength'],
            },
          },
          unfavorableArguments: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                argument: { type: Type.STRING },
                riskLevel: { type: Type.STRING },
                countermeasure: { type: Type.STRING },
              },
              required: ['argument', 'riskLevel', 'countermeasure'],
            },
          },
          opponentAnticipatedArguments: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                argument: { type: Type.STRING },
                expectedProofOrBasis: { type: Type.STRING },
                recommendedRebuttal: { type: Type.STRING },
              },
              required: ['argument', 'expectedProofOrBasis', 'recommendedRebuttal'],
            },
          },
          caseWeaknesses: { type: Type.ARRAY, items: { type: Type.STRING } },
          missingProofElements: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                element: { type: Type.STRING },
                whyCritical: { type: Type.STRING },
                howToObtain: { type: Type.STRING },
              },
              required: ['element', 'whyCritical', 'howToObtain'],
            },
          },
          legalRisks: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                risk: { type: Type.STRING },
                severity: { type: Type.STRING },
                mitigation: { type: Type.STRING },
              },
              required: ['risk', 'severity', 'mitigation'],
            },
          },
          workstreamsToExplore: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                priority: { type: Type.STRING },
                actionDetail: { type: Type.STRING },
              },
              required: ['title', 'priority', 'actionDetail'],
            },
          },
          limitations: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: [
          'summary',
          'pertinentFacts',
          'legalQuestions',
          'potentiallyApplicableRules',
          'favorableArguments',
          'unfavorableArguments',
          'opponentAnticipatedArguments',
          'caseWeaknesses',
          'missingProofElements',
          'legalRisks',
          'workstreamsToExplore',
          'limitations',
        ],
      },
      thinkingLevel: route.thinkingLevel,
    },
  });
  timings.push({ step: `Stratégie IA (${route.model})`, durationMs: Date.now() - genStart });

  const parsed = parseJsonResponse<
    Omit<CaseStrategyAnalysis, 'generatedAt' | 'angle' | 'angleLabel' | 'metrics'>
  >(text, 'analyzeCaseStrategy');

  const usage = trackMetricsUsage({
    cabinetId,
    tier: route.tier,
    model: route.model,
    inputChars: prompt.length + systemInstruction.length,
    outputChars: text.length,
  });

  return {
    ...parsed,
    generatedAt: new Date().toISOString(),
    angle,
    angleLabel: angleCfg.label,
    pertinentFacts: (parsed.pertinentFacts || []).map((f) => ({
      ...f,
      pageHint: extractPageHintForQuote(f.sourceQuote, f.sourceDoc, legalCase.documents),
    })),
    favorableArguments: (parsed.favorableArguments || []).map((a) => ({
      ...a,
      strength: a.strength === 'fort' ? 'fort' : 'modéré',
    })),
    unfavorableArguments: (parsed.unfavorableArguments || []).map((a) => ({
      ...a,
      riskLevel:
        a.riskLevel === 'élevé' ? 'élevé' : a.riskLevel === 'faible' ? 'faible' : 'modéré',
    })),
    legalRisks: (parsed.legalRisks || []).map((r) => ({
      ...r,
      severity:
        r.severity === 'critique' ? 'critique' : r.severity === 'faible' ? 'faible' : 'modéré',
    })),
    workstreamsToExplore: (parsed.workstreamsToExplore || []).map((w) => ({
      ...w,
      priority:
        w.priority === 'prioritaire'
          ? 'prioritaire'
          : w.priority === 'optionnel'
            ? 'optionnel'
            : 'secondaire',
    })),
    metrics: {
      totalMs: Date.now() - startedAt,
      modelUsed: route.model,
      routingTier: route.tier,
      routingReason: route.reason,
      ttftMs,
      ...usage,
      timings,
      ragStats: rag.stats,
    },
  };
}

export async function extractAdminDeadlinesServer(
  legalCase: LegalCase,
  cabinetId?: string
): Promise<{
  deadlines: Array<Omit<CaseDeadline, 'id' | 'done'>>;
  classifications: Array<{ docId: string; category: DocumentCategory }>;
}> {
  const rag = retrieveRelevantContext({
    query: 'délai échéance audience convocation prescription forclusion terme préavis date limite',
    docs: legalCase.documents,
    charBudget: 16_000,
    maxChunksPerDoc: 3,
  });

  const route = selectModelRoute('extract_deadlines', {
    docCount: legalCase.documents.length,
    totalChars: rag.stats.sentChars,
  });

  const docsIndex = legalCase.documents
    .map((d) => `ID=${d.id} | NOM=${d.name}`)
    .join('\n');

  const prompt = `DOSSIER : ${legalCase.title} (${legalCase.domain})\nDESCRIPTION : ${legalCase.description}\n\nINDEX DES PIÈCES :\n${docsIndex || 'Aucune pièce'}\n\nPASSAGES PERTINENTS :\n${rag.formattedContext}`;

  const response = await generateContentWithFallback({
    label: 'Extraction des délais',
    timeoutMs: route.timeoutMs,
    request: {
      model: route.model,
      contents: prompt,
      systemInstruction: `Extrais exclusivement les délais, échéances, audiences ou prescriptions mentionnés ou directement déductibles (date ISO YYYY-MM-DD si connue). Classe chaque docId parmi : contrat, correspondance, preuve, procédure, facture_finance, administratif, autre. N'invente aucune date.\n${ANTI_INJECTION_SYSTEM_DIRECTIVE}`,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          deadlines: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                dueDate: { type: Type.STRING },
                category: { type: Type.STRING },
                sourceDoc: { type: Type.STRING },
                notes: { type: Type.STRING },
              },
              required: ['title', 'dueDate', 'category'],
            },
          },
          classifications: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                docId: { type: Type.STRING },
                category: { type: Type.STRING },
              },
              required: ['docId', 'category'],
            },
          },
        },
        required: ['deadlines', 'classifications'],
      },
      thinkingLevel: route.thinkingLevel,
    },
  });

  trackMetricsUsage({
    cabinetId,
    tier: route.tier,
    model: response.modelUsed,
    inputChars: prompt.length,
    outputChars: response.text.length,
  });

  const parsed = parseJsonResponse<{
    deadlines: Array<{
      title: string;
      dueDate: string;
      category: string;
      sourceDoc?: string;
      notes?: string;
    }>;
    classifications: Array<{ docId: string; category: string }>;
  }>(response.text, 'extractAdminDeadlines');

  const validDlCat = (
    c: string
  ): 'procédure' | 'prescription' | 'audience' | 'contractuel' | 'administratif' => {
    const low = (c || '').toLowerCase();
    if (low.includes('prescri')) return 'prescription';
    if (low.includes('audien')) return 'audience';
    if (low.includes('contrat')) return 'contractuel';
    if (low.includes('admin')) return 'administratif';
    return 'procédure';
  };

  const validDocCat = (c: string): DocumentCategory => {
    const allowed: DocumentCategory[] = [
      'contrat',
      'correspondance',
      'preuve',
      'procédure',
      'facture_finance',
      'administratif',
      'autre',
    ];
    return allowed.find((a) => a === c) || 'autre';
  };

  return {
    deadlines: (parsed.deadlines || []).map((d) => ({
      ...d,
      category: validDlCat(d.category),
    })),
    classifications: (parsed.classifications || []).map((c) => ({
      docId: c.docId,
      category: validDocCat(c.category),
    })),
  };
}

export async function runLegalResearchServer(
  input: {
    query: string;
    selectedDomain?: string;
    autoDetectDomain: boolean;
    factsDate?: string;
    decisionsToCompare?: string;
    legalCase?: LegalCase | null;
  },
  onProgress?: (evt: ProgressEventPayload) => void,
  cabinetId?: string
): Promise<LegalResearchResult> {
  const startedAt = Date.now();
  const timings: PerformanceTimingStep[] = [];
  const emit = (step: string, label: string) =>
    onProgress?.({ step, label, elapsedMs: Date.now() - startedAt });

  const caseDocSig = input.legalCase
    ? `${input.legalCase.id}:${input.legalCase.documents.map((d) => d.name + d.extractedText.length).join(',')}`
    : '';
  const cacheKey = sha256Hex(
    JSON.stringify({
      q: input.query.trim().toLowerCase(),
      d: input.autoDetectDomain ? 'auto' : input.selectedDomain,
      f: input.factsDate || '',
      c: input.decisionsToCompare || '',
      caseDocSig,
    })
  );

  const cached = researchResultCache.get(cacheKey) as LegalResearchResult | undefined;
  if (cached) {
    emit('cache_hit', 'Résultat récupéré depuis le cache serveur...');
    return {
      ...cached,
      metrics: {
        ...(cached.metrics || {
          modelUsed: LEXIA_MODEL,
          routingTier: 'balanced',
          routingReason: 'Cache serveur',
          timings: [],
        }),
        totalMs: Date.now() - startedAt,
        cacheHit: true,
        timings: [{ step: 'Cache serveur (SHA-256)', durationMs: Date.now() - startedAt }],
      },
    };
  }

  let ragStats: PerformanceMetrics['ragStats'] | undefined;
  let caseContext = '';
  if (input.legalCase) {
    emit('rag_context', 'Sélection des extraits du dossier associé (RAG)...');
    const rag = retrieveRelevantContext({
      query: input.query,
      docs: input.legalCase.documents,
      charBudget: 10_000,
      maxChunksPerDoc: 3,
    });
    ragStats = rag.stats;
    timings.push({ step: 'Sélection RAG du dossier', durationMs: rag.stats.retrievalMs });
    caseContext = `\nDOSSIER ASSOCIÉ : ${input.legalCase.title} (${input.legalCase.domain})\nDESCRIPTION : ${input.legalCase.description}\nEXTRAITS PERTINENTS :\n${rag.formattedContext}`;
  }

  const route = selectModelRoute('legal_research', {
    query: input.query,
    docCount: input.legalCase?.documents.length || 0,
    totalChars: (input.decisionsToCompare?.length || 0) + (ragStats?.sentChars || 0),
    hasComparisonDecisions: Boolean(input.decisionsToCompare?.trim()),
  });

  emit('routing', `Recherche structurée (${route.model} · palier ${route.tier})...`);

  const compareBlock = input.decisionsToCompare
    ? `\nDÉCISIONS OU EXTRAITS FOURNIS À COMPARER :\n${input.decisionsToCompare}`
    : '';

  const prompt = `QUESTION JURIDIQUE : ${input.query}
BRANCHE SOUHAITÉE : ${input.autoDetectDomain ? 'Détection automatique' : input.selectedDomain || 'Droit français'}
DATE DES FAITS : ${input.factsDate || 'Non précisée'}${caseContext}${compareBlock}`;

  const systemInstruction = `Tu es LEXIA, moteur de recherche juridique structurée pour avocats en France.
${ANTI_INJECTION_SYSTEM_DIRECTIVE}
RÈGLES IMPÉRATIVES :
1. LEXIA n'est pas connecté en temps réel à Légifrance / Journal officiel / Judilibre / ArianeWeb / Conseil constitutionnel / EUR-Lex. N'INVENTE JAMAIS de numéro d'article, de pourvoi ou de date d'arrêt incertain ; rappelle que la vérification officielle reste obligatoire.
2. Distingue le droit applicable à la date des faits (versions historiques) du droit en vigueur et des textes potentiellement abrogés.
3. Pour chaque axe, fournis une suggestedQuery courte et un officialTarget parmi : "Légifrance", "Journal officiel", "Judilibre", "ArianeWeb", "Conseil constitutionnel", "EUR-Lex", "BOFiP-Impôts".
4. Remplis decisionComparison uniquement si des décisions à comparer sont fournies.
5. Réponds en JSON valide en français.`;

  const genStart = Date.now();
  const { text, ttftMs } = await generateStreamedText({
    timeoutMs: route.timeoutMs,
    label: 'Recherche juridique structurée',
    onFirstToken: () => emit('streaming', 'Génération des axes et vérifications temporelles...'),
    request: {
      model: route.model,
      contents: prompt,
      systemInstruction,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          detectedDomains: {
            type: Type.OBJECT,
            properties: {
              primaryDomain: { type: Type.STRING },
              secondaryDomains: { type: Type.ARRAY, items: { type: Type.STRING } },
              suggestedJurisdiction: { type: Type.STRING },
              rationale: { type: Type.STRING },
            },
            required: ['primaryDomain', 'secondaryDomains', 'suggestedJurisdiction', 'rationale'],
          },
          temporalAnalysis: {
            type: Type.OBJECT,
            properties: {
              factsDateProvided: { type: Type.STRING },
              applicableLawNotice: { type: Type.STRING },
              currentLawComparisonWarning: { type: Type.STRING },
            },
            required: ['applicableLawNotice', 'currentLawComparisonWarning'],
          },
          researchAxes: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                branch: { type: Type.STRING },
                sourceType: { type: Type.STRING },
                title: { type: Type.STRING },
                summary: { type: Type.STRING },
                officialTarget: { type: Type.STRING },
                suggestedQuery: { type: Type.STRING },
                verificationRequired: { type: Type.STRING },
              },
              required: [
                'branch',
                'sourceType',
                'title',
                'summary',
                'officialTarget',
                'suggestedQuery',
                'verificationRequired',
              ],
            },
          },
          decisionComparison: {
            type: Type.OBJECT,
            properties: {
              comparisonSummary: { type: Type.STRING },
              convergences: { type: Type.ARRAY, items: { type: Type.STRING } },
              divergences: { type: Type.ARRAY, items: { type: Type.STRING } },
              scopeLimits: { type: Type.STRING },
            },
            required: ['comparisonSummary', 'convergences', 'divergences', 'scopeLimits'],
          },
          strategicPoints: { type: Type.ARRAY, items: { type: Type.STRING } },
          limitationsAndWarnings: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: [
          'detectedDomains',
          'temporalAnalysis',
          'researchAxes',
          'strategicPoints',
          'limitationsAndWarnings',
        ],
      },
      thinkingLevel: route.thinkingLevel,
    },
  });
  timings.push({ step: `Recherche IA (${route.model})`, durationMs: Date.now() - genStart });

  const parsed = parseJsonResponse<{
    detectedDomains: LegalResearchResult['detectedDomains'];
    temporalAnalysis: LegalResearchResult['temporalAnalysis'];
    researchAxes: Array<Omit<LegalResearchResult['researchAxes'][number], 'officialSearchUrl'>>;
    decisionComparison?: LegalResearchResult['decisionComparison'];
    strategicPoints: string[];
    limitationsAndWarnings: string[];
  }>(text, 'runLegalResearch');

  const usage = trackMetricsUsage({
    cabinetId,
    tier: route.tier,
    model: route.model,
    inputChars: prompt.length + systemInstruction.length,
    outputChars: text.length,
  });

  const result: LegalResearchResult = {
    ...parsed,
    temporalAnalysis: {
      ...parsed.temporalAnalysis,
      factsDateProvided: input.factsDate || parsed.temporalAnalysis.factsDateProvided,
    },
    researchAxes: (parsed.researchAxes || []).map((ax) => ({
      ...ax,
      officialSearchUrl:
        sanitizeExternalUrl(buildOfficialSearchUrl(ax.officialTarget, ax.suggestedQuery)) ||
        'https://www.legifrance.gouv.fr',
    })),
    decisionComparison: input.decisionsToCompare ? parsed.decisionComparison : undefined,
    metrics: {
      totalMs: Date.now() - startedAt,
      modelUsed: route.model,
      routingTier: route.tier,
      routingReason: route.reason,
      cacheHit: false,
      ttftMs,
      ...usage,
      timings,
      ragStats,
    },
  };

  researchResultCache.set(cacheKey, result);
  return result;
}

export async function generateLegalDraftServer(
  input: {
    documentType: DraftDocumentType;
    technicalLevel: TechnicalLevel;
    selectedDomain?: string;
    instructions: string;
    legalCase?: LegalCase | null;
    letterMetadata?: LetterMetadata | null;
  },
  onProgress?: (evt: ProgressEventPayload) => void,
  cabinetId?: string
): Promise<LegalDraftResult> {
  const startedAt = Date.now();
  const timings: PerformanceTimingStep[] = [];
  const emit = (step: string, label: string) =>
    onProgress?.({ step, label, elapsedMs: Date.now() - startedAt });

  let ragStats: PerformanceMetrics['ragStats'] | undefined;
  let caseContext = '';
  if (input.legalCase) {
    emit('rag_context', 'Sélection des passages du dossier pertinents pour l’acte (RAG)...');
    const rag = retrieveRelevantContext({
      query: `${input.documentType} ${input.instructions} ${input.legalCase.title} ${input.legalCase.description}`,
      docs: input.legalCase.documents,
      charBudget: 16_000,
      maxChunksPerDoc: 4,
    });
    ragStats = rag.stats;
    timings.push({ step: 'Sélection RAG du dossier', durationMs: rag.stats.retrievalMs });
    caseContext = `\nDOSSIER DE RÉFÉRENCE : ${input.legalCase.title} (${input.legalCase.reference}) | ${input.legalCase.domain} | ${input.legalCase.jurisdiction}\nDESCRIPTION : ${input.legalCase.description}\nPIÈCES PERTINENTES :\n${rag.formattedContext}`;
  }

  const isLetter = input.documentType.startsWith('courrier_');

  const formatLawyerDisplayName = (title?: string, fullName?: string): string => {
    const cleanName = (fullName || '').trim();
    const cleanTitle = (title || '').trim();
    if (!cleanName) return '[À COMPLÉTER : Nom de l’avocat]';
    if (!cleanTitle) return cleanName;
    if (/^(ma[îi]tre|me\.?)\b/i.test(cleanName)) return cleanName;
    return `${cleanTitle} ${cleanName}`;
  };

  let letterContext = '';
  if (input.letterMetadata) {
    const m = input.letterMetadata;
    const cabCityLine = [m.cabinetPostalCode, m.cabinetCity].filter(Boolean).join(' ').trim();
    const lawyerDisplay = formatLawyerDisplayName(m.lawyerTitle, m.lawyerName);
    letterContext = `\nMÉTADONNÉES DU COURRIER :
- Cabinet : ${m.cabinetName || '[À COMPLÉTER : Nom du cabinet]'}${m.cabinetLegalForm ? ` (${m.cabinetLegalForm})` : ''} — ${m.cabinetBarreau || '[À COMPLÉTER : Barreau]'}
- Adresse cabinet : ${m.cabinetAddress || '[À COMPLÉTER : Adresse cabinet]'}${cabCityLine ? `, ${cabCityLine}` : ''}
- Coordonnées cabinet : ${[m.cabinetPhone, m.cabinetEmail, m.cabinetWebsite, m.cabinetToque ? `Toque ${m.cabinetToque}` : '', m.cabinetSiren ? `SIREN ${m.cabinetSiren}` : ''].filter(Boolean).join(' | ') || '[Non renseignées]'}
- Mentions cabinet : ${m.cabinetAdditionalMentions || '[Aucune]'}
- Avocat rédacteur : ${lawyerDisplay} (${m.lawyerBarreau || m.cabinetBarreau || '[À COMPLÉTER : Barreau]'})
- Coordonnées avocat : ${[m.lawyerPhone, m.lawyerEmail, m.lawyerAddress, m.lawyerToque ? `Toque ${m.lawyerToque}` : ''].filter(Boolean).join(' | ') || '[Identiques au cabinet ou non renseignées]'}
- Client : ${m.clientName || '[À COMPLÉTER : Nom du client]'}
- Dossier réf : ${m.caseReference || input.legalCase?.reference || '[À COMPLÉTER : Référence dossier]'}
- Destinataire : ${m.recipientName || '[À COMPLÉTER : Destinataire]'}
- Qualité du destinataire : ${m.recipientQuality || ''}
- Adresse destinataire : ${m.recipientAddress || '[À COMPLÉTER : Adresse du destinataire]'}
- Date et lieu : ${m.letterCity || m.cabinetCity || '[À COMPLÉTER : Ville]'}, le ${m.letterDate || new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}
- Objet : ${m.letterSubject || ''}
- Mode transmission : ${m.transmissionMode || 'Lettre simple'}`;
  }

  const route = selectModelRoute('legal_draft', {
    query: input.instructions,
    technicalLevel: input.technicalLevel,
    docCount: input.legalCase?.documents.length || 0,
    totalChars: ragStats?.sentChars || input.instructions.length,
  });

  emit('routing', `Rédaction juridique (${route.model} · palier ${route.tier})...`);

  const contents = `TYPE D'ACTE OU COURRIER : ${input.documentType}
NIVEAU DE TECHNICITÉ : ${input.technicalLevel}
DOMAINE : ${input.selectedDomain || 'Détection automatique'}
INSTRUCTIONS DE L'AVOCAT :
${input.instructions || 'Rédiger un projet préparatoire structuré sur la base du dossier.'}${letterContext}${caseContext}`;

  const systemInstruction = `Tu es LEXIA, assistant de rédaction juridique hautement qualifié pour les cabinets d'avocats en France.
${ANTI_INJECTION_SYSTEM_DIRECTIVE}
RÈGLES DÉONTOLOGIQUES ET IMPÉRATIVES :
1. Adapte rigoureusement le style au type exact d'acte (${input.documentType}) et au technicalLevel (${input.technicalLevel}).
${isLetter ? `2. Pour un COURRIER D'AVOCAT :
   - Rédige uniquement le CORPS du courrier dans draftContent (commence directement par la salutation : "Madame,", "Monsieur,", "Cher Confrère,", etc., sans répéter l'en-tête postal déjà structuré dans letterHeader).
   - Structure le corps en paragraphes professionnels clairs : contexte, analyse / diligence, demandes ou pièces attendues, prochaines étapes.
   - Termine par une formule de politesse distinguée d'avocat (sans signer en double si letterHeader gère la signature, ou uniquement formule finale).
   - Remplis l'objet letterHeader dans le JSON avec les données exactes autorisées du dossier et des métadonnées, sans rien inventer.` : ''}
3. FIABILITÉ FACTUELLE STRICTE : N'invente JAMAIS une identité, une adresse postale, un téléphone, un e-mail, un SIREN, une date, un montant ou une référence absente des pièces ou des métadonnées. Pour toute information indispensable manquante, insère explicitement [À COMPLÉTER : ...].
4. VÉRIFICATION JURIDIQUE : Ne fabrique aucun numéro d'arrêt ou article imaginaire : signale [À VÉRIFIER SUR LÉGIFRANCE / JUDILIBRE].
5. Retourne draftContent, placeholdersToComplete, verificationChecklist, limitations et letterHeader.`;

  const genStart = Date.now();
  const { text, ttftMs } = await generateStreamedText({
    timeoutMs: route.timeoutMs,
    label: 'Rédaction du projet juridique',
    onFirstToken: () => emit('streaming', 'Structuration de l’acte et des balises de contrôle...'),
    request: {
      model: route.model,
      contents,
      systemInstruction,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          detectedDomains: { type: Type.ARRAY, items: { type: Type.STRING } },
          draftContent: { type: Type.STRING },
          placeholdersToComplete: { type: Type.ARRAY, items: { type: Type.STRING } },
          verificationChecklist: { type: Type.ARRAY, items: { type: Type.STRING } },
          limitations: { type: Type.STRING },
          letterHeader: {
            type: Type.OBJECT,
            properties: {
              cabinetName: { type: Type.STRING },
              cabinetBarreau: { type: Type.STRING },
              cabinetAddress: { type: Type.STRING },
              cabinetPhone: { type: Type.STRING },
              cabinetEmail: { type: Type.STRING },
              cabinetToque: { type: Type.STRING },
              lawyerName: { type: Type.STRING },
              lawyerTitle: { type: Type.STRING },
              lawyerBarreau: { type: Type.STRING },
              clientName: { type: Type.STRING },
              caseReference: { type: Type.STRING },
              caseTitle: { type: Type.STRING },
              recipientName: { type: Type.STRING },
              recipientAddress: { type: Type.STRING },
              recipientQuality: { type: Type.STRING },
              letterDate: { type: Type.STRING },
              letterCity: { type: Type.STRING },
              letterSubject: { type: Type.STRING },
              ourReference: { type: Type.STRING },
              yourReference: { type: Type.STRING },
              transmissionMode: { type: Type.STRING },
              politeFormula: { type: Type.STRING },
              enclosures: { type: Type.ARRAY, items: { type: Type.STRING } },
            },
          },
        },
        required: [
          'title',
          'detectedDomains',
          'draftContent',
          'placeholdersToComplete',
          'verificationChecklist',
          'limitations',
        ],
      },
      thinkingLevel: route.thinkingLevel,
    },
  });
  timings.push({ step: `Rédaction IA (${route.model})`, durationMs: Date.now() - genStart });

  const parsed = parseJsonResponse<{
    title: string;
    detectedDomains: string[];
    draftContent: string;
    placeholdersToComplete: string[];
    verificationChecklist: string[];
    limitations: string;
    letterHeader?: ProfessionalLetterHeader;
  }>(text, 'generateLegalDraft');

  let finalLetterHeader: ProfessionalLetterHeader | undefined = parsed.letterHeader;
  if (isLetter) {
    const meta = input.letterMetadata;
    const caseRef = meta?.caseReference || input.legalCase?.reference || '[À COMPLÉTER : Référence dossier]';
    const lawyerDisplay = meta?.lawyerName
      ? formatLawyerDisplayName(meta.lawyerTitle, meta.lawyerName)
      : '[À COMPLÉTER : Nom de l’avocat]';
    const cab = meta?.cabinetName || '[À COMPLÉTER : Nom du cabinet]';
    finalLetterHeader = {
      cabinetName: meta?.cabinetName || parsed.letterHeader?.cabinetName || cab,
      cabinetLegalForm: meta?.cabinetLegalForm || undefined,
      cabinetBarreau: meta?.cabinetBarreau || parsed.letterHeader?.cabinetBarreau || '[À COMPLÉTER : Barreau]',
      cabinetAddress: meta?.cabinetAddress || parsed.letterHeader?.cabinetAddress || '[À COMPLÉTER : Adresse du cabinet]',
      cabinetPostalCode: meta?.cabinetPostalCode || undefined,
      cabinetCity: meta?.cabinetCity || undefined,
      cabinetPhone: meta?.cabinetPhone || parsed.letterHeader?.cabinetPhone || undefined,
      cabinetEmail: meta?.cabinetEmail || parsed.letterHeader?.cabinetEmail || undefined,
      cabinetWebsite: meta?.cabinetWebsite || undefined,
      cabinetSiren: meta?.cabinetSiren || undefined,
      cabinetToque: meta?.cabinetToque || parsed.letterHeader?.cabinetToque || undefined,
      cabinetAdditionalMentions: meta?.cabinetAdditionalMentions || undefined,
      lawyerName: lawyerDisplay,
      lawyerTitle: meta?.lawyerTitle || parsed.letterHeader?.lawyerTitle || 'Avocat à la Cour',
      lawyerBarreau: meta?.lawyerBarreau || parsed.letterHeader?.lawyerBarreau || meta?.cabinetBarreau || '[À COMPLÉTER : Barreau]',
      lawyerPhone: meta?.lawyerPhone || undefined,
      lawyerEmail: meta?.lawyerEmail || undefined,
      lawyerAddress: meta?.lawyerAddress || undefined,
      lawyerToque: meta?.lawyerToque || undefined,
      clientName: meta?.clientName || parsed.letterHeader?.clientName || '[À COMPLÉTER : Nom du client]',
      caseReference: caseRef,
      caseTitle: parsed.letterHeader?.caseTitle || input.legalCase?.title,
      recipientName: meta?.recipientName || parsed.letterHeader?.recipientName || '[À COMPLÉTER : Destinataire]',
      recipientAddress: meta?.recipientAddress || parsed.letterHeader?.recipientAddress || '[À COMPLÉTER : Adresse du destinataire]',
      recipientQuality: meta?.recipientQuality || parsed.letterHeader?.recipientQuality || '',
      letterDate: meta?.letterDate || parsed.letterHeader?.letterDate || new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }),
      letterCity: meta?.letterCity || meta?.cabinetCity || parsed.letterHeader?.letterCity || '[À COMPLÉTER : Ville]',
      letterSubject: meta?.letterSubject || parsed.letterHeader?.letterSubject || parsed.title,
      ourReference: parsed.letterHeader?.ourReference || `${caseRef}`,
      yourReference: parsed.letterHeader?.yourReference,
      transmissionMode: meta?.transmissionMode || parsed.letterHeader?.transmissionMode || 'Lettre simple',
      politeFormula: parsed.letterHeader?.politeFormula,
      enclosures: parsed.letterHeader?.enclosures || [],
    };
  }

  const usage = trackMetricsUsage({
    cabinetId,
    tier: route.tier,
    model: route.model,
    inputChars: contents.length + systemInstruction.length,
    outputChars: text.length,
  });

  return {
    ...parsed,
    letterHeader: finalLetterHeader,
    documentType: input.documentType,
    technicalLevel: input.technicalLevel,
    modelUsed: route.model,
    metrics: {
      totalMs: Date.now() - startedAt,
      modelUsed: route.model,
      routingTier: route.tier,
      routingReason: route.reason,
      ttftMs,
      ...usage,
      timings,
      ragStats,
    },
  };
}

export async function streamCaseChatServer(input: {
  legalCase: LegalCase;
  message: string;
  history: ChatMessage[];
  cabinetId?: string;
  onStatus?: (step: string, label: string) => void;
  onChunk: (chunkText: string) => void;
  isAborted: () => boolean;
}): Promise<{ reply: string; sources: ChatSourceLink[]; metrics: PerformanceMetrics }> {
  const startedAt = Date.now();
  const timings: PerformanceTimingStep[] = [];

  input.onStatus?.('rag_context', 'Sélection des passages du dossier (RAG)...');
  const rag = retrieveRelevantContext({
    query: input.message,
    docs: input.legalCase.documents,
    charBudget: 12_000,
    maxChunksPerDoc: 4,
  });
  timings.push({ step: 'Sélection RAG des pièces', durationMs: rag.stats.retrievalMs });

  const compactHistory = compactConversationHistory(input.history || [], 6, 4_800);
  const route = selectModelRoute('case_chat', {
    query: input.message,
    docCount: input.legalCase.documents.length,
    totalChars: rag.stats.sentChars,
  });

  input.onStatus?.('routing', `Modèle sélectionné : ${route.model} (${route.tier})`);

  const contents = `DOSSIER : ${input.legalCase.title} (${input.legalCase.reference}, ${input.legalCase.domain}, ${input.legalCase.jurisdiction})
DESCRIPTION : ${input.legalCase.description}

EXTRAITS PERTINENTS DES PIÈCES :
${rag.formattedContext}

${compactHistory ? `HISTORIQUE RÉCENT :\n${compactHistory}\n\n` : ''}QUESTION DE L'AVOCAT :
${input.message}`;

  const systemInstruction = `Tu es LEXIA, assistant juridique dédié au dossier fourni.
${ANTI_INJECTION_SYSTEM_DIRECTIVE}
- Cite le nom exact des pièces et un court passage verbatim pour chaque point tiré d'un document.
- Distingue strictement faits établis, déclarations des parties, hypothèses et déductions.
- Signale explicitement toute information absente du dossier (absence de preuve ≠ preuve d'absence).
- N'invente aucune référence légale ou jurisprudentielle ; propose Légifrance, Judilibre ou ArianeWeb à vérifier.
Réponds en Markdown clair en français.`;

  const genStart = Date.now();
  const { text, ttftMs } = await generateStreamedText({
    timeoutMs: route.timeoutMs,
    label: 'Assistant dossier',
    isAborted: input.isAborted,
    onFirstToken: () => input.onStatus?.('streaming', 'Rédaction sourcée en cours...'),
    onDelta: (delta) => input.onChunk(delta),
    request: {
      model: route.model,
      contents,
      systemInstruction,
      thinkingLevel: route.thinkingLevel,
    },
  });
  timings.push({ step: `Génération IA (${route.model})`, durationMs: Date.now() - genStart });

  const usage = trackMetricsUsage({
    cabinetId: input.cabinetId,
    tier: route.tier,
    model: route.model,
    inputChars: contents.length + systemInstruction.length,
    outputChars: text.length,
  });

  const selectedSet = new Set(rag.selectedDocNames);
  const prioritizedDocs = [
    ...input.legalCase.documents.filter((d) => selectedSet.has(d.name)),
    ...input.legalCase.documents.filter((d) => !selectedSet.has(d.name)),
  ];
  const sources: ChatSourceLink[] = prioritizedDocs.slice(0, 4).map((d) => ({
    title: d.name,
    category: d.category || d.type.toUpperCase(),
    kind: 'piece_dossier',
    note: selectedSet.has(d.name) ? 'Extraits sélectionnés par le moteur RAG' : 'Pièce du dossier',
  }));

  return {
    reply: text.trim(),
    sources,
    metrics: {
      totalMs: Date.now() - startedAt,
      modelUsed: route.model,
      routingTier: route.tier,
      routingReason: route.reason,
      ttftMs,
      ...usage,
      timings,
      ragStats: rag.stats,
    },
  };
}

export async function chatCaseServer(input: {
  legalCase: LegalCase;
  message: string;
  history: ChatMessage[];
  cabinetId?: string;
}): Promise<{ reply: string; sources: ChatSourceLink[]; metrics: PerformanceMetrics }> {
  return streamCaseChatServer({
    ...input,
    onChunk: () => {},
    isAborted: () => false,
  });
}

export async function streamAssistantChatServer(input: {
  message: string;
  history: ChatMessage[];
  mode: 'general' | 'research' | 'case' | 'drafting';
  linkedCase?: LegalCase | null;
  attachments?: ChatAttachment[];
  legalDomain?: string;
  cabinetId?: string;
  onStatus?: (step: string, label: string) => void;
  onChunk: (chunkText: string) => void;
  isAborted: () => boolean;
}): Promise<{
  sources: ChatSourceLink[];
  suggestedTitle?: string;
  metrics: PerformanceMetrics;
}> {
  const startedAt = Date.now();
  const timings: PerformanceTimingStep[] = [];

  const totalDocsCount =
    (input.attachments?.length || 0) + (input.linkedCase?.documents.length || 0);

  let ragResult: ReturnType<typeof retrieveRelevantContext> | null = null;
  let contextBlock = '';

  if (totalDocsCount > 0 || input.linkedCase) {
    input.onStatus?.('rag_context', 'Sélection des passages pertinents (RAG)...');
    ragResult = retrieveRelevantContext({
      query: input.message,
      docs: input.linkedCase?.documents || [],
      attachments: input.attachments || [],
      charBudget: 12_500,
      maxChunksPerDoc: 4,
    });
    timings.push({ step: 'Sélection RAG des pièces', durationMs: ragResult.stats.retrievalMs });

    if (input.linkedCase) {
      contextBlock += `\n\nDOSSIER LIÉ (${input.linkedCase.reference}) : ${input.linkedCase.title} — ${input.linkedCase.domain}\nDESCRIPTION : ${input.linkedCase.description}`;
    }
    if (ragResult.stats.totalDocs > 0) {
      contextBlock += `\n\nPASSAGES DOCUMENTAIRES SÉLECTIONNÉS (RAG) :\n${ragResult.formattedContext}`;
    }
  }

  const compactHistory = compactConversationHistory(input.history || [], 6, 5_200);
  const historyBlock = compactHistory ? `\n\nHISTORIQUE RÉCENT :\n${compactHistory}` : '';

  const route = selectModelRoute('assistant_chat', {
    query: input.message,
    mode: input.mode,
    docCount: totalDocsCount,
    totalChars: ragResult?.stats.sentChars || 0,
  });

  input.onStatus?.('routing', `Routage automatique : ${route.model} (${route.tier})`);

  const modeHint =
    input.mode === 'research'
      ? 'Mode Recherche : textes applicables, distinction temporelle et vérifications officielles.'
      : input.mode === 'drafting'
        ? 'Mode Rédaction : projet structuré avec balises [À COMPLÉTER] pour toute donnée manquante.'
        : input.mode === 'case'
          ? 'Mode Analyse de dossier : noms exacts des pièces, faits établis vs déclarations.'
          : 'Mode Assistant juridique généraliste (toutes branches du droit français).';

  const systemInstruction = `Tu es LEXIA, assistant juridique pour avocats en France.
${ANTI_INJECTION_SYSTEM_DIRECTIVE}
${modeHint} Domaine : ${input.legalDomain || 'Automatique'}.
Règles impératives :
- Français juridique rigoureux, Markdown lisible.
- Cite le nom exact des pièces jointes/du dossier et un passage court verbatim lorsque tu t'y appuies ; sépare faits établis et déclarations.
- N'invente jamais d'article de loi, d'arrêt ni de fait absent ; signale Légifrance / Judilibre / ArianeWeb / EUR-Lex à vérifier.
- Absence de preuve ≠ preuve d'absence.`;

  const contents = `${historyBlock}${contextBlock}\n\nMESSAGE DE L'AVOCAT :\n${input.message}`;

  const genStart = Date.now();
  const { text: fullText, ttftMs } = await generateStreamedText({
    timeoutMs: route.timeoutMs,
    label: 'Réponse assistant LEXIA',
    isAborted: input.isAborted,
    onFirstToken: () => input.onStatus?.('streaming', 'Rédaction en streaming...'),
    onDelta: (delta) => input.onChunk(delta),
    request: {
      model: route.model,
      contents,
      systemInstruction,
      thinkingLevel: route.thinkingLevel,
    },
  });
  timings.push({ step: `Génération IA (${route.model})`, durationMs: Date.now() - genStart });

  const usage = trackMetricsUsage({
    cabinetId: input.cabinetId,
    tier: route.tier,
    model: route.model,
    inputChars: contents.length + systemInstruction.length,
    outputChars: fullText.length,
  });

  const sources: ChatSourceLink[] = [];
  if (input.attachments) {
    for (const att of input.attachments.slice(0, 3)) {
      sources.push({
        title: att.name,
        category: att.type.toUpperCase(),
        kind: 'piece_dossier',
        note: 'Document joint à la conversation',
      });
    }
  }
  if (input.linkedCase) {
    const selectedSet = new Set(ragResult?.selectedDocNames || []);
    const orderedDocs = [
      ...input.linkedCase.documents.filter((d) => selectedSet.has(d.name)),
      ...input.linkedCase.documents.filter((d) => !selectedSet.has(d.name)),
    ];
    for (const d of orderedDocs.slice(0, 3)) {
      sources.push({
        title: d.name,
        category: d.category || d.type.toUpperCase(),
        kind: 'piece_dossier',
        note: selectedSet.has(d.name)
          ? `Passages RAG sélectionnés (${input.linkedCase.reference})`
          : `Dossier ${input.linkedCase.reference}`,
      });
    }
  }

  const q = encodeURIComponent(input.message.slice(0, 80));
  sources.push({
    title: 'Vérifier les textes sur Légifrance',
    category: 'Portail officiel',
    url: `https://www.legifrance.gouv.fr/search/all?tab_selection=all&searchField=ALL&query=${q}`,
    kind: 'portail_officiel',
    note: 'Textes consolidés et versions à la date des faits',
  });
  sources.push({
    title: 'Vérifier la jurisprudence sur Judilibre',
    category: 'Cour de cassation',
    url: `https://www.courdecassation.fr/recherche-judilibre?search_api_fulltext=${q}`,
    kind: 'jurisprudence',
    note: 'Décisions judiciaires officielles',
  });

  const cleanTitle = input.message.replace(/\s+/g, ' ').trim().slice(0, 54);

  return {
    sources,
    suggestedTitle: cleanTitle || (fullText ? 'Consultation juridique' : undefined),
    metrics: {
      totalMs: Date.now() - startedAt,
      modelUsed: route.model,
      routingTier: route.tier,
      routingReason: route.reason,
      ttftMs,
      ...usage,
      timings,
      ragStats: ragResult?.stats,
    },
  };
}

export function getSystemArchitectureStatus(cabinetId = 'cab-principal'): SystemArchitectureStatus {
  const provider = getActiveAIProvider();
  const catalog = getModelRouterCatalog();
  const dbReady = isPostgresConfigured();
  const storageStatus = getObjectStorageStatus();
  const oidcStatus = getOidcDescriptor();

  return {
    status: 'operational',
    database: {
      engine: 'PostgreSQL (Cloud SQL / Drizzle ORM)',
      configured: dbReady,
      persistenceMode: dbReady
        ? 'Persistance serveur PostgreSQL active (dossiers, pièces, conversations, audits, sessions)'
        : 'Base PostgreSQL non détectée dans process.env',
    },
    objectStorage: storageStatus,
    oidcAuth: oidcStatus,
    aiProvider: {
      key: provider.key,
      name: provider.name,
      model: `${catalog.deep.model} / ${catalog.fast.model}`,
      configured: provider.isConfigured,
      availableProviders: getAvailableProvidersList(),
    },
    privacyAndIsolation: {
      zeroModelTrainingGuarantee:
        'Traitement éphémère côté serveur sans conservation ni réentraînement sur les pièces du cabinet.',
      tenantIsolationHeader: 'X-Lexia-Cabinet-Id',
      authEnforcement:
        'Sessions persistantes PostgreSQL (rotation refresh, révocation, MFA TOTP, Firebase Auth & OIDC PKCE) + RBAC strict.',
      promptInjectionGuard:
        'Détection lexicale des injections et isolation des pièces externes entre balises <document_untrusted>.',
      storageHonestyNotice: storageStatus.s3Configured
        ? `Stockage objet S3 actif (${storageStatus.bucket} · ${storageStatus.encryptionAtRest}) + PostgreSQL serveur. Validation DPO/CNIL externe requise avant mise en production client.`
        : `Persistance PostgreSQL active ; stockage binaire en chiffrement applicatif AES-256-GCM local tant que S3_BUCKET/clés S3 ne sont pas renseignés. Validation DPO/CNIL requise avant mise en production.`,
    },
    ragArchitecture: {
      status: 'active_in_memory',
      activeMode:
        'Découpage sémantique juridique + scoring BM25 multi-pièces en mémoire (cloisonné par requête)',
      description:
        'Sélection dynamique des passages pertinents via BM25 juridique avant envoi au modèle, avec interface prête pour indexation vectorielle persistante (gemini-embedding-2).',
      supportedSources: [
        'Pièces PDF, DOCX, TXT et scans PNG/JPG/WEBP du dossier (découpage ~950 car. + BM25)',
        'Codes, lois, décrets et JORF (connecteurs Légifrance PISTE / Journal officiel)',
        'Jurisprudence judiciaire et administrative (Judilibre / ArianeWeb)',
        'Droit constitutionnel, fiscal et UE (Conseil const. / BOFiP / EUR-Lex)',
      ],
    },
    modelRouter: catalog,
    cacheMetrics: getAllCacheStats(),
    consumption: getCabinetConsumption(cabinetId),
    legalConnectors: getAllLegalConnectorsDescriptors(),
  };
}
