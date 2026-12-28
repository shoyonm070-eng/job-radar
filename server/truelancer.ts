/**
 * server/truelancer.ts
 * --------------------------------------------------------------------------
 * Truelancer.com এর অফিসিয়াল পাবলিক JSON API থেকে অ্যাক্টিভ প্রজেক্ট সংগ্রহ,
 * ডিটেইল ডেটা (দেশ ও পেমেন্ট ভেরিফাইড) আনা এবং স্ট্রিক্ট কিওয়ার্ড ম্যাচিং মডিউল।
 *
 * নিরাপত্তা ও একাউন্ট সুরক্ষা:
 *  - কোনো লগইন, কুকি বা ব্রাউজার অটোমেশন ছাড়াই পাবলিক API ব্যবহার করে
 *  - আপনার ল্যাপটপে লগইন থাকা একাউন্টের সাথে এর কোনো সম্পর্ক নেই
 *  - ডিটেইল কল কমানোর জন্য প্রি-ফিল্টার ও ৩০ মিনিটের ইন-মেমোরি ক্যাশ ব্যবহৃত হয়
 */

import type { DeliveryRecord, JobFilters, MatchedJob, SkillItem } from '../src/types.ts';
import { TRUELANCER_API_ORIGIN, TRUELANCER_SITE_ORIGIN } from './config.ts';
import {
  hasExcludedKeyword,
  hasIrrelevantRoleNoise,
  isStrictTargetJobMatch,
  isWithinMaxAge,
  matchSkillInTitle,
  normalizeForMatch,
  stripHtml,
} from './keywords.ts';

/** Truelancer লিস্ট API থেকে আসা সংক্ষিপ্ত প্রজেক্ট */
export interface RawTruelancerListItem {
  id: number;
  title?: string;
  description?: string;
  link?: string;
  budget?: number;
  currency?: string;
  jobtype?: number;
  displayjobtype?: { displayvalue?: string };
  total_proposals?: number;
  created_at?: string;
  featured?: number;
  addon_urgent?: number;
  addon_nda?: number;
  addon_private?: number;
  addon_location?: number;
  country_code?: string | null;
  countryObj?: { name?: string | null; code?: string | null } | null;
  skills?: Array<{ id?: number; name?: string; tag?: string; tagName?: string }>;
  jobstatus?: { actualvalue?: number; displayvalue?: string };
  publicStatusName?: { actualvalue?: number; displayvalue?: string };
}

/** Truelancer ডিটেইল API (/projects/:id) থেকে আসা সম্পূর্ণ প্রজেক্ট */
interface RawTruelancerDetail {
  id: number;
  title?: string;
  description?: string;
  plink?: string;
  budget?: number;
  currency?: string;
  displayjobtype?: { displayvalue?: string };
  total_proposals?: number;
  created_at?: string;
  featured?: number;
  isfeatured?: boolean;
  addon_urgent?: number;
  addon_nda?: number;
  addon_location?: number | boolean;
  payment_verified?: boolean;
  countryObj?: { name?: string | null; code?: string | null } | null;
  user?: {
    country?: { name?: string | null; code?: string | null } | null;
    city?: string | null;
    verified?: string | null;
  } | null;
  skills?: Array<{ id?: number; name?: string; tag?: string; tagName?: string }>;
}

// Truelancer ডিটেইল রেসপন্স ৩০ মিনিটের জন্য ক্যাশ করা হয় যাতে অপ্রয়োজনীয় কল না যায়
const DETAIL_CACHE_TTL_MS = 30 * 60 * 1000;
const detailCache = new Map<number, { loadedAt: number; detail: RawTruelancerDetail }>();

// সাধারণ মুদ্রা থেকে আনুমানিক USD রূপান্তর হার (Truelancer API তে exchange_rate থাকে না)
const CURRENCY_SIGN: Record<string, string> = {
  USD: '$',
  INR: '₹',
  EUR: '€',
  GBP: '£',
  AUD: 'A$',
  CAD: 'C$',
  SGD: 'S$',
  AED: 'AED ',
  BDT: '৳',
  PKR: 'Rs ',
  PHP: '₱',
};

