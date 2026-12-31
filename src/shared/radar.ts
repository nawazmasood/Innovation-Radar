export interface InnovationItem {
  id: string;
  title: string;
  industry: string;
  whatIsIt: string;
  problemSolved: string;
  howItWorks: string;
  whatMakesUnique: string;
  realWorldApplications: string;
  potentialImpact: string;
  sourceName: string;
  url: string;
  publishedAt: string | null;
  publishedLabel: string;
  evidenceNote: string;
  rawDescription: string;
  rankScore: number;
  extraSignals: {
    points?: number;
    comments?: number;
    stars?: number;
    language?: string;
  };
}

export interface SourceStatus {
  name: string;
  kind: 'rss' | 'hn_api' | 'github_trending';
  status: 'connected' | 'unavailable';
  itemsFound: number;
  details: string;
  homepage: string;
  defaultIndustry: string;
}

export interface DiscoverResponse {
  editionDate: string;
  innovations: InnovationItem[];
  sourceReport: SourceStatus[];
  newsletterHtml: string;
  newsletterText: string;
  newsletterSubject: string;
  totalRawItems: number;
  totalAfterDedup: number;
}

export interface DeliveryResult {
  email: string;
  status: 'sent' | 'failed';
  reason?: string;
}

export interface SendNewsletterResponse {
  succeeded: string[];
  failed: Array<{email: string; reason: string}>;
  results: DeliveryResult[];
  fatalError?: string;
}

export interface PythonFileEntry {
  filename: 'app.py' | 'requirements.txt' | 'README.md';
  description: string;
  content: string;
  sizeBytes: number;
}

export const INDUSTRIES: string[] = [
  'Artificial Intelligence and Software',
  'Electrical and Electronics Engineering',
  'Mechanical Engineering',
  'Civil Engineering and Construction',
  'Agriculture and AgriTech',
  'Robotics and Automation',
  'Renewable Energy',
  'Automotive and Electric Vehicles',
  'Aerospace',
  'Biotechnology',
  'Healthcare Technology',
  'Manufacturing',
  'Environmental Technology',
  'Material Science',
  'Telecommunications',
  'General Science and Emerging Technologies',
];

export const EMAIL_REGEX =
  /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;

