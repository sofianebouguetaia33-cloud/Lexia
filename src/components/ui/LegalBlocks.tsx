import React from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ExternalLink,
  FileText,
  Scale,
  ShieldAlert,
  ThumbsDown,
  ThumbsUp,
} from 'lucide-react';

interface LegalAlertBoxProps {
  variant: 'warning' | 'vigilance' | 'favorable' | 'defavorable' | 'info';
  title: string;
  children: React.ReactNode;
  rightLabel?: React.ReactNode;
  className?: string;
}

const ALERT_STYLES: Record<
  LegalAlertBoxProps['variant'],
  {
    wrapper: string;
    iconColor: string;
    titleColor: string;
    Icon: React.ComponentType<{ className?: string }>;
  }
> = {
  warning: {
    wrapper: 'border-amber-500/30 bg-amber-500/[0.06]',
    iconColor: 'text-amber-400',
    titleColor: 'text-amber-200',
    Icon: AlertTriangle,
  },
  vigilance: {
    wrapper: 'border-violet-500/30 bg-violet-500/[0.06]',
    iconColor: 'text-violet-400',
    titleColor: 'text-violet-200',
    Icon: ShieldAlert,
  },
  favorable: {
    wrapper: 'border-emerald-500/30 bg-emerald-500/[0.06]',
    iconColor: 'text-emerald-400',
    titleColor: 'text-emerald-200',
    Icon: ThumbsUp,
  },
  defavorable: {
    wrapper: 'border-rose-500/30 bg-rose-500/[0.06]',
    iconColor: 'text-rose-400',
    titleColor: 'text-rose-200',
    Icon: ThumbsDown,
  },
  info: {
    wrapper: 'border-blue-500/30 bg-blue-500/[0.06]',
    iconColor: 'text-blue-400',
    titleColor: 'text-blue-200',
    Icon: Scale,
  },
};

export const LegalAlertBox: React.FC<LegalAlertBoxProps> = ({
  variant,
  title,
  children,
  rightLabel,
  className = '',
}) => {
  const cfg = ALERT_STYLES[variant];
  const Icon = cfg.Icon;

  return (
    <div className={`rounded-xl border p-4 text-xs leading-relaxed ${cfg.wrapper} ${className}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${cfg.iconColor}`} />
          <div className="min-w-0">
            <p className={`font-semibold ${cfg.titleColor}`}>{title}</p>
            <div className="mt-1 text-[#CBD5E1]">{children}</div>
          </div>
        </div>
        {rightLabel && <div className="shrink-0">{rightLabel}</div>}
      </div>
    </div>
  );
};

interface LegalReferenceCardProps {
  title: string;
  category: string;
  jurisdiction?: string;
  date?: string;
  note?: string;
  url?: string;
  kind?: 'code_ou_texte' | 'jurisprudence' | 'portail_officiel' | 'piece_dossier';
}

export const LegalReferenceCard: React.FC<LegalReferenceCardProps> = ({
  title,
  category,
  jurisdiction,
  date,
  note,
  url,
  kind = 'portail_officiel',
}) => {
  const kindLabel =
    kind === 'code_ou_texte'
      ? 'Texte & Code'
      : kind === 'jurisprudence'
        ? 'Jurisprudence'
        : kind === 'piece_dossier'
          ? 'Pièce du dossier'
          : 'Source officielle';

  const content = (
    <div className="group flex items-start justify-between gap-3 rounded-xl border border-[#243149] bg-[#0D1220] px-3.5 py-3 transition-colors hover:border-blue-500/45 hover:bg-[#121A2B]">
      <div className="min-w-0 space-y-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[#94A3B8]">
          <span className="font-medium text-blue-400">{kindLabel}</span>
          <span aria-hidden="true">·</span>
          <span>{category}</span>
          {date && (
            <>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{date}</span>
            </>
          )}
        </div>
        <p className="text-xs font-semibold text-[#F1F5F9] group-hover:text-blue-300 transition-colors">
          {title}
        </p>
        {(jurisdiction || note) && (
          <p className="text-[11px] text-[#94A3B8]">
            {jurisdiction}
            {jurisdiction && note ? ' · ' : ''}
            {note}
          </p>
        )}
      </div>
      {url ? (
        <ExternalLink className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#94A3B8] transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-blue-400" />
      ) : (
        <BookOpen className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#94A3B8]" />
      )}
    </div>
  );

  if (url) {
    return (
      <a href={url} target="_blank" rel="noopener noreferrer" className="block">
        {content}
      </a>
    );
  }

  return content;
};

interface DocumentQuoteCardProps {
  docName: string;
  quote: string;
  qualificationLabel?: string;
  verified?: boolean;
  onInspect?: () => void;
}

export const DocumentQuoteCard: React.FC<DocumentQuoteCardProps> = ({
  docName,
  quote,
  qualificationLabel,
  verified,
  onInspect,
}) => {
  return (
    <div className="rounded-xl border border-[#243149] bg-[#0D1220] p-3.5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0">
          <FileText className="h-3.5 w-3.5 shrink-0 text-blue-400" />
          <span className="font-mono font-medium text-[#E2E8F0] truncate">{docName}</span>
          {qualificationLabel && (
            <>
              <span aria-hidden="true" className="text-[#475569]">
                ·
              </span>
              <span className="text-[#94A3B8]">{qualificationLabel}</span>
            </>
          )}
          {verified && (
            <>
              <span aria-hidden="true" className="text-[#475569]">
                ·
              </span>
              <span className="inline-flex items-center gap-1 font-medium text-emerald-400">
                <CheckCircle2 className="h-3 w-3" />
                <span>Vérifié</span>
              </span>
            </>
          )}
        </div>

        {onInspect && (
          <button
            type="button"
            onClick={onInspect}
            className="text-xs font-medium text-blue-400 hover:text-blue-300 hover:underline whitespace-nowrap shrink-0"
          >
            Voir dans la pièce
          </button>
        )}
      </div>

      {quote && (
        <p className="mt-2 rounded-lg border border-[#243149]/80 bg-[#080B14]/70 px-3 py-2 text-[12px] leading-relaxed text-[#CBD5E1]">
          « {quote} »
        </p>
      )}
    </div>
  );
};
