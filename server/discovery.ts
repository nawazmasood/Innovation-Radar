import crypto from 'node:crypto';
import * as cheerio from 'cheerio';
import {XMLParser} from 'fast-xml-parser';
import {
  DiscoverResponse,
  InnovationItem,
  SourceStatus,
  generateNewsletterHtml,
  generateNewsletterText,
  safeExternalUrl,
} from '../src/shared/radar.ts';

interface SourceConfig {
  name: string;
  kind: 'rss' | 'hn_api' | 'github_trending';
  url: string;
  credibility: number;
  defaultIndustry: string;
  homepage: string;
}

export const CONFIGURED_SOURCES: SourceConfig[] = [
  {
    name: 'MIT Technology Review',
    kind: 'rss',
    url: 'https://www.technologyreview.com/feed/',
    credibility: 0.96,
    defaultIndustry: 'General Science and Emerging Technologies',
    homepage: 'https://www.technologyreview.com',
  },
  {
    name: 'IEEE Spectrum',
    kind: 'rss',
    url: 'https://spectrum.ieee.org/feeds/feed.rss',
    credibility: 0.96,
    defaultIndustry: 'Electrical and Electronics Engineering',
    homepage: 'https://spectrum.ieee.org',
  },
  {
    name: 'arXiv (CS & Physics)',
    kind: 'rss',
    url: 'https://export.arxiv.org/api/query?search_query=cat:cs.AI+OR+cat:cs.RO+OR+cat:physics.app-ph&sortBy=submittedDate&sortOrder=descending&max_results=12',
    credibility: 0.95,
    defaultIndustry: 'General Science and Emerging Technologies',
    homepage: 'https://arxiv.org',
  },
  {
    name: 'ScienceDaily',
    kind: 'rss',
    url: 'https://www.sciencedaily.com/rss/all.xml',
    credibility: 0.92,
    defaultIndustry: 'General Science and Emerging Technologies',
    homepage: 'https://www.sciencedaily.com',
  },
  {
    name: 'Phys.org',
    kind: 'rss',
    url: 'https://phys.org/rss-feed/',
    credibility: 0.92,
    defaultIndustry: 'General Science and Emerging Technologies',
    homepage: 'https://phys.org',
  },
  {
    name: 'Interesting Engineering',
    kind: 'rss',
    url: 'https://interestingengineering.com/feed',
    credibility: 0.84,
    defaultIndustry: 'Mechanical Engineering',
    homepage: 'https://interestingengineering.com',
  },
  {
    name: 'TechCrunch',
    kind: 'rss',
    url: 'https://techcrunch.com/feed/',
    credibility: 0.84,
    defaultIndustry: 'Artificial Intelligence and Software',
    homepage: 'https://techcrunch.com',
  },
  {
    name: 'Electrek',
    kind: 'rss',
    url: 'https://electrek.co/feed/',
    credibility: 0.83,
    defaultIndustry: 'Automotive and Electric Vehicles',
    homepage: 'https://electrek.co',
  },
  {
    name: 'CleanTechnica',
    kind: 'rss',
    url: 'https://cleantechnica.com/feed/',
    credibility: 0.82,
    defaultIndustry: 'Renewable Energy',
    homepage: 'https://cleantechnica.com',
  },
  {
    name: 'AgFunderNews',
    kind: 'rss',
    url: 'https://agfundernews.com/feed',
    credibility: 0.86,
    defaultIndustry: 'Agriculture and AgriTech',
    homepage: 'https://agfundernews.com',
  },
  {
    name: 'Future Farming',
    kind: 'rss',
    url: 'https://www.futurefarming.com/feed/',
    credibility: 0.84,
    defaultIndustry: 'Agriculture and AgriTech',
    homepage: 'https://www.futurefarming.com',
  },
  {
    name: 'Construction Dive',
    kind: 'rss',
    url: 'https://www.constructiondive.com/feeds/news/',
    credibility: 0.85,
    defaultIndustry: 'Civil Engineering and Construction',
    homepage: 'https://www.constructiondive.com',
  },
  {
    name: 'Product Hunt',
    kind: 'rss',
    url: 'https://www.producthunt.com/feed',
    credibility: 0.76,
    defaultIndustry: 'Artificial Intelligence and Software',
    homepage: 'https://www.producthunt.com',
  },
  {
    name: 'Hacker News',
    kind: 'hn_api',
    url: 'https://hn.algolia.com/api/v1/search?tags=front_page&hitsPerPage=18',
    credibility: 0.8,
    defaultIndustry: 'Artificial Intelligence and Software',
    homepage: 'https://news.ycombinator.com',
  },
  {
    name: 'GitHub Trending',
    kind: 'github_trending',
    url: 'https://github.com/trending?since=daily',
    credibility: 0.82,
    defaultIndustry: 'Artificial Intelligence and Software',
    homepage: 'https://github.com/trending',
  },
];

