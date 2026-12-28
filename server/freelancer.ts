/**
 * server/freelancer.ts
 * --------------------------------------------------------------------------
 * Freelancer.com এর পাবলিক REST API থেকে স্কিল তালিকা ও অ্যাক্টিভ প্রজেক্ট আনা
 * এবং ইউজারের স্কিল ও কিওয়ার্ড অনুযায়ী স্ট্রিক্ট ম্যাচিং করার মডিউল।
 */

import type { DeliveryRecord, JobFilters, MatchedJob, SkillItem } from '../src/types.ts';
import { FALLBACK_SKILLS, FREELANCER_API_ORIGIN } from './config.ts';
import {
  hasExcludedKeyword,
  isHighPrecisionSkill,
  matchIncludeKeywords,
  matchSkillInTitle,
  normalizeForMatch,
} from './keywords.ts';

/** Freelancer.com API থেকে আসা কাঁচা প্রজেক্ট অবজেক্টের ধরন */
export interface RawFreelancerProject {
  id: number;
  title?: string;
  seo_url?: string;
  description?: string;
  preview_description?: string;
  type?: string;
  currency?: { code?: string; sign?: string; exchange_rate?: number };
  budget?: { minimum?: number; maximum?: number };
  hourly_project_info?: { commitment?: { hours?: number; interval?: string } } | null;
  bid_stats?: { bid_count?: number; bid_avg?: number | null };
  time_submitted?: number;
  submitdate?: number;
  time_updated?: number;
  language?: string;
  local?: boolean;
  location?: { country?: { name?: string; code?: string } | null } | null;
  owner_info?: {
    city?: string | null;
    country?: { name?: string | null; code?: string | null } | null;
    status?: {
      payment_verified?: boolean | null;
      deposit_made?: boolean | null;
    } | null;
  } | null;
  upgrades?: {
    featured?: boolean;
    urgent?: boolean;
    NDA?: boolean;
    sealed?: boolean;
  };
  jobs?: Array<{ id?: number; name?: string; seo_url?: string }>;
}

// ৬ ঘণ্টার জন্য স্কিল ক্যাটালগ মেমোরিতে ক্যাশ করে রাখা হয়
let cachedSkills: SkillItem[] = FALLBACK_SKILLS;
let skillsLoadedAt = 0;

/** নিরাপদ Freelancer.com প্রজেক্ট লিঙ্ক তৈরি করে */
function safeFreelancerUrl(seoUrl: unknown, fallbackId: number): string {
  if (typeof seoUrl === 'string' && seoUrl.length > 0 && /^[A-Za-z0-9/_-]+$/.test(seoUrl)) {
    return `${FREELANCER_API_ORIGIN}/projects/${seoUrl}`;
  }
  return `${FREELANCER_API_ORIGIN}/projects/${fallbackId}`;
}

/** বাজেটের সংক্ষিপ্ত টেক্সট (লগে দেখানোর জন্য) */
export function formatBudgetSummaryForLog(job: MatchedJob): string {
  const fmt = (n: number) => Math.round(n).toLocaleString('en-US');
  const suffix = job.type === 'hourly' ? '/hr' : '';
  if (job.budgetMin > 0 && job.budgetMax > 0 && job.budgetMax !== job.budgetMin) {
    return `${job.currency.sign}${fmt(job.budgetMin)}–${job.currency.sign}${fmt(job.budgetMax)} ${job.currency.code}${suffix}`;
  }
  return `${job.currency.sign}${fmt(job.budgetMax || job.budgetMin)} ${job.currency.code}${suffix}`;
}

/**
 * Freelancer.com এর ৩,৫০০+ অফিসিয়াল স্কিল তালিকা লোড ও ক্যাশ করে।
 * API সাময়িকভাবে ব্যর্থ হলে FALLBACK_SKILLS ব্যবহার করে।
 */
