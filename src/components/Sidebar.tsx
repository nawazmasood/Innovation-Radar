import {useState} from 'react';
import {AlertCircle, Eye, EyeOff, Lock, Users} from 'lucide-react';
import {EMAIL_REGEX} from '../shared/radar.ts';

interface SidebarProps {
  subscribersRaw: string;
  onSubscribersChange: (value: string) => void;
  validSubscribers: string[];
  invalidSubscribers: string[];
  duplicateCount: number;
  gmailAddress: string;
  onGmailAddressChange: (value: string) => void;
  appPassword: string;
  onAppPasswordChange: (value: string) => void;
  targetCount: number;
  onTargetCountChange: (value: number) => void;
}

export function Sidebar({
  subscribersRaw,
  onSubscribersChange,
  validSubscribers,
  invalidSubscribers,
  duplicateCount,
  gmailAddress,
  onGmailAddressChange,
  appPassword,
  onAppPasswordChange,
  targetCount,
  onTargetCountChange,
}: SidebarProps) {
  const [showPassword, setShowPassword] = useState(false);
  const senderInvalid =
    gmailAddress.trim().length > 0 && !EMAIL_REGEX.test(gmailAddress.trim());

  return (
    <aside className="w-full lg:w-80 shrink-0 space-y-6">
      <section className="bg-surface border border-line rounded-lg p-5">
        <div className="flex items-center justify-between gap-3 mb-2">
          <h2 className="text-lg font-semibold text-ink tracking-tight flex items-center gap-2">
            <Users className="w-4 h-4 text-lapis" aria-hidden="true" />
            <span>Subscribers</span>
          </h2>
          <span className="font-mono text-xs text-ink-muted tabular-nums whitespace-nowrap">
            {validSubscribers.length} valid
          </span>
        </div>
        <p className="text-[13px] leading-relaxed text-ink-muted mb-3">
          Enter comma- or newline-separated emails. Kept only in session memory with no database.
        </p>

        <label htmlFor="subscribers-input" className="sr-only">
          Subscriber email addresses
        </label>
        <textarea
          id="subscribers-input"
          value={subscribersRaw}
          onChange={(e) => onSubscribersChange(e.target.value)}
          rows={5}
          placeholder={'alice@example.com\nbob@example.com, carol@example.com'}
          className="w-full rounded-md border border-line bg-canvas px-3 py-2.5 text-sm text-ink placeholder:text-ink-muted/60 focus:border-lapis focus:bg-surface transition-colors resize-y"
        />

        <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-muted">
          <span className="tabular-nums">
            {validSubscribers.length} unique recipient
            {validSubscribers.length === 1 ? '' : 's'}
          </span>
          {duplicateCount > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                {duplicateCount} duplicate{duplicateCount === 1 ? '' : 's'} removed
              </span>
            </>
          )}
        </div>

        {invalidSubscribers.length > 0 && (
          <div className="mt-3 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            <div className="flex items-start gap-2">
              <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="min-w-0">
                <span className="font-semibold">Ignored invalid entries: </span>
                <span className="break-words">{invalidSubscribers.join(', ')}</span>
              </div>
            </div>
          </div>
        )}
      </section>

      <section className="bg-surface border border-line rounded-lg p-5">
        <div className="flex items-center gap-2 mb-2">
          <Lock className="w-4 h-4 text-lapis" aria-hidden="true" />
          <h2 className="text-lg font-semibold text-ink tracking-tight">
            Gmail SMTP
          </h2>
        </div>
        <p className="text-[13px] leading-relaxed text-ink-muted mb-4">
          Connects to smtp.gmail.com on port 587 using STARTTLS. Credentials are never saved or logged.
        </p>

        <div className="space-y-3.5">
          <div>
            <label
              htmlFor="gmail-address"
              className="block text-xs font-medium text-ink mb-1.5"
            >
              Gmail address
            </label>
            <input
              id="gmail-address"
              type="email"
              autoComplete="off"
              value={gmailAddress}
              onChange={(e) => onGmailAddressChange(e.target.value)}
              placeholder="you@gmail.com"
              className="w-full rounded-md border border-line bg-canvas px-3 py-2 text-sm text-ink placeholder:text-ink-muted/60 focus:border-lapis focus:bg-surface transition-colors"
            />
            {senderInvalid && (
              <p className="mt-1 text-xs text-red-700">
                Enter a valid Gmail address.
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="gmail-password"
              className="block text-xs font-medium text-ink mb-1.5"
            >
              Gmail App Password
            </label>
            <div className="relative">
              <input
                id="gmail-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                value={appPassword}
                onChange={(e) => onAppPasswordChange(e.target.value)}
                placeholder="16-character App Password"
                className="w-full rounded-md border border-line bg-canvas pl-3 pr-10 py-2 text-sm text-ink placeholder:text-ink-muted/60 focus:border-lapis focus:bg-surface transition-colors"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide App Password' : 'Show App Password'}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-ink-muted hover:text-ink transition-colors"
              >
                {showPassword ? (
                  <EyeOff className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Eye className="w-4 h-4" aria-hidden="true" />
                )}
              </button>
            </div>
            <p className="mt-1.5 text-xs text-ink-muted leading-snug">
              Requires 2-Step Verification and a Google App Password rather than your normal login password.
            </p>
          </div>
        </div>
      </section>

      <section className="bg-surface border border-line rounded-lg p-5">
        <div className="flex items-center justify-between gap-2 mb-2">
          <label
            htmlFor="edition-size"
            className="text-sm font-semibold text-ink"
          >
            Innovations per edition
          </label>
          <span className="font-mono text-sm font-medium text-lapis tabular-nums">
            {targetCount}
          </span>
        </div>
        <input
          id="edition-size"
          type="range"
          min={10}
          max={15}
          step={1}
          value={targetCount}
          onChange={(e) => onTargetCountChange(Number(e.target.value))}
          className="w-full accent-[#1b3b6f] cursor-pointer"
        />
        <div className="flex justify-between text-xs text-ink-muted font-mono tabular-nums mt-1">
          <span>10</span>
          <span>15</span>
        </div>
      </section>
    </aside>
  );
}