const INDUSTRY_KEYWORDS: Record<string, string[]> = {
  'Artificial Intelligence and Software': [
    'ai', 'artificial intelligence', 'machine learning', 'llm', 'neural network',
    'transformer', 'deep learning', 'software', 'open source', 'compiler',
    'algorithm', 'agent', 'foundation model', 'rag', 'code generation',
    'computer vision', 'nlp', 'diffusion', 'inference', 'gpu', 'pytorch',
    'developer', 'framework', 'cybersecurity', 'encryption', 'database',
    'rust', 'python', 'kubernetes', 'edge ai', 'reasoning model',
  ],
  'Electrical and Electronics Engineering': [
    'semiconductor', 'chip', 'transistor', 'pcb', 'circuit', 'sensor',
    'microcontroller', 'fpga', 'asic', 'photonics', 'solid-state', 'voltage',
    'power electronics', 'inverter', 'capacitor', 'silicon carbide', 'gan',
    'radar', 'lidar', 'rf', 'amplifier', 'oled', 'led', 'oscillator',
    'battery cell', 'lithium', 'electrolyte', 'wafer', 'lithography', 'cmos',
  ],
  'Mechanical Engineering': [
    'actuator', 'turbine', 'gearbox', 'bearing', 'hydraulic', 'pneumatic',
    'thermodynamic', 'heat exchanger', 'compressor', 'engine', 'pump',
    'vibration', 'fluid dynamics', 'cfd', 'cad', 'propulsion', 'kinematic',
    'torque', 'motor', 'cooling', 'heat pump', 'flywheel',
  ],
  'Civil Engineering and Construction': [
    'construction', 'concrete', 'cement', 'bridge', 'tunnel', 'skyscraper',
    'infrastructure', 'structural', 'mass timber', 'modular', 'prefab',
    'building', 'excavator', 'asphalt', 'earthquake', 'seismic', 'highway',
    'water main', 'dam', 'bim', 'smart city', 'architecture', 'housing',
    'jobsite', 'contractor',
  ],
  'Agriculture and AgriTech': [
    'agriculture', 'agritech', 'farm', 'farming', 'crop', 'soil', 'irrigation',
    'precision ag', 'tractor', 'harvest', 'greenhouse', 'vertical farm',
    'fertilizer', 'pesticide', 'seed', 'livestock', 'dairy', 'aquaculture',
    'drone spraying', 'food tech', 'nitrogen', 'agronomy',
  ],
  'Robotics and Automation': [
    'robot', 'robotics', 'humanoid', 'autonomous', 'drone', 'uav',
    'manipulator', 'gripper', 'cobot', 'automation', 'warehouse robot',
    'swarm', 'quadruped', 'exoskeleton', 'slam', 'ros', 'servo', 'self-driving',
    'path planning', 'bionic arm',
  ],
  'Renewable Energy': [
    'solar', 'photovoltaic', 'perovskite', 'wind turbine', 'offshore wind',
    'renewable', 'clean energy', 'grid storage', 'bess', 'hydropower',
    'geothermal', 'green hydrogen', 'electrolyzer', 'microgrid', 'net zero',
    'nuclear fusion', 'tokamak', 'smr', 'small modular reactor', 'energy storage',
    'grid', 'decarboniz', 'clean power', 'tidal',
  ],
  'Automotive and Electric Vehicles': [
    'electric vehicle', 'ev', 'tesla', 'rivian', 'byd', 'lucid', 'charging',
    'supercharger', 'megawatt charging', 'solid-state battery', 'hybrid',
    'automotive', 'vehicle', 'autonomous driving', 'adas', 'tire', 'chassis',
    'e-bike', 'electric truck', 'electric bus', 'drivetrain', 'kwh',
  ],
  Aerospace: [
    'aerospace', 'rocket', 'spacecraft', 'satellite', 'orbit', 'launch',
    'spacex', 'nasa', 'esa', 'starship', 'aviation', 'aircraft', 'evtol',
    'supersonic', 'hypersonic', 'jet engine', 'avionics', 'lunar', 'mars',
    'telescope', 'cubesat', 'propellant', 'flight',
  ],
  Biotechnology: [
    'biotech', 'crispr', 'gene editing', 'mrna', 'protein', 'enzyme',
    'synthetic biology', 'genome', 'dna', 'rna', 'cell therapy', 'biofuel',
    'microbiome', 'fermentation', 'stem cell', 'antibody', 'bioprinting',
    'lab-grown', 'sequencing', 'biologics', 'bioreactor', 'plasmid',
  ],
  'Healthcare Technology': [
    'medical', 'healthcare', 'health tech', 'clinical', 'diagnostic',
    'imaging', 'mri', 'wearable', 'implant', 'prosthetic', 'telemedicine',
    'surgery', 'surgical', 'cancer', 'vaccine', 'therapy', 'drug discovery',
    'antibiotic', 'neural interface', 'bci', 'patient', 'hospital', 'fda',
    'glucose', 'ecg', 'alzheimer', 'cardiac',
  ],
  Manufacturing: [
    'manufacturing', '3d printing', 'additive manufacturing', 'cnc',
    'factory', 'industrial', 'supply chain', 'semiconductor fab', 'foundry',
    'welding', 'molding', 'injection', 'tooling', 'quality inspection',
    'digital twin', 'smart factory', 'assembly line', 'machining', 'stamping',
    'metallurgy',
  ],
  'Environmental Technology': [
    'carbon capture', 'dac', 'climate', 'emissions', 'recycling', 'plastic',
    'water treatment', 'desalination', 'air quality', 'pollution', 'methane',
    'biodegradable', 'wastewater', 'remediation', 'biodiversity',
    'circular economy', 'compost', 'pfas', 'sustainability', 'green chemistry',
  ],
  'Material Science': [
    'material', 'graphene', 'alloy', 'polymer', 'composite', 'ceramic',
    'superconductor', 'metamaterial', 'nanomaterial', 'nanotube', 'aerogel',
    'titanium', 'carbon fiber', 'membrane', 'catalyst', 'crystal',
    'coatings', 'piezoelectric', 'elastomer', 'self-healing', 'quantum dot',
    '2d material', 'mxene', 'hydrogel',
  ],
  Telecommunications: [
    '5g', '6g', 'telecom', 'wireless', 'wifi', 'wi-fi', 'fiber optic',
    'satellite internet', 'starlink', 'antenna', 'spectrum', 'bandwidth',
    'optical network', 'modem', 'bluetooth', 'uwb', 'lora', 'cellular',
    'base station', 'broadband', 'quantum communication', 'terahertz',
  ],
  'General Science and Emerging Technologies': [
    'quantum', 'qubit', 'physics', 'chemistry', 'discovery', 'breakthrough',
    'research', 'study', 'experiment', 'laser', 'optics', 'astronomy',
    'planet', 'particle', 'supercomputing', 'science', 'technology',
    'invention', 'prototype', 'novel', 'arxiv',
  ],
};

