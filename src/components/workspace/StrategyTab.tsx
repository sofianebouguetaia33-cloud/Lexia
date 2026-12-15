import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Compass,
  HelpCircle,
  Loader2,
  Scale,
  ShieldAlert,
  Swords,
  Target,
} from 'lucide-react';
import type { CaseStrategyAnalysis, StrategicAngle } from '../../types/lexia';
import { DocumentQuoteCard, LegalAlertBox } from '../ui/LegalBlocks';
import { LiveProcessingStatus, PerformanceLine } from '../ui/PerformanceLine';
import type { SourceInspectionTarget } from './SourcePassageDrawer';

interface StrategyTabProps {
  strategy: CaseStrategyAnalysis | null | undefined;
  hasDocumentsOrDescription: boolean;
  isRunning: boolean;
  progressStatus?: { label: string; elapsedMs?: number } | null;
  error: string | null;
  onRunStrategy: (angle: StrategicAngle) => void;
  onInspectSource: (target: SourceInspectionTarget) => void;
}

const ANGLES: Array<{
  id: StrategicAngle;
  label: string;
  desc: string;
  Icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: 'defense_client',
    label: 'Défense du client',
    desc: 'Maximise les moyens recevables et la charge de la preuve favorable, sans masquer les fragilités.',
    Icon: Scale,
  },
  {
    id: 'analyse_critique_independante',
    label: 'Analyse critique indépendante',
    desc: 'Audit objectif et sans complaisance des faiblesses, impasses probatoires et risques de rejet.',
    Icon: ShieldAlert,
  },
  {
    id: 'anticipation_adverse',
    label: 'Anticipation partie adverse',
    desc: 'Se place du point de vue du conseil adverse pour anticiper ses attaques et préparer les parades.',
    Icon: Swords,
  },
];

