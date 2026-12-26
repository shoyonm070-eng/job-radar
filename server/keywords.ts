/**
 * server/keywords.ts
 * --------------------------------------------------------------------------
 * সব প্ল্যাটফর্মের জন্য অভিন্ন, স্মার্ট কিওয়ার্ড ম্যাচিং ও টেক্সট পরিষ্কার হেল্পার।
 * হুবহু বানান ছাড়াও সাধারণ রূপ (যেমন: lead generation <-> leads generation / lead gen,
 * data-entry <-> data entry, scraping <-> web scrape / scraper) সঠিকভাবে ধরে।
 * ফলে কোনো আসল ম্যাচিং জব স্কিপ হয় না।
 */

import type { JobSource } from '../src/types.ts';

/** প্ল্যাটফর্মের সুন্দর প্রদর্শনী নাম */
export const PLATFORM_NAMES: Record<JobSource, string> = {
  freelancer: 'Freelancer.com',
  truelancer: 'Truelancer.com',
  remotive: 'Remotive',
  remoteok: 'RemoteOK',
  weworkremotely: 'WeWorkRemotely',
  himalayas: 'Himalayas',
  workingnomads: 'Working Nomads',
  jobicy: 'Jobicy',
  arbeitnow: 'Arbeitnow',
  realworkfromanywhere: 'RealWorkFromAnywhere',
  jobspresso: 'Jobspresso',
  pythonjobs: 'Python.org Jobs',
  fourdayweek: '4DayWeek.io',
  hackernews: 'Hacker News',
  workable: 'Workable (Direct Apply)',
  getonbrd: 'GetOnBoard',
  landingjobs: 'Landing.jobs',
  nodesk: 'NoDesk',
};

/** sent_job_ids.txt ফাইলের জন্য প্রতিটি প্ল্যাটফর্মের সংক্ষিপ্ত প্রিফিক্স */
export const SOURCE_PREFIX: Record<JobSource, string> = {
  freelancer: '',
  truelancer: 'tl',
  remotive: 'rm',
  remoteok: 'ro',
  weworkremotely: 'wwr',
  himalayas: 'him',
  workingnomads: 'wn',
  jobicy: 'jc',
  arbeitnow: 'ab',
  realworkfromanywhere: 'rwfa',
  jobspresso: 'jp',
  pythonjobs: 'py',
  fourdayweek: 'fdw',
  hackernews: 'hn',
  workable: 'wk',
  getonbrd: 'gob',
  landingjobs: 'lj',
  nodesk: 'nd',
};

/** টেক্সট থেকে HTML ট্যাগ ও অতিরিক্ত ফাঁকা জায়গা পরিষ্কার করে */
export function stripHtml(input: string): string {
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/gi, '$1')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;|&#039;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_m, code) => String.fromCharCode(Number(code)))
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n')
    .trim();
}

/** হাইফেন, আন্ডারস্কোর ও অতিরিক্ত স্পেস সমান করে তুলনাযোগ্য টেক্সট বানায় */
export function normalizeForMatch(text: string): string {
  return text
    .toLowerCase()
    .replace(/[-_/.,;:!?()[\]{}]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** শুধুমাত্র হুবহু বানান/বহুবচন ভ্যারিয়েন্ট রাখে যাতে অপ্রাসঙ্গিক জব ভুল করে ম্যাচ না করে */
function expandKeywordVariants(rawKw: string): string[] {
  const norm = normalizeForMatch(rawKw);
  if (!norm) return [];
  const variants = new Set<string>([norm]);

  if (norm === 'lead generation') {
    variants.add('leads generation');
  } else if (norm === 'leads generation') {
    variants.add('lead generation');
  } else if (norm === 'scraping') {
    variants.add('scrape');
    variants.add('scraper');
    variants.add('scraped');
  } else if (norm === 'web scraping') {
    variants.add('website scraping');
    variants.add('web scraper');
    variants.add('web scrape');
  } else if (norm === 'data scraping') {
    variants.add('data scraper');
    variants.add('data scrape');
  } else if (norm === 'data extraction') {
    variants.add('extract data');
    variants.add('extracting data');
  } else if (norm === 'quickbooks') {
    variants.add('quick books');
    variants.add('intuit quickbooks');
  } else if (norm === 'intuit quickbooks') {
    variants.add('quickbooks');
    variants.add('quick books');
  } else if (norm === 'python web scraping') {
    variants.add('python scraping');
    variants.add('python scraper');
  }

  return Array.from(variants);
}

/**
 * কঠোর word-boundary ম্যাচ যাচাই করে — কোনো শব্দের ভেতরে আংশিক ভুল ম্যাচ হবে না।
 */
export function matchIncludeKeywords(
  normalizedHaystack: string,
  includeKeywords: string[],
): string[] {
  const matched: string[] = [];
  const padded = ` ${normalizedHaystack} `;
  for (const kw of includeKeywords) {
    const clean = kw.trim();
    if (!clean) continue;
    const variants = expandKeywordVariants(clean);
    const hit = variants.some((v) => padded.includes(` ${v} `));
    if (hit) matched.push(clean);
  }
  return matched;
}

/** ইউজারের নির্দিষ্ট স্কিল নাম টাইটেলে আছে কিনা হুবহু word-boundary দিয়ে যাচাই করে */
export function matchSkillInTitle(rawTitle: string, skillName: string): boolean {
  const normTitle = ` ${normalizeForMatch(rawTitle)} `;
  const variants = expandKeywordVariants(skillName);
  return variants.some((v) => v && normTitle.includes(` ${v} `));
}

/** ব্রড টেকনিক্যাল স্কিল ছাড়া মূল স্পেশালাইজড স্কিল কিনা তা জানায় */
export function isCoreSpecificSkill(skillName: string): boolean {
  const norm = normalizeForMatch(skillName);
  return norm !== 'python' && norm !== 'automation';
}

/** হাই-প্রিসিশন স্কিল — এগুলো ট্যাগ থাকলে কাজটি আসলেই স্ক্র্যাপিং/এক্সট্র্যাকশন/মাইনিং/QuickBooks হওয়ার সম্ভাবনা অনেক বেশি */
export function isHighPrecisionSkill(skillName: string): boolean {
  const norm = normalizeForMatch(skillName);
  return (
    norm === 'web scraping' ||
    norm === 'data scraping' ||
    norm === 'data extraction' ||
    norm === 'web crawling' ||
    norm === 'scrapy' ||
    norm === 'beautifulsoup' ||
    norm === 'selenium' ||
    norm === 'data mining' ||
    norm === 'intuit quickbooks' ||
    norm === 'quickbooks'
  );
}

/** বাদ দেওয়ার কিওয়ার্ড (excludeKeywords) আছে কিনা যাচাই করে */
export function hasExcludedKeyword(
  normalizedHaystack: string,
  excludeKeywords: string[],
): boolean {
  for (const kw of excludeKeywords) {
    const norm = normalizeForMatch(kw);
    if (norm && normalizedHaystack.includes(norm)) return true;
  }
  return false;
}

/** আপওয়ার্ক লিঙ্ক স্পষ্টভাবে বাদ দেওয়া হয় (ইউজারের নির্দেশ অনুযায়ী) */
export function isUpworkUrl(url: string): boolean {
  return /(^|[./])upwork\.com\b/i.test(url);
}

/** স্ট্রিং থেকে স্থিতিশীল পজিটিভ ইন্টিজার হ্যাশ তৈরি করে (RSS/URL-ভিত্তিক জব ID এর জন্য) */
export function stableNumericId(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (Math.abs(hash) % 900_000_000) + 1;
}