const LOW_QUALITY_KEYWORDS = [
  'giveaway', 'coupon', 'discount', 'promo code', 'black friday',
  'cyber monday', 'sponsored', 'advertisement', 'podcast episode',
  'subscribe now', 'buy now', 'best deals', 'job posting', 'hiring:',
  "we're hiring", 'ask hn:', 'who is hiring', 'show hn: my resume',
];

const TECHNICAL_SIGNALS = [
  'breakthrough', 'prototype', 'study', 'research', 'paper', 'patent',
  'open-source', 'open source', 'algorithm', 'architecture', 'efficiency',
  'battery', 'solar', 'robot', 'chip', 'sensor', 'quantum', 'crispr',
  'material', 'model', 'system', 'device', 'method', 'clinical',
  'demonstrated', 'achieved', 'reduced', 'increased', 'developed',
  'engineered', 'designed', 'published', 'launched', 'released', 'first',
  'novel', 'autonomous', 'solid-state', 'perovskite', 'carbon', 'wireless',
];

const LOW_SIGNAL_HINTS = [
  'opinion', 'rumor', 'leak', 'earnings', 'stock price', 'quarterly results',
];

const TRACKING_PARAMS = new Set([
  'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content',
  'ref', 'fbclid', 'gclid', 'mc_cid', 'mc_eid', 'source', 'rss',
]);