export async function ensureSkillsCatalog(): Promise<SkillItem[]> {
  const sixHours = 6 * 60 * 60 * 1000;
  if (skillsLoadedAt > 0 && Date.now() - skillsLoadedAt < sixHours && cachedSkills.length > 100) {
    return cachedSkills;
  }
  try {
    const res = await fetch(`${FREELANCER_API_ORIGIN}/api/projects/0.1/jobs/`, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(12000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as {
      status?: string;
      result?: Array<{ id?: number; name?: string; seo_url?: string; category?: { name?: string } }>;
    };
    if (data.status === 'success' && Array.isArray(data.result) && data.result.length > 0) {
      cachedSkills = data.result
        .filter((j) => Number.isInteger(j.id) && typeof j.name === 'string' && j.name.length > 0)
        .map((j) => ({
          id: Number(j.id),
          name: String(j.name),
          seoUrl: typeof j.seo_url === 'string' ? j.seo_url : String(j.id),
          category: j.category?.name,
        }));
      skillsLoadedAt = Date.now();
    }
  } catch (err) {
    console.warn('Could not refresh Freelancer.com skills catalog, using fallback:', (err as Error).message);
  }
  return cachedSkills;
}

/**
 * সব ইউনিক কিওয়ার্ড সার্চ কোয়েরি হিসেবে রাখে (সর্বোচ্চ ১২টি)
 * যাতে কোনো নির্দিষ্ট কিওয়ার্ড ("web scraping", "data scraping" ইত্যাদি) বাদ না পড়ে।
 */
function buildSearchQueries(keywords: string[]): string[] {
  const seen = new Set<string>();
  const queries: string[] = [];
  for (const raw of keywords) {
    const clean = raw.trim().toLowerCase();
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    queries.push(clean);
    if (queries.length >= 12) break;
  }
  return queries;
}

/** Freelancer.com API-তে একটি নির্দিষ্ট সার্চ কোয়েরি পাঠায় */
async function fetchFreelancerQuery(params: URLSearchParams): Promise<RawFreelancerProject[]> {
  const url = `${FREELANCER_API_ORIGIN}/api/projects/0.1/projects/active/?${params.toString()}`;
  const res = await fetch(url, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) {
    throw new Error(`Freelancer.com API returned HTTP ${res.status}`);
  }
  const data = (await res.json()) as {
    status?: string;
    message?: string;
    result?: { projects?: RawFreelancerProject[] };
  };
  if (data.status !== 'success' || !Array.isArray(data.result?.projects)) {
    throw new Error(data.message || 'Unexpected Freelancer.com API response');
  }
  return data.result.projects;
}

/** হাই-প্রিসিশন স্ক্র্যাপিং/অটোমেশন/এক্সট্র্যাকশন স্কিল ID — ব্রড Python/Data Entry জবের ভিড়ে যেন হারিয়ে না যায় */
const PRIORITY_SCRAPING_SKILL_IDS = [95, 1075, 1077, 1040, 1051, 1097, 1679, 1112, 334];

/** ইউজারের মূল ফোকাস (স্ক্র্যাপিং, ওয়েব/ব্রাউজার অটোমেশন, ইমেইল কালেকশন, B2B লিড, ডেটা এন্ট্রি) অনুযায়ী অতিরিক্ত সার্চ কোয়েরি */
const EXTRA_FOCUS_QUERIES = [
  'web scraping',
  'data scraping',
  'scrape',
  'data extraction',
  'python scraping',
  'python automation',
  'web automation',
  'browser automation',
  'playwright',
  'puppeteer',
  'selenium',
  'email scraping',
  'email collection',
  'email list',
  'b2b leads',
  'b2b lead generation',
];

function buildAllFreelancerQueries(userKeywords: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of [...userKeywords, ...EXTRA_FOCUS_QUERIES]) {
    const clean = raw.trim().toLowerCase();
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= 22) break;
  }
  return out;
}

/**
 * নির্বাচিত স্কিল ID, হাই-প্রিসিশন স্ক্র্যাপিং/অটোমেশন স্কিল ID ও মূল কিওয়ার্ড দিয়ে একসাথে
 * একাধিক কোয়েরি চালিয়ে ডুপ্লিকেট বাদ দিয়ে সব লেটেস্ট অ্যাক্টিভ প্রজেক্ট সংগ্রহ করে।
 */
