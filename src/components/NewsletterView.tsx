import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Loader2,
  Send,
  XCircle,
} from 'lucide-react';
import {
  EMAIL_REGEX,
  groupByIndustry,
  type InnovationItem,
  type SendNewsletterResponse,
} from '../shared/radar.ts';

interface NewsletterViewProps {
  innovations: InnovationItem[];
  editionDate: string;
  subject: string;
  onSubjectChange: (value: string) => void;
  newsletterHtml: string;
  newsletterText: string;
  validSubscribers: string[];
  gmailAddress: string;
  appPassword: string;
  isSending: boolean;
  alreadySent: boolean;
  deliveryReport: SendNewsletterResponse | null;
  onSend: () => void;
  onFetchClick: () => void;
}

export function NewsletterView({
  innovations,
  editionDate,
  subject,
  onSubjectChange,
  newsletterHtml,
  validSubscribers,
  gmailAddress,
  appPassword,
  isSending,
  alreadySent,
  deliveryReport,
  onSend,
  onFetchClick,
}: NewsletterViewProps) {
  if (innovations.length === 0 || !newsletterHtml) {
    return (
      <div className="bg-surface border border-line rounded-lg px-8 py-14 text-center">
        <h3 className="font-serif text-2xl font-semibold text-ink mb-2">
          No newsletter edition compiled yet
        </h3>
        <p className="text-sm text-ink-muted max-w-md mx-auto leading-relaxed mb-6">
          Fetch innovations first so Innovation Radar can assemble the industry-grouped HTML email for your review.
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

  const industryCount = groupByIndustry(innovations).length;
  const senderValid = EMAIL_REGEX.test(gmailAddress.trim());
  const cleanPasswordLen = appPassword.replace(/\s+/g, '').trim().length;
  const canSend =
    validSubscribers.length > 0 &&
    senderValid &&
    cleanPasswordLen >= 8 &&
    !alreadySent &&
    !isSending;

  const missingRequirements: string[] = [];
  if (validSubscribers.length === 0) missingRequirements.push('at least one valid subscriber');
  if (!senderValid) missingRequirements.push('a valid Gmail address');
  if (cleanPasswordLen < 8) missingRequirements.push('your Gmail App Password');

  const handleDownloadHtml = () => {
    const blob = new Blob([newsletterHtml], {type: 'text/html;charset=utf-8'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `innovation-radar-${editionDate.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.html`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Send control panel */}
      <section className="bg-surface border border-line rounded-lg p-6">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pb-5 mb-5 border-b border-line">
          <div>
            <div className="text-xs text-ink-muted mb-1">Recipients</div>
            <div className="font-mono text-2xl font-medium text-ink tabular-nums">
              {validSubscribers.length}
            </div>
          </div>
          <div>
            <div className="text-xs text-ink-muted mb-1">Innovations</div>
            <div className="font-mono text-2xl font-medium text-ink tabular-nums">
              {innovations.length}
            </div>
          </div>
          <div>
            <div className="text-xs text-ink-muted mb-1">Industries</div>
            <div className="font-mono text-2xl font-medium text-ink tabular-nums">
              {industryCount}
            </div>
          </div>
        </div>

        <div className="mb-5">
          <label
            htmlFor="newsletter-subject"
            className="block text-xs font-medium text-ink mb-1.5"
          >
            Email subject line
          </label>
          <input
            id="newsletter-subject"
            type="text"
            value={subject}
            onChange={(e) => onSubjectChange(e.target.value)}
            maxLength={180}
            className="w-full rounded-md border border-line bg-canvas px-3 py-2 text-sm text-ink focus:border-lapis focus:bg-surface transition-colors"
          />
        </div>

        {alreadySent && (
          <div className="mb-4 rounded-md border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-sm text-amber-900 flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              This exact newsletter edition was already sent to this subscriber list during this session. Duplicate sending is blocked automatically to prevent accidental repeat emails.
            </span>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onSend}
            disabled={!canSend}
            className="inline-flex items-center justify-center gap-2 rounded-md bg-lapis px-5 py-2.5 text-sm font-medium text-white hover:bg-lapis-hover disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isSending ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                <span>Sending via Gmail...</span>
              </>
            ) : (
              <>
                <Send className="w-4 h-4" aria-hidden="true" />
                <span>
                  Send Newsletter to {validSubscribers.length} Subscriber
                  {validSubscribers.length === 1 ? '' : 's'}
                </span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleDownloadHtml}
            className="inline-flex items-center justify-center gap-2 rounded-md border border-line bg-surface px-4 py-2.5 text-sm font-medium text-ink hover:bg-subtle transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            <span>Download HTML</span>
          </button>
        </div>

        {!alreadySent && missingRequirements.length > 0 && (
          <p className="mt-3 text-xs text-ink-muted">
            To enable sending, enter {missingRequirements.join(', ')} in the left panel.
            Each subscriber receives an individually addressed email so addresses stay private.
          </p>
        )}
      </section>

      {/* Delivery report */}
      {deliveryReport && (
        <section className="bg-surface border border-line rounded-lg p-6">
          <h3 className="font-serif text-xl font-semibold text-ink mb-3">
            Delivery Report
          </h3>

          {deliveryReport.fatalError && (
            <div className="mb-4 rounded-md border border-red-300 bg-red-50 px-3.5 py-2.5 text-sm text-red-900 flex items-start gap-2.5">
              <XCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{deliveryReport.fatalError}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-6 text-sm mb-4">
            <div className="flex items-center gap-2 text-emerald-800 font-medium tabular-nums">
              <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
              <span>{deliveryReport.succeeded.length} delivered</span>
            </div>
            <div className="flex items-center gap-2 text-red-800 font-medium tabular-nums">
              <XCircle className="w-4 h-4" aria-hidden="true" />
              <span>{deliveryReport.failed.length} failed</span>
            </div>
          </div>

          <div className="border-t border-line divide-y divide-line">
            {deliveryReport.results.map((r) => (
              <div
                key={r.email}
                className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-sm"
              >
                <span className="font-mono text-xs text-ink">{r.email}</span>
                <span
                  className={`text-xs font-medium ${
                    r.status === 'sent' ? 'text-emerald-800' : 'text-red-800'
                  }`}
                >
                  {r.status === 'sent' ? 'Delivered' : r.reason || 'Failed'}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Sandboxed live HTML preview */}
      <section className="bg-surface border border-line rounded-lg overflow-hidden">
        <div className="px-5 py-3 border-b border-line flex items-center justify-between gap-3">
          <h3 className="text-sm font-semibold text-ink">
            HTML Newsletter Preview
          </h3>
          <span className="text-xs text-ink-muted truncate">
            Subject: {subject}
          </span>
        </div>
        <iframe
          title="Innovation Radar HTML Newsletter Preview"
          srcDoc={newsletterHtml}
          sandbox="allow-popups allow-popups-to-escape-sandbox"
          className="w-full h-[760px] bg-canvas border-0 block"
        />
      </section>
    </div>
  );
}
