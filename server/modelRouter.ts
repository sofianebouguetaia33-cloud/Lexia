import { ThinkingLevel } from '@google/genai';

export type ModelRoutingTier = 'fast' | 'balanced' | 'deep';

export type LexiaTaskKind =
  | 'pdf_ocr'
  | 'detect_domain'
  | 'extract_deadlines'
  | 'assistant_chat'
  | 'case_chat'
  | 'case_analysis'
  | 'case_report_pass1'
  | 'case_report_pass2'
  | 'case_strategy'
  | 'legal_research'
  | 'legal_draft';

export interface ModelRouteDecision {
  tier: ModelRoutingTier;
  model: string;
  thinkingLevel: ThinkingLevel;
  reason: string;
  timeoutMs: number;
}

export interface ComplexityHints {
  query?: string;
  docCount?: number;
  totalChars?: number;
  hasComparisonDecisions?: boolean;
  mode?: string;
  technicalLevel?: string;
}

const FAST_MODEL = process.env.LEXIA_FAST_MODEL?.trim() || 'gemini-3.5-flash-lite';
const DEEP_MODEL = process.env.LEXIA_DEEP_MODEL?.trim() || 'gemini-3.5-flash-lite';

export function getFallbackModels(primaryModel: string): string[] {
  const candidates = [primaryModel, 'gemini-3.5-flash-lite', 'gemini-3-flash-preview'];
  return Array.from(new Set(candidates.filter(Boolean)));
}