export const StrategyTab: React.FC<StrategyTabProps> = ({
  strategy,
  hasDocumentsOrDescription,
  isRunning,
  progressStatus,
  error,
  onRunStrategy,
  onInspectSource,
}) => {
  const [selectedAngle, setSelectedAngle] = useState<StrategicAngle>(
    strategy?.angle || 'analyse_critique_independante'
  );

  return (
    <div className="space-y-6">
      {/* Barre de sélection d'angle stratégique */}
      <div className="rounded-2xl border border-[#243149] bg-[#121A2B] p-5 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-sm font-semibold text-[#F8FAFC]">
              Module d’analyse stratégique multi-angles (10 axes)
            </h2>
            <p className="mt-0.5 text-xs text-[#94A3B8]">
              Choisissez la posture analytique souhaitée : défense, critique indépendante ou
              anticipation adverse.
            </p>
          </div>

          <button
            type="button"
            disabled={!hasDocumentsOrDescription || isRunning}
            onClick={() => onRunStrategy(selectedAngle)}
            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-xs font-medium text-white shadow-[0_0_20px_rgba(37,99,235,0.28)] hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0"
          >
            {isRunning ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Compass className="h-4 w-4" />
            )}
            <span>{strategy ? 'Relancer sous cet angle' : 'Lancer l’analyse stratégique'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          {ANGLES.map(({ id, label, desc, Icon }) => {
            const active = selectedAngle === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setSelectedAngle(id)}
                className={`rounded-xl border p-3.5 text-left transition-colors ${
                  active
                    ? 'border-blue-500/60 bg-[#172238]'
                    : 'border-[#243149] bg-[#0D1220] hover:border-[#36496B]'
                }`}
              >
                <div className="flex items-center gap-2">
                  <Icon className={`h-4 w-4 ${active ? 'text-blue-400' : 'text-[#94A3B8]'}`} />
                  <span className="text-xs font-semibold text-[#F8FAFC]">{label}</span>
                </div>
                <p className="mt-1.5 text-[11px] leading-relaxed text-[#94A3B8]">{desc}</p>
              </button>
            );
          })}
        </div>
      </div>

      {isRunning && progressStatus?.label && (
        <LiveProcessingStatus label={progressStatus.label} elapsedMs={progressStatus.elapsedMs} />
      )}

      {error && (
        <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
          {error}
        </div>
      )}

      {!strategy ? (
        <div className="rounded-2xl border border-[#243149] bg-[#121A2B] px-6 py-12 text-center">
          <Target className="mx-auto h-7 w-7 text-blue-400" />
          <p className="mt-3 text-sm font-semibold text-[#F8FAFC]">
            Aucune matrice stratégique générée
          </p>
          <p className="mt-1 text-xs text-[#94A3B8]">
            Sélectionnez un angle analytique ci-dessus et lancez l’analyse stratégique pour obtenir
            les moyens favorables/défavorables, l’anticipation adverse et les risques.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {/* En-tête synthèse */}
          <section className="rounded-2xl border border-[#243149] bg-[#121A2B] p-6">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#243149] pb-3">
              <div>
                <p className="text-[11px] font-medium text-blue-400">
                  Posture active : {strategy.angleLabel}
                </p>
                <h3 className="text-base font-semibold text-[#F8FAFC]">
                  Synthèse stratégique du dossier
                </h3>
              </div>
              <span className="font-mono text-[11px] text-[#94A3B8] tabular-nums">
                {new Date(strategy.generatedAt).toLocaleString('fr-FR')}
              </span>
            </div>
            <p className="mt-3 text-xs leading-relaxed text-[#CBD5E1]">{strategy.summary}</p>
            <PerformanceLine metrics={strategy.metrics} className="mt-3" />
          </section>

          {/* 1. Faits pertinents + 2. Questions juridiques */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <section className="rounded-2xl border border-[#243149] bg-[#121A2B] p-6 space-y-3">
              <h3 className="text-sm font-semibold text-[#F8FAFC]">
                1. Faits pertinents retenus ({strategy.pertinentFacts.length})
              </h3>
              <div className="space-y-2.5">
                {strategy.pertinentFacts.map((f, i) => (
                  <div key={i} className="space-y-1.5">
                    <p className="text-xs font-medium text-[#F1F5F9]">{f.statement}</p>
                    <DocumentQuoteCard
                      docName={f.sourceDoc}
                      quote={f.sourceQuote}
                      qualificationLabel={f.pageHint}
                      onInspect={() =>
                        onInspectSource({
                          sourceDoc: f.sourceDoc,
                          sourceQuote: f.sourceQuote,
                          claimTitle: f.statement,
                        })
                      }
                    />
                  </div>
                ))}
              </div>
            </section>

            <section className="rounded-2xl border border-[#243149] bg-[#121A2B] p-6 space-y-4">
              <div>
                <h3 className="text-sm font-semibold text-[#F8FAFC]">
                  2. Questions juridiques identifiées
                </h3>
                <ul className="mt-2.5 list-disc space-y-1.5 pl-4 text-xs text-[#CBD5E1]">
                  {strategy.legalQuestions.map((q, i) => (
                    <li key={i}>{q}</li>
                  ))}
                </ul>
              </div>

              <div className="border-t border-[#243149] pt-4">
                <h3 className="text-sm font-semibold text-[#F8FAFC]">
                  3. Règles potentiellement applicables (à vérifier officiellement)
                </h3>
                <div className="mt-2.5 space-y-2">
                  {strategy.potentiallyApplicableRules.map((r, i) => (
                    <div
                      key={i}
                      className="rounded-xl border border-[#243149] bg-[#0D1220] p-3 text-xs"
                    >
                      <p className="font-semibold text-[#F8FAFC]">{r.rule}</p>
                      <p className="mt-0.5 text-[11px] text-blue-300">
                        {r.branch} · Cible : {r.verificationTarget}
                      </p>
                      <p className="mt-1 text-[11px] text-[#94A3B8]">{r.temporalNote}</p>
                    </div>
                  ))}
                </div>
              </div>
            </section>
          </div>

          {/* 4. Arguments favorables vs 5. Arguments défavorables */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <LegalAlertBox
              variant="favorable"
              title={`4. Arguments favorables (${strategy.favorableArguments.length})`}
            >
              <div className="mt-2 space-y-2.5">
                {strategy.favorableArguments.map((a, i) => (
                  <div
                    key={i}
                    className="rounded-lg border border-emerald-500/20 bg-[#0D1220]/80 p-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#F8FAFC]">{a.argument}</span>
                      <span className="font-mono text-[10px] uppercase text-emerald-400 shrink-0">
                        {a.strength}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-[#94A3B8]">{a.legalBasisOrFact}</p>
                  </div>
                ))}
              </div>
            </LegalAlertBox>

            <LegalAlertBox
              variant="defavorable"
              title={`5. Arguments défavorables (${strategy.unfavorableArguments.length})`}
            >
              <div className="mt-2 space-y-2.5">
                {strategy.unfavorableArguments.map((a, i) => (
                  <div
                    key={i}
                    className="rounded-lg border border-rose-500/20 bg-[#0D1220]/80 p-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#F8FAFC]">{a.argument}</span>
                      <span className="font-mono text-[10px] uppercase text-rose-400 shrink-0">
                        Risque {a.riskLevel}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-[#CBD5E1]">
                      Parade : {a.countermeasure}
                    </p>
                  </div>
                ))}
              </div>
            </LegalAlertBox>
          </div>

          {/* 6. Anticipation partie adverse */}
          <section className="rounded-2xl border border-[#243149] bg-[#121A2B] p-6 space-y-3">
            <div className="flex items-center gap-2 border-b border-[#243149] pb-3">
              <Swords className="h-4 w-4 text-violet-400" />
              <h3 className="text-sm font-semibold text-[#F8FAFC]">
                6. Arguments prévisibles de la partie adverse & répliques
              </h3>
            </div>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {strategy.opponentAnticipatedArguments.map((op, i) => (
                <div
                  key={i}
                  className="rounded-xl border border-[#243149] bg-[#0D1220] p-4 text-xs space-y-1.5"
                >
                  <p className="font-semibold text-[#F8FAFC]">{op.argument}</p>
                  <p className="text-[#94A3B8]">
                    <span className="font-medium text-[#CBD5E1]">Appui attendu : </span>
                    {op.expectedProofOrBasis}
                  </p>
                  <p className="text-blue-200">
                    <span className="font-medium text-blue-400">Réplique conseillée : </span>
                    {op.recommendedRebuttal}
                  </p>
                </div>
              ))}
            </div>
          </section>

          {/* 7. Faiblesses + 8. Preuves manquantes */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <LegalAlertBox
              variant="warning"
              title={`7. Faiblesses structurelles du dossier (${strategy.caseWeaknesses.length})`}
            >
              <ul className="mt-1.5 list-disc space-y-1.5 pl-4">
                {strategy.caseWeaknesses.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </LegalAlertBox>

            <section className="rounded-2xl border border-[#243149] bg-[#121A2B] p-5 space-y-3">
              <div className="flex items-center gap-2">
                <HelpCircle className="h-4 w-4 text-amber-400" />
                <h3 className="text-sm font-semibold text-[#F8FAFC]">
                  8. Éléments de preuve manquants ({strategy.missingProofElements.length})
                </h3>
              </div>
              <div className="space-y-2">
                {strategy.missingProofElements.map((m, i) => (
                  <div
                    key={i}
                    className="rounded-xl border border-[#243149] bg-[#0D1220] p-3 text-xs"
                  >
                    <p className="font-semibold text-[#F8FAFC]">{m.element}</p>
                    <p className="mt-0.5 text-[#94A3B8]">{m.whyCritical}</p>
                    <p className="mt-1 text-blue-300">Obtention : {m.howToObtain}</p>
                  </div>
                ))}
              </div>
            </section>
          </div>

          {/* 9. Risques juridiques + 10. Pistes de travail */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <section className="rounded-2xl border border-[#243149] bg-[#121A2B] p-6 space-y-3">
              <div className="flex items-center gap-2 border-b border-[#243149] pb-3">
                <AlertTriangle className="h-4 w-4 text-rose-400" />
                <h3 className="text-sm font-semibold text-[#F8FAFC]">9. Risques juridiques</h3>
              </div>
              <div className="space-y-2.5">
                {strategy.legalRisks.map((r, i) => (
                  <div
                    key={i}
                    className="rounded-xl border border-[#243149] bg-[#0D1220] p-3.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#F8FAFC]">{r.risk}</span>
                      <span
                        className={`font-mono text-[10px] uppercase ${
                          r.severity === 'critique'
                            ? 'text-rose-400'
                            : r.severity === 'modéré'
                              ? 'text-amber-400'
                              : 'text-[#94A3B8]'
                        }`}
                      >
                        {r.severity}
                      </span>
                    </div>
                    <p className="mt-1 text-[#94A3B8]">Atténuation : {r.mitigation}</p>
                  </div>
                ))}
              </div>
            </section>

            <section className="rounded-2xl border border-[#243149] bg-[#121A2B] p-6 space-y-3">
              <div className="flex items-center gap-2 border-b border-[#243149] pb-3">
                <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                <h3 className="text-sm font-semibold text-[#F8FAFC]">
                  10. Pistes de travail & diligences à explorer
                </h3>
              </div>
              <div className="space-y-2.5">
                {strategy.workstreamsToExplore.map((w, i) => (
                  <div
                    key={i}
                    className="rounded-xl border border-[#243149] bg-[#0D1220] p-3.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#F8FAFC]">{w.title}</span>
                      <span
                        className={`font-mono text-[10px] uppercase ${
                          w.priority === 'prioritaire'
                            ? 'text-blue-400'
                            : 'text-[#94A3B8]'
                        }`}
                      >
                        {w.priority}
                      </span>
                    </div>
                    <p className="mt-1 text-[#CBD5E1]">{w.actionDetail}</p>
                  </div>
                ))}
              </div>
            </section>
          </div>

          <LegalAlertBox variant="vigilance" title="Limites de l'évaluation stratégique">
            <ul className="mt-1 list-disc space-y-1 pl-4">
              {strategy.limitations.map((lim, i) => (
                <li key={i}>{lim}</li>
              ))}
            </ul>
          </LegalAlertBox>
        </div>
      )}
    </div>
  );
};
