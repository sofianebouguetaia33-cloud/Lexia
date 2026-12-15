import React, { useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileSpreadsheet,
  Loader2,
  Printer,
  ShieldCheck,
} from 'lucide-react';
import type { AnalysisReport, LegalCase } from '../../types/lexia';
import { MarkdownText } from '../MarkdownText';
import { DocumentQuoteCard, LegalAlertBox } from '../ui/LegalBlocks';
import { LiveProcessingStatus, PerformanceLine } from '../ui/PerformanceLine';
import { useToast } from '../ui/ToastProvider';
import type { SourceInspectionTarget } from './SourcePassageDrawer';

interface ReportTabProps {
  legalCase: LegalCase;
  isGenerating: boolean;
  progressStatus?: { label: string; elapsedMs?: number } | null;
  error: string | null;
  onGenerateReport: () => void;
  onInspectSource: (target: SourceInspectionTarget) => void;
}

const SECTION_LABELS: Array<{ key: keyof AnalysisReport['sections']; label: string }> = [
  { key: 'I_identification', label: 'I. Identification du dossier et des parties' },
  { key: 'II_faits_etablis', label: 'II. Faits matériellement établis' },
  { key: 'III_declarations_parties', label: 'III. Déclarations et allégations des parties' },
  { key: 'IV_chronologie', label: 'IV. Chronologie factuelle et procédurale' },
  { key: 'V_contradictions_incoherences', label: 'V. Contradictions et incohérences relevées' },
  { key: 'VI_qualification_juridique', label: 'VI. Qualification juridique envisagée' },
  { key: 'VII_questions_droit_applicables', label: 'VII. Questions de droit & textes à vérifier' },
  { key: 'VIII_points_forts_risques', label: 'VIII. Points forts, faiblesses et risques probatoires' },
  { key: 'IX_pieces_manquantes_verifications', label: 'IX. Pièces manquantes & vérifications officielles' },
  { key: 'X_axes_strategie_action', label: 'X. Axes stratégiques et diligences proposées' },
  { key: 'XI_limites_analyse', label: 'XI. Limites de l’analyse' },
];

function buildReportMarkdown(report: AnalysisReport): string {
  const parts = [
    `# ${report.title}`,
    `Généré le ${new Date(report.generatedAt).toLocaleString('fr-FR')}`,
    '',
  ];
  for (const sec of SECTION_LABELS) {
    parts.push(`## ${sec.label}`, '', report.sections[sec.key] || '', '');
  }
  return parts.join('\n');
}

