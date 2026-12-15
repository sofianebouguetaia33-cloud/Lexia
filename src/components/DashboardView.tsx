import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  CalendarClock,
  Compass,
  FileText,
  FolderPlus,
  Layers,
  SearchCheck,
  Sparkles,
} from 'lucide-react';
import { fetchSystemStatus } from '../services/lexiaApi';
import type {
  ActivityItem,
  CabinetWorkspace,
  LegalCase,
  SystemArchitectureStatus,
  UserProfile,
} from '../types/lexia';
import type { WorkspaceTab } from './CaseWorkspace';

interface DashboardViewProps {
  cases: LegalCase[];
  activities: ActivityItem[];
  activeCabinet: CabinetWorkspace;
  userProfile: UserProfile;
  onNewCase: () => void;
  onOpenAssistant: () => void;
  onOpenCase: (caseId: string, tab?: WorkspaceTab) => void;
  onNavigateCases: () => void;
}

const STATUS_LABELS: Record<LegalCase['status'], { label: string; color: string }> = {
  nouveau: { label: 'Nouveau', color: 'text-[#94A3B8]' },
  en_analyse: { label: 'En analyse', color: 'text-amber-400' },
  analysé: { label: 'Analysé', color: 'text-blue-400' },
  rapport_prêt: { label: 'Rapport prêt', color: 'text-emerald-400' },
};

