import {useMemo, useState} from 'react';
import {
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Radar,
} from 'lucide-react';
import {
  groupByIndustry,
  safeExternalUrl,
  type InnovationItem,
} from '../shared/radar.ts';

interface InnovationsViewProps {
  innovations: InnovationItem[];
  isLoading: boolean;
  hasFetched: boolean;
  totalRawItems: number;
  totalAfterDedup: number;
  connectedSources: number;
  totalSources: number;
  onFetchClick: () => void;
}

export function InnovationsView({
  innovations,
  isLoading,
  hasFetched,
  totalRawItems,
  totalAfterDedup,
  connectedSources,
  totalSources,
  onFetchClick,
}: InnovationsViewProps) {
  const [activeIndustry, setActiveIndustry] = useState<string>('ALL');
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());

  const groups = useMemo(() => groupByIndustry(innovations), [innovations]);

  const effectiveFilter = useMemo(() => {
    if (activeIndustry === 'ALL') return 'ALL';
    return groups.some((g) => g.industry === activeIndustry)
      ? activeIndustry
      : 'ALL';
  }, [activeIndustry, groups]);

  const visibleGroups =
    effectiveFilter === 'ALL'
      ? groups
      : groups.filter((g) => g.industry === effectiveFilter);

  const toggleItem = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  if (isLoading) {
    return (
      <div className="space-y-4">
        <div className="bg-surface border border-line rounded-lg p-8 text-center">
          <Radar
            className="w-7 h-7 text-lapis mx-auto mb-3 animate-spin"
            aria-hidden="true"
          />
          <h3 className="font-serif text-xl font-semibold text-ink mb-1.5">
            Scanning public research feeds
          </h3>
          <p className="text-sm text-ink-muted max-w-md mx-auto">
            Collecting entries from 15 free sources, removing duplicates, categorizing across 16 industries, and ranking the top technical developments.
          </p>
        </div>
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className="bg-surface border border-line rounded-lg p-6 animate-pulse"
          >
            <div className="h-3 w-40 bg-subtle rounded mb-3" />
            <div className="h-5 w-4/5 bg-subtle rounded mb-3" />
            <div className="h-3.5 w-full bg-subtle rounded mb-2" />
            <div className="h-3.5 w-2/3 bg-subtle rounded" />
          </div>
        ))}
      </div>
    );
  }

  if (!hasFetched || innovations.length === 0) {
    return (
      <div className="bg-surface border border-line rounded-lg px-8 py-14 text-center">
        <h3 className="font-serif text-2xl font-semibold text-ink mb-2">
          {hasFetched
            ? 'No innovations returned from feeds'
            : 'Ready to scan the latest innovations'}
        </h3>
        <p className="text-sm text-ink-muted max-w-lg mx-auto leading-relaxed mb-6">
          {hasFetched
            ? 'None of the configured feeds returned readable items right now. Try again in a moment or inspect the Sources tab to review feed availability.'
            : 'Click Fetch Innovations to pull recent research, engineering releases, and technology breakthroughs from MIT Technology Review, IEEE Spectrum, arXiv, ScienceDaily, Hacker News, GitHub Trending, and nine more free public sources.'}
        </p>
        <button
          type="button"
          onClick={onFetchClick}
          className="inline-flex items-center justify-center rounded-md bg-lapis px-5 py-2.5 text-sm font-medium text-white hover:bg-lapis-hover transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          Fetch Innovations
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Quiet inline edition summary */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line pb-4">
        <div className="text-sm text-ink-muted flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-medium text-ink tabular-nums">
            {innovations.length} selected innovations
          </span>
          <span aria-hidden="true">·</span>
          <span className="tabular-nums">
            {groups.length} industries covered
          </span>
          <span aria-hidden="true">·</span>
          <span className="tabular-nums">
            {connectedSources}/{totalSources} sources reachable
          </span>
          <span aria-hidden="true">·</span>
          <span className="tabular-nums">
            {totalRawItems} scanned, {totalAfterDedup} unique after filtering
          </span>
        </div>
      </div>

      {/* Interactive industry filter bar */}
      <div
        className="flex flex-wrap items-center gap-1.5"
        role="tablist"
        aria-label="Filter innovations by industry"
      >
        <button
          type="button"
          role="tab"
          aria-selected={effectiveFilter === 'ALL'}
          onClick={() => setActiveIndustry('ALL')}
          className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            effectiveFilter === 'ALL'
              ? 'bg-lapis text-white'
              : 'bg-surface border border-line text-ink-muted hover:text-ink'
          }`}
        >
          All Industries ({innovations.length})
        </button>
        {groups.map(({industry, items}) => (
          <button
            key={industry}
            type="button"
            role="tab"
            aria-selected={effectiveFilter === industry}
            onClick={() => setActiveIndustry(industry)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              effectiveFilter === industry
                ? 'bg-lapis text-white'
                : 'bg-surface border border-line text-ink-muted hover:text-ink'
            }`}
          >
            {industry} ({items.length})
          </button>
        ))}
      </div>

      {/* Grouped innovations */}
      <div className="space-y-8">
        {visibleGroups.map(({industry, items}) => (
          <section key={industry} aria-label={industry}>
            <div className="flex items-baseline justify-between border-b border-line-strong pb-2 mb-4">
              <h2 className="font-serif text-xl font-semibold text-lapis">
                {industry}
              </h2>
              <span className="font-mono text-xs text-ink-muted tabular-nums">
                {items.length} {items.length === 1 ? 'entry' : 'entries'}
              </span>
            </div>

            <div className="space-y-4">
              {items.map((item) => {
                const isExpanded = expandedIds.has(item.id);
                const href = safeExternalUrl(item.url);

                return (
                  <article
                    key={item.id}
                    className="bg-surface border border-line rounded-lg p-5 sm:p-6 transition-colors"
                  >
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-muted mb-2">
                      <span className="font-medium text-ink">
                        {item.sourceName}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {item.publishedLabel}
                      </span>
                      {item.extraSignals.points ? (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">
                            {item.extraSignals.points} HN points
                          </span>
                        </>
                      ) : null}
                      {item.extraSignals.stars ? (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">
                            {item.extraSignals.stars} stars today
                          </span>
                        </>
                      ) : null}
                    </div>

                    <h3 className="font-serif text-lg sm:text-xl font-semibold text-ink leading-snug mb-2">
                      <a
                        href={href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="hover:text-lapis transition-colors"
                      >
                        {item.title}
                      </a>
                    </h3>

                    <p className="text-sm text-ink-muted leading-relaxed mb-4 max-w-prose">
                      {item.whatIsIt}
                    </p>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-line">
                      <button
                        type="button"
                        onClick={() => toggleItem(item.id)}
                        aria-expanded={isExpanded}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-lapis hover:text-lapis-hover transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <span>
                          {isExpanded
                            ? 'Hide full briefing'
                            : 'View full 10-field briefing'}
                        </span>
                        {isExpanded ? (
                          <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                      </button>

                      <a
                        href={href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-medium text-ink-muted hover:text-ink transition-colors whitespace-nowrap shrink-0"
                      >
                        <span>Original source</span>
                        <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </a>
                    </div>

                    {isExpanded && (
                      <dl className="mt-4 pt-4 border-t border-line grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-4 text-sm">
                        <div>
                          <dt className="text-xs font-semibold text-ink mb-1">
                            Problem addressed
                          </dt>
                          <dd className="text-ink-muted leading-relaxed">
                            {item.problemSolved}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-xs font-semibold text-ink mb-1">
                            How it works
                          </dt>
                          <dd className="text-ink-muted leading-relaxed">
                            {item.howItWorks}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-xs font-semibold text-ink mb-1">
                            What makes it unique
                          </dt>
                          <dd className="text-ink-muted leading-relaxed">
                            {item.whatMakesUnique}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-xs font-semibold text-ink mb-1">
                            Real-world applications
                          </dt>
                          <dd className="text-ink-muted leading-relaxed">
                            {item.realWorldApplications}
                          </dd>
                        </div>
                        <div className="md:col-span-2">
                          <dt className="text-xs font-semibold text-ink mb-1">
                            Potential impact
                          </dt>
                          <dd className="text-ink-muted leading-relaxed">
                            {item.potentialImpact}
                          </dd>
                        </div>
                        <div className="md:col-span-2 text-xs text-ink-muted pt-2 border-t border-line">
                          <span className="font-medium text-ink">Evidence: </span>
                          {item.evidenceNote}
                        </div>
                      </dl>
                    )}
                  </article>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