const USD_RATE: Record<string, number> = {
  USD: 1,
  INR: 0.0118,
  EUR: 1.08,
  GBP: 1.27,
  AUD: 0.65,
  CAD: 0.72,
  SGD: 0.74,
  AED: 0.272,
  BDT: 0.0084,
  PKR: 0.0036,
  PHP: 0.017,
};

/** নিরাপদ Truelancer.com প্রজেক্ট URL যাচাই করে */
function safeTruelancerUrl(rawUrl: unknown, id: number): string {
  if (typeof rawUrl === 'string' && rawUrl.startsWith(`${TRUELANCER_SITE_ORIGIN}/`)) {
    try {
      const parsed = new URL(rawUrl);
      if (parsed.origin === TRUELANCER_SITE_ORIGIN) {
        return parsed.toString();
      }
    } catch {
      // নিচে ফলব্যাক ব্যবহার করা হবে
    }
  }
  return `${TRUELANCER_SITE_ORIGIN}/freelance-project/${id}`;
}

/** সব ইউনিক কিওয়ার্ড রাখে (সর্বোচ্চ ১০টি) যাতে কোনো নির্দিষ্ট কিওয়ার্ড স্কিপ না হয় */
function buildSearchQueries(keywords: string[]): string[] {
  const seen = new Set<string>();
  const queries: string[] = [];
  for (const raw of keywords) {
    const clean = raw.trim().toLowerCase();
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    queries.push(clean);
    if (queries.length >= 10) break;
  }
  return queries;
}

/** একটি লিস্ট পেজ আনে */
async function fetchTruelancerPage(query?: string, page = 1): Promise<RawTruelancerListItem[]> {
  const params = new URLSearchParams();
  params.set('page', String(page));
  if (query) params.set('q', query);

  const url = `${TRUELANCER_API_ORIGIN}/api/v1/projects?${params.toString()}`;
  const res = await fetch(url, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) {
    throw new Error(`Truelancer API returned HTTP ${res.status}`);
  }
  const data = (await res.json()) as {
    status?: number;
    projects?: { data?: RawTruelancerListItem[] };
  };
  if (data.status !== 1 || !Array.isArray(data.projects?.data)) {
    throw new Error('Unexpected Truelancer API response');
  }
  return data.projects.data;
}

/** নির্দিষ্ট প্রজেক্টের ডিটেইল ডেটা আনে (ক্যাশসহ) */
async function fetchTruelancerDetail(id: number): Promise<RawTruelancerDetail | null> {
  const cached = detailCache.get(id);
  if (cached && Date.now() - cached.loadedAt < DETAIL_CACHE_TTL_MS) {
    return cached.detail;
  }
  try {
    const res = await fetch(`${TRUELANCER_API_ORIGIN}/api/v1/projects/${id}`, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { status?: number; job?: RawTruelancerDetail };
    if (data.status !== 1 || !data.job) return null;
    detailCache.set(id, { loadedAt: Date.now(), detail: data.job });
    // মেমোরি সীমিত রাখা
    if (detailCache.size > 400) {
      const firstKey = detailCache.keys().next().value;
      if (typeof firstKey === 'number') detailCache.delete(firstKey);
    }
    return data.job;
  } catch {
    return null;
  }
}

/** প্রজেক্টটি ওপেন/অ্যাক্টিভ কিনা যাচাই করে */
function isOpenProject(item: RawTruelancerListItem): boolean {
  const statusVal = item.publicStatusName?.actualvalue ?? item.jobstatus?.actualvalue;
  if (typeof statusVal === 'number') return statusVal === 2;
  return true;
}

/** ছোট ব্যাচে (concurrency limit সহ) প্রজেক্ট ডিটেইল আনে যাতে API-তে চাপ না পড়ে */
async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = [];
  for (let i = 0; i < items.length; i += concurrency) {
    const batch = items.slice(i, i + concurrency);
    const settled = await Promise.all(batch.map(fn));
    results.push(...settled);
    if (i + concurrency < items.length) {
      await new Promise((r) => setTimeout(r, 120));
    }
  }
  return results;
}