function computeDaysUntil(isoDate: string): number | null {
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return null;
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  parsed.setHours(0, 0, 0, 0);
  return Math.round((parsed.getTime() - now.getTime()) / (24 * 3600 * 1000));
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  cases,
  activities,
  activeCabinet,
  userProfile,
  onNewCase,
  onOpenAssistant,
  onOpenCase,
  onNavigateCases,
}) => {
  const [sysStatus, setSysStatus] = useState<SystemArchitectureStatus | null>(null);

  useEffect(() => {
    let active = true;
    fetchSystemStatus()
      .then((s) => {
        if (active) setSysStatus(s);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [activeCabinet.id]);

  const totalDocs = cases.reduce((acc, c) => acc + c.documents.length, 0);
  const analyzedCount = cases.filter(
    (c) => Boolean(c.analysis || c.report || c.strategy)
  ).length;

  const upcomingDeadlines = cases
    .flatMap((c) =>
      c.deadlines
        .filter((d) => !d.done)
        .map((d) => ({
          ...d,
          caseId: c.id,
          caseReference: c.reference,
          caseTitle: c.title,
          daysLeft: computeDaysUntil(d.dueDate),
        }))
    )
    .sort((a, b) => (a.dueDate || '9999').localeCompare(b.dueDate || '9999'))
    .slice(0, 6);

  const urgentDeadlinesCount = upcomingDeadlines.filter(
    (d) => d.daysLeft !== null && d.daysLeft <= 14
  ).length;

  const recentCases = [...cases]
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, 6);

  const consumption = sysStatus?.consumption;

  return (
    <div className="space-y-6">
      {/* En-tête Tableau de bord */}
      <div className="flex flex-col gap-4 border-b border-[#243149] pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium text-blue-400">
            {activeCabinet.name} · {userProfile.fullName}
          </p>
          <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight text-[#F8FAFC]">
            Tableau de bord du cabinet
          </h1>
          <p className="mt-1 text-sm text-[#94A3B8]">
            Vue synthétique de vos dossiers contentieux et conseil, échéances prioritaires et
            activité récente.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onOpenAssistant}
            className="inline-flex items-center gap-2 rounded-xl border border-[#243149] bg-[#121A2B] px-3.5 py-2 text-xs font-medium text-[#E2E8F0] transition-colors hover:border-blue-500/50 hover:text-white whitespace-nowrap"
          >
            <Sparkles className="h-4 w-4 text-blue-400" />
            <span>Assistant IA</span>
          </button>
          <button
            type="button"
            onClick={onNewCase}
            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-xs font-medium text-white shadow-[0_0_20px_rgba(37,99,235,0.28)] transition-colors hover:bg-blue-500 whitespace-nowrap"
          >
            <FolderPlus className="h-4 w-4" />
            <span>Nouveau dossier</span>
          </button>
        </div>
      </div>

      {/* 4 KPIs sobres avec tabular-nums */}
      <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-2xl border border-[#243149] bg-[#121A2B] p-5">
          <div className="flex items-center justify-between text-xs text-[#94A3B8]">
            <span>Dossiers actifs</span>
            <Layers className="h-4 w-4 text-blue-400" />
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#F8FAFC] tabular-nums">
            {cases.length}
          </p>
          <p className="mt-1 text-[11px] text-[#64748B] tabular-nums">
            {analyzedCount} analysé{analyzedCount > 1 ? 's' : ''} ou audité
            {analyzedCount > 1 ? 's' : ''}
          </p>
        </div>

        <div className="rounded-2xl border border-[#243149] bg-[#121A2B] p-5">
          <div className="flex items-center justify-between text-xs text-[#94A3B8]">
            <span>Pièces importées</span>
            <FileText className="h-4 w-4 text-violet-400" />
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#F8FAFC] tabular-nums">
            {totalDocs}
          </p>
          <p className="mt-1 text-[11px] text-[#64748B]">PDF, DOCX, TXT & OCR</p>
        </div>

        <div className="rounded-2xl border border-[#243149] bg-[#121A2B] p-5">
          <div className="flex items-center justify-between text-xs text-[#94A3B8]">
            <span>Échéances ouvertes</span>
            <CalendarClock
              className={`h-4 w-4 ${urgentDeadlinesCount > 0 ? 'text-amber-400' : 'text-emerald-400'}`}
            />
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#F8FAFC] tabular-nums">
            {upcomingDeadlines.length}
          </p>
          <p className="mt-1 text-[11px] text-[#94A3B8] tabular-nums">
            {urgentDeadlinesCount > 0
              ? `${urgentDeadlinesCount} sous 14 jours`
              : 'Aucune urgence sous 14 jours'}
          </p>
        </div>

        <div className="rounded-2xl border border-[#243149] bg-[#121A2B] p-5">
          <div className="flex items-center justify-between text-xs text-[#94A3B8]">
            <span>Budget IA du jour (est.)</span>
            <SearchCheck className="h-4 w-4 text-emerald-400" />
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#F8FAFC] tabular-nums">
            {consumption ? `${consumption.totalEstimatedCostEur.toFixed(3)} €` : '0.000 €'}
          </p>
          <p className="mt-1 text-[11px] text-[#64748B] tabular-nums">
            {consumption
              ? `${consumption.totalRequests} req. · Plafond ${consumption.dailyQuotaEur.toFixed(2)} €`
              : 'Suivi serveur actif'}
          </p>
        </div>
      </section>

      {/* Grille principale : Dossiers récents + Échéances urgentes / Activité */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Tableau compact des dossiers récents */}
        <section className="rounded-2xl border border-[#243149] bg-[#121A2B] p-5 lg:col-span-7 space-y-4">
          <div className="flex items-center justify-between border-b border-[#243149] pb-3">
            <h2 className="text-sm font-semibold text-[#F8FAFC]">Dossiers récents</h2>
            <button
              type="button"
              onClick={onNavigateCases}
              className="text-xs font-medium text-blue-400 hover:text-blue-300 hover:underline"
            >
              Voir tous les dossiers →
            </button>
          </div>

          {recentCases.length === 0 ? (
            <div className="py-10 text-center text-xs text-[#94A3B8]">
              Aucun dossier enregistré dans ce cabinet. Créez votre premier dossier pour commencer.
            </div>
          ) : (
            <div className="divide-y divide-[#243149]/80">
              {recentCases.map((c) => {
                const st = STATUS_LABELS[c.status];
                return (
                  <div
                    key={c.id}
                    className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 text-[11px] text-[#94A3B8]">
                        <span className="font-mono text-blue-400">{c.reference}</span>
                        <span>·</span>
                        <span>{c.domain}</span>
                        <span>·</span>
                        <span className={`font-medium ${st.color}`}>{st.label}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => onOpenCase(c.id, 'documents')}
                        className="mt-0.5 truncate text-left text-xs font-semibold text-[#F8FAFC] hover:text-blue-300"
                      >
                        {c.title}
                      </button>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 text-[11px]">
                      <span className="font-mono text-[#64748B] tabular-nums">
                        {c.documents.length} p.
                      </span>
                      <button
                        type="button"
                        onClick={() => onOpenCase(c.id, 'strategy')}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#243149] bg-[#0D1220] px-2.5 py-1 text-[#CBD5E1] hover:border-blue-500/50 hover:text-white"
                      >
                        <Compass className="h-3 w-3 text-blue-400" />
                        <span>Stratégie</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenCase(c.id, 'documents')}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#243149] bg-[#0D1220] px-2.5 py-1 text-blue-400 hover:border-blue-500/50"
                      >
                        <span>Ouvrir</span>
                        <ArrowUpRight className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Échéances prioritaires & Activités récentes */}
        <div className="space-y-6 lg:col-span-5">
          <section className="rounded-2xl border border-[#243149] bg-[#121A2B] p-5 space-y-3">
            <div className="flex items-center gap-2 border-b border-[#243149] pb-3">
              <CalendarClock className="h-4 w-4 text-amber-400" />
              <h2 className="text-sm font-semibold text-[#F8FAFC]">
                Rappels & échéances à venir
              </h2>
            </div>

            {upcomingDeadlines.length === 0 ? (
              <p className="text-xs text-[#94A3B8]">
                Aucune échéance en attente dans vos dossiers.
              </p>
            ) : (
              <ul className="space-y-2">
                {upcomingDeadlines.map((dl) => {
                  const isUrgent = dl.daysLeft !== null && dl.daysLeft <= 14;
                  const isOverdue = dl.daysLeft !== null && dl.daysLeft < 0;
                  return (
                    <li
                      key={`${dl.caseId}-${dl.id}`}
                      className="flex items-start justify-between gap-2 rounded-xl border border-[#243149] bg-[#0D1220] p-3 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-[#F8FAFC]">{dl.title}</p>
                        <button
                          type="button"
                          onClick={() => onOpenCase(dl.caseId, 'admin')}
                          className="mt-0.5 truncate text-[11px] text-blue-400 hover:underline"
                        >
                          {dl.caseReference} · {dl.category}
                        </button>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="font-mono text-[11px] text-[#E2E8F0] tabular-nums">
                          {dl.dueDate}
                        </p>
                        {isOverdue ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-rose-400">
                            <AlertTriangle className="h-3 w-3" />
                            Dépassé
                          </span>
                        ) : isUrgent ? (
                          <span className="text-[10px] font-semibold text-amber-400 tabular-nums">
                            J-{dl.daysLeft}
                          </span>
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className="rounded-2xl border border-[#243149] bg-[#121A2B] p-5 space-y-3">
            <div className="flex items-center gap-2 border-b border-[#243149] pb-3">
              <Activity className="h-4 w-4 text-blue-400" />
              <h2 className="text-sm font-semibold text-[#F8FAFC]">Dernières activités</h2>
            </div>

            {activities.length === 0 ? (
              <p className="text-xs text-[#94A3B8]">
                Les opérations récentes (analyses, rapports, stratégies, rédactions) apparaîtront ici.
              </p>
            ) : (
              <ul className="space-y-2">
                {activities.slice(0, 6).map((act) => (
                  <li
                    key={act.id}
                    className="flex items-start justify-between gap-2 text-xs text-[#CBD5E1]"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium text-[#F8FAFC]">{act.label}</p>
                      <button
                        type="button"
                        onClick={() => onOpenCase(act.caseId, 'documents')}
                        className="truncate text-[11px] text-[#94A3B8] hover:text-blue-400"
                      >
                        {act.caseTitle}
                      </button>
                    </div>
                    <span className="font-mono text-[10px] text-[#64748B] tabular-nums shrink-0">
                      {new Date(act.createdAt).toLocaleTimeString('fr-FR', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