const USER_AGENT =
  'InnovationRadarBot/1.0 (polite RSS reader; respects rate limits)';

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  trimValues: true,
});

interface RawCandidate {
  title: string;
  url: string;
  description: string;
  publishedAt: Date | null;
  source: SourceConfig;
  extraSignals: InnovationItem['extraSignals'];
}

function cleanText(raw: unknown): string {
  if (!raw) return '';
  let str = '';
  if (typeof raw === 'string') {
    str = raw;
  } else if (typeof raw === 'object' && raw !== null && '#text' in raw) {
    str = String((raw as {'#text': unknown})['#text'] ?? '');
  } else {
    str = String(raw);
  }
  if (str.includes('<') && str.includes('>')) {
    const $ = cheerio.load(str);
    str = $.text();
  }
  return str
    .replace(/\s+/g, ' ')
    .replace(
      /\s*(The post .* appeared first on .*|Read more\.?|Continue reading.*)$/i,
      '',
    )
    .trim();
}

function canonicalizeUrl(url: string): string {
  try {
    const parsed = new URL(url.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    for (const key of Array.from(parsed.searchParams.keys())) {
      if (TRACKING_PARAMS.has(key.toLowerCase())) {
        parsed.searchParams.delete(key);
      }
    }
    parsed.hostname = parsed.hostname.toLowerCase().replace(/^www\./, '');
    parsed.hash = '';
    if (parsed.pathname.length > 1) {
      parsed.pathname = parsed.pathname.replace(/\/+$/, '');
    }
    return parsed.toString();
  } catch {
    return '';
  }
}

function parseDateValue(val: unknown): Date | null {
  if (!val) return null;
  const s = typeof val === 'string' ? val : String(val);
  const ts = Date.parse(s);
  if (Number.isNaN(ts)) return null;
  return new Date(ts);
}

function formatDateLabel(dt: Date | null): string {
  if (!dt) return 'Date unavailable';
  return dt.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

function titleSignature(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenJaccard(a: string, b: string): number {
  const setA = new Set(a.split(' ').filter((w) => w.length > 2));
  const setB = new Set(b.split(' ').filter((w) => w.length > 2));
  if (setA.size === 0 || setB.size === 0) return 0;
  let intersect = 0;
  for (const w of setA) {
    if (setB.has(w)) intersect += 1;
  }
  const union = setA.size + setB.size - intersect;
  return union === 0 ? 0 : intersect / union;
}

function isDuplicate(
  title: string,
  url: string,
  seenUrls: Set<string>,
  seenTitles: string[],
): boolean {
  const canon = canonicalizeUrl(url);
  if (canon && seenUrls.has(canon)) return true;
  const sig = titleSignature(title);
  if (!sig) return true;
  for (const existing of seenTitles) {
    if (sig === existing || tokenJaccard(sig, existing) >= 0.72) {
      return true;
    }
  }
  return false;
}

function categorizeIndustry(
  title: string,
  description: string,
  defaultIndustry: string,
): string {
  const titleLow = title.toLowerCase();
  const fullLow = `${title} ${description}`.toLowerCase();
  let bestIndustry = defaultIndustry;
  let bestScore = 0;

  for (const [industry, keywords] of Object.entries(INDUSTRY_KEYWORDS)) {
    let score = 0;
    for (const kw of keywords) {
      if (kw.length <= 3) {
        const re = new RegExp(`\\b${kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`);
        if (re.test(titleLow)) score += 2;
        else if (re.test(fullLow)) score += 1;
      } else {
        if (titleLow.includes(kw)) score += 3;
        else if (fullLow.includes(kw)) score += 1;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestIndustry = industry;
    }
  }

  return bestIndustry;
}

function splitSentences(text: string): string[] {
  if (!text) return [];
  return text
    .split(/(?<=[.!?])\s+(?=[A-Z0-9])/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 20);
}

function pickSentence(
  sentences: string[],
  patterns: string[],
  fallback: string,
): string {
  for (const sentence of sentences) {
    const low = sentence.toLowerCase();
    if (patterns.some((p) => low.includes(p))) return sentence;
  }
  return fallback;
}

function buildAnalysis(cand: RawCandidate, industry: string): InnovationItem {
  const desc = cleanText(cand.description);
  const sentences = splitSentences(desc);
  const srcName = cand.source.name;

  const whatIsIt = desc
    ? sentences[0] || desc.slice(0, 320)
    : `Reported by ${srcName} under ${industry}: "${cand.title}". The public feed did not include an abstract; review the original source link for full details.`;

  const problemSolved = pickSentence(
    sentences,
    [
      'problem', 'challenge', 'reduce', 'shortage', 'cost', 'emission',
      'bottleneck', 'address', 'solve', 'prevent', 'disease', 'waste',
      'limit', 'barrier', 'latency', 'struggle', 'delay', 'risk',
      'vulnerability', 'inefficien',
    ],
    `No explicit problem statement was included in the ${srcName} excerpt. Check the original source article for the specific challenge addressed.`,
  );

  const howItWorks = pickSentence(
    sentences,
    [
      'using', 'uses', 'by combining', 'works by', 'method', 'mechanism',
      'algorithm', 'sensor', 'architecture', 'system', 'model', 'powered by',
      'built with', 'technique', 'fabricat', 'design', 'process', 'train',
      'measure', 'convert',
    ],
    'The public summary does not detail the underlying technical mechanism. Consult the original publication for methodology or architecture details.',
  );

  const whatMakesUnique = pickSentence(
    sentences,
    [
      'first', 'novel', 'new', 'unlike', 'breakthrough', 'outperform',
      'faster', 'cheaper', 'record', 'unprecedented', 'without',
      'open-source', 'open source', 'alternative', 'lighter', 'smaller',
      'higher efficiency',
    ],
    `Selected from ${srcName} based on recency and technical signals within ${industry}; verify novelty claims directly in the linked source.`,
  );

  const realWorldApplications = pickSentence(
    sentences,
    [
      'could be used', 'application', 'deploy', 'industry', 'hospital',
      'factory', 'farm', 'grid', 'vehicle', 'aircraft', 'commercial',
      'patients', 'engineers', 'developers', 'builders', 'cities',
      'infrastructure', 'market',
    ],
    `Potential deployment areas relate to ${industry}. The feed excerpt does not list commercial rollouts; inspect the original report for pilot status.`,
  );

  const potentialImpact = pickSentence(
    sentences,
    [
      'impact', 'transform', 'enable', 'potential', 'could', 'expected',
      'future', 'significant', 'scale', 'accelerate', 'improve', 'save',
      'cut', 'advance',
    ],
    `If validated at scale, this work may influence workflows and performance benchmarks in ${industry}. Long-term impact cannot be confirmed from the short feed summary alone.`,
  );

  const evidenceBits = [`Source: ${srcName}`];
  if (cand.extraSignals.points) {
    evidenceBits.push(`${cand.extraSignals.points} Hacker News points`);
  }
  if (cand.extraSignals.comments) {
    evidenceBits.push(`${cand.extraSignals.comments} comments`);
  }
  if (cand.extraSignals.stars) {
    evidenceBits.push(`${cand.extraSignals.stars} GitHub stars today`);
  }
  if (cand.publishedAt) {
    evidenceBits.push(`Published ${formatDateLabel(cand.publishedAt)}`);
  }

  return {
    id: crypto
      .createHash('sha1')
      .update(`${cand.url}|${cand.title}`)
      .digest('hex')
      .slice(0, 12),
    title: cand.title.trim(),
    industry,
    whatIsIt,
    problemSolved,
    howItWorks,
    whatMakesUnique,
    realWorldApplications,
    potentialImpact,
    sourceName: srcName,
    url: safeExternalUrl(cand.url),
    publishedAt: cand.publishedAt ? cand.publishedAt.toISOString() : null,
    publishedLabel: formatDateLabel(cand.publishedAt),
    evidenceNote: evidenceBits.join(' · '),
    rawDescription: desc,
    rankScore: 0,
    extraSignals: cand.extraSignals,
  };
}

function scoreItem(item: InnovationItem, sourceCredibility: number): number {
  let score = sourceCredibility * 40;

  if (item.publishedAt) {
    const ageHours = Math.max(
      0,
      (Date.now() - Date.parse(item.publishedAt)) / 3_600_000,
    );
    if (ageHours <= 24) score += 30;
    else if (ageHours <= 72) score += 24;
    else if (ageHours <= 168) score += 18;
    else if (ageHours <= 336) score += 10;
    else score += 4;
  } else {
    score += 10;
  }

  const text = `${item.title} ${item.rawDescription}`.toLowerCase();
  const techHits = TECHNICAL_SIGNALS.filter((kw) => text.includes(kw)).length;
  score += Math.min(20, techHits * 2.5);

  if (item.rawDescription.length >= 180) score += 8;
  else if (item.rawDescription.length >= 80) score += 4;

  const pts = item.extraSignals.points ?? 0;
  const stars = item.extraSignals.stars ?? 0;
  if (pts >= 200 || stars >= 400) score += 10;
  else if (pts >= 80 || stars >= 150) score += 6;
  else if (pts >= 30 || stars >= 50) score += 3;

  if (LOW_SIGNAL_HINTS.some((hint) => text.includes(hint))) score -= 8;

  return Math.round(score * 100) / 100;
}

async function fetchWithTimeout(
  url: string,
  accept: string,
  timeoutMs = 9500,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': USER_AGENT,
        Accept: accept,
        'Accept-Language': 'en-US,en;q=0.9',
      },
      redirect: 'follow',
    });
  } finally {
    clearTimeout(timer);
  }
}