/** ISO তারিখকে নিরাপদভাবে Unix সেকেন্ডে রূপান্তর করে */
function parseIsoToUnix(iso?: string): number {
  if (!iso) return Math.floor(Date.now() / 1000);
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return Math.floor(Date.now() / 1000);
  return Math.floor(ms / 1000);
}

/**
 * Truelancer.com থেকে লেটেস্ট ও কিওয়ার্ড-ভিত্তিক প্রজেক্ট এনে
 * ফিল্টার করে MatchedJob তালিকায় রূপান্তর করে।
 */
const EXTRA_TL_FOCUS_QUERIES = [
  'web scraping',
  'data scraping',
  'data extraction',
  'playwright',
  'selenium',
  'web automation',
  'browser automation',
  'email scraping',
  'email list',
  'b2b lead',
  'lead generation',
  'automation',
];

export async function fetchAndMatchTruelancerJobs(
  filters: JobFilters,
  sentTruelancerIds: number[],
  deliveryHistory: DeliveryRecord[],
): Promise<{ fetchedCount: number; jobs: MatchedJob[] }> {
  const querySet = new Set<string>();
  const queries: string[] = [];
  for (const raw of [...buildSearchQueries(filters.includeKeywords), ...EXTRA_TL_FOCUS_QUERIES]) {
    const clean = raw.trim().toLowerCase();
    if (!clean || querySet.has(clean)) continue;
    querySet.add(clean);
    queries.push(clean);
    if (queries.length >= 20) break;
  }
  const tasks: Array<Promise<RawTruelancerListItem[]>> = [
    fetchTruelancerPage(undefined, 1),
    fetchTruelancerPage(undefined, 2),
    fetchTruelancerPage(undefined, 3),
    fetchTruelancerPage(undefined, 4),
    ...queries.flatMap((q) => [fetchTruelancerPage(q, 1), fetchTruelancerPage(q, 2)]),
  ];

  const settled = await Promise.allSettled(tasks);
  const byId = new Map<number, RawTruelancerListItem>();
  let successCount = 0;
  let firstError: string | null = null;

  for (const res of settled) {
    if (res.status === 'fulfilled') {
      successCount += 1;
      for (const item of res.value) {
        if (item && Number.isInteger(item.id) && isOpenProject(item) && !byId.has(item.id)) {
          byId.set(item.id, item);
        }
      }
    } else if (!firstError) {
      firstError = (res.reason as Error)?.message || 'Truelancer fetch failed';
    }
  }

  if (successCount === 0 && firstError) {
    throw new Error(firstError);
  }

  const allItems = Array.from(byId.values());
  const skillNamesLower = filters.skills.map((s) => s.name.trim().toLowerCase()).filter(Boolean);

  // ধাপ ১: দ্রুত প্রি-ফিল্টার — ৭ দিনের ভেতরের জব, নয়েজমুক্ত, এবং স্কিল/বিবরণে আসল নিশের ইঙ্গিত থাকলেই ডিটেইল আনা হবে
  const candidates = allItems.filter((item) => {
    const createdAt = parseIsoToUnix(item.created_at);
    if (!isWithinMaxAge(createdAt)) return false;

    const title = item.title || '';
    const preview = stripHtml(item.description || '');
    const skillsText = (item.skills || [])
      .map((s) => `${s.tagName || ''} ${s.name || ''}`)
      .join(' ');
    const normSkills = normalizeForMatch(skillsText);

    if (hasExcludedKeyword(normalizeForMatch(`${title}\n${preview}`), filters.excludeKeywords)) {
      return false;
    }
    if (hasIrrelevantRoleNoise(title, preview)) {
      return false;
    }
    if (skillNamesLower.length === 0) {
      return isStrictTargetJobMatch(title, preview, filters.includeKeywords).matched;
    }
    const hasSkill = filters.skills.some((sk) => {
      const skNorm = normalizeForMatch(sk.name);
      return matchSkillInTitle(title, sk.name) || (skNorm && normSkills.includes(skNorm));
    });
    if (!hasSkill) return false;
    // প্রি-ফিল্টারে শুধু টাইটেল/প্রিভিউ/স্ক্র্যাপিং ট্যাগ দিয়ে সম্ভাব্য ক্যান্ডিডেট রাখে (পূর্ণ যাচাই ডিটেইল আসার পর)
    const hasCoreTag =
      normSkills.includes('web scraping') ||
      normSkills.includes('data scraping') ||
      normSkills.includes('data extraction') ||
      normSkills.includes('web crawling') ||
      normSkills.includes('scrapy') ||
      normSkills.includes('beautifulsoup') ||
      normSkills.includes('selenium') ||
      normSkills.includes('playwright') ||
      normSkills.includes('puppeteer') ||
      normSkills.includes('data mining') ||
      normSkills.includes('data entry') ||
      normSkills.includes('quickbooks');
    return hasCoreTag || isStrictTargetJobMatch(title, preview, filters.includeKeywords).matched;
  });

  // সর্বোচ্চ ১২০টি সম্ভাব্য ক্যান্ডিডেটের ডিটেইল আনা হয় যাতে কোনো ম্যাচিং জব স্কিপ না হয়
  candidates.sort((a, b) => parseIsoToUnix(b.created_at) - parseIsoToUnix(a.created_at));
  const detailTargets = candidates.slice(0, 120);

  const enrichedPairs = await mapWithConcurrency(detailTargets, 5, async (item) => {
    const detail = await fetchTruelancerDetail(item.id);
    return { item, detail };
  });

  const sentSet = new Set(sentTruelancerIds);
  const deliveryMap = new Map<number, number>();
  for (const rec of deliveryHistory) {
    if (rec.status === 'sent' && rec.source === 'truelancer' && !deliveryMap.has(rec.jobId)) {
      deliveryMap.set(rec.jobId, rec.sentAt);
    }
  }

  const matched: MatchedJob[] = [];

  for (const { item, detail } of enrichedPairs) {
    const title = (detail?.title || item.title || '').trim();
    if (!title) continue;

    // ৭ দিনের আগের কোনো জব নেওয়া হবে না
    const submittedAt = parseIsoToUnix(detail?.created_at || item.created_at);
    if (!isWithinMaxAge(submittedAt)) continue;

    const description = stripHtml(detail?.description || item.description || '');
    const previewDescription = stripHtml(item.description || description.slice(0, 260));
    const normalizedHaystack = normalizeForMatch(`${title}\n${description}`);

    // Exclude keyword ও কোল্ড ইমেইল/কোল্ড কলিং/সফটওয়্যার ইঞ্জিনিয়ার ইত্যাদি নয়েজ ফিল্টার
    if (hasExcludedKeyword(normalizedHaystack, filters.excludeKeywords)) continue;
    if (hasIrrelevantRoleNoise(title, description)) continue;

    // প্রজেক্ট টাইপ (fixed / hourly)
    const rawType = (detail?.displayjobtype?.displayvalue || item.displayjobtype?.displayvalue || '').toLowerCase();
    const type: 'fixed' | 'hourly' = rawType.includes('hour') ? 'hourly' : 'fixed';
    if (filters.projectType !== 'all' && filters.projectType !== type) continue;

    // লোকাল ও আর্জেন্ট/ফিচার্ড ফিল্টার
    const isLocal = Boolean(detail?.addon_location ?? item.addon_location);
    if (filters.excludeLocal && isLocal) continue;

    const featured = Boolean(detail?.featured || detail?.isfeatured || item.featured);
    const urgent = Boolean(detail?.addon_urgent || item.addon_urgent);
    if (filters.urgentOrFeaturedOnly && !featured && !urgent) continue;

    // বাজেট ও মুদ্রা (ডিটেইল API এ আসল মুদ্রা পাওয়া যায়)
    const code = (detail?.currency || item.currency || 'USD').toUpperCase();
    const sign = CURRENCY_SIGN[code] || `${code} `;
    const rawBudget = Number(detail?.budget ?? item.budget ?? 0);
    const exchangeRate = USD_RATE[code] ?? 1;
    const budgetUsd =
      code === 'USD'
        ? rawBudget
        : USD_RATE[code]
          ? rawBudget * exchangeRate
          : Number(item.budget ?? rawBudget);

    if (filters.minBudgetUsd > 0 && budgetUsd < filters.minBudgetUsd) continue;
    if (filters.maxBudgetUsd > 0 && budgetUsd > filters.maxBudgetUsd) continue;

    // সর্বোচ্চ বিড/প্রপোজাল ফিল্টার
    const bidCount = Number(detail?.total_proposals ?? item.total_proposals ?? 0);
    if (filters.maxBids > 0 && bidCount > filters.maxBids) continue;

    // স্কিল ও স্মার্ট কিওয়ার্ড ম্যাচ
    const rawSkills = detail?.skills || item.skills || [];
    const requiredSkills: SkillItem[] = rawSkills
      .filter((s) => typeof s.tagName === 'string' || typeof s.name === 'string')
      .map((s) => ({
        id: Number(s.id || 0),
        name: String(s.tagName || s.name || '').trim(),
        seoUrl: String(s.tag || s.id || ''),
      }));

    const matchedSkillSet = new Set<string>();
    const reqNamesLower = requiredSkills.map((s) => s.name.toLowerCase());
    for (const sk of filters.skills) {
      const skLower = sk.name.toLowerCase();
      if (reqNamesLower.some((rn) => rn === skLower || rn.includes(skLower))) {
        matchedSkillSet.add(sk.name);
      } else if (matchSkillInTitle(title, sk.name)) {
        matchedSkillSet.add(sk.name);
      }
    }
    const matchedSkills = Array.from(matchedSkillSet);
    const minSkillsReq = Math.max(1, filters.minMatchedSkills);

    // কঠোর স্কিল শর্ত: ইউজারের দেওয়া স্কিল না মিললে কোনো জব দেখানো হবে না
    if (filters.skills.length > 0 && matchedSkills.length < minSkillsReq) {
      continue;
    }

    // কঠোর ডেসক্রিপশন-ভিত্তিক যাচাই:
    // শুধুমাত্র Python বা Automation ট্যাগ থাকলে কখনো জব পাঠানো হবে না।
    const nicheMatch = isStrictTargetJobMatch(title, description, filters.includeKeywords);
    if (!nicheMatch.matched) {
      continue;
    }
    const matchedKeywords = nicheMatch.matchedKeywords;

    const countryName =
      detail?.user?.country?.name ||
      detail?.countryObj?.name ||
      item.countryObj?.name ||
      null;
    const rawCountryCode =
      detail?.user?.country?.code ||
      detail?.countryObj?.code ||
      item.countryObj?.code ||
      item.country_code ||
      null;
    const countryCode =
      typeof rawCountryCode === 'string' && rawCountryCode.length === 2
        ? rawCountryCode.toLowerCase()
        : null;

    const paymentVerified =
      typeof detail?.payment_verified === 'boolean' ? detail.payment_verified : null;

    matched.push({
      id: item.id,
      source: 'truelancer',
      title,
      url: safeTruelancerUrl(detail?.plink || item.link, item.id),
      description,
      previewDescription,
      type,
      currency: { code, sign, exchangeRate },
      budgetMin: rawBudget,
      budgetMax: rawBudget,
      budgetMinUsd: budgetUsd,
      budgetMaxUsd: budgetUsd,
      hourlyCommitmentHours: null,
      hourlyCommitmentInterval: null,
      bidCount,
      bidAvg: null,
      submittedAt,
      updatedAt: submittedAt,
      language: 'en',
      local: isLocal,
      country: countryName,
      countryCode,
      paymentVerified,
      // Truelancer এর পাবলিক API তে ডিপোজিট স্ট্যাটাস থাকে না
      depositMade: null,
      featured,
      urgent,
      nda: Boolean(detail?.addon_nda || item.addon_nda),
      sealed: Boolean(item.addon_private),
      requiredSkills,
      matchedSkills,
      matchedKeywords,
      sentToTelegramAt: sentSet.has(item.id)
        ? deliveryMap.get(item.id) || Math.floor(Date.now() / 1000)
        : null,
    });
  }

  return { fetchedCount: allItems.length, jobs: matched };
}
