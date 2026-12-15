import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowRight,
  Calendar,
  FileCheck2,
  FileSearch,
  FileText,
  Folder,
  FolderPlus,
  LayoutGrid,
  List,
  RotateCcw,
  Search,
  Trash2,
} from 'lucide-react';
import type { CaseStatus, LegalCase } from '../types/lexia';

interface CasesListViewProps {
  cases: LegalCase[];
  onNewCase: () => void;
  onOpenCase: (caseId: string) => void;
  onOpenCaseAnalysis?: (caseId: string) => void;
  onRequestDeleteCase: (legalCase: LegalCase) => void;
  onRestoreDemoCases: () => void;
}

type SortOption = 'updated_desc' | 'created_desc' | 'created_asc' | 'title_asc' | 'docs_desc';

const STATUS_OPTIONS: Array<{ value: 'all' | CaseStatus; label: string }> = [
  { value: 'all', label: 'Tous' },
  { value: 'nouveau', label: 'À instruire' },
  { value: 'analysé', label: 'Analysés' },
  { value: 'rapport_prêt', label: 'Rapport prêt' },
];

const STATUS_META: Record<CaseStatus, { label: string; className: string }> = {
  nouveau: { label: 'À instruire', className: 'text-[#94A3B8]' },
  en_analyse: { label: 'En analyse', className: 'text-amber-400' },
  analysé: { label: 'Analysé', className: 'text-blue-400' },
  rapport_prêt: { label: 'Rapport prêt', className: 'text-emerald-400' },
};

