import {ArrowUpRight, CheckCircle2, MinusCircle} from 'lucide-react';
import {safeExternalUrl, type SourceStatus} from '../shared/radar.ts';

interface SourcesViewProps {
  sourceReport: SourceStatus[];
  configuredSources: Array<{
    name: string;
    kind: string;
    homepage: string;
    defaultIndustry: string;
  }>;
}

export function SourcesView({
  sourceReport,
  configuredSources,
}: SourcesViewProps) {
  const hasRun = sourceReport.length > 0;
  const rows = hasRun
    ? sourceReport
    : configuredSources.map((s) => ({
        name: s.name,
        kind: s.kind,
        status: null as 'connected' | 'unavailable' | null,
        itemsFound: null as number | null,
        details: 'Ready to scan',
        homepage: s.homepage,
        defaultIndustry: s.defaultIndustry,
      }));

  const formatKind = (kind: string) => {
    if (kind === 'hn_api') return 'Public JSON API';
    if (kind === 'github_trending') return 'Public HTML';
    return 'RSS / Atom Feed';
  };

  return (
    <div className="bg-surface border border-line rounded-lg overflow-hidden">
      <div className="px-6 py-4 border-b border-line flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 className="font-serif text-xl font-semibold text-ink">
            Configured Public Sources
          </h2>
          <p className="text-xs text-ink-muted mt-1">
            Free RSS feeds and publicly accessible endpoints. Unreachable sources never halt discovery.
          </p>
        </div>
        <span className="font-mono text-xs text-ink-muted tabular-nums">
          {rows.length} sources
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-sm">
          <thead>
            <tr className="border-b border-line text-xs text-ink-muted bg-canvas/60">
              <th className="py-3 px-6 font-medium">Source</th>
              <th className="py-3 px-4 font-medium">Type</th>
              <th className="py-3 px-4 font-medium">Default Industry</th>
              <th className="py-3 px-4 font-medium">Status</th>
              <th className="py-3 px-6 font-medium text-right">Items</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((row) => (
              <tr
                key={row.name}
                className="hover:bg-canvas/50 transition-colors"
              >
                <td className="py-3 px-6 font-medium text-ink whitespace-nowrap">
                  <a
                    href={safeExternalUrl(row.homepage)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 hover:text-lapis transition-colors"
                  >
                    <span>{row.name}</span>
                    <ArrowUpRight className="w-3.5 h-3.5 text-ink-muted" aria-hidden="true" />
                  </a>
                </td>
                <td className="py-3 px-4 text-xs text-ink-muted whitespace-nowrap">
                  {formatKind(row.kind)}
                </td>
                <td className="py-3 px-4 text-xs text-ink-muted">
                  {row.defaultIndustry}
                </td>
                <td className="py-3 px-4 text-xs whitespace-nowrap">
                  {row.status === 'connected' ? (
                    <span className="inline-flex items-center gap-1.5 text-emerald-800 font-medium">
                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Connected</span>
                    </span>
                  ) : row.status === 'unavailable' ? (
                    <span
                      className="inline-flex items-center gap-1.5 text-amber-800 font-medium"
                      title={row.details}
                    >
                      <MinusCircle className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Unavailable</span>
                    </span>
                  ) : (
                    <span className="text-ink-muted">Not scanned yet</span>
                  )}
                </td>
                <td className="py-3 px-6 text-right font-mono text-xs text-ink tabular-nums">
                  {row.itemsFound === null ? '—' : row.itemsFound}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
