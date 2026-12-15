import React from 'react';
import type { PerformanceMetrics } from '../../types/lexia';

function formatMs(ms: number): string {
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(1).replace('.', ',')} s`;
}

export const PerformanceLine: React.FC<{
  metrics?: PerformanceMetrics;
  className?: string;
}> = ({ metrics, className = '' }) => {
  if (!metrics) return null;

  const parts: string[] = [
    metrics.modelUsed,
    metrics.cacheHit ? `cache serveur · ${formatMs(metrics.totalMs)}` : formatMs(metrics.totalMs),
  ];

  if (typeof metrics.ttftMs === 'number' && metrics.ttftMs > 0 && !metrics.cacheHit) {
    parts.push(`1er fragment ${formatMs(metrics.ttftMs)}`);
  }

  if (metrics.ragStats && metrics.ragStats.totalChunks > 0) {
    if (metrics.ragStats.reductionPct > 0) {
      parts.push(
        `RAG ${metrics.ragStats.selectedChunks}/${metrics.ragStats.totalChunks} passages (-${metrics.ragStats.reductionPct} % contexte)`
      );
    } else {
      parts.push(`${metrics.ragStats.totalDocs} pièce(s) complète(s)`);
    }
  }

  return (
    <p
      className={`font-mono text-[11px] text-[#64748B] tabular-nums ${className}`}
      title={metrics.routingReason}
    >
      {parts.join(' · ')}
    </p>
  );
};

export const LiveProcessingStatus: React.FC<{
  label: string | null;
  elapsedMs?: number;
}> = ({ label, elapsedMs }) => {
  if (!label) return null;

  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-blue-500/30 bg-[#0D1220] px-4 py-2.5 text-xs">
      <div className="flex items-center gap-2.5 min-w-0">
        <span className="flex items-center gap-1 shrink-0" aria-hidden="true">
          <span className="lexia-dot-1 h-1.5 w-1.5 rounded-full bg-blue-400" />
          <span className="lexia-dot-2 h-1.5 w-1.5 rounded-full bg-blue-400" />
          <span className="lexia-dot-3 h-1.5 w-1.5 rounded-full bg-violet-400" />
        </span>
        <span className="truncate font-medium text-blue-300">{label}</span>
      </div>
      {typeof elapsedMs === 'number' && elapsedMs > 0 && (
        <span className="font-mono text-[11px] text-[#94A3B8] tabular-nums shrink-0">
          {formatMs(elapsedMs)}
        </span>
      )}
    </div>
  );
};