export async function fetchFreelancerProjects(filters: JobFilters): Promise<RawFreelancerProject[]> {
  const makeBaseParams = (
    limit: number,
    sortField: 'time_updated' | 'submitdate' = 'time_updated',
    offset = 0,
    includeLangFilter = true,
  ) => {
    const p = new URLSearchParams();
    p.set('limit', String(limit));
    if (offset > 0) p.set('offset', String(offset));
    p.set('job_details', 'true');
    p.set('full_description', 'true');
    p.set('owner_info', 'true');
    p.set('sort_field', sortField);
    if (filters.projectType === 'fixed' || filters.projectType === 'hourly') {
      p.append('project_types[]', filters.projectType);
    }
    if (includeLangFilter && filters.language && filters.language !== 'all') {
      p.append('languages[]', filters.language);
    }
    return p;
  };

  const tasks: Array<Promise<RawFreelancerProject[]>> = [];

  // ১. আলাদাভাবে হাই-প্রিসিশন স্ক্র্যাপিং/এক্সট্র্যাকশন/অটোমেশন স্কিল ID (যাতে Python/Data Entry জবের ভিড়ে মিস না হয়!)
  const userSkillIds = new Set(
    filters.skills.filter((s) => Number.isInteger(s.id) && s.id > 0).map((s) => s.id),
  );
  const priorityIds = PRIORITY_SCRAPING_SKILL_IDS.filter((id) => userSkillIds.has(id) || id === 1112);
  if (priorityIds.length > 0) {
    for (const offset of [0, 100]) {
      const pSub = makeBaseParams(100, 'submitdate', offset, false);
      pSub.set('or_search_query', 'true');
      for (const id of priorityIds) pSub.append('jobs[]', String(id));
      tasks.push(fetchFreelancerQuery(pSub));
    }
    const pUpd = makeBaseParams(100, 'time_updated', 0, false);
    pUpd.set('or_search_query', 'true');
    for (const id of priorityIds) pUpd.append('jobs[]', String(id));
    tasks.push(fetchFreelancerQuery(pUpd));
  }

  // ২. সব নির্বাচিত স্কিল ID ভিত্তিক সার্চ (offset 0, 100, 200 + submitdate 0, 100)
  if (filters.skills.length > 0) {
    const skillIds = Array.from(userSkillIds).slice(0, 20).map(String);
    if (skillIds.length > 0) {
      for (const offset of [0, 100, 200]) {
        const p = makeBaseParams(100, 'time_updated', offset);
        p.set('or_search_query', 'true');
        for (const id of skillIds) p.append('jobs[]', id);
        tasks.push(fetchFreelancerQuery(p));
      }
      for (const offset of [0, 100]) {
        const pNew = makeBaseParams(100, 'submitdate', offset);
        pNew.set('or_search_query', 'true');
        for (const id of skillIds) pNew.append('jobs[]', id);
        tasks.push(fetchFreelancerQuery(pNew));
      }
    }
  }

  // ৩. প্রতিটি কিওয়ার্ড ও ফোকাস কোয়েরির জন্য আলাদা সার্চ (submitdate অগ্রাধিকার দিয়ে নতুন জব ধরা হয়)
  for (const q of buildAllFreelancerQueries(filters.includeKeywords)) {
    const p = makeBaseParams(50, 'submitdate', 0);
    p.set('query', q);
    tasks.push(fetchFreelancerQuery(p));
  }

  if (tasks.length === 0) {
    tasks.push(fetchFreelancerQuery(makeBaseParams(100, 'time_updated', 0)));
  }

  const settled = await Promise.allSettled(tasks);
  const byId = new Map<number, RawFreelancerProject>();
  let firstError: string | null = null;
  let successCount = 0;

  for (const item of settled) {
    if (item.status === 'fulfilled') {
      successCount += 1;
      for (const proj of item.value) {
        if (proj && Number.isInteger(proj.id) && !byId.has(proj.id)) {
          byId.set(proj.id, proj);
        }
      }
    } else if (!firstError) {
      firstError = (item.reason as Error)?.message || 'Freelancer.com fetch failed';
    }
  }

  if (successCount === 0 && firstError) {
    throw new Error(firstError);
  }

  return Array.from(byId.values());
}

/**
 * প্রতিটি প্রজেক্ট ইউজারের ফিল্টার ও স্কিলের সাথে যাচাই করে MatchedJob এ রূপান্তর করে।
 * শর্ত না মিললে null রিটার্ন করে।
 */