const DEEP_LEGAL_PATTERN =
  /\b(contradiction|incohérence|comparer|comparaison|multi-branches|conflit de lois|assignation|conclusions|audit|stratégie|risque probatoire|analyser|analyse détaillée|recours|cassation|conseil d['’]état|qpc)\b/i;

const BALANCED_LEGAL_PATTERN =
  /\b(nullité|prescription|forclusion|responsabilité|préjudice|jurisprudence|procédure|appel|clause|faute grave|résolution|résiliation|caducité)\b/i;

export function selectModelRoute(
  task: LexiaTaskKind,
  hints: ComplexityHints = {}
): ModelRouteDecision {
  const query = (hints.query || '').trim();
  const docCount = hints.docCount || 0;
  const totalChars = hints.totalChars || 0;

  switch (task) {
    case 'detect_domain':
      return {
        tier: 'fast',
        model: FAST_MODEL,
        thinkingLevel: ThinkingLevel.MINIMAL,
        reason: 'Classification rapide de branche juridique (tâche légère)',
        timeoutMs: 18_000,
      };

    case 'extract_deadlines':
      if (docCount <= 3 && totalChars <= 16_000) {
        return {
          tier: 'fast',
          model: FAST_MODEL,
          thinkingLevel: ThinkingLevel.MINIMAL,
          reason: 'Extraction structurée de délais sur corpus court',
          timeoutMs: 22_000,
        };
      }
      return {
        tier: 'balanced',
        model: DEEP_MODEL,
        thinkingLevel: ThinkingLevel.LOW,
        reason: 'Extraction de délais sur corpus multi-pièces volumineux',
        timeoutMs: 32_000,
      };

    case 'pdf_ocr':
      if (totalChars > 100 && totalChars < 80_000) {
        return {
          tier: 'fast',
          model: FAST_MODEL,
          thinkingLevel: ThinkingLevel.MINIMAL,
          reason: 'Transcription PDF rapide via modèle léger',
          timeoutMs: 28_000,
        };
      }
      return {
        tier: 'balanced',
        model: DEEP_MODEL,
        thinkingLevel: ThinkingLevel.LOW,
        reason: 'Lecture documentaire approfondie sur PDF dense ou complexe',
        timeoutMs: 45_000,
      };

    case 'assistant_chat':
    case 'case_chat': {
      const isSimpleShortQuery =
        query.length <= 220 &&
        docCount === 0 &&
        totalChars <= 2000 &&
        hints.mode !== 'drafting' &&
        !DEEP_LEGAL_PATTERN.test(query);

      if (isSimpleShortQuery) {
        return {
          tier: 'fast',
          model: FAST_MODEL,
          thinkingLevel: ThinkingLevel.MINIMAL,
          reason: 'Question juridique directe sans pièces volumineuses',
          timeoutMs: 22_000,
        };
      }

      const needsDeep =
        docCount >= 4 ||
        totalChars >= 24_000 ||
        DEEP_LEGAL_PATTERN.test(query) ||
        hints.mode === 'drafting';

      if (needsDeep) {
        return {
          tier: 'deep',
          model: DEEP_MODEL,
          thinkingLevel: ThinkingLevel.MEDIUM,
          reason: 'Raisonnement approfondi sur pièces / stratégie / rédaction',
          timeoutMs: 45_000,
        };
      }

      if (docCount === 0 && !BALANCED_LEGAL_PATTERN.test(query) && query.length <= 360) {
        return {
          tier: 'fast',
          model: FAST_MODEL,
          thinkingLevel: ThinkingLevel.MINIMAL,
          reason: 'Consultation rapide sans dossier complexe',
          timeoutMs: 24_000,
        };
      }

      return {
        tier: 'balanced',
        model: DEEP_MODEL,
        thinkingLevel: ThinkingLevel.LOW,
        reason: 'Consultation juridique structurée sur contexte modéré',
        timeoutMs: 32_000,
      };
    }

    case 'case_analysis':
      if (docCount <= 1 && totalChars <= 3_500) {
        return {
          tier: 'balanced',
          model: DEEP_MODEL,
          thinkingLevel: ThinkingLevel.MEDIUM,
          reason: 'Analyse documentaire sourcée (corpus court)',
          timeoutMs: 65_000,
        };
      }
      return {
        tier: 'deep',
        model: DEEP_MODEL,
        thinkingLevel: ThinkingLevel.HIGH,
        reason: 'Analyse probatoire multi-pièces et séparation épistémique complète',
        timeoutMs: 75_000,
      };

    case 'case_report_pass1':
      return {
        tier: 'deep',
        model: DEEP_MODEL,
        thinkingLevel: docCount <= 1 && totalChars <= 3_500 ? ThinkingLevel.MEDIUM : ThinkingLevel.HIGH,
        reason: 'Rédaction du rapport complet en 11 sections et index de traçabilité',
        timeoutMs: 75_000,
      };

    case 'case_report_pass2':
      return {
        tier: 'balanced',
        model: DEEP_MODEL,
        thinkingLevel: docCount >= 4 ? ThinkingLevel.MEDIUM : ThinkingLevel.LOW,
        reason: 'Seconde lecture critique ciblée (contrôle des 7 règles impératives)',
        timeoutMs: 45_000,
      };

    case 'case_strategy':
      return {
        tier: 'deep',
        model: DEEP_MODEL,
        thinkingLevel: ThinkingLevel.HIGH,
        reason: 'Analyse stratégique à 3 angles, évaluation des risques et preuves manquantes',
        timeoutMs: 75_000,
      };

    case 'legal_research': {
      const isSimpleResearch =
        !hints.hasComparisonDecisions &&
        docCount === 0 &&
        query.length < 180 &&
        !DEEP_LEGAL_PATTERN.test(query);

      if (isSimpleResearch) {
        return {
          tier: 'balanced',
          model: DEEP_MODEL,
          thinkingLevel: ThinkingLevel.LOW,
          reason: 'Recherche juridique ciblée avec ancrage temporel',
          timeoutMs: 55_000,
        };
      }
      return {
        tier: 'deep',
        model: DEEP_MODEL,
        thinkingLevel: ThinkingLevel.HIGH,
        reason: 'Recherche juridique complexe / comparative / multi-branches',
        timeoutMs: 60_000,
      };
    }

    case 'legal_draft': {
      const isHeavyDraft =
        hints.technicalLevel === 'juridictionnel_technique' ||
        docCount >= 2 ||
        totalChars >= 6_000;
      return {
        tier: isHeavyDraft ? 'deep' : 'balanced',
        model: DEEP_MODEL,
        thinkingLevel: isHeavyDraft ? ThinkingLevel.HIGH : ThinkingLevel.MEDIUM,
        reason: isHeavyDraft
          ? 'Rédaction contentieuse / multi-pièces avec contrôle des balises'
          : 'Rédaction structurée avec balises de vérification',
        timeoutMs: 60_000,
      };
    }
  }
}

export function getModelRouterCatalog() {
  return {
    fast: { model: FAST_MODEL, thinking: 'MINIMAL', usage: 'Qualification, délais courts, questions directes, OCR léger' },
    balanced: { model: DEEP_MODEL, thinking: 'LOW/MEDIUM', usage: 'Chat sourcé sur pièces, relecture critique, recherche ciblée' },
    deep: { model: DEEP_MODEL, thinking: 'HIGH', usage: 'Analyse multi-pièces, rapport I–XI, comparaison jurisprudentielle, conclusions' },
  };
}
