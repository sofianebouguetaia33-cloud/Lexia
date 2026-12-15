import React from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  GitCompare,
  HelpCircle,
  Loader2,
  SearchCheck,
  Sparkles,
  Users,
} from 'lucide-react';
import type { CaseAnalysis } from '../../types/lexia';
import { DocumentQuoteCard, LegalAlertBox } from '../ui/LegalBlocks';
import { LiveProcessingStatus, PerformanceLine } from '../ui/PerformanceLine';
import type { SourceInspectionTarget } from './SourcePassageDrawer';

interface AnalysisTabProps {
  analysis: CaseAnalysis | null;
  hasDocumentsOrDescription: boolean;
  isAnalyzing: boolean;
  progressStatus?: { label: string; elapsedMs?: number } | null;
  error: string | null;
  onRunAnalysis: () => void;
  onInspectSource: (target: SourceInspectionTarget) => void;
}

export const AnalysisTab: React.FC<AnalysisTabProps> = ({
  analysis,
  hasDocumentsOrDescription,
  isAnalyzing,
  progressStatus,
  error,
  onRunAnalysis,
  onInspectSource,
}) => {
  return (
    <div className="space-y-6">
      {/* Barre d'action */}
      <div className="flex flex-col gap-3 rounded-2xl border border-[#243149] bg-[#121A2B] p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-sm font-semibold text-[#F8FAFC]">
            Analyse documentaire sourcée & séparation épistémique
          </h2>
          <p className="mt-0.5 text-xs text-[#94A3B8]">
            Distinction stricte entre faits établis, déclarations des parties, hypothèses et
            déductions, avec citation exacte des pièces.
          </p>
        </div>

        <button
          type="button"
          disabled={!hasDocumentsOrDescription || isAnalyzing}
          onClick={onRunAnalysis}
          className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-xs font-medium text-white shadow-[0_0_20px_rgba(37,99,235,0.28)] hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0"
        >
          {isAnalyzing ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <SearchCheck className="h-4 w-4" />
          )}
          <span>{analysis ? 'Actualiser l’analyse' : 'Lancer l’analyse sourcée'}</span>
        </button>
      </div>

      {isAnalyzing && progressStatus?.label && (
        <LiveProcessingStatus label={progressStatus.label} elapsedMs={progressStatus.elapsedMs} />
      )}

      {error && (
        <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
          {error}
        </div>
      )}

      {!analysis ? (
        <div className="rounded-2xl border border-[#243149] bg-[#121A2B] px-6 py-12 text-center">
          <Sparkles className="mx-auto h-7 w-7 text-blue-400" />
          <p className="mt-3 text-sm font-semibold text-[#F8FAFC]">
            Aucune analyse enregistrée pour ce dossier
          </p>
          <p className="mt-1 text-xs text-[#94A3B8]">
            {hasDocumentsOrDescription
              ? 'Cliquez sur « Lancer l’analyse sourcée » pour extraire les faits, dates, contradictions et citations exactes.'
              : 'Importez au moins une pièce ou renseignez l’exposé des faits avant de lancer l’analyse.'}
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Synthèse + Entités */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <section className="rounded-2xl border border-[#243149] bg-[#121A2B] p-6 lg:col-span-8">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#243149] pb-3">
                <h3 className="text-sm font-semibold text-[#F8FAFC]">Synthèse du dossier</h3>
                <span className="font-mono text-[11px] text-[#94A3B8] tabular-nums">
                  Analysé le {new Date(analysis.analyzedAt).toLocaleString('fr-FR')}
                </span>
              </div>
              <p className="mt-3 text-xs leading-relaxed text-[#CBD5E1]">{analysis.summary}</p>
              {analysis.detectedDomains && (
                <p className="mt-3 text-xs text-[#94A3B8]">
                  <span className="font-semibold text-[#F1F5F9]">Qualification détectée : </span>
                  {analysis.detectedDomains.primaryDomain}
                  {analysis.detectedDomains.secondaryDomains.length > 0
                    ? ` · ${analysis.detectedDomains.secondaryDomains.join(' · ')}`
                    : ''}{' '}
                  ({analysis.detectedDomains.suggestedJurisdiction})
                </p>
              )}
              <PerformanceLine metrics={analysis.metrics} className="mt-3" />
            </section>

            <section className="rounded-2xl border border-[#243149] bg-[#121A2B] p-6 lg:col-span-4 space-y-3 text-xs">
              <div className="flex items-center gap-2 border-b border-[#243149] pb-3">
                <Users className="h-4 w-4 text-blue-400" />
                <h3 className="text-sm font-semibold text-[#F8FAFC]">Entités & repères</h3>
              </div>
              <div>
                <p className="font-semibold text-[#E2E8F0]">Parties</p>
                <p className="mt-0.5 text-[#94A3B8]">
                  {analysis.entities.parties.join(' · ') || 'Non identifiées'}
                </p>
              </div>
              <div>
                <p className="font-semibold text-[#E2E8F0]">Montants relevés</p>
                <p className="mt-0.5 font-mono text-[#CBD5E1]">
                  {analysis.entities.amounts.join(' · ') || 'Aucun montant relevé'}
                </p>
              </div>
              <div>
                <p className="font-semibold text-[#E2E8F0]">Juridictions</p>
                <p className="mt-0.5 text-[#94A3B8]">
                  {analysis.entities.jurisdictions.join(' · ') || 'À confirmer'}
                </p>
              </div>
            </section>
          </div>

          {/* Alertes documents incomplets et vérifications officielles */}
          {(analysis.incompleteDocuments.length > 0 ||
            analysis.officialVerificationWarnings.length > 0) && (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {analysis.incompleteDocuments.length > 0 && (
                <LegalAlertBox
                  variant="warning"
                  title={`Documents incomplets ou partiels (${analysis.incompleteDocuments.length})`}
                >
                  <ul className="mt-1 space-y-2">
                    {analysis.incompleteDocuments.map((doc, idx) => (
                      <li key={idx}>
                        <span className="font-mono font-semibold text-amber-200">{doc.docName}</span>
                        {' — '}
                        {doc.issue}.{' '}
                        <span className="text-[#94A3B8]">Impact : {doc.impactOnConclusions}</span>
                      </li>
                    ))}
                  </ul>
                </LegalAlertBox>
              )}

              {analysis.officialVerificationWarnings.length > 0 && (
                <LegalAlertBox
                  variant="info"
                  title="Vérifications officielles requises (Légifrance / Judilibre)"
                >
                  <ul className="mt-1 list-disc space-y-1 pl-4">
                    {analysis.officialVerificationWarnings.map((w, idx) => (
                      <li key={idx}>{w}</li>
                    ))}
                  </ul>
                </LegalAlertBox>
              )}
            </div>
          )}

          {/* 4 niveaux épistémiques */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Faits établis */}
            <section className="rounded-2xl border border-[#243149] bg-[#121A2B] p-6 space-y-3">
              <div className="flex items-center justify-between border-b border-[#243149] pb-3">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                  <h3 className="text-sm font-semibold text-[#F8FAFC]">
                    Faits matériellement établis
                  </h3>
                </div>
                <span className="font-mono text-xs text-emerald-400 tabular-nums">
                  {analysis.establishedFacts.length}
                </span>
              </div>
              {analysis.establishedFacts.length === 0 ? (
                <p className="text-xs text-[#94A3B8]">Aucun fait établi sans réserve.</p>
              ) : (
                <div className="space-y-3">
                  {analysis.establishedFacts.map((item, idx) => (
                    <div key={idx} className="space-y-2">
                      <p className="text-xs font-medium leading-relaxed text-[#F1F5F9]">
                        {item.statement}
                      </p>
                      <DocumentQuoteCard
                        docName={item.sourceDoc}
                        quote={item.sourceQuote}
                        qualificationLabel="Fait établi"
                        onInspect={() =>
                          onInspectSource({
                            sourceDoc: item.sourceDoc,
                            sourceQuote: item.sourceQuote,
                            pageHint: item.pageHint,
                            claimTitle: item.statement,
                          })
                        }
                      />
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Déclarations des parties */}
            <section className="rounded-2xl border border-[#243149] bg-[#121A2B] p-6 space-y-3">
              <div className="flex items-center justify-between border-b border-[#243149] pb-3">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 text-amber-400" />
                  <h3 className="text-sm font-semibold text-[#F8FAFC]">
                    Déclarations & allégations des parties
                  </h3>
                </div>
                <span className="font-mono text-xs text-amber-400 tabular-nums">
                  {analysis.allegedFacts.length}
                </span>
              </div>
              {analysis.allegedFacts.length === 0 ? (
                <p className="text-xs text-[#94A3B8]">Aucune déclaration unilatérale isolée.</p>
              ) : (
                <div className="space-y-3">
                  {analysis.allegedFacts.map((item, idx) => (
                    <div key={idx} className="space-y-2">
                      <p className="text-xs font-medium leading-relaxed text-[#F1F5F9]">
                        {item.statement}
                      </p>
                      <DocumentQuoteCard
                        docName={item.sourceDoc}
                        quote={item.sourceQuote}
                        qualificationLabel="Déclaration non établie"
                        onInspect={() =>
                          onInspectSource({
                            sourceDoc: item.sourceDoc,
                            sourceQuote: item.sourceQuote,
                            pageHint: item.pageHint,
                            claimTitle: item.statement,
                          })
                        }
                      />
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Hypothèses */}
            <section className="rounded-2xl border border-[#243149] bg-[#121A2B] p-6 space-y-3">
              <div className="flex items-center justify-between border-b border-[#243149] pb-3">
                <div className="flex items-center gap-2">
                  <HelpCircle className="h-4 w-4 text-violet-400" />
                  <h3 className="text-sm font-semibold text-[#F8FAFC]">
                    Hypothèses & pistes à vérifier
                  </h3>
                </div>
                <span className="font-mono text-xs text-violet-400 tabular-nums">
                  {analysis.hypotheses.length}
                </span>
              </div>
              {analysis.hypotheses.length === 0 ? (
                <p className="text-xs text-[#94A3B8]">Aucune hypothèse formulée.</p>
              ) : (
                <div className="space-y-3">
                  {analysis.hypotheses.map((item, idx) => (
                    <div key={idx} className="space-y-2">
                      <p className="text-xs font-medium leading-relaxed text-[#F1F5F9]">
                        {item.statement}
                      </p>
                      <DocumentQuoteCard
                        docName={item.sourceDoc}
                        quote={item.sourceQuote}
                        qualificationLabel="Hypothèse"
                        onInspect={() =>
                          onInspectSource({
                            sourceDoc: item.sourceDoc,
                            sourceQuote: item.sourceQuote,
                            pageHint: item.pageHint,
                            claimTitle: item.statement,
                          })
                        }
                      />
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Déductions */}
            <section className="rounded-2xl border border-[#243149] bg-[#121A2B] p-6 space-y-3">
              <div className="flex items-center justify-between border-b border-[#243149] pb-3">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-blue-400" />
                  <h3 className="text-sm font-semibold text-[#F8FAFC]">
                    Déductions juridiques sourcées
                  </h3>
                </div>
                <span className="font-mono text-xs text-blue-400 tabular-nums">
                  {analysis.deductions.length}
                </span>
              </div>
              {analysis.deductions.length === 0 ? (
                <p className="text-xs text-[#94A3B8]">Aucune déduction retenue.</p>
              ) : (
                <div className="space-y-3">
                  {analysis.deductions.map((item, idx) => (
                    <div key={idx} className="space-y-2">
                      <p className="text-xs font-medium leading-relaxed text-[#F1F5F9]">
                        {item.statement}
                      </p>
                      <DocumentQuoteCard
                        docName={item.sourceDoc}
                        quote={item.sourceQuote}
                        qualificationLabel="Déduction"
                        onInspect={() =>
                          onInspectSource({
                            sourceDoc: item.sourceDoc,
                            sourceQuote: item.sourceQuote,
                            pageHint: item.pageHint,
                            claimTitle: item.statement,
                          })
                        }
                      />
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          {/* Contradictions */}
          {analysis.contradictions.length > 0 && (
            <section className="rounded-2xl border border-[#243149] bg-[#121A2B] p-6 space-y-4">
              <div className="flex items-center gap-2 border-b border-[#243149] pb-3">
                <GitCompare className="h-4 w-4 text-rose-400" />
                <h3 className="text-sm font-semibold text-[#F8FAFC]">
                  Contradictions et divergences relevées ({analysis.contradictions.length})
                </h3>
              </div>
              <div className="space-y-4">
                {analysis.contradictions.map((c, idx) => (
                  <div
                    key={idx}
                    className="rounded-xl border border-rose-500/25 bg-[#0D1220] p-4 space-y-3"
                  >
                    <p className="text-xs font-semibold text-[#F8FAFC]">{c.summary}</p>
                    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                      <DocumentQuoteCard
                        docName={c.elementA.doc}
                        quote={c.elementA.quote}
                        qualificationLabel="Élément A"
                        onInspect={() =>
                          onInspectSource({
                            sourceDoc: c.elementA.doc,
                            sourceQuote: c.elementA.quote,
                            claimTitle: c.summary,
                          })
                        }
                      />
                      <DocumentQuoteCard
                        docName={c.elementB.doc}
                        quote={c.elementB.quote}
                        qualificationLabel="Élément B"
                        onInspect={() =>
                          onInspectSource({
                            sourceDoc: c.elementB.doc,
                            sourceQuote: c.elementB.quote,
                            claimTitle: c.summary,
                          })
                        }
                      />
                    </div>
                    <p className="text-xs text-[#94A3B8]">
                      <span className="font-semibold text-rose-300">Impact : </span>
                      {c.impact}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Chronologie */}
          <section className="rounded-2xl border border-[#243149] bg-[#121A2B] p-6">
            <div className="flex items-center gap-2 border-b border-[#243149] pb-3">
              <CalendarClock className="h-4 w-4 text-blue-400" />
              <h3 className="text-sm font-semibold text-[#F8FAFC]">Chronologie sourcée</h3>
            </div>
            {analysis.timeline.length === 0 ? (
              <p className="mt-3 text-xs text-[#94A3B8]">Aucun repère chronologique daté.</p>
            ) : (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#243149] text-[#94A3B8]">
                      <th className="py-2 pr-4">Date</th>
                      <th className="py-2 pr-4">Événement</th>
                      <th className="py-2 pr-4">Qualification</th>
                      <th className="py-2">Pièce source</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#243149]/70">
                    {analysis.timeline.map((row, idx) => (
                      <tr key={idx} className="hover:bg-[#172136]/40">
                        <td className="py-2.5 pr-4 font-mono text-[#E2E8F0] tabular-nums whitespace-nowrap">
                          {row.date}
                        </td>
                        <td className="py-2.5 pr-4 text-[#CBD5E1]">{row.event}</td>
                        <td className="py-2.5 pr-4 whitespace-nowrap">
                          <span
                            className={
                              row.status === 'établi'
                                ? 'text-emerald-400'
                                : row.status === 'allégué'
                                  ? 'text-amber-400'
                                  : 'text-[#94A3B8]'
                            }
                          >
                            {row.status}
                          </span>
                        </td>
                        <td className="py-2.5">
                          <button
                            type="button"
                            onClick={() =>
                              onInspectSource({
                                sourceDoc: row.sourceDoc,
                                sourceQuote: row.sourceQuote,
                                pageHint: row.pageHint,
                                claimTitle: `${row.date} — ${row.event}`,
                              })
                            }
                            className="font-mono text-blue-400 hover:text-blue-300 hover:underline"
                          >
                            {row.sourceDoc}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Informations introuvables & Limites */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <section className="rounded-2xl border border-[#243149] bg-[#121A2B] p-6 space-y-3">
              <h3 className="text-sm font-semibold text-[#F8FAFC]">
                Informations introuvables ou manquantes
              </h3>
              {analysis.unfoundInfo.map((u, idx) => (
                <div key={idx} className="rounded-xl border border-[#243149] bg-[#0D1220] p-3 text-xs">
                  <p className="font-semibold text-[#E2E8F0]">{u.topic}</p>
                  <p className="mt-1 text-[#94A3B8]">{u.reason}</p>
                </div>
              ))}
              {analysis.missingInfo.length > 0 && (
                <ul className="list-disc space-y-1 pl-4 text-xs text-[#CBD5E1]">
                  {analysis.missingInfo.map((m, idx) => (
                    <li key={idx}>{m}</li>
                  ))}
                </ul>
              )}
            </section>

            <LegalAlertBox variant="vigilance" title="Limites de l’analyse">
              <ul className="mt-1 list-disc space-y-1.5 pl-4">
                {analysis.limitations.map((lim, idx) => (
                  <li key={idx}>{lim}</li>
                ))}
              </ul>
            </LegalAlertBox>
          </div>
        </div>
      )}
    </div>
  );
};