export function matchAndTransformProject(
  raw: RawFreelancerProject,
  filters: JobFilters,
  sentJobIds: number[],
  deliveryHistory: DeliveryRecord[],
): MatchedJob | null {
  if (!raw || !Number.isInteger(raw.id) || typeof raw.title !== 'string') return null;

  const title = raw.title.trim();
  const description = (raw.description || raw.preview_description || '').trim();
  const previewDescription = (raw.preview_description || description.slice(0, 260)).trim();
  const normalizedHaystack = normalizeForMatch(`${title}\n${description}`);

  // বাদ দেয়ার কিওয়ার্ড (excludeKeywords)
  if (hasExcludedKeyword(normalizedHaystack, filters.excludeKeywords)) return null;

  // প্রজেক্ট টাইপ (fixed / hourly)
  const type: 'fixed' | 'hourly' = raw.type === 'hourly' ? 'hourly' : 'fixed';
  if (filters.projectType !== 'all' && filters.projectType !== type) return null;

  // প্রজেক্টের প্রয়োজনীয় স্কিল আগে পড়া হয় যাতে হাই-প্রিসিশন স্ক্র্যাপিং/অটোমেশন জব ভুল ভাষা ট্যাগে বাদ না পড়ে
  const requiredSkillsPre: SkillItem[] = Array.isArray(raw.jobs)
    ? raw.jobs
        .filter((j) => Number.isInteger(j.id) && typeof j.name === 'string')
        .map((j) => ({
          id: Number(j.id),
          name: String(j.name),
          seoUrl: typeof j.seo_url === 'string' ? j.seo_url : String(j.id),
        }))
    : [];
  const hasHighPrecisionTag = requiredSkillsPre.some((s) => isHighPrecisionSkill(s.name));

  // ভাষা ফিল্টার (হাই-প্রিসিশন স্ক্র্যাপিং/অটোমেশন ট্যাগ থাকলে অন্য ল্যাঙ্গুয়েজ ট্যাগেও ধরা হয়)
  const lang = typeof raw.language === 'string' && raw.language.trim() ? raw.language.trim() : 'en';
  if (
    filters.language &&
    filters.language !== 'all' &&
    raw.language &&
    lang !== filters.language &&
    !hasHighPrecisionTag
  ) {
    return null;
  }

  // লোকাল-অনলি ফিল্টার
  const isLocal = Boolean(raw.local);
  if (filters.excludeLocal && isLocal) return null;

  // Urgent / Featured ফিল্টার
  const featured = Boolean(raw.upgrades?.featured);
  const urgent = Boolean(raw.upgrades?.urgent);
  if (filters.urgentOrFeaturedOnly && !featured && !urgent) return null;

  // বাজেট ও আনুমানিক USD রূপান্তর
  const code = raw.currency?.code || 'USD';
  const sign = raw.currency?.sign || '$';
  const exchangeRate = Number(raw.currency?.exchange_rate) > 0 ? Number(raw.currency?.exchange_rate) : 1;
  const budgetMin = Number(raw.budget?.minimum || 0);
  const budgetMax = Number(raw.budget?.maximum || budgetMin);
  const budgetMinUsd = budgetMin * exchangeRate;
  const budgetMaxUsd = budgetMax * exchangeRate;

  if (filters.minBudgetUsd > 0 && budgetMaxUsd < filters.minBudgetUsd) return null;
  if (filters.maxBudgetUsd > 0 && budgetMinUsd > filters.maxBudgetUsd) return null;

  // সর্বোচ্চ বিড ফিল্টার
  const bidCount = Number(raw.bid_stats?.bid_count || 0);
  if (filters.maxBids > 0 && bidCount > filters.maxBids) return null;

  // প্রজেক্টের প্রয়োজনীয় স্কিল তালিকা
  const requiredSkills: SkillItem[] = Array.isArray(raw.jobs)
    ? raw.jobs
        .filter((j) => Number.isInteger(j.id) && typeof j.name === 'string')
        .map((j) => ({
          id: Number(j.id),
          name: String(j.name),
          seoUrl: typeof j.seo_url === 'string' ? j.seo_url : String(j.id),
        }))
    : [];

  // ইউজারের নির্বাচিত স্কিলের সাথে ম্যাচ যাচাই
  const matchedSkillSet = new Set<string>();
  const requiredIds = new Set(requiredSkills.map((s) => s.id));
  const requiredNamesLower = new Map(requiredSkills.map((s) => [s.name.toLowerCase(), s.name]));

  for (const skill of filters.skills) {
    if (requiredIds.has(skill.id)) {
      matchedSkillSet.add(skill.name);
    } else if (requiredNamesLower.has(skill.name.toLowerCase())) {
      matchedSkillSet.add(skill.name);
    } else if (matchSkillInTitle(title, skill.name)) {
      matchedSkillSet.add(skill.name);
    }
  }
  const matchedSkills = Array.from(matchedSkillSet);
  const minSkillsReq = Math.max(1, filters.minMatchedSkills);

  // কঠোর স্কিল শর্ত: ইউজারের দেওয়া স্কিল না মিললে কোনো জব দেখানো হবে না
  if (filters.skills.length > 0 && matchedSkills.length < minSkillsReq) {
    return null;
  }

  // স্কিল ম্যাচ অগ্রাধিকার:
  // ১) ইউজারের দেওয়া স্কিল অবশ্যই জবের অফিসিয়াল Skills Required ট্যাগ বা টাইটেলে থাকতে হবে
  // ২) ডেসক্রিপশনে হুবহু কিওয়ার্ড না থাকলেও জবের অফিসিয়াল স্কিল ট্যাগে ইউজারের স্কিল থাকলে জবটি নেওয়া হবে
  const matchedKeywords =
    filters.includeKeywords.length > 0
      ? matchIncludeKeywords(
          normalizeForMatch(`${title}\n${matchedSkills.join(' ')}\n${description}`),
          filters.includeKeywords,
        )
      : [];
  if (filters.skills.length === 0 && filters.includeKeywords.length > 0 && matchedKeywords.length === 0) {
    return null;
  }

  // আগে পাঠানো হয়ে থাকলে তার সময় বের করে
  const sentSet = new Set(sentJobIds);
  const deliveryMap = new Map<number, number>();
  for (const rec of deliveryHistory) {
    if (rec.status === 'sent' && !deliveryMap.has(rec.jobId)) {
      deliveryMap.set(rec.jobId, rec.sentAt);
    }
  }

  return {
    id: raw.id,
    title,
    url: safeFreelancerUrl(raw.seo_url, raw.id),
    description,
    previewDescription,
    type,
    currency: { code, sign, exchangeRate },
    budgetMin,
    budgetMax,
    budgetMinUsd,
    budgetMaxUsd,
    hourlyCommitmentHours: raw.hourly_project_info?.commitment?.hours ?? null,
    hourlyCommitmentInterval: raw.hourly_project_info?.commitment?.interval ?? null,
    bidCount,
    bidAvg: typeof raw.bid_stats?.bid_avg === 'number' ? raw.bid_stats.bid_avg : null,
    submittedAt: Number(raw.time_submitted || raw.submitdate || Math.floor(Date.now() / 1000)),
    updatedAt: Number(raw.time_updated || raw.time_submitted || Math.floor(Date.now() / 1000)),
    language: lang,
    local: isLocal,
    country: raw.owner_info?.country?.name || raw.location?.country?.name || null,
    countryCode:
      typeof raw.owner_info?.country?.code === 'string' && raw.owner_info.country.code.length === 2
        ? raw.owner_info.country.code.toLowerCase()
        : typeof raw.location?.country?.code === 'string' && raw.location.country.code.length === 2
          ? raw.location.country.code.toLowerCase()
          : null,
    paymentVerified:
      typeof raw.owner_info?.status?.payment_verified === 'boolean'
        ? raw.owner_info.status.payment_verified
        : null,
    depositMade:
      typeof raw.owner_info?.status?.deposit_made === 'boolean'
        ? raw.owner_info.status.deposit_made
        : null,
    featured,
    urgent,
    nda: Boolean(raw.upgrades?.NDA),
    sealed: Boolean(raw.upgrades?.sealed),
    requiredSkills,
    matchedSkills,
    matchedKeywords,
    sentToTelegramAt: sentSet.has(raw.id)
      ? deliveryMap.get(raw.id) || Math.floor(Date.now() / 1000)
      : null,
  };
}