function asArray<T>(val: T | T[] | undefined): T[] {
  if (!val) return [];
  return Array.isArray(val) ? val : [val];
}

function extractEntryLink(entry: Record<string, unknown>): string {
  const linkVal = entry.link;
  if (typeof linkVal === 'string') return linkVal.trim();
  const links = asArray(linkVal as Record<string, unknown> | Array<Record<string, unknown>>);
  for (const l of links) {
    if (!l || typeof l !== 'object') continue;
    const href = l['@_href'];
    const rel = l['@_rel'];
    if (typeof href === 'string' && (!rel || rel === 'alternate')) {
      return href.trim();
    }
  }
  if (links[0] && typeof links[0]['@_href'] === 'string') {
    return String(links[0]['@_href']).trim();
  }
  if (typeof entry.id === 'string' && entry.id.startsWith('http')) {
    return entry.id.trim();
  }
  return '';
}

async function fetchRssSource(source: SourceConfig): Promise<RawCandidate[]> {
  const res = await fetchWithTimeout(
    source.url,
    'application/rss+xml, application/atom+xml, application/xml, text/xml, */*;q=0.5',
  );
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const xml = await res.text();
  const parsed = xmlParser.parse(xml) as Record<string, unknown>;

  const rssChannel = (parsed.rss as {channel?: {item?: unknown}} | undefined)?.channel;
  const atomFeed = parsed.feed as {entry?: unknown} | undefined;
  const rdfChannel = parsed['rdf:RDF'] as {item?: unknown} | undefined;

  const rawEntries = asArray(
    (rssChannel?.item || atomFeed?.entry || rdfChannel?.item) as
      | Record<string, unknown>
      | Array<Record<string, unknown>>
      | undefined,
  );

  if (rawEntries.length === 0) {
    throw new Error('Feed returned zero entries');
  }

  const out: RawCandidate[] = [];
  for (const entry of rawEntries.slice(0, 12)) {
    const title = cleanText(entry.title);
    const link = extractEntryLink(entry);
    if (!title || !link || !/^https?:\/\//i.test(link)) continue;
    const desc = cleanText(
      entry.description || entry.summary || entry['content:encoded'] || entry.content,
    );
    const pubDate = parseDateValue(
      entry.pubDate || entry.published || entry.updated || entry['dc:date'],
    );
    out.push({
      title,
      url: link,
      description: desc,
      publishedAt: pubDate,
      source,
      extraSignals: {},
    });
  }
  return out;
}

async function fetchHnSource(source: SourceConfig): Promise<RawCandidate[]> {
  const res = await fetchWithTimeout(source.url, 'application/json');
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = (await res.json()) as {
    hits?: Array<{
      title?: string;
      url?: string;
      points?: number;
      num_comments?: number;
      created_at?: string;
    }>;
  };
  const out: RawCandidate[] = [];
  for (const hit of (data.hits || []).slice(0, 14)) {
    const title = cleanText(hit.title);
    const url = (hit.url || '').trim();
    if (!title || !/^https?:\/\//i.test(url)) continue;
    const points = Number(hit.points || 0);
    const comments = Number(hit.num_comments || 0);
    out.push({
      title,
      url,
      description: `Featured on the Hacker News front page with ${points} points and ${comments} community comments.`,
      publishedAt: parseDateValue(hit.created_at),
      source,
      extraSignals: {points, comments},
    });
  }
  return out;
}

async function fetchGithubTrending(source: SourceConfig): Promise<RawCandidate[]> {
  const res = await fetchWithTimeout(source.url, 'text/html');
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const html = await res.text();
  const $ = cheerio.load(html);
  const out: RawCandidate[] = [];

  $('article.Box-row')
    .slice(0, 8)
    .each((_, el) => {
      const linkEl = $(el).find('h2 a').first();
      const href = linkEl.attr('href')?.trim();
      if (!href) return;
      const repoName = linkEl.text().replace(/\s+/g, '').replace(/^\/+|\/+$/g, '');
      const desc = cleanText($(el).find('p').first().text());
      const language = cleanText(
        $(el).find('[itemprop="programmingLanguage"]').first().text(),
      );
      const starsText = cleanText(
        $(el).find('span.d-inline-block.float-sm-right').first().text(),
      );
      const match = starsText.match(/([\d,]+)/);
      const stars = match ? Number(match[1].replace(/,/g, '')) : 0;

      const summaryParts: string[] = [];
      if (desc) summaryParts.push(desc);
      if (language) summaryParts.push(`Primary language: ${language}.`);
      if (stars > 0) {
        summaryParts.push(`Reported ${stars} stars gained today on GitHub Trending.`);
      }

      out.push({
        title: desc ? `${repoName}: ${desc.slice(0, 75)}` : repoName,
        url: `https://github.com${href}`,
        description: summaryParts.join(' '),
        publishedAt: new Date(),
        source,
        extraSignals: {stars, language},
      });
    });

  if (out.length === 0) throw new Error('No trending repositories parsed');
  return out;
}

async function fetchOneSource(
  source: SourceConfig,
): Promise<{status: SourceStatus; items: RawCandidate[]}> {
  try {
    let items: RawCandidate[];
    if (source.kind === 'hn_api') {
      items = await fetchHnSource(source);
    } else if (source.kind === 'github_trending') {
      items = await fetchGithubTrending(source);
    } else {
      items = await fetchRssSource(source);
    }
    return {
      items,
      status: {
        name: source.name,
        kind: source.kind,
        status: 'connected',
        itemsFound: items.length,
        details: `Fetched ${items.length} recent entries`,
        homepage: source.homepage,
        defaultIndustry: source.defaultIndustry,
      },
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Connection failed';
    return {
      items: [],
      status: {
        name: source.name,
        kind: source.kind,
        status: 'unavailable',
        itemsFound: 0,
        details: message.slice(0, 120),
        homepage: source.homepage,
        defaultIndustry: source.defaultIndustry,
      },
    };
  }
}

export async function discoverInnovations(
  requestedCount = 12,
  senderEmail = '',
): Promise<DiscoverResponse> {
  const targetCount = Math.max(10, Math.min(15, Math.round(requestedCount || 12)));
  const results = await Promise.all(CONFIGURED_SOURCES.map(fetchOneSource));

  const sourceReport = results
    .map((r) => r.status)
    .sort((a, b) => {
      if (a.status !== b.status) return a.status === 'connected' ? -1 : 1;
      return a.name.localeCompare(b.name);
    });

  const allRaw = results.flatMap((r) => r.items);
  const seenUrls = new Set<string>();
  const seenTitles: string[] = [];
  const filtered: InnovationItem[] = [];

  for (const cand of allRaw) {
    if (cand.title.length < 15) continue;
    const low = `${cand.title} ${cand.description}`.toLowerCase();
    if (LOW_QUALITY_KEYWORDS.some((kw) => low.includes(kw))) continue;
    if (isDuplicate(cand.title, cand.url, seenUrls, seenTitles)) continue;

    const industry = categorizeIndustry(
      cand.title,
      cand.description,
      cand.source.defaultIndustry,
    );
    const item = buildAnalysis(cand, industry);
    item.rankScore = scoreItem(item, cand.source.credibility);

    seenUrls.add(canonicalizeUrl(cand.url));
    seenTitles.push(titleSignature(cand.title));
    filtered.push(item);
  }

  filtered.sort((a, b) => b.rankScore - a.rankScore);

  const selected: InnovationItem[] = [];
  const industryCounts = new Map<string, number>();

  for (const item of filtered) {
    if (selected.length >= targetCount) break;
    const count = industryCounts.get(item.industry) || 0;
    if (count < 2) {
      selected.push(item);
      industryCounts.set(item.industry, count + 1);
    }
  }

  if (selected.length < targetCount) {
    const selectedIds = new Set(selected.map((i) => i.id));
    for (const item of filtered) {
      if (selected.length >= targetCount) break;
      if (!selectedIds.has(item.id)) {
        selected.push(item);
        selectedIds.add(item.id);
      }
    }
  }

  const editionDate = new Date().toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  });
  const newsletterSubject = `Innovation Radar — ${editionDate}`;
  const newsletterHtml = generateNewsletterHtml(selected, editionDate, senderEmail);
  const newsletterText = generateNewsletterText(selected, editionDate, senderEmail);

  return {
    editionDate,
    innovations: selected,
    sourceReport,
    newsletterHtml,
    newsletterText,
    newsletterSubject,
    totalRawItems: allRaw.length,
    totalAfterDedup: filtered.length,
  };
}
