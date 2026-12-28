/**
 * server/remoteBoards.ts
 * --------------------------------------------------------------------------
 * আপওয়ার্ক (Upwork) ছাড়া ৭টি জনপ্রিয় ও সহজে অ্যাপ্লাই করা যায় এমন রিমোট/ফ্রিল্যান্স
 * জব বোর্ডের অফিশিয়াল পাবলিক API / RSS ফিড থেকে কিওয়ার্ড অনুযায়ী জব সংগ্রহ করে:
 *   1. Remotive          (public JSON API)
 *   2. RemoteOK          (public JSON API)
 *   3. WeWorkRemotely    (public RSS feed)
 *   4. Himalayas         (public JSON API)
 *   5. Working Nomads    (public JSON API)
 *   6. Jobicy            (public JSON API)
 *   7. Arbeitnow         (public JSON API — শুধু রিমোট জব)
 *
 * কোনো লগইন, কুকি বা ব্রাউজার লাগে না। কোনো Upwork লিঙ্ক থাকলে স্বয়ংক্রিয়ভাবে বাদ যায়।
 */

import type { DeliveryRecord, JobFilters, JobSource, MatchedJob } from '../src/types.ts';
import {
  SOURCE_PREFIX,
  hasExcludedKeyword,
  hasIrrelevantRoleNoise,
  isStrictTargetJobMatch,
  isUpworkUrl,
  isWithinMaxAge,
  matchSkillInTitle,
  normalizeForMatch,
  stableNumericId,
  stripHtml,
} from './keywords.ts';

interface BoardItem {
  source: JobSource;
  sourceKey: string;
  id: number;
  title: string;
  company: string | null;
  url: string;
  description: string;
  location: string | null;
  submittedAt: number;
  salaryText: string | null;
  budgetMin: number;
  budgetMax: number;
  currencyCode: string;
  tags: string[];
  type: 'fixed' | 'hourly';
}

const REQUEST_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (compatible; JobRadar/1.0)',
  Accept: 'application/json,application/rss+xml,application/xml,text/xml,*/*',
};

function safeHttpUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed.startsWith('https://') && !trimmed.startsWith('http://')) return null;
  if (isUpworkUrl(trimmed)) return null;
  try {
    return new URL(trimmed).toString();
  } catch {
    return null;
  }
}

function parseTimestamp(raw: unknown): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return raw > 10_000_000_000 ? Math.floor(raw / 1000) : Math.floor(raw);
  }
  if (typeof raw === 'string' && raw.trim()) {
    const ms = Date.parse(raw);
    if (Number.isFinite(ms)) return Math.floor(ms / 1000);
  }
  return Math.floor(Date.now() / 1000);
}

function extractXmlTag(block: string, tag: string): string {
  const match = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i'));
  return match ? stripHtml(match[1]) : '';
}

