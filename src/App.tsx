import {useEffect, useMemo, useState} from 'react';
import {AlertCircle, Loader2} from 'lucide-react';
import {InnovationsView} from './components/InnovationsView.tsx';
import {NewsletterView} from './components/NewsletterView.tsx';
import {PythonFilesView} from './components/PythonFilesView.tsx';
import {Sidebar} from './components/Sidebar.tsx';
import {SourcesView} from './components/SourcesView.tsx';
import {
  generateNewsletterHtml,
  generateNewsletterText,
  parseSubscribers,
  type DiscoverResponse,
  type InnovationItem,
  type SendNewsletterResponse,
  type SourceStatus,
} from './shared/radar.ts';

type ActiveTab = 'discover' | 'newsletter' | 'sources' | 'python';

interface ConfiguredSourceMeta {
  name: string;
  kind: string;
  homepage: string;
  defaultIndustry: string;
}

function buildSendSignature(
  subject: string,
  recipients: string[],
  htmlBody: string,
): string {
  const sorted = [...recipients].sort().join(',');
  return `${subject}|${sorted}|${htmlBody.slice(0, 1200)}|${htmlBody.length}`;
}

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('discover');

  // Session-only subscriber and Gmail SMTP state (no database, no localStorage)
  const [subscribersRaw, setSubscribersRaw] = useState('');
  const [gmailAddress, setGmailAddress] = useState('');
  const [appPassword, setAppPassword] = useState('');
  const [targetCount, setTargetCount] = useState(12);

  // Discovery state
  const [configuredSources, setConfiguredSources] = useState<ConfiguredSourceMeta[]>([]);
  const [isDiscovering, setIsDiscovering] = useState(false);
  const [hasFetched, setHasFetched] = useState(false);
  const [discoveryError, setDiscoveryError] = useState<string | null>(null);
  const [editionDate, setEditionDate] = useState('');
  const [subject, setSubject] = useState('');
  const [innovations, setInnovations] = useState<InnovationItem[]>([]);
  const [sourceReport, setSourceReport] = useState<SourceStatus[]>([]);
  const [totalRawItems, setTotalRawItems] = useState(0);
  const [totalAfterDedup, setTotalAfterDedup] = useState(0);

  // Delivery & duplicate-send guard state
  const [isSending, setIsSending] = useState(false);
  const [sentSignatures, setSentSignatures] = useState<Set<string>>(() => new Set());
  const [deliveryReport, setDeliveryReport] =
    useState<SendNewsletterResponse | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/sources')
      .then((res) => res.json())
      .then((data: {sources?: ConfiguredSourceMeta[]}) => {
        if (active && Array.isArray(data.sources)) {
          setConfiguredSources(data.sources);
        }
      })
      .catch(() => {
        // Non-fatal metadata load
      });
    return () => {
      active = false;
    };
  }, []);

  const {valid: validSubscribers, invalid: invalidSubscribers, duplicateCount} =
    useMemo(() => parseSubscribers(subscribersRaw), [subscribersRaw]);

  const newsletterHtml = useMemo(() => {
    if (innovations.length === 0) return '';
    return generateNewsletterHtml(
      innovations,
      editionDate || new Date().toLocaleDateString('en-US'),
      gmailAddress.trim(),
    );
  }, [innovations, editionDate, gmailAddress]);

  const newsletterText = useMemo(() => {
    if (innovations.length === 0) return '';
    return generateNewsletterText(
      innovations,
      editionDate || new Date().toLocaleDateString('en-US'),
      gmailAddress.trim(),
    );
  }, [innovations, editionDate, gmailAddress]);

  const currentSendSignature = useMemo(
    () => buildSendSignature(subject, validSubscribers, newsletterHtml),
    [subject, validSubscribers, newsletterHtml],
  );
  const alreadySent =
    currentSendSignature.length > 0 && sentSignatures.has(currentSendSignature);

  const connectedSources = sourceReport.filter(
    (s) => s.status === 'connected',
  ).length;

  const handleFetchInnovations = async () => {
    setIsDiscovering(true);
    setDiscoveryError(null);
    setDeliveryReport(null);
    setActiveTab('discover');

    try {
      const res = await fetch('/api/discover', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          targetCount,
          senderEmail: gmailAddress.trim(),
        }),
      });
      const data = (await res.json()) as DiscoverResponse & {error?: string};
      if (!res.ok) {
        throw new Error(data.error || 'Failed to fetch innovations.');
      }

      setInnovations(data.innovations || []);
      setSourceReport(data.sourceReport || []);
      setEditionDate(data.editionDate || '');
      setSubject(data.newsletterSubject || `Innovation Radar — ${data.editionDate}`);
      setTotalRawItems(data.totalRawItems || 0);
      setTotalAfterDedup(data.totalAfterDedup || 0);
      setHasFetched(true);
    } catch (err) {
      setDiscoveryError(
        err instanceof Error
          ? err.message
          : 'Unable to fetch innovations right now. Please try again.',
      );
      setHasFetched(true);
    } finally {
      setIsDiscovering(false);
    }
  };

  const handleSendNewsletter = async () => {
    if (alreadySent || isSending) return;
    setIsSending(true);
    setDeliveryReport(null);

    try {
      const res = await fetch('/api/send-newsletter', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          senderEmail: gmailAddress.trim(),
          appPassword,
          recipients: validSubscribers,
          subject,
          html: newsletterHtml,
          text: newsletterText,
        }),
      });
      const data = (await res.json()) as SendNewsletterResponse & {
        error?: string;
      };
      if (!res.ok) {
        setDeliveryReport({
          succeeded: [],
          failed: validSubscribers.map((email) => ({
            email,
            reason: data.error || 'Validation failed',
          })),
          results: validSubscribers.map((email) => ({
            email,
            status: 'failed',
            reason: data.error || 'Validation failed',
          })),
          fatalError: data.error || 'Unable to dispatch newsletter.',
        });
        return;
      }

      setDeliveryReport(data);
      if (data.succeeded.length > 0 && !data.fatalError) {
        setSentSignatures((prev) => {
          const next = new Set(prev);
          next.add(currentSendSignature);
          return next;
        });
      }
    } catch {
      setDeliveryReport({
        succeeded: [],
        failed: validSubscribers.map((email) => ({
          email,
          reason: 'Network error',
        })),
        results: validSubscribers.map((email) => ({
          email,
          status: 'failed',
          reason: 'Network error',
        })),
        fatalError: 'A network error interrupted sending. Please try again.',
      });
    } finally {
      setIsSending(false);
    }
  };

  const navItems: Array<{id: ActiveTab; label: string}> = [
    {id: 'discover', label: 'Discover'},
    {id: 'newsletter', label: 'Newsletter'},
    {id: 'sources', label: 'Sources'},
    {id: 'python', label: 'Python Files'},
  ];

  return (
    <div className="min-h-screen flex flex-col bg-canvas text-ink">
      {/* Three-zone Top Bar Contract */}
      <header className="sticky top-0 z-20 bg-surface border-b border-line">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('discover');
            }}
            className="font-serif text-xl font-bold tracking-tight text-ink whitespace-nowrap shrink-0"
          >
            Innovation Radar
          </a>

          <nav
            aria-label="Primary sections"
            className="hidden md:flex items-center gap-6"
          >
            {navItems.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`py-1 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
                    isActive
                      ? 'text-lapis border-lapis'
                      : 'text-ink-muted border-transparent hover:text-ink'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <button
            type="button"
            onClick={handleFetchInnovations}
            disabled={isDiscovering}
            className="inline-flex items-center gap-2 rounded-md bg-lapis px-4 py-2 text-xs sm:text-sm font-medium text-white hover:bg-lapis-hover disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isDiscovering ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                <span>Scanning...</span>
              </>
            ) : (
              <span>Fetch Innovations</span>
            )}
          </button>
        </div>
      </header>

      {/* Mobile section navigation */}
      <div className="md:hidden border-b border-line bg-surface overflow-x-auto">
        <div className="flex items-center gap-1 px-4 py-2">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === item.id
                  ? 'bg-lapis text-white'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Main content */}
      <main id="top" className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 py-8">
        <div className="mb-8 border-b border-line pb-6">
          <p className="text-xs text-ink-muted mb-2">
            16 industries · 15 free public sources · Individual Gmail SMTP delivery
          </p>
          <h1 className="font-serif text-3xl sm:text-4xl font-semibold tracking-tight text-ink mb-2">
            Automated Innovation Dispatch
          </h1>
          <p className="text-sm sm:text-base text-ink-muted max-w-2xl leading-relaxed">
            Add your subscribers and Gmail App Password, scan public engineering and science feeds, inspect the compiled HTML newsletter, and send private editions in one workflow.
          </p>
        </div>

        {discoveryError && (
          <div className="mb-6 rounded-md border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900 flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{discoveryError}</span>
          </div>
        )}

        <div className="flex flex-col lg:flex-row items-start gap-8">
          <Sidebar
            subscribersRaw={subscribersRaw}
            onSubscribersChange={setSubscribersRaw}
            validSubscribers={validSubscribers}
            invalidSubscribers={invalidSubscribers}
            duplicateCount={duplicateCount}
            gmailAddress={gmailAddress}
            onGmailAddressChange={setGmailAddress}
            appPassword={appPassword}
            onAppPasswordChange={setAppPassword}
            targetCount={targetCount}
            onTargetCountChange={setTargetCount}
          />

          <div className="flex-1 min-w-0 w-full">
            {activeTab === 'discover' && (
              <InnovationsView
                innovations={innovations}
                isLoading={isDiscovering}
                hasFetched={hasFetched}
                totalRawItems={totalRawItems}
                totalAfterDedup={totalAfterDedup}
                connectedSources={connectedSources}
                totalSources={sourceReport.length || configuredSources.length || 15}
                onFetchClick={handleFetchInnovations}
              />
            )}

            {activeTab === 'newsletter' && (
              <NewsletterView
                innovations={innovations}
                editionDate={editionDate}
                subject={subject}
                onSubjectChange={setSubject}
                newsletterHtml={newsletterHtml}
                newsletterText={newsletterText}
                validSubscribers={validSubscribers}
                gmailAddress={gmailAddress}
                appPassword={appPassword}
                isSending={isSending}
                alreadySent={alreadySent}
                deliveryReport={deliveryReport}
                onSend={handleSendNewsletter}
                onFetchClick={handleFetchInnovations}
              />
            )}

            {activeTab === 'sources' && (
              <SourcesView
                sourceReport={sourceReport}
                configuredSources={configuredSources}
              />
            )}

            {activeTab === 'python' && <PythonFilesView />}
          </div>
        </div>
      </main>

      <footer className="border-t border-line bg-surface mt-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-5 flex flex-wrap items-center justify-between gap-3 text-xs text-ink-muted">
          <span>Innovation Radar — Free public feeds &amp; Gmail SMTP</span>
          <button
            type="button"
            onClick={() => setActiveTab('python')}
            className="text-lapis hover:underline font-medium cursor-pointer"
          >
            View Python Streamlit files (app.py, requirements.txt, README.md)
          </button>
        </div>
      </footer>
    </div>
  );
}