export const ReportTab: React.FC<ReportTabProps> = ({
  legalCase,
  isGenerating,
  progressStatus,
  error,
  onGenerateReport,
  onInspectSource,
}) => {
  const { notify } = useToast();
  const [copied, setCopied] = useState(false);
  const report = legalCase.report;

  const handleCopy = async () => {
    if (!report) return;
    await navigator.clipboard.writeText(buildReportMarkdown(report));
    setCopied(true);
    notify('Rapport complet copié dans le presse-papiers.', 'success');
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownload = (format: 'md' | 'txt') => {
    if (!report) return;
    const text = buildReportMarkdown(report);
    const blob = new Blob([text], {
      type: format === 'md' ? 'text/markdown;charset=utf-8' : 'text/plain;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${legalCase.reference}_Rapport_LEXIA.${format}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-col gap-3 rounded-2xl border border-[#243149] bg-[#121A2B] p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-sm font-semibold text-[#F8FAFC]">
            Rapport d’analyse juridique structuré (Sections I à XI)
          </h2>
          <p className="mt-0.5 text-xs text-[#94A3B8]">
            Génération en deux passes incluant un audit critique systématique des conclusions et
            un index de traçabilité.
          </p>
        </div>

        <button
          type="button"
          disabled={isGenerating || (legalCase.documents.length === 0 && !legalCase.description.trim())}
          onClick={onGenerateReport}
          className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-xs font-medium text-white shadow-[0_0_20px_rgba(37,99,235,0.28)] hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0"
        >
          {isGenerating ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <FileSpreadsheet className="h-4 w-4" />
          )}
          <span>{report ? 'Régénérer le rapport' : 'Générer le rapport I–XI'}</span>
        </button>
      </div>

      {isGenerating && progressStatus?.label && (
        <LiveProcessingStatus label={progressStatus.label} elapsedMs={progressStatus.elapsedMs} />
      )}

      {error && (
        <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
          {error}
        </div>
      )}

      {!report ? (
        <div className="rounded-2xl border border-[#243149] bg-[#121A2B] px-6 py-12 text-center">
          <ShieldCheck className="mx-auto h-7 w-7 text-blue-400" />
          <p className="mt-3 text-sm font-semibold text-[#F8FAFC]">
            Aucun rapport complet généré
          </p>
          <p className="mt-1 text-xs text-[#94A3B8]">
            Lancez la génération pour obtenir un rapport en 11 sections vérifié par seconde lecture
            critique.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Barre d'export */}
          <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#243149] bg-[#121A2B] px-5 py-3.5">
            <div>
              <span className="font-mono text-xs text-[#94A3B8] tabular-nums">
                Généré le {new Date(report.generatedAt).toLocaleString('fr-FR')}
              </span>
              <PerformanceLine metrics={report.metrics} className="mt-1" />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCopy()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#243149] bg-[#0D1220] px-3 py-1.5 text-xs font-medium text-[#E2E8F0] hover:border-blue-500/50 hover:text-white"
              >
                {copied ? (
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                <span>{copied ? 'Copié' : 'Copier'}</span>
              </button>
              <button
                type="button"
                onClick={() => handleDownload('md')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#243149] bg-[#0D1220] px-3 py-1.5 text-xs font-medium text-[#E2E8F0] hover:border-blue-500/50 hover:text-white"
              >
                <Download className="h-3.5 w-3.5" />
                <span>.md</span>
              </button>
              <button
                type="button"
                onClick={() => handleDownload('txt')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#243149] bg-[#0D1220] px-3 py-1.5 text-xs font-medium text-[#E2E8F0] hover:border-blue-500/50 hover:text-white"
              >
                <Download className="h-3.5 w-3.5" />
                <span>.txt</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#243149] bg-[#0D1220] px-3 py-1.5 text-xs font-medium text-[#E2E8F0] hover:border-blue-500/50 hover:text-white"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>Imprimer / PDF</span>
              </button>
            </div>
          </div>

          {/* Audit critique seconde lecture */}
          <LegalAlertBox
            variant="info"
            title="Contrôle critique interne effectué (seconde lecture)"
            className="no-print"
          >
            <p>{report.criticalReview.overallReliabilityNote}</p>
            <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-3">
              <div className="flex items-center gap-1.5 text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                <span>Absence de preuve ≠ preuve d’absence</span>
              </div>
              <div className="flex items-center gap-1.5 text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                <span>Pièces incomplètes neutralisées</span>
              </div>
              <div className="flex items-center gap-1.5 text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                <span>Niveaux épistémiques séparés</span>
              </div>
            </div>
            {report.criticalReview.speculativeClaimsFlagged.length > 0 && (
              <div className="mt-2.5 text-amber-200">
                <span className="font-semibold">Points signalés à confirmer : </span>
                {report.criticalReview.speculativeClaimsFlagged.join(' · ')}
              </div>
            )}
          </LegalAlertBox>

          {/* Corps imprimable du rapport */}
          <article className="print-only-report rounded-2xl border border-[#243149] bg-[#121A2B] p-6 sm:p-8 space-y-6">
            <header className="border-b border-[#243149] pb-4">
              <p className="font-mono text-xs text-blue-400">
                {legalCase.reference} · {legalCase.domain}
              </p>
              <h1 className="mt-1 font-display text-xl font-semibold text-[#F8FAFC]">
                {report.title}
              </h1>
            </header>

            <div className="space-y-6">
              {SECTION_LABELS.map((sec) => (
                <section key={sec.key} className="border-b border-[#243149]/60 pb-5 last:border-b-0">
                  <h2 className="font-display text-base font-semibold text-blue-300">
                    {sec.label}
                  </h2>
                  <div className="mt-2">
                    <MarkdownText content={report.sections[sec.key]} />
                  </div>
                </section>
              ))}
            </div>
          </article>

          {/* Index de traçabilité interactif */}
          {report.traceabilityIndex.length > 0 && (
            <section className="no-print rounded-2xl border border-[#243149] bg-[#121A2B] p-6 space-y-4">
              <div className="flex items-center justify-between border-b border-[#243149] pb-3">
                <h3 className="text-sm font-semibold text-[#F8FAFC]">
                  Index de traçabilité vers les pièces sources
                </h3>
                <span className="font-mono text-xs text-[#94A3B8] tabular-nums">
                  {report.traceabilityIndex.length} référence(s)
                </span>
              </div>

              <div className="space-y-3">
                {report.traceabilityIndex.map((entry) => (
                  <div key={entry.id} className="space-y-2">
                    <p className="text-xs font-medium text-[#F1F5F9]">{entry.claim}</p>
                    <DocumentQuoteCard
                      docName={entry.sourceDoc}
                      quote={entry.sourceQuote}
                      qualificationLabel={entry.category.replace('_', ' ')}
                      verified={entry.verifiedInText}
                      onInspect={() =>
                        onInspectSource({
                          sourceDoc: entry.sourceDoc,
                          sourceQuote: entry.sourceQuote,
                          pageHint: entry.pageHint,
                          claimTitle: entry.claim,
                        })
                      }
                    />
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
};