async function fetchRemotive(): Promise<BoardItem[]> {
  const res = await fetch('https://remotive.com/api/remote-jobs', {
    headers: REQUEST_HEADERS,
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) throw new Error(`Remotive HTTP ${res.status}`);
  const data = (await res.json()) as {
    jobs?: Array<{
      id?: number;
      url?: string;
      title?: string;
      company_name?: string;
      description?: string;
      candidate_required_location?: string;
      publication_date?: string;
      salary?: string;
      tags?: string[];
      job_type?: string;
    }>;
  };
  const out: BoardItem[] = [];
  for (const j of data.jobs || []) {
    const url = safeHttpUrl(j.url);
    if (!url || !j.title) continue;
    const id = Number.isInteger(j.id) ? Number(j.id) : stableNumericId(url);
    out.push({
      source: 'remotive',
      sourceKey: `${SOURCE_PREFIX.remotive}:${id}`,
      id,
      title: stripHtml(j.title),
      company: j.company_name ? stripHtml(j.company_name) : null,
      url,
      description: stripHtml(j.description || ''),
      location: j.candidate_required_location ? stripHtml(j.candidate_required_location) : 'Worldwide',
      submittedAt: parseTimestamp(j.publication_date),
      salaryText: j.salary && j.salary.trim() ? j.salary.trim() : null,
      budgetMin: 0,
      budgetMax: 0,
      currencyCode: 'USD',
      tags: Array.isArray(j.tags) ? j.tags.filter((t) => typeof t === 'string') : [],
      type: j.job_type === 'freelance' || j.job_type === 'contract' ? 'fixed' : 'hourly',
    });
  }
  return out;
}

async function fetchRemoteOK(): Promise<BoardItem[]> {
  const res = await fetch('https://remoteok.com/api', {
    headers: REQUEST_HEADERS,
    signal: AbortSignal.timeout(25000),
  });
  if (!res.ok) throw new Error(`RemoteOK HTTP ${res.status}`);
  const arr = (await res.json()) as Array<{
    id?: string | number;
    url?: string;
    apply_url?: string;
    position?: string;
    company?: string;
    description?: string;
    location?: string;
    date?: string;
    epoch?: number;
    salary_min?: number;
    salary_max?: number;
    tags?: string[];
  }>;
  const out: BoardItem[] = [];
  for (const j of arr) {
    if (!j || !j.id || !j.position) continue;
    const url = safeHttpUrl(j.apply_url || j.url);
    if (!url) continue;
    const idNum = Number(j.id);
    const id = Number.isInteger(idNum) && idNum > 0 ? idNum : stableNumericId(String(j.id));
    const sMin = Number(j.salary_min || 0);
    const sMax = Number(j.salary_max || 0);
    const salaryText =
      sMin > 0 || sMax > 0
        ? `$${Math.round(sMin || sMax).toLocaleString('en-US')}${sMax > sMin && sMin > 0 ? `–$${Math.round(sMax).toLocaleString('en-US')}` : ''}/yr`
        : null;
    out.push({
      source: 'remoteok',
      sourceKey: `${SOURCE_PREFIX.remoteok}:${id}`,
      id,
      title: stripHtml(j.position),
      company: j.company ? stripHtml(j.company) : null,
      url,
      description: stripHtml(j.description || ''),
      location: j.location ? stripHtml(j.location) : 'Worldwide',
      submittedAt: parseTimestamp(j.epoch || j.date),
      salaryText,
      budgetMin: sMin,
      budgetMax: sMax || sMin,
      currencyCode: 'USD',
      tags: Array.isArray(j.tags) ? j.tags.filter((t) => typeof t === 'string') : [],
      type: 'fixed',
    });
  }
  return out;
}

async function fetchWeWorkRemotely(): Promise<BoardItem[]> {
  const feeds = [
    'https://weworkremotely.com/remote-jobs.rss',
    'https://weworkremotely.com/categories/remote-customer-support-jobs.rss',
    'https://weworkremotely.com/categories/remote-sales-and-marketing-jobs.rss',
    'https://weworkremotely.com/categories/all-other-remote-jobs.rss',
  ];
  const settled = await Promise.allSettled(
    feeds.map(async (feedUrl) => {
      const res = await fetch(feedUrl, {
        headers: REQUEST_HEADERS,
        signal: AbortSignal.timeout(14000),
      });
      if (!res.ok) throw new Error(`WWR HTTP ${res.status}`);
      return res.text();
    }),
  );

  const out: BoardItem[] = [];
  const seen = new Set<string>();
  let okFeeds = 0;

  for (const r of settled) {
    if (r.status !== 'fulfilled') continue;
    okFeeds += 1;
    const blocks = r.value.match(/<item>[\s\S]*?<\/item>/gi) || [];
    for (const block of blocks) {
      const rawTitle = extractXmlTag(block, 'title');
      const rawLink = extractXmlTag(block, 'link');
      const url = safeHttpUrl(rawLink);
      if (!url || !rawTitle) continue;
      const cleanUrl = url.split('?')[0];
      if (seen.has(cleanUrl.toLowerCase())) continue;
      seen.add(cleanUrl.toLowerCase());

      const colonIdx = rawTitle.indexOf(':');
      const company = colonIdx > 0 ? rawTitle.slice(0, colonIdx).trim() : null;
      const title = colonIdx > 0 ? rawTitle.slice(colonIdx + 1).trim() : rawTitle;
      const id = stableNumericId(cleanUrl);
      const region = extractXmlTag(block, 'region') || 'Worldwide';
      const skillsText = extractXmlTag(block, 'skills');
      const category = extractXmlTag(block, 'category');
      const tags = [category, ...skillsText.split(',').map((s) => s.trim())].filter(Boolean);
      out.push({
        source: 'weworkremotely',
        sourceKey: `${SOURCE_PREFIX.weworkremotely}:${id}`,
        id,
        title,
        company,
        url: cleanUrl,
        description: extractXmlTag(block, 'description'),
        location: region,
        submittedAt: parseTimestamp(extractXmlTag(block, 'pubDate')),
        salaryText: null,
        budgetMin: 0,
        budgetMax: 0,
        currencyCode: 'USD',
        tags,
        type: 'fixed',
      });
    }
  }

  if (okFeeds === 0) throw new Error('WeWorkRemotely RSS unavailable');
  return out;
}

async function fetchHimalayas(): Promise<BoardItem[]> {
  type HimJob = {
    guid?: string;
    title?: string;
    companyName?: string;
    applicationLink?: string;
    description?: string;
    excerpt?: string;
    minSalary?: number | null;
    maxSalary?: number | null;
    currency?: string | null;
    salaryPeriod?: string | null;
    locationRestrictions?: string[];
    pubDate?: number;
    categories?: string[];
  };
  const allJobs: HimJob[] = [];
  let cursor: string | null = null;
  // কার্সর পেজিনেশন দিয়ে সর্বশেষ ৪ পেজ (৮০টি জব) আনা হয়
  for (let page = 0; page < 4; page += 1) {
    const endpoint = cursor
      ? `https://himalayas.app/jobs/api?limit=20&cursor=${encodeURIComponent(cursor)}`
      : 'https://himalayas.app/jobs/api?limit=20';
    const res = await fetch(endpoint, {
      headers: REQUEST_HEADERS,
      signal: AbortSignal.timeout(12000),
    });
    if (!res.ok) {
      if (page === 0) throw new Error(`Himalayas HTTP ${res.status}`);
      break;
    }
    const data = (await res.json()) as { jobs?: HimJob[]; nextCursor?: string | null };
    const batch = Array.isArray(data.jobs) ? data.jobs : [];
    if (batch.length === 0) break;
    allJobs.push(...batch);
    cursor = typeof data.nextCursor === 'string' && data.nextCursor ? data.nextCursor : null;
    if (!cursor) break;
  }

  const out: BoardItem[] = [];
  const seen = new Set<string>();
  for (const j of allJobs) {
    const url = safeHttpUrl(j.applicationLink || j.guid);
    if (!url || !j.title || seen.has(url)) continue;
    seen.add(url);
    const id = stableNumericId(j.guid || url);
    const cur = (j.currency || 'USD').toUpperCase();
    const sMin = Number(j.minSalary || 0);
    const sMax = Number(j.maxSalary || 0);
    const period = j.salaryPeriod ? `/${j.salaryPeriod}` : '';
    const salaryText =
      sMin > 0 || sMax > 0
        ? `${cur} ${Math.round(sMin || sMax).toLocaleString('en-US')}${sMax > sMin && sMin > 0 ? `–${Math.round(sMax).toLocaleString('en-US')}` : ''}${period}`
        : null;
    const locList = Array.isArray(j.locationRestrictions) ? j.locationRestrictions : [];
    const location =
      locList.length === 0
        ? 'Worldwide'
        : locList.length <= 3
          ? locList.join(', ')
          : `${locList.slice(0, 2).join(', ')} +${locList.length - 2}`;
    out.push({
      source: 'himalayas',
      sourceKey: `${SOURCE_PREFIX.himalayas}:${id}`,
      id,
      title: stripHtml(j.title),
      company: j.companyName ? stripHtml(j.companyName) : null,
      url,
      description: stripHtml(j.description || j.excerpt || ''),
      location,
      submittedAt: parseTimestamp(j.pubDate),
      salaryText,
      budgetMin: sMin,
      budgetMax: sMax || sMin,
      currencyCode: cur,
      tags: Array.isArray(j.categories) ? j.categories.map((c) => c.replace(/-/g, ' ')) : [],
      type: 'fixed',
    });
  }
  return out;
}

async function fetchWorkingNomads(): Promise<BoardItem[]> {
  const res = await fetch('https://www.workingnomads.com/api/exposed_jobs/', {
    headers: REQUEST_HEADERS,
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) throw new Error(`Working Nomads HTTP ${res.status}`);
  const arr = (await res.json()) as Array<{
    url?: string;
    title?: string;
    company_name?: string;
    description?: string;
    location?: string;
    pub_date?: string;
    tags?: string;
    category_name?: string;
  }>;
  const out: BoardItem[] = [];
  for (const j of arr || []) {
    const url = safeHttpUrl(j.url);
    if (!url || !j.title) continue;
    const id = stableNumericId(url);
    const tags = [
      ...(j.category_name ? [j.category_name] : []),
      ...(typeof j.tags === 'string' ? j.tags.split(',').map((s) => s.trim()) : []),
    ].filter(Boolean);
    out.push({
      source: 'workingnomads',
      sourceKey: `${SOURCE_PREFIX.workingnomads}:${id}`,
      id,
      title: stripHtml(j.title),
      company: j.company_name ? stripHtml(j.company_name) : null,
      url,
      description: stripHtml(j.description || ''),
      location: j.location ? stripHtml(j.location) : 'Worldwide',
      submittedAt: parseTimestamp(j.pub_date),
      salaryText: null,
      budgetMin: 0,
      budgetMax: 0,
      currencyCode: 'USD',
      tags,
      type: 'fixed',
    });
  }
  return out;
}

async function fetchJobicy(): Promise<BoardItem[]> {
  const res = await fetch('https://jobicy.com/api/v2/remote-jobs?count=50', {
    headers: REQUEST_HEADERS,
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) throw new Error(`Jobicy HTTP ${res.status}`);
  const data = (await res.json()) as {
    jobs?: Array<{
      id?: number;
      url?: string;
      jobTitle?: string;
      companyName?: string;
      jobDescription?: string;
      jobExcerpt?: string;
      jobGeo?: string;
      pubDate?: string;
      salaryMin?: number;
      salaryMax?: number;
      salaryCurrency?: string;
      salaryPeriod?: string;
      jobIndustry?: string[];
    }>;
  };
  const out: BoardItem[] = [];
  for (const j of data.jobs || []) {
    const url = safeHttpUrl(j.url);
    if (!url || !j.jobTitle) continue;
    const id = Number.isInteger(j.id) ? Number(j.id) : stableNumericId(url);
    const cur = (j.salaryCurrency || 'USD').toUpperCase();
    const sMin = Number(j.salaryMin || 0);
    const sMax = Number(j.salaryMax || 0);
    const salaryText =
      sMin > 0 || sMax > 0
        ? `${cur} ${Math.round(sMin || sMax).toLocaleString('en-US')}${sMax > sMin && sMin > 0 ? `–${Math.round(sMax).toLocaleString('en-US')}` : ''}${j.salaryPeriod ? `/${j.salaryPeriod}` : ''}`
        : null;
    out.push({
      source: 'jobicy',
      sourceKey: `${SOURCE_PREFIX.jobicy}:${id}`,
      id,
      title: stripHtml(j.jobTitle),
      company: j.companyName ? stripHtml(j.companyName) : null,
      url,
      description: stripHtml(j.jobDescription || j.jobExcerpt || ''),
      location: j.jobGeo ? stripHtml(j.jobGeo) : 'Worldwide',
      submittedAt: parseTimestamp(j.pubDate),
      salaryText,
      budgetMin: sMin,
      budgetMax: sMax || sMin,
      currencyCode: cur,
      tags: Array.isArray(j.jobIndustry) ? j.jobIndustry.map((x) => stripHtml(x)) : [],
      type: 'fixed',
    });
  }
  return out;
}

async function fetchArbeitnow(): Promise<BoardItem[]> {
  type AbJob = {
    slug?: string;
    url?: string;
    title?: string;
    company_name?: string;
    description?: string;
    location?: string;
    remote?: boolean;
    created_at?: number;
    tags?: string[];
  };
  const pages = [1, 2, 3];
  const settled = await Promise.allSettled(
    pages.map(async (p) => {
      const res = await fetch(`https://www.arbeitnow.com/api/job-board-api?page=${p}`, {
        headers: REQUEST_HEADERS,
        signal: AbortSignal.timeout(14000),
      });
      if (!res.ok) throw new Error(`Arbeitnow p${p} HTTP ${res.status}`);
      const json = (await res.json()) as { data?: AbJob[] };
      return json.data || [];
    }),
  );

  const out: BoardItem[] = [];
  const seen = new Set<string>();
  let okPages = 0;
  let firstErr: string | null = null;
  for (const r of settled) {
    if (r.status === 'fulfilled') {
      okPages += 1;
      for (const j of r.value) {
        if (!j.remote) continue;
        const url = safeHttpUrl(j.url);
        if (!url || !j.title || seen.has(url)) continue;
        seen.add(url);
        const id = stableNumericId(j.slug || url);
        out.push({
          source: 'arbeitnow',
          sourceKey: `${SOURCE_PREFIX.arbeitnow}:${id}`,
          id,
          title: stripHtml(j.title),
          company: j.company_name ? stripHtml(j.company_name) : null,
          url,
          description: stripHtml(j.description || ''),
          location: j.location ? stripHtml(j.location) : 'Remote',
          submittedAt: parseTimestamp(j.created_at),
          salaryText: null,
          budgetMin: 0,
          budgetMax: 0,
          currencyCode: 'EUR',
          tags: Array.isArray(j.tags) ? j.tags.filter((t) => typeof t === 'string') : [],
          type: 'fixed',
        });
      }
    } else if (!firstErr) {
      firstErr = (r.reason as Error)?.message || 'Arbeitnow fetch failed';
    }
  }
  if (okPages === 0 && firstErr) throw new Error(firstErr);
  return out;
}

async function fetchRealWorkFromAnywhere(): Promise<BoardItem[]> {
  const res = await fetch('https://www.realworkfromanywhere.com/rss.xml', {
    headers: REQUEST_HEADERS,
    signal: AbortSignal.timeout(14000),
  });
  if (!res.ok) throw new Error(`RealWorkFromAnywhere HTTP ${res.status}`);
  const xml = await res.text();
  const blocks = xml.match(/<item>[\s\S]*?<\/item>/gi) || [];
  const out: BoardItem[] = [];
  for (const block of blocks) {
    const rawTitle = extractXmlTag(block, 'title');
    const rawLink = extractXmlTag(block, 'link');
    const url = safeHttpUrl(rawLink);
    if (!url || !rawTitle) continue;
    const atIdx = rawTitle.lastIndexOf(' at ');
    const title = atIdx > 0 ? rawTitle.slice(0, atIdx).trim() : rawTitle;
    const company = atIdx > 0 ? rawTitle.slice(atIdx + 4).trim() : null;
    const id = stableNumericId(url);
    out.push({
      source: 'realworkfromanywhere',
      sourceKey: `${SOURCE_PREFIX.realworkfromanywhere}:${id}`,
      id,
      title,
      company,
      url,
      description: extractXmlTag(block, 'description'),
      location: 'Worldwide (Work from anywhere)',
      submittedAt: parseTimestamp(extractXmlTag(block, 'pubDate')),
      salaryText: null,
      budgetMin: 0,
      budgetMax: 0,
      currencyCode: 'USD',
      tags: ['Remote', 'Worldwide'],
      type: 'fixed',
    });
  }
  return out;
}

async function fetchJobspresso(): Promise<BoardItem[]> {
  const res = await fetch('https://jobspresso.co/feed/?post_type=job_listing', {
    headers: REQUEST_HEADERS,
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) throw new Error(`Jobspresso HTTP ${res.status}`);
  const xml = await res.text();
  const blocks = xml.match(/<item>[\s\S]*?<\/item>/gi) || [];
  const out: BoardItem[] = [];
  for (const block of blocks) {
    const title = extractXmlTag(block, 'title');
    const rawLink = extractXmlTag(block, 'link');
    const url = safeHttpUrl(rawLink);
    if (!url || !title) continue;
    const rawCreator = extractXmlTag(block, 'dc:creator');
    const parts = rawCreator.split(/\n|⚲/).map((p) => p.trim()).filter(Boolean);
    const company = parts[0] || null;
    const location = parts[1] || 'Remote';
    const id = stableNumericId(url);
    out.push({
      source: 'jobspresso',
      sourceKey: `${SOURCE_PREFIX.jobspresso}:${id}`,
      id,
      title,
      company,
      url,
      description: extractXmlTag(block, 'description'),
      location,
      submittedAt: parseTimestamp(extractXmlTag(block, 'pubDate')),
      salaryText: null,
      budgetMin: 0,
      budgetMax: 0,
      currencyCode: 'USD',
      tags: ['Remote'],
      type: 'fixed',
    });
  }
  return out;
}

async function fetchPythonOrgJobs(): Promise<BoardItem[]> {
  const res = await fetch('https://www.python.org/jobs/feed/rss/', {
    headers: REQUEST_HEADERS,
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) throw new Error(`Python.org HTTP ${res.status}`);
  const xml = await res.text();
  const blocks = xml.match(/<item>[\s\S]*?<\/item>/gi) || [];
  const out: BoardItem[] = [];
  for (const block of blocks) {
    const rawTitle = extractXmlTag(block, 'title');
    const rawLink = extractXmlTag(block, 'link');
    const url = safeHttpUrl(rawLink);
    if (!url || !rawTitle) continue;
    const parts = rawTitle.split(',').map((s) => s.trim());
    const company = parts.length >= 2 ? parts[parts.length - 1] : null;
    const title = parts.length >= 2 ? parts.slice(0, -1).join(', ') : rawTitle;
    const id = stableNumericId(url);
    out.push({
      source: 'pythonjobs',
      sourceKey: `${SOURCE_PREFIX.pythonjobs}:${id}`,
      id,
      title,
      company,
      url,
      description: extractXmlTag(block, 'description'),
      location: 'Remote / Listed on Python.org',
      submittedAt: parseTimestamp(extractXmlTag(block, 'pubDate')),
      salaryText: null,
      budgetMin: 0,
      budgetMax: 0,
      currencyCode: 'USD',
      tags: ['Python'],
      type: 'fixed',
    });
  }
  return out;
}

async function fetchFourDayWeek(): Promise<BoardItem[]> {
  const res = await fetch('https://4dayweek.io/api', {
    headers: REQUEST_HEADERS,
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) throw new Error(`4DayWeek HTTP ${res.status}`);
  const data = (await res.json()) as {
    jobs?: Array<{
      id_str?: string;
      title?: string;
      url?: string;
      description?: string;
      is_remote?: boolean;
      location_original?: string;
      location_country?: string;
      posted?: number;
      company_name?: string;
      company?: { remote_level?: string };
      filters?: Array<{ label?: string }>;
    }>;
  };
  const out: BoardItem[] = [];
  for (const j of data.jobs || []) {
    const offersRemote = Boolean(j.is_remote) || /remote/i.test(j.company?.remote_level || '');
    if (!offersRemote) continue;
    const url = safeHttpUrl(j.url);
    if (!url || !j.title) continue;
    const id = stableNumericId(j.id_str || url);
    out.push({
      source: 'fourdayweek',
      sourceKey: `${SOURCE_PREFIX.fourdayweek}:${id}`,
      id,
      title: stripHtml(j.title),
      company: j.company_name ? stripHtml(j.company_name) : null,
      url,
      description: stripHtml(j.description || ''),
      location: j.location_original || j.location_country || 'Remote',
      submittedAt: parseTimestamp(j.posted),
      salaryText: null,
      budgetMin: 0,
      budgetMax: 0,
      currencyCode: 'USD',
      tags: (j.filters || []).map((f) => f.label || '').filter(Boolean).slice(0, 12),
      type: 'fixed',
    });
  }
  return out;
}

// Hacker News থ্রেড আইডি ৬ ঘণ্টার জন্য ক্যাশ করা হয়
let hnThreadsCache: { loadedAt: number; storyIds: string[] } = { loadedAt: 0, storyIds: [] };

async function fetchHackerNewsJobs(): Promise<BoardItem[]> {
  const sixHours = 6 * 60 * 60 * 1000;
  if (hnThreadsCache.storyIds.length === 0 || Date.now() - hnThreadsCache.loadedAt > sixHours) {
    const [flRes, hireRes] = await Promise.allSettled([
      fetch(
        'https://hn.algolia.com/api/v1/search_by_date?query=%22Freelancer%3F%20Seeking%20freelancer%22&tags=story&hitsPerPage=1',
        { headers: REQUEST_HEADERS, signal: AbortSignal.timeout(10000) },
      ).then((r) => r.json() as Promise<{ hits?: Array<{ objectID?: string }> }>),
      fetch(
        'https://hn.algolia.com/api/v1/search_by_date?query=%22Ask%20HN%3A%20Who%20is%20hiring%22&tags=story&hitsPerPage=1',
        { headers: REQUEST_HEADERS, signal: AbortSignal.timeout(10000) },
      ).then((r) => r.json() as Promise<{ hits?: Array<{ objectID?: string }> }>),
    ]);
    const ids: string[] = [];
    if (flRes.status === 'fulfilled' && flRes.value.hits?.[0]?.objectID) {
      ids.push(flRes.value.hits[0].objectID);
    }
    if (hireRes.status === 'fulfilled' && hireRes.value.hits?.[0]?.objectID) {
      ids.push(hireRes.value.hits[0].objectID);
    }
    hnThreadsCache = { loadedAt: Date.now(), storyIds: ids };
  }

  if (hnThreadsCache.storyIds.length === 0) return [];

  const commentRes = await Promise.allSettled(
    hnThreadsCache.storyIds.map(async (sid) => {
      const url = `https://hn.algolia.com/api/v1/search_by_date?tags=comment,story_${sid}&hitsPerPage=100`;
      const res = await fetch(url, { headers: REQUEST_HEADERS, signal: AbortSignal.timeout(10000) });
      if (!res.ok) throw new Error(`HN HTTP ${res.status}`);
      return res.json() as Promise<{
        hits?: Array<{
          objectID?: string;
          parent_id?: number;
          story_id?: number;
          comment_text?: string;
          created_at_i?: number;
        }>;
      }>;
    }),
  );

  const out: BoardItem[] = [];
  for (const r of commentRes) {
    if (r.status !== 'fulfilled') continue;
    for (const c of r.value.hits || []) {
      // শুধু টপ-লেভেল জব পোস্ট রাখা হয় (রিপ্লাই বাদ)
      if (!c.objectID || !c.comment_text || c.parent_id !== c.story_id) continue;
      const text = stripHtml(c.comment_text);
      if (text.length < 40) continue;
      // ফ্রীল্যান্সারদের নিজের "SEEKING WORK" পোস্ট বাদ দিয়ে শুধু ক্লায়েন্ট পোস্ট রাখি
      const head = text.slice(0, 80).toUpperCase();
      if (head.includes('SEEKING WORK')) continue;
      const firstLine = text.split('\n')[0].trim().slice(0, 110);
      const id = Number(c.objectID) || stableNumericId(c.objectID);
      const url = `https://news.ycombinator.com/item?id=${c.objectID}`;
      out.push({
        source: 'hackernews',
        sourceKey: `${SOURCE_PREFIX.hackernews}:${id}`,
        id,
        title: firstLine || 'Hacker News Hiring Post',
        company: null,
        url,
        description: text,
        location: /remote/i.test(text) ? 'Remote' : 'Listed in post',
        submittedAt: parseTimestamp(c.created_at_i),
        salaryText: null,
        budgetMin: 0,
        budgetMax: 0,
        currencyCode: 'USD',
        tags: ['Direct Email/Link Apply', 'Hacker News'],
        type: 'fixed',
      });
    }
  }
  return out;
}

// Workable গ্লোবাল ATS ক্যাশ (রেট-লিমিট এড়াতে ২০ মিনিট ইন-মেমোরি ক্যাশ + 429 কুলডাউন)
const workableCache = new Map<string, { at: number; items: BoardItem[] }>();
const WORKABLE_CACHE_TTL_MS = 20 * 60 * 1000;
let workableCooldownUntil = 0;

function pickSearchQueries(filters: JobFilters, maxQueries: number): string[] {
  const candidates = filters.includeKeywords.length > 0
    ? filters.includeKeywords
    : filters.skills.map((s) => s.name);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of candidates) {
    const q = raw.trim().toLowerCase();
    // 'web scraping' ইতিমধ্যে 'scraping' ও 'python web scraping' কভার করে, তাই বাকি সব মূল স্কিল নেওয়া হয়
    if (!q || q === 'scraping' || (q === 'python web scraping' && seen.has('web scraping')) || seen.has(q)) {
      continue;
    }
    seen.add(q);
    out.push(q);
    if (out.length >= maxQueries) break;
  }
  return out;
}

/**
 * Workable গ্লোবাল ATS (হাজার হাজার কোম্পানির ডাইরেক্ট ১-পেজ Easy Apply ফর্ম) থেকে
 * ইউজারের আসল কিওয়ার্ড দিয়ে রিমোট জব খুঁজে আনে।
 */
async function fetchWorkable(filters: JobFilters): Promise<BoardItem[]> {
  const queries = pickSearchQueries(filters, 8);
  if (queries.length === 0) return [];
  const cacheKey = `${filters.language || 'all'}|${queries.join(',')}`;
  const cached = workableCache.get(cacheKey);
  if (cached && Date.now() - cached.at < WORKABLE_CACHE_TTL_MS) {
    return cached.items;
  }
  if (Date.now() < workableCooldownUntil) {
    return cached?.items || [];
  }

  const out: BoardItem[] = [];
  const seen = new Set<string>();
  let okCalls = 0;

  // রেট-লিমিট এড়াতে একসাথে burst না করে একে একে হালকা বিরতিতে কল করা হয়
  for (let i = 0; i < queries.length; i += 1) {
    const q = queries[i];
    if (i > 0) await new Promise((r) => setTimeout(r, 850));
    try {
      const url = `https://jobs.workable.com/api/v1/jobs?query=${encodeURIComponent(q)}&workplace=remote`;
      const res = await fetch(url, {
        headers: REQUEST_HEADERS,
        signal: AbortSignal.timeout(12000),
      });
      if (res.status === 429) {
        // থ্রটল হলে ১০ মিনিটের বিরতি দিয়ে আগের সংগৃহীত জবগুলো রাখা হয়
        workableCooldownUntil = Date.now() + 10 * 60 * 1000;
        break;
      }
      if (!res.ok) continue;
      const data = (await res.json()) as {
        jobs?: Array<{
          id?: string;
          title?: string;
          description?: string;
          url?: string;
          language?: string;
          locations?: string[];
          location?: { countryName?: string | null } | null;
          created?: string;
          updated?: string;
          company?: { title?: string | null } | null;
          department?: string | null;
        }>;
      };
      okCalls += 1;
      for (const j of data.jobs || []) {
        const jobUrl = safeHttpUrl(j.url);
        if (!jobUrl || !j.title || seen.has(jobUrl)) continue;
        if (
          filters.language &&
          filters.language !== 'all' &&
          j.language &&
          j.language.toLowerCase() !== filters.language.toLowerCase()
        ) {
          continue;
        }
        const locs = Array.isArray(j.locations) ? j.locations : [];
        const isRemote =
          locs.some((l) => /telecommute|remote|worldwide|anywhere/i.test(l)) ||
          /remote/i.test(j.title);
        if (!isRemote) continue;
        seen.add(jobUrl);
        const id = stableNumericId(j.id || jobUrl);
        const locationText = j.location?.countryName
          ? `Remote — ${j.location.countryName}`
          : locs.filter((l) => !/telecommute/i.test(l)).slice(0, 2).join(', ') || 'Remote';
        out.push({
          source: 'workable',
          sourceKey: `${SOURCE_PREFIX.workable}:${id}`,
          id,
          title: stripHtml(j.title),
          company: j.company?.title ? stripHtml(j.company.title) : null,
          url: jobUrl,
          description: stripHtml(j.description || ''),
          location: locationText,
          submittedAt: parseTimestamp(j.created || j.updated),
          salaryText: null,
          budgetMin: 0,
          budgetMax: 0,
          currencyCode: 'USD',
          tags: ['Direct Apply', ...(j.department ? [stripHtml(j.department)] : [])],
          type: 'fixed',
        });
      }
    } catch {
      // একক কিওয়ার্ড ব্যর্থ হলে পরের কিওয়ার্ডে এগোয়
    }
  }

  if (okCalls > 0) {
    workableCache.set(cacheKey, { at: Date.now(), items: out });
  } else if (cached) {
    return cached.items;
  }
  return out;
}

/** GetOnBoard পাবলিক রিমোট জব API থেকে কিওয়ার্ড-ভিত্তিক জব আনে */
async function fetchGetOnBoard(filters: JobFilters): Promise<BoardItem[]> {
  const queries = pickSearchQueries(filters, 8);
  if (queries.length === 0) return [];
  const settled = await Promise.allSettled(
    queries.map(async (q) => {
      const url = `https://www.getonbrd.com/api/v0/search/jobs?query=${encodeURIComponent(q)}&per_page=20`;
      const res = await fetch(url, {
        headers: REQUEST_HEADERS,
        signal: AbortSignal.timeout(12000),
      });
      if (!res.ok) throw new Error(`GetOnBoard HTTP ${res.status}`);
      const json = (await res.json()) as {
        data?: Array<{
          id?: string;
          links?: { public_url?: string };
          attributes?: {
            title?: string;
            description?: string;
            functions?: string;
            remote?: boolean;
            lang?: string;
            min_salary?: number | null;
            max_salary?: number | null;
            published_at?: number;
            countries?: string[];
            category_name?: string;
            company?: { data?: { attributes?: { name?: string } } };
          };
        }>;
      };
      return json.data || [];
    }),
  );

  const out: BoardItem[] = [];
  const seen = new Set<string>();
  let okCount = 0;
  let firstErr: string | null = null;
  for (const r of settled) {
    if (r.status === 'fulfilled') {
      okCount += 1;
      for (const item of r.value) {
        const a = item.attributes;
        const jobUrl = safeHttpUrl(item.links?.public_url);
        if (!a?.title || !jobUrl || seen.has(jobUrl)) continue;
        if (!a.remote) continue;
        if (
          filters.language &&
          filters.language !== 'all' &&
          a.lang &&
          a.lang.toLowerCase() !== filters.language.toLowerCase()
        ) {
          continue;
        }
        seen.add(jobUrl);
        const id = stableNumericId(item.id || jobUrl);
        const sMin = Number(a.min_salary || 0);
        const sMax = Number(a.max_salary || 0);
        const salaryText =
          sMin > 0 || sMax > 0
            ? `USD ${Math.round(sMin || sMax).toLocaleString('en-US')}${sMax > sMin && sMin > 0 ? `–${Math.round(sMax).toLocaleString('en-US')}` : ''}/mo`
            : null;
        out.push({
          source: 'getonbrd',
          sourceKey: `${SOURCE_PREFIX.getonbrd}:${id}`,
          id,
          title: stripHtml(a.title),
          company: a.company?.data?.attributes?.name || null,
          url: jobUrl,
          description: stripHtml(`${a.description || ''}\n${a.functions || ''}`),
          location: Array.isArray(a.countries) && a.countries.length > 0 ? a.countries.join(', ') : 'Remote',
          submittedAt: parseTimestamp(a.published_at),
          salaryText,
          budgetMin: sMin,
          budgetMax: sMax || sMin,
          currencyCode: 'USD',
          tags: ['Remote', ...(a.category_name ? [a.category_name] : [])],
          type: 'fixed',
        });
      }
    } else if (!firstErr) {
      firstErr = (r.reason as Error)?.message || 'GetOnBoard failed';
    }
  }
  if (okCount === 0 && firstErr) throw new Error(firstErr);
  return out;
}

/** Landing.jobs রিমোট টেক জব API থেকে ডাইরেক্ট অ্যাপ্লাই জব আনে */
async function fetchLandingJobs(): Promise<BoardItem[]> {
  const res = await fetch('https://landing.jobs/api/v1/jobs?remote=true&limit=50', {
    headers: REQUEST_HEADERS,
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) throw new Error(`Landing.jobs HTTP ${res.status}`);
  const arr = (await res.json()) as Array<{
    id?: number;
    title?: string;
    url?: string;
    role_description?: string;
    main_requirements?: string;
    published_at?: string;
    created_at?: string;
    currency_code?: string;
    tags?: string[];
    remote?: boolean;
  }>;
  const out: BoardItem[] = [];
  for (const j of Array.isArray(arr) ? arr : []) {
    if (!j.remote || !j.title) continue;
    const jobUrl = safeHttpUrl(j.url);
    if (!jobUrl) continue;
    const id = Number.isInteger(j.id) ? Number(j.id) : stableNumericId(jobUrl);
    out.push({
      source: 'landingjobs',
      sourceKey: `${SOURCE_PREFIX.landingjobs}:${id}`,
      id,
      title: stripHtml(j.title),
      company: null,
      url: jobUrl,
      description: stripHtml(`${j.role_description || ''}\n${j.main_requirements || ''}`),
      location: 'Remote',
      submittedAt: parseTimestamp(j.published_at || j.created_at),
      salaryText: null,
      budgetMin: 0,
      budgetMax: 0,
      currencyCode: (j.currency_code || 'EUR').toUpperCase(),
      tags: Array.isArray(j.tags) ? j.tags.slice(0, 8) : [],
      type: 'fixed',
    });
  }
  return out;
}

/** NoDesk কিউরেটেড রিমোট জব RSS ফিড */
async function fetchNoDesk(): Promise<BoardItem[]> {
  const res = await fetch('https://nodesk.co/remote-jobs/index.xml', {
    headers: REQUEST_HEADERS,
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) throw new Error(`NoDesk HTTP ${res.status}`);
  const xml = await res.text();
  const blocks = xml.match(/<item>[\s\S]*?<\/item>/gi) || [];
  const out: BoardItem[] = [];
  for (const block of blocks) {
    const rawTitle = extractXmlTag(block, 'title');
    const rawLink = extractXmlTag(block, 'link');
    const jobUrl = safeHttpUrl(rawLink);
    if (!jobUrl || !rawTitle) continue;
    const atIdx = rawTitle.lastIndexOf(' at ');
    const title = atIdx > 0 ? rawTitle.slice(0, atIdx).trim() : rawTitle;
    const company = atIdx > 0 ? rawTitle.slice(atIdx + 4).trim() : null;
    const id = stableNumericId(jobUrl);
    out.push({
      source: 'nodesk',
      sourceKey: `${SOURCE_PREFIX.nodesk}:${id}`,
      id,
      title: stripHtml(title),
      company: company ? stripHtml(company) : null,
      url: jobUrl,
      description: stripHtml(extractXmlTag(block, 'description')),
      location: 'Remote',
      submittedAt: parseTimestamp(extractXmlTag(block, 'pubDate')),
      salaryText: null,
      budgetMin: 0,
      budgetMax: 0,
      currencyCode: 'USD',
      tags: ['Remote'],
      type: 'fixed',
    });
  }
  return out;
}

/**
 * ১৬টি রিমোট/ফ্রিল্যান্স/ATS জব বোর্ড থেকে একসাথে নিরাপদভাবে জব সংগ্রহ ও কঠোর স্কিল-ম্যাচিং করে।
 * (Freelancer + Truelancer সহ মোট ১৮টি লাইভ সাইট, Upwork সম্পূর্ণ বাদ।)
 */
export async function fetchAndMatchRemoteBoardJobs(
  filters: JobFilters,
  sentExternalKeys: Set<string>,
  deliveryHistory: DeliveryRecord[],
): Promise<{
  fetchedCount: number;
  bySource: Record<string, { fetched: number; matched: number }>;
  jobs: MatchedJob[];
  warnings: string[];
}> {
  const runners: Array<[JobSource, () => Promise<BoardItem[]>]> = [
    ['remotive', fetchRemotive],
    ['remoteok', fetchRemoteOK],
    ['weworkremotely', fetchWeWorkRemotely],
    ['himalayas', fetchHimalayas],
    ['workingnomads', fetchWorkingNomads],
    ['jobicy', fetchJobicy],
    ['arbeitnow', fetchArbeitnow],
    ['realworkfromanywhere', fetchRealWorkFromAnywhere],
    ['jobspresso', fetchJobspresso],
    ['pythonjobs', fetchPythonOrgJobs],
    ['fourdayweek', fetchFourDayWeek],
    ['hackernews', fetchHackerNewsJobs],
    ['workable', () => fetchWorkable(filters)],
    ['getonbrd', () => fetchGetOnBoard(filters)],
    ['landingjobs', fetchLandingJobs],
    ['nodesk', fetchNoDesk],
  ];

  const settled = await Promise.allSettled(runners.map(([, fn]) => fn()));
  const bySource: Record<string, { fetched: number; matched: number }> = {};
  const warnings: string[] = [];
  const rawItems: BoardItem[] = [];
  const seenUrls = new Set<string>();

  for (let i = 0; i < runners.length; i += 1) {
    const [src] = runners[i];
    const result = settled[i];
    if (result.status === 'fulfilled') {
      bySource[src] = { fetched: result.value.length, matched: 0 };
      for (const item of result.value) {
        const keyUrl = item.url.toLowerCase();
        if (seenUrls.has(keyUrl) || isUpworkUrl(item.url)) continue;
        seenUrls.add(keyUrl);
        rawItems.push(item);
      }
    } else {
      bySource[src] = { fetched: 0, matched: 0 };
      warnings.push(`${src}: ${(result.reason as Error)?.message || 'failed'}`);
    }
  }

  const deliveryMap = new Map<string, number>();
  for (const rec of deliveryHistory) {
    if (rec.status === 'sent' && rec.sourceKey && !deliveryMap.has(rec.sourceKey)) {
      deliveryMap.set(rec.sourceKey, rec.sentAt);
    }
  }

  const jobs: MatchedJob[] = [];

  for (const item of rawItems) {
    // ৭ দিনের আগের কোনো জব নেওয়া হবে না
    if (!isWithinMaxAge(item.submittedAt)) continue;

    const fullHay = normalizeForMatch(`${item.title}\n${item.description}`);
    if (hasExcludedKeyword(fullHay, filters.excludeKeywords)) continue;
    if (hasIrrelevantRoleNoise(item.title, item.description)) continue;

    // রিমোট জব বোর্ডে শুধু জব টাইটেলেই কঠোরভাবে নিশ ও কিওয়ার্ড মিলানো হয়,
    // যাতে সফটওয়্যার ইঞ্জিনিয়ার / সেলস / কাস্টমার সার্ভিস টাইপের অপ্রাসঙ্গিক জব বাদ পড়ে।
    const nicheMatch = isStrictTargetJobMatch(
      item.title,
      item.description,
      filters.includeKeywords,
      { titleOnly: true },
    );
    if (!nicheMatch.matched) continue;

    const matchedKeywords = nicheMatch.matchedKeywords;
    const matchedSkills = filters.skills
      .filter((sk) => matchSkillInTitle(item.title, sk.name))
      .map((sk) => sk.name);

    bySource[item.source].matched += 1;

    jobs.push({
      id: item.id,
      source: item.source,
      sourceKey: item.sourceKey,
      company: item.company,
      budgetLabelOverride: item.salaryText,
      title: item.company ? `${item.title} — ${item.company}` : item.title,
      url: item.url,
      description: item.description,
      previewDescription: item.description.slice(0, 260),
      type: item.type,
      currency: { code: item.currencyCode, sign: item.currencyCode === 'USD' ? '$' : `${item.currencyCode} `, exchangeRate: 1 },
      budgetMin: item.budgetMin,
      budgetMax: item.budgetMax,
      budgetMinUsd: item.budgetMin,
      budgetMaxUsd: item.budgetMax,
      hourlyCommitmentHours: null,
      hourlyCommitmentInterval: null,
      bidCount: 0,
      bidAvg: null,
      submittedAt: item.submittedAt,
      updatedAt: item.submittedAt,
      language: 'en',
      local: false,
      country: item.location || 'Worldwide',
      countryCode: null,
      paymentVerified: null,
      depositMade: null,
      featured: false,
      urgent: false,
      nda: false,
      sealed: false,
      requiredSkills: item.tags.slice(0, 10).map((t, idx) => ({ id: idx + 1, name: t, seoUrl: t.toLowerCase() })),
      matchedSkills,
      matchedKeywords,
      sentToTelegramAt: sentExternalKeys.has(item.sourceKey)
        ? deliveryMap.get(item.sourceKey) || Math.floor(Date.now() / 1000)
        : null,
    });
  }

  return { fetchedCount: rawItems.length, bySource, jobs, warnings };
}