function formatDateFr(iso: string): string {
  return new Date(iso).toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export const CasesListView: React.FC<CasesListViewProps> = ({
  cases,
  onNewCase,
  onOpenCase,
  onOpenCaseAnalysis,
  onRequestDeleteCase,
  onRestoreDemoCases,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | CaseStatus>('all');
  const [domainFilter, setDomainFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<SortOption>('updated_desc');
  const [viewMode, setViewMode] = useState<'cards' | 'list'>('cards');

  const distinctDomains = useMemo(() => {
    return Array.from(new Set(cases.map((c) => c.domain))).sort((a, b) =>
      a.localeCompare(b, 'fr')
    );
  }, [cases]);

  const filteredCases = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = cases.filter((c) => {
      if (statusFilter !== 'all' && c.status !== statusFilter) return false;
      if (
        domainFilter !== 'all' &&
        c.domain !== domainFilter &&
        !(c.secondaryDomains || []).includes(domainFilter)
      ) {
        return false;
      }
      if (!q) return true;
      return (
        c.title.toLowerCase().includes(q) ||
        c.reference.toLowerCase().includes(q) ||
        c.domain.toLowerCase().includes(q) ||
        (c.secondaryDomains || []).some((sd) => sd.toLowerCase().includes(q)) ||
        c.jurisdiction.toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q) ||
        c.documents.some((d) => d.name.toLowerCase().includes(q))
      );
    });

    return [...list].sort((a, b) => {
      switch (sortBy) {
        case 'created_desc':
          return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
        case 'created_asc':
          return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
        case 'title_asc':
          return a.title.localeCompare(b.title, 'fr');
        case 'docs_desc':
          return b.documents.length - a.documents.length;
        case 'updated_desc':
        default:
          return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
      }
    });
  }, [cases, search, statusFilter, domainFilter, sortBy]);

  const missingDemos =
    !cases.some((c) => c.id === 'demo-belvedere-moreau') ||
    !cases.some((c) => c.id === 'demo-succession-lefevre') ||
    !cases.some((c) => c.id === 'demo-travail-benali');

  const getAnalysisHistoryLabel = (c: LegalCase): string => {
    if (c.report) {
      return `Rapport I–XI généré le ${formatDateFr(c.report.generatedAt)}`;
    }
    if (c.analysis) {
      return `Analyse du ${formatDateFr(c.analysis.analyzedAt)} · ${c.analysis.contradictions.length} contradiction(s)`;
    }
    return 'Aucune analyse enregistrée';
  };

  return (
    <div className="space-y-6">
      {/* En-tête gestionnaire de dossiers */}
      <div className="flex flex-col gap-4 border-b border-[#243149] pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium text-blue-400">Gestionnaire de dossiers</p>
          <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight text-[#F8FAFC]">
            Mes dossiers
          </h1>
          <p className="mt-1 text-sm text-[#94A3B8]">
            Classez vos dossiers, consultez leurs pièces importées et accédez à l’historique de
            vos analyses et rapports.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {missingDemos && (
            <button
              type="button"
              onClick={onRestoreDemoCases}
              className="inline-flex items-center gap-2 rounded-xl border border-[#243149] bg-[#121A2B] px-3.5 py-2 text-xs font-medium text-[#CBD5E1] transition-colors hover:border-[#36496B] hover:bg-[#172136] hover:text-white whitespace-nowrap shrink-0"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Restaurer les démos</span>
            </button>
          )}
          <button
            type="button"
            onClick={onNewCase}
            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-xs font-medium text-white shadow-[0_0_20px_rgba(37,99,235,0.28)] transition-all hover:bg-blue-500 whitespace-nowrap shrink-0"
          >
            <FolderPlus className="h-4 w-4" />
            <span>Nouveau dossier</span>
          </button>
        </div>
      </div>

      {/* Barre d'outils : recherche, domaine, tri, vue */}
      <div className="flex flex-col gap-3 rounded-2xl border border-[#243149] bg-[#121A2B] p-3.5">
        <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-1 flex-col gap-2.5 sm:flex-row sm:items-center">
            <div className="relative flex-1 sm:max-w-sm">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Rechercher un dossier, une référence ou une pièce..."
                className="w-full rounded-xl border border-[#243149] bg-[#0D1220] py-2 pl-9 pr-3 text-xs text-[#F1F5F9] placeholder:text-[#64748B] focus:border-blue-500/60 focus:outline-none"
              />
            </div>

            <select
              aria-label="Filtrer par domaine juridique"
              value={domainFilter}
              onChange={(e) => setDomainFilter(e.target.value)}
              className="rounded-xl border border-[#243149] bg-[#0D1220] px-3 py-2 text-xs font-medium text-[#E2E8F0] focus:border-blue-500/60 focus:outline-none sm:max-w-[210px]"
            >
              <option value="all">Tous les domaines</option>
              {distinctDomains.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>

            <select
              aria-label="Trier les dossiers"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
              className="rounded-xl border border-[#243149] bg-[#0D1220] px-3 py-2 text-xs font-medium text-[#E2E8F0] focus:border-blue-500/60 focus:outline-none sm:max-w-[180px]"
            >
              <option value="updated_desc">Activité récente</option>
              <option value="created_desc">Création (récent → ancien)</option>
              <option value="created_asc">Création (ancien → récent)</option>
              <option value="title_asc">Nom (A → Z)</option>
              <option value="docs_desc">Nombre de pièces</option>
            </select>
          </div>

          <div className="flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-1 rounded-xl border border-[#243149] bg-[#0D1220] p-1 overflow-x-auto">
              {STATUS_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setStatusFilter(opt.value)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    statusFilter === opt.value
                      ? 'bg-[#1D283E] text-white'
                      : 'text-[#94A3B8] hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1 rounded-xl border border-[#243149] bg-[#0D1220] p-1 shrink-0">
              <button
                type="button"
                onClick={() => setViewMode('cards')}
                className={`rounded-lg p-1.5 transition-colors ${
                  viewMode === 'cards'
                    ? 'bg-blue-600 text-white'
                    : 'text-[#94A3B8] hover:text-white'
                }`}
                title="Vue cartes"
                aria-label="Vue cartes"
              >
                <LayoutGrid className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('list')}
                className={`rounded-lg p-1.5 transition-colors ${
                  viewMode === 'list'
                    ? 'bg-blue-600 text-white'
                    : 'text-[#94A3B8] hover:text-white'
                }`}
                title="Vue liste"
                aria-label="Vue liste"
              >
                <List className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Résultats */}
      {filteredCases.length === 0 ? (
        <div className="rounded-2xl border border-[#243149] bg-[#121A2B] px-6 py-12 text-center">
          <p className="text-sm font-semibold text-[#F8FAFC]">Aucun dossier trouvé</p>
          <p className="mt-1 text-xs text-[#94A3B8]">
            Ajustez vos filtres ou créez un nouveau dossier juridique.
          </p>
          <div className="mt-4 flex justify-center gap-2.5">
            {(search || statusFilter !== 'all' || domainFilter !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setStatusFilter('all');
                  setDomainFilter('all');
                }}
                className="rounded-xl border border-[#243149] bg-[#0D1220] px-4 py-2 text-xs font-medium text-[#CBD5E1] hover:border-[#36496B] hover:text-white"
              >
                Réinitialiser
              </button>
            )}
            <button
              type="button"
              onClick={onNewCase}
              className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-500"
            >
              Nouveau dossier
            </button>
          </div>
        </div>
      ) : viewMode === 'cards' ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredCases.map((c) => {
            const statusInfo = STATUS_META[c.status];
            return (
              <motion.article
                key={c.id}
                whileHover={{ y: -2 }}
                transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                className="flex flex-col justify-between rounded-2xl border border-[#243149] bg-[#121A2B] p-5 transition-colors hover:border-[#36496B] hover:bg-[#151F33]"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#243149] bg-[#0D1220] text-blue-400">
                        <Folder className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="font-mono text-[11px] font-medium text-[#94A3B8] tabular-nums truncate">
                          {c.reference}
                        </p>
                        <p className="text-xs font-medium text-[#CBD5E1] truncate">{c.domain}</p>
                      </div>
                    </div>
                    <span className={`text-xs font-medium shrink-0 ${statusInfo.className}`}>
                      {statusInfo.label}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => onOpenCase(c.id)}
                    className="mt-3.5 block text-left text-[15px] font-semibold leading-snug text-[#F8FAFC] transition-colors hover:text-blue-400"
                  >
                    {c.title}
                  </button>

                  <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-[#94A3B8]">
                    {c.description || 'Aucune description renseignée.'}
                  </p>

                  {/* Aperçu des documents du dossier */}
                  <div className="mt-4 space-y-1.5 border-t border-[#243149] pt-3 text-xs">
                    <div className="flex items-center justify-between text-[#94A3B8]">
                      <span className="inline-flex items-center gap-1.5 font-medium text-[#E2E8F0]">
                        <FileText className="h-3.5 w-3.5 text-blue-400" />
                        Documents ({c.documents.length})
                      </span>
                      <span className="inline-flex items-center gap-1 text-[11px] tabular-nums">
                        <Calendar className="h-3 w-3 text-[#64748B]" />
                        Créé le {formatDateFr(c.createdAt)}
                      </span>
                    </div>

                    {c.documents.length > 0 ? (
                      <ul className="space-y-1 text-[11px] text-[#94A3B8]">
                        {c.documents.slice(0, 2).map((doc) => (
                          <li key={doc.id} className="truncate font-mono">
                            · {doc.name}
                          </li>
                        ))}
                        {c.documents.length > 2 && (
                          <li className="text-[#64748B]">
                            + {c.documents.length - 2} autre(s) document(s)
                          </li>
                        )}
                      </ul>
                    ) : (
                      <p className="text-[11px] text-[#64748B]">Aucune pièce importée</p>
                    )}

                    <div className="flex items-center gap-1.5 pt-1 text-[11px] text-[#94A3B8]">
                      <FileCheck2 className="h-3.5 w-3.5 text-violet-400 shrink-0" />
                      <span className="truncate">{getAnalysisHistoryLabel(c)}</span>
                    </div>
                  </div>
                </div>

                <div className="mt-4 flex items-center justify-between gap-2 border-t border-[#243149] pt-3">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onOpenCase(c.id)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-blue-500 whitespace-nowrap"
                    >
                      <span>Ouvrir</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                    {onOpenCaseAnalysis && (
                      <button
                        type="button"
                        onClick={() => onOpenCaseAnalysis(c.id)}
                        className="inline-flex items-center gap-1 rounded-xl border border-[#243149] bg-[#0D1220] px-2.5 py-1.5 text-xs font-medium text-[#CBD5E1] transition-colors hover:border-[#36496B] hover:text-white whitespace-nowrap"
                        title="Ouvrir l’analyse du dossier"
                      >
                        <FileSearch className="h-3.5 w-3.5" />
                        <span>Analyser</span>
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => onRequestDeleteCase(c)}
                    className="rounded-lg p-1.5 text-[#64748B] transition-colors hover:bg-rose-500/15 hover:text-rose-400"
                    title="Supprimer ce dossier"
                    aria-label={`Supprimer ${c.title}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </motion.article>
            );
          })}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-[#243149] bg-[#121A2B]">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-[#243149] bg-[#0D1220] text-xs font-medium text-[#94A3B8]">
                <th className="px-4 py-3">Dossier & Référence</th>
                <th className="px-4 py-3">Domaine juridique</th>
                <th className="px-4 py-3">Création</th>
                <th className="px-4 py-3 text-right">Documents</th>
                <th className="px-4 py-3">Historique d’analyse</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#243149]/80 text-xs">
              {filteredCases.map((c) => {
                const statusInfo = STATUS_META[c.status];
                return (
                  <tr key={c.id} className="transition-colors hover:bg-[#172136]/60">
                    <td className="px-4 py-3.5 align-top max-w-sm">
                      <button
                        type="button"
                        onClick={() => onOpenCase(c.id)}
                        className="text-left text-sm font-semibold text-[#F8FAFC] hover:text-blue-400"
                      >
                        {c.title}
                      </button>
                      <p className="mt-0.5 font-mono text-[11px] text-[#94A3B8] tabular-nums">
                        {c.reference}
                        {c.isDemo ? ' · Démo' : ''}
                      </p>
                    </td>
                    <td className="px-4 py-3.5 align-top text-[#E2E8F0]">
                      <p className="font-medium">{c.domain}</p>
                      <p className="mt-0.5 text-[11px] text-[#94A3B8]">{c.jurisdiction}</p>
                    </td>
                    <td className="px-4 py-3.5 align-top text-[#94A3B8] tabular-nums whitespace-nowrap">
                      {formatDateFr(c.createdAt)}
                    </td>
                    <td className="px-4 py-3.5 align-top text-right font-mono text-[#E2E8F0] tabular-nums">
                      {c.documents.length}
                    </td>
                    <td className="px-4 py-3.5 align-top">
                      <p className={`font-medium ${statusInfo.className}`}>{statusInfo.label}</p>
                      <p className="mt-0.5 text-[11px] text-[#94A3B8]">
                        {getAnalysisHistoryLabel(c)}
                      </p>
                    </td>
                    <td className="px-4 py-3.5 align-top text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onOpenCase(c.id)}
                          className="inline-flex items-center gap-1 rounded-xl border border-[#243149] bg-[#0D1220] px-3 py-1.5 text-xs font-medium text-[#E2E8F0] hover:border-blue-500/50 hover:text-white whitespace-nowrap"
                        >
                          <span>Ouvrir</span>
                          <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onRequestDeleteCase(c)}
                          className="rounded-lg p-1.5 text-[#64748B] hover:bg-rose-500/15 hover:text-rose-400"
                          title="Supprimer ce dossier"
                          aria-label={`Supprimer ${c.title}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