export function parseSubscribers(rawText: string): {
  valid: string[];
  invalid: string[];
  duplicateCount: number;
} {
  const tokens = (rawText || '')
    .split(/[\s,;]+/)
    .map((t) => t.trim())
    .filter(Boolean);

  const valid: string[] = [];
  const invalid: string[] = [];
  const seen = new Set<string>();
  let duplicateCount = 0;

  for (const token of tokens) {
    const cleaned = token.replace(/^[<>"']+|[<>"']+$/g, '').toLowerCase();
    if (EMAIL_REGEX.test(cleaned)) {
      if (seen.has(cleaned)) {
        duplicateCount += 1;
      } else {
        seen.add(cleaned);
        valid.push(cleaned);
      }
    } else {
      invalid.push(token);
    }
  }

  return {valid, invalid, duplicateCount};
}

export function groupByIndustry(
  items: InnovationItem[],
): Array<{industry: string; items: InnovationItem[]}> {
  const map = new Map<string, InnovationItem[]>();
  for (const item of items) {
    const list = map.get(item.industry) || [];
    list.push(item);
    map.set(item.industry, list);
  }
  return Array.from(map.entries()).map(([industry, groupItems]) => ({
    industry,
    items: groupItems,
  }));
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function safeExternalUrl(url: string): string {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return '#';
  } catch {
    return '#';
  }
}

export function generateNewsletterHtml(
  items: InnovationItem[],
  editionDate: string,
  senderEmail = '',
): string {
  const groups = groupByIndustry(items);
  const unsubscribeContact = senderEmail
    ? escapeHtml(senderEmail)
    : 'the sender';

  const sectionsHtml = groups
    .map(({industry, items: groupItems}) => {
      const cardsHtml = groupItems
        .map((item) => {
          const href = escapeHtml(safeExternalUrl(item.url));
          return `
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-bottom:20px;border:1px solid #e4e2dc;border-radius:6px;background-color:#ffffff;">
              <tr>
                <td style="padding:20px 22px;">
                  <p style="margin:0 0 6px 0;font-family:Arial,Helvetica,sans-serif;font-size:12px;color:#57534e;">
                    ${escapeHtml(item.sourceName)} &middot; ${escapeHtml(item.publishedLabel)}
                  </p>
                  <h3 style="margin:0 0 12px 0;font-family:Georgia,'Times New Roman',serif;font-size:19px;line-height:1.3;color:#141413;">
                    <a href="${href}" target="_blank" rel="noopener noreferrer" style="color:#141413;text-decoration:none;">
                      ${escapeHtml(item.title)}
                    </a>
                  </h3>
                  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.55;color:#292524;">
                    <tr><td style="padding:4px 0;"><strong style="color:#141413;">What is it:</strong> ${escapeHtml(item.whatIsIt)}</td></tr>
                    <tr><td style="padding:4px 0;"><strong style="color:#141413;">Problem addressed:</strong> ${escapeHtml(item.problemSolved)}</td></tr>
                    <tr><td style="padding:4px 0;"><strong style="color:#141413;">How it works:</strong> ${escapeHtml(item.howItWorks)}</td></tr>
                    <tr><td style="padding:4px 0;"><strong style="color:#141413;">What makes it unique:</strong> ${escapeHtml(item.whatMakesUnique)}</td></tr>
                    <tr><td style="padding:4px 0;"><strong style="color:#141413;">Real-world applications:</strong> ${escapeHtml(item.realWorldApplications)}</td></tr>
                    <tr><td style="padding:4px 0;"><strong style="color:#141413;">Potential impact:</strong> ${escapeHtml(item.potentialImpact)}</td></tr>
                  </table>
                  <p style="margin:14px 0 0 0;font-family:Arial,Helvetica,sans-serif;font-size:13px;">
                    <a href="${href}" target="_blank" rel="noopener noreferrer" style="color:#1b3b6f;font-weight:bold;text-decoration:underline;">
                      Read original source &rarr;
                    </a>
                  </p>
                </td>
              </tr>
            </table>`;
        })
        .join('');

      return `
        <div style="margin-top:28px;">
          <h2 style="margin:0 0 14px 0;padding-bottom:8px;border-bottom:1px solid #d6d3cb;font-family:Georgia,'Times New Roman',serif;font-size:21px;color:#1b3b6f;">
            ${escapeHtml(industry)}
          </h2>
          ${cardsHtml}
        </div>`;
    })
    .join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Innovation Radar — ${escapeHtml(editionDate)}</title>
</head>
<body style="margin:0;padding:0;background-color:#f7f6f2;color:#141413;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f7f6f2;padding:28px 14px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:680px;background-color:#ffffff;border:1px solid #e4e2dc;border-radius:8px;overflow:hidden;">
          <tr>
            <td style="padding:32px 32px 24px 32px;background-color:#1b3b6f;color:#ffffff;">
              <p style="margin:0 0 8px 0;font-family:Arial,Helvetica,sans-serif;font-size:12px;letter-spacing:0.08em;text-transform:uppercase;color:#dbe5f5;">
                ${escapeHtml(editionDate)} &middot; ${items.length} Selected Innovations &middot; ${groups.length} Industries
              </p>
              <h1 style="margin:0;font-family:Georgia,'Times New Roman',serif;font-size:32px;line-height:1.15;color:#ffffff;">
                Innovation Radar
              </h1>
              <p style="margin:10px 0 0 0;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#e6edf8;">
                A curated briefing of recent engineering, scientific, and technology developments drawn directly from public research feeds and technical publications.
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding:8px 32px 28px 32px;background-color:#f7f6f2;">
              ${sectionsHtml}
            </td>
          </tr>
          <tr>
            <td style="padding:22px 32px;background-color:#ffffff;border-top:1px solid #e4e2dc;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:1.6;color:#57534e;">
              <p style="margin:0 0 8px 0;">
                Compiled automatically by <strong>Innovation Radar</strong> from public RSS feeds, arXiv, Hacker News, and GitHub Trending. Summaries are extracted from source metadata; verify critical figures in the linked primary publications.
              </p>
              <p style="margin:0;">
                <strong>Unsubscribe:</strong> To stop receiving future editions, reply to ${unsubscribeContact} with the subject line &ldquo;Unsubscribe&rdquo; and your address will be removed before the next dispatch.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function generateNewsletterText(
  items: InnovationItem[],
  editionDate: string,
  senderEmail = '',
): string {
  const lines: string[] = [
    `INNOVATION RADAR — ${editionDate}`,
    `${items.length} Selected Innovations`,
    '='.repeat(60),
    '',
  ];

  for (const {industry, items: groupItems} of groupByIndustry(items)) {
    lines.push(industry.toUpperCase());
    lines.push('-'.repeat(industry.length));
    for (const item of groupItems) {
      lines.push(
        item.title,
        `Source: ${item.sourceName} | Date: ${item.publishedLabel}`,
        `What is it: ${item.whatIsIt}`,
        `Problem addressed: ${item.problemSolved}`,
        `How it works: ${item.howItWorks}`,
        `What makes it unique: ${item.whatMakesUnique}`,
        `Real-world applications: ${item.realWorldApplications}`,
        `Potential impact: ${item.potentialImpact}`,
        `Link: ${safeExternalUrl(item.url)}`,
        '',
      );
    }
  }

  lines.push(
    `Unsubscribe: Reply to ${senderEmail || 'the sender'} with subject "Unsubscribe".`,
  );
  return lines.join('\n');
}
