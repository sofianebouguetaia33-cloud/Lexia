import React, { useRef, useState } from 'react';
import {
  BookOpen,
  Calendar,
  ExternalLink,
  GitCompare,
  Loader2,
  Scale,
  Search,
} from 'lucide-react';
import { FRENCH_LEGAL_DOMAINS, OFFICIAL_LEGAL_SOURCES_CATALOG } from '../data/legalDomains';
import { LexiaApiError, runLegalResearch } from '../services/lexiaApi';
import type { LegalCase, LegalResearchResult } from '../types/lexia';
import { LegalAlertBox, LegalReferenceCard } from './ui/LegalBlocks';
import { LiveProcessingStatus, PerformanceLine } from './ui/PerformanceLine';

interface LegalResearchViewProps {
  cases: LegalCase[];
  initialCaseId?: string;
  onResearchCompleted?: (caseId: string, query: string) => void;
}

export const LegalResearchView: React.FC<LegalResearchViewProps> = ({
  cases,
  initialCaseId = '',
  onResearchCompleted,
}) => {
  const [query, setQuery] = useState('');
  const [autoDetectDomain, setAutoDetectDomain] = useState(true);
  const [selectedDomain, setSelectedDomain] = useState<string>(FRENCH_LEGAL_DOMAINS[0]);
  const [selectedCaseId, setSelectedCaseId] = useState<string>(initialCaseId);
  const [factsDate, setFactsDate] = useState('');
  const [showCompare, setShowCompare] = useState(false);
  const [decisionsToCompare, setDecisionsToCompare] = useState('');

  const [isLoading, setIsLoading] = useState(false);
  const [progressStatus, setProgressStatus] = useState<{ label: string; elapsedMs?: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<LegalResearchResult | null>(null);

  const isSubmittingRef = useRef(false);
  const selectedCase = cases.find((c) => c.id === selectedCaseId) || null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingRef.current || !query.trim() || isLoading) return;
    isSubmittingRef.current = true;
    setError(null);
    setIsLoading(true);
    setProgressStatus({ label: 'Analyse de la requête juridique...' });
    try {
      const data = await runLegalResearch(
        {
          query: query.trim(),
          selectedDomain: autoDetectDomain ? undefined : selectedDomain,
          autoDetectDomain,
          factsDate: factsDate.trim() || undefined,
          decisionsToCompare: showCompare ? decisionsToCompare.trim() : undefined,
          legalCase: selectedCase,
        },
        {
          onProgress: (evt) => setProgressStatus({ label: evt.label, elapsedMs: evt.elapsedMs }),
        }
      );
      setResult(data);
      if (selectedCase && onResearchCompleted) {
        onResearchCompleted(selectedCase.id, query.trim());
      }
    } catch (err) {
      if (err instanceof LexiaApiError && err.status === 429) {
        setError(
          err.code === 'GEMINI_QUOTA_EXCEEDED'
            ? 'Quota temporaire Google Gemini atteint. Patientez quelques secondes avant de relancer.'
            : err.message
        );
      } else {
        setError(err instanceof Error ? err.message : 'Erreur lors de la recherche juridique.');
      }
    } finally {
      setIsLoading(false);
      setProgressStatus(null);
      setTimeout(() => {
        isSubmittingRef.current = false;
      }, 300);
    }
  };

  return (
    <div className="space-y-6">
      {/* En-tête */}
      <div className="border-b border-[#243149] pb-6">
        <p className="text-xs font-medium text-blue-400">
          Toutes branches du droit français & droit applicable en France
        </p>
        <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight text-[#F8FAFC]">
          Recherche juridique & Vérification des sources
        </h1>
        <p className="mt-1.5 max-w-3xl text-sm text-[#94A3B8]">
          Structurez vos axes de recherche (Constitution, codes, lois, règlements, conventions
          collectives, droit de l’UE, jurisprudence), comparez des décisions fournies et préparez
          des requêtes directes vers les bases officielles.
        </p>
      </div>

      {/* Avertissement honnête sur l'absence de connexion API temps réel */}
      <LegalAlertBox variant="warning" title="Transparence sur l’état des bases juridiques">
        LEXIA n’est pas encore raccordé en temps réel aux API Légifrance, Judilibre, ArianeWeb,
        Conseil constitutionnel ou EUR-Lex. Aucun numéro d’article ni arrêt n’est inventé :
        chaque axe génère des requêtes vérifiables directement sur les portails officiels.
      </LegalAlertBox>

      {/* Formulaire de recherche */}
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="space-y-4 rounded-2xl border border-[#243149] bg-[#121A2B] p-6"
      >
        <div>
          <label htmlFor="research-query" className="block text-sm font-medium text-[#F1F5F9]">
            Problématique ou question juridique
          </label>
          <textarea
            id="research-query"
            rows={3}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Ex. Validité d’une clause de non-concurrence sans renonciation écrite sous 15 jours, articulation entre licenciement pour faute grave et concurrence déloyale, ou prescription applicable à des faits survenus en 2021..."
            className="mt-1.5 w-full rounded-xl border border-[#243149] bg-[#0D1220] px-3.5 py-2.5 text-sm text-[#F1F5F9] placeholder:text-[#64748B] focus:border-blue-500/60 focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {/* Domaine */}
          <div>
            <div className="flex items-center justify-between">
              <label htmlFor="research-domain" className="text-xs font-medium text-[#CBD5E1]">
                Branche du droit
              </label>
              <label className="inline-flex items-center gap-1.5 text-xs text-[#94A3B8] cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoDetectDomain}
                  onChange={(e) => setAutoDetectDomain(e.target.checked)}
                  className="rounded border-[#36496B] bg-[#0D1220] text-blue-500 focus:ring-blue-500"
                />
                <span>Détection auto</span>
              </label>
            </div>
            <select
              id="research-domain"
              disabled={autoDetectDomain}
              value={selectedDomain}
              onChange={(e) => setSelectedDomain(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-[#243149] bg-[#0D1220] px-3 py-2 text-xs text-[#F1F5F9] disabled:opacity-45 focus:border-blue-500/60 focus:outline-none"
            >
              {FRENCH_LEGAL_DOMAINS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>

          {/* Date des faits (droit applicable dans le temps) */}
          <div>
            <label htmlFor="research-facts-date" className="block text-xs font-medium text-[#CBD5E1]">
              Date des faits (application dans le temps)
            </label>
            <div className="relative mt-1.5">
              <Calendar className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#64748B]" />
              <input
                id="research-facts-date"
                type="date"
                value={factsDate}
                onChange={(e) => setFactsDate(e.target.value)}
                className="w-full rounded-xl border border-[#243149] bg-[#0D1220] py-2 pl-9 pr-3 text-xs text-[#F1F5F9] focus:border-blue-500/60 focus:outline-none"
              />
            </div>
          </div>

          {/* Dossier associé optionnel */}
          <div>
            <label htmlFor="research-case" className="block text-xs font-medium text-[#CBD5E1]">
              Associer un dossier (optionnel)
            </label>
            <select
              id="research-case"
              value={selectedCaseId}
              onChange={(e) => setSelectedCaseId(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-[#243149] bg-[#0D1220] px-3 py-2 text-xs text-[#F1F5F9] focus:border-blue-500/60 focus:outline-none"
            >
              <option value="">Recherche libre (hors dossier)</option>
              {cases.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.reference} — {c.title}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Option comparer plusieurs décisions */}
        <div className="border-t border-[#243149] pt-3">
          <button
            type="button"
            onClick={() => setShowCompare((v) => !v)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-400 hover:text-blue-300"
          >
            <GitCompare className="h-3.5 w-3.5" />
            <span>
              {showCompare
                ? 'Masquer la comparaison de décisions'
                : 'Comparer plusieurs décisions ou extraits fournis'}
            </span>
          </button>

          {showCompare && (
            <textarea
              rows={4}
              value={decisionsToCompare}
              onChange={(e) => setDecisionsToCompare(e.target.value)}
              placeholder="Collez ici les attendus ou résumés de deux ou plusieurs décisions (Cour de cassation, Conseil d’État, Cour d’appel, CJUE...) pour obtenir une analyse comparative de leurs convergences, divergences et portée."
              className="mt-2.5 w-full rounded-xl border border-[#243149] bg-[#0D1220] px-3.5 py-2.5 text-xs text-[#F1F5F9] placeholder:text-[#64748B] focus:border-blue-500/60 focus:outline-none"
            />
          )}
        </div>

        {error && (
          <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
            {error}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <p className="text-xs text-[#94A3B8]">
            Distinction automatique entre le droit applicable à la date des faits et le droit en
            vigueur.
          </p>
          <button
            type="submit"
            disabled={isLoading || !query.trim()}
            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2 text-xs font-medium text-white shadow-[0_0_20px_rgba(37,99,235,0.28)] transition-all hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap"
          >
            {isLoading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Search className="h-4 w-4" />
            )}
            <span>Lancer la recherche structurée</span>
          </button>
        </div>
      </form>

      {isLoading && progressStatus?.label && (
        <LiveProcessingStatus label={progressStatus.label} elapsedMs={progressStatus.elapsedMs} />
      )}

      {/* Résultats de recherche */}
      {result && (
        <div className="space-y-6">
          <PerformanceLine metrics={result.metrics} />
          {/* Détection du domaine et analyse temporelle */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <section className="rounded-2xl border border-[#243149] bg-[#121A2B] p-6">
              <div className="flex items-center gap-2 border-b border-[#243149] pb-3">
                <Scale className="h-4 w-4 text-blue-400" />
                <h2 className="text-sm font-semibold text-[#F8FAFC]">
                  Qualification des branches du droit concernées
                </h2>
              </div>
              <div className="mt-3 space-y-2 text-xs">
                <p className="text-[#CBD5E1]">
                  <span className="font-semibold text-[#F8FAFC]">Domaine principal : </span>
                  {result.detectedDomains.primaryDomain}
                </p>
                {result.detectedDomains.secondaryDomains.length > 0 && (
                  <p className="text-[#CBD5E1]">
                    <span className="font-semibold text-[#F8FAFC]">Branches connexes : </span>
                    {result.detectedDomains.secondaryDomains.join(' · ')}
                  </p>
                )}
                <p className="text-[#CBD5E1]">
                  <span className="font-semibold text-[#F8FAFC]">Juridiction de principe : </span>
                  {result.detectedDomains.suggestedJurisdiction}
                </p>
                <p className="pt-1 leading-relaxed text-[#94A3B8]">
                  {result.detectedDomains.rationale}
                </p>
              </div>
            </section>

            <section className="rounded-2xl border border-[#243149] bg-[#121A2B] p-6">
              <div className="flex items-center gap-2 border-b border-[#243149] pb-3">
                <Calendar className="h-4 w-4 text-violet-400" />
                <h2 className="text-sm font-semibold text-[#F8FAFC]">
                  Droit applicable dans le temps
                </h2>
              </div>
              <div className="mt-3 space-y-3 text-xs leading-relaxed">
                <p className="text-[#94A3B8]">
                  <span className="font-semibold text-[#F8FAFC]">Date des faits retenue : </span>
                  <span className="font-mono text-[#E2E8F0] tabular-nums">
                    {result.temporalAnalysis.factsDateProvided || 'Non précisée'}
                  </span>
                </p>
                <p className="text-[#CBD5E1]">{result.temporalAnalysis.applicableLawNotice}</p>
                <LegalAlertBox variant="warning" title="Application dans le temps">
                  {result.temporalAnalysis.currentLawComparisonWarning}
                </LegalAlertBox>
              </div>
            </section>
          </div>

          {/* Axes de recherche & liens directs sources officielles */}
          <section className="rounded-2xl border border-[#243149] bg-[#121A2B] p-6">
            <div className="flex items-center justify-between border-b border-[#243149] pb-3">
              <div className="flex items-center gap-2">
                <BookOpen className="h-4 w-4 text-blue-400" />
                <h2 className="text-base font-semibold text-[#F8FAFC]">
                  Axes de recherche et textes à vérifier sur les sources officielles
                </h2>
              </div>
              <span className="font-mono text-xs text-[#94A3B8] tabular-nums">
                {result.researchAxes.length} axe(s)
              </span>
            </div>

            <div className="mt-4 space-y-4">
              {result.researchAxes.map((axis, idx) => (
                <div
                  key={idx}
                  className="rounded-xl border border-[#243149] bg-[#0D1220] p-4"
                >
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#94A3B8]">
                        <span className="font-medium text-[#E2E8F0]">{axis.branch}</span>
                        <span aria-hidden="true">·</span>
                        <span>{axis.sourceType}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-medium text-blue-400">{axis.officialTarget}</span>
                      </div>
                      <h3 className="mt-1 text-sm font-semibold text-[#F8FAFC]">{axis.title}</h3>
                    </div>

                    <a
                      href={axis.officialSearchUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[#243149] bg-[#121A2B] px-3 py-1.5 text-xs font-medium text-[#E2E8F0] transition-colors hover:border-blue-500/50 hover:text-white whitespace-nowrap shrink-0"
                    >
                      <span>Rechercher sur {axis.officialTarget}</span>
                      <ExternalLink className="h-3.5 w-3.5 text-blue-400" />
                    </a>
                  </div>

                  <p className="mt-2 text-xs leading-relaxed text-[#CBD5E1]">{axis.summary}</p>
                  <p className="mt-2 text-xs text-amber-300">
                    <span className="font-semibold">Vérification officielle requise : </span>
                    {axis.verificationRequired}
                  </p>
                  <p className="mt-1.5 font-mono text-[11px] text-[#94A3B8]">
                    Requête suggérée : {axis.suggestedQuery}
                  </p>
                </div>
              ))}
            </div>
          </section>

          {/* Comparaison de décisions si fournie */}
          {result.decisionComparison && (
            <section className="rounded-2xl border border-[#243149] bg-[#121A2B] p-6">
              <h2 className="border-b border-[#243149] pb-3 text-base font-semibold text-[#F8FAFC]">
                Analyse comparative des décisions fournies
              </h2>
              <p className="mt-3 text-xs leading-relaxed text-[#CBD5E1]">
                {result.decisionComparison.comparisonSummary}
              </p>
              <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
                <LegalAlertBox variant="favorable" title="Points de convergence">
                  <ul className="list-disc space-y-1 pl-4">
                    {result.decisionComparison.convergences.map((item, i) => (
                      <li key={i}>{item}</li>
                    ))}
                  </ul>
                </LegalAlertBox>
                <LegalAlertBox variant="warning" title="Points de divergence / nuances">
                  <ul className="list-disc space-y-1 pl-4">
                    {result.decisionComparison.divergences.map((item, i) => (
                      <li key={i}>{item}</li>
                    ))}
                  </ul>
                </LegalAlertBox>
              </div>
              <p className="mt-3 text-xs text-[#94A3B8]">
                <span className="font-semibold text-[#F1F5F9]">Portée et réserves : </span>
                {result.decisionComparison.scopeLimits}
              </p>
            </section>
          )}

          {/* Points stratégiques et limites */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <section className="rounded-2xl border border-[#243149] bg-[#121A2B] p-6">
              <h2 className="text-sm font-semibold text-[#F8FAFC]">
                Points d’attention stratégiques
              </h2>
              <ul className="mt-3 list-disc space-y-1.5 pl-4 text-xs leading-relaxed text-[#CBD5E1]">
                {result.strategicPoints.map((pt, i) => (
                  <li key={i}>{pt}</li>
                ))}
              </ul>
            </section>

            <LegalAlertBox variant="vigilance" title="Limites et vérifications obligatoires">
              <ul className="mt-1 list-disc space-y-1.5 pl-4">
                {result.limitationsAndWarnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </LegalAlertBox>
          </div>
        </div>
      )}

      {/* Répertoire des portails officiels */}
      <section className="rounded-2xl border border-[#243149] bg-[#121A2B] p-6">
        <h2 className="text-sm font-semibold text-[#F8FAFC]">
          Portails officiels de référence (accès direct)
        </h2>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {OFFICIAL_LEGAL_SOURCES_CATALOG.map((src) => (
            <LegalReferenceCard
              key={src.id}
              title={src.name}
              category={src.category}
              note={src.description}
              url={src.baseUrl}
              kind="portail_officiel"
            />
          ))}
        </div>
      </section>
    </div>
  );
};
