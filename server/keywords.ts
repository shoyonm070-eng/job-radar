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
    variants.add('lead gen');
    variants.add('b2b lead');
    variants.add('b2b leads');
    variants.add('b2b lead generation');
    variants.add('prospect list');
    variants.add('lead list');
    variants.add('linkedin leads');
    variants.add('verified emails');
    variants.add('verified email');
    variants.add('contact list');
    variants.add('email list');
  } else if (norm === 'leads generation') {
    variants.add('lead generation');
    variants.add('lead gen');
    variants.add('b2b leads');
  } else if (norm === 'scraping') {
    variants.add('scrape');
    variants.add('scraper');
    variants.add('scraped');
    variants.add('scrapper');
    variants.add('scrapping');
  } else if (norm === 'web scraping') {
    variants.add('website scraping');
    variants.add('web scraper');
    variants.add('web scrape');
    variants.add('scrape website');
    variants.add('scrape product');
    variants.add('scrape products');
    variants.add('scrape data');
    variants.add('scrape prices');
    variants.add('website scraper');
    variants.add('site scraping');
    variants.add('web crawler');
    variants.add('web crawling');
    variants.add('scrapy');
    variants.add('beautifulsoup');
    variants.add('bs4');
    variants.add('playwright');
    variants.add('puppeteer');
  } else if (norm === 'data scraping') {
    variants.add('data scraper');
    variants.add('data scrape');
    variants.add('scrape data');
    variants.add('email scraping');
    variants.add('email scraper');
    variants.add('email extraction');
    variants.add('email collection');
    variants.add('email finding');
    variants.add('email finder');
    variants.add('collect email');
    variants.add('collect emails');
    variants.add('find emails');
    variants.add('company email');
    variants.add('company emails');
    variants.add('contact extraction');
    variants.add('contact scraping');
    variants.add('contact list');
    variants.add('email list');
    variants.add('email database');
  } else if (norm === 'data extraction') {
    variants.add('extract data');
    variants.add('extracting data');
    variants.add('extract website');
    variants.add('extract product');
    variants.add('extract online');
    variants.add('extract text');
    variants.add('extract table');
    variants.add('extract tables');
    variants.add('extract email');
    variants.add('extract emails');
    variants.add('extract contact');
    variants.add('extract contacts');
    variants.add('extract info');
    variants.add('extract information');
    variants.add('copy website');
    variants.add('data collection');
  } else if (norm === 'python automation') {
    variants.add('python bot');
    variants.add('python script');
    variants.add('automate with python');
    variants.add('web automation');
    variants.add('browser automation');
    variants.add('website automation');
    variants.add('selenium');
    variants.add('playwright');
    variants.add('puppeteer');
    variants.add('scraping bot');
    variants.add('automation bot');
    variants.add('checkout bot');
    variants.add('listing bot');
    variants.add('workflow automation');
    variants.add('task automation');
    variants.add('automate website');
    variants.add('automate form');
    variants.add('automate login');
    variants.add('window automation');
  } else if (norm === 'python web scraping') {
    variants.add('python scraping');
    variants.add('python scraper');
    variants.add('python scrape');
    variants.add('scrapy');
    variants.add('beautifulsoup');
    variants.add('selenium');
    variants.add('playwright');
  } else if (norm === 'data entry') {
    variants.add('excel entry');
    variants.add('into excel');
    variants.add('to excel');
    variants.add('spreadsheet entry');
    variants.add('pdf to excel');
    variants.add('tables to excel');
    variants.add('scanned text entry');
    variants.add('copy paste');
  } else if (norm === 'quickbooks') {
    variants.add('quick books');
    variants.add('intuit quickbooks');
  } else if (norm === 'intuit quickbooks') {
    variants.add('quickbooks');
    variants.add('quick books');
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

/** হাই-প্রিসিশন স্কিল — এগুলো ট্যাগ থাকলে কাজটি আসলেই স্ক্র্যাপিং/এক্সট্র্যাকশন/অটোমেশন/মাইনিং/QuickBooks হওয়ার সম্ভাবনা অনেক বেশি */
export function isHighPrecisionSkill(skillName: string): boolean {
  const norm = normalizeForMatch(skillName);
  return (
    norm === 'web scraping' ||
    norm === 'data scraping' ||
    norm === 'data extraction' ||
    norm === 'web crawling' ||
    norm === 'web crawler' ||
    norm === 'scrapy' ||
    norm === 'beautifulsoup' ||
    norm === 'selenium' ||
    norm === 'selenium webdriver' ||
    norm === 'playwright' ||
    norm === 'puppeteer' ||
    norm === 'data mining' ||
    norm === 'intuit quickbooks' ||
    norm === 'quickbooks'
  );
}

/** একটি প্রজেক্টে Python + Automation একসাথে আছে কিনা যাচাই করে (আসল Python/Website অটোমেশন জব ধরার জন্য) */
export function hasPythonAutomationCombo(matchedSkills: string[]): boolean {
  const norms = new Set(matchedSkills.map((s) => normalizeForMatch(s)));
  return norms.has('python') && norms.has('automation');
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

/** সর্বোচ্চ ৭ দিনের পুরোনো জব নেওয়া হবে (৭ দিনের আগের সব জব বাদ) */
export const MAX_JOB_AGE_SECONDS = 7 * 24 * 60 * 60;

/** জবটি ৭ দিনের ভেতরে পোস্ট করা হয়েছে কিনা তা যাচাই করে */
export function isWithinMaxAge(
  submittedAtUnix: number,
  maxAgeSeconds: number = MAX_JOB_AGE_SECONDS,
): boolean {
  if (!Number.isFinite(submittedAtUnix) || submittedAtUnix <= 0) return false;
  const nowSec = Math.floor(Date.now() / 1000);
  // ভবিষ্যতের ঘড়িজনিত সামান্য পার্থক্য সহ্য করে, কিন্তু ৭ দিনের বেশি পুরোনো হলে বাদ দেয়
  return nowSec - submittedAtUnix <= maxAgeSeconds;
}

// যেসব পদবি বা কাজ ইউজারের নিশ নয় (কোল্ড ইমেইল/কোল্ড কলিং/আউটরিচ/সেলস) — টাইটেল বা বিবরণে থাকলে কঠোরভাবে বাদ
const COLD_OUTREACH_PHRASES = [
  'cold email',
  'cold emails',
  'cold emailing',
  'cold emailer',
  'cold outreach',
  'cold lead',
  'cold leads',
  'cold call',
  'cold calling',
  'cold caller',
  'cold calls',
  'cold dm',
  'cold dms',
  'cold messaging',
  'email outreach',
  'linkedin outreach',
  'dm outreach',
  'sales outreach',
  'b2b outreach',
  'outbound sales',
  'outbound calling',
  'outbound calls',
  'outbound email',
  'telemarketing',
  'telemarketer',
  'appointment setter',
  'appointment setting',
  'sales closer',
  'door to door',
  'commission only',
  'call center',
  'calling clients',
  'call prospects',
  'make calls',
  'phone sales',
  'telesales',
  'commission based',
  'per closed deal',
  'per successful deal',
  'per sale',
  'revenue share',
  'meta ads',
  'facebook ads',
  'google ads campaign',
  'paid ads',
  'ad spend',
  'roas',
  'media buyer',
];

// টাইটেলে এ ধরনের সফটওয়্যার ইঞ্জিনিয়ারিং/ডেভ/ডিজাইন/ভিডিও/সেলস-অ্যাডস রোল থাকলে বাদ (যদি না টাইটেলে স্পষ্টভাবে স্ক্র্যাপিং/ডাটা এন্ট্রি/ইমেইল কালেকশন থাকে)
const IRRELEVANT_TITLE_ROLES = [
  'sales partner',
  'sales agent',
  'sales agents',
  'commission based',
  'commission only',
  'business development partner',
  'performance marketing',
  'lead generation ads',
  'lead generation campaign',
  'campaign setup',
  'ads expert',
  'ads leads',
  'client acquisition',
  'franchise partners',
  'recruiter',
  'resume design',
  'ats friendly resume',
  'backlink',
  'adult talent',
  'sales support specialist',
  'software engineer',
  'software engineering',
  'software developer',
  'senior software',
  'staff engineer',
  'principal engineer',
  'full stack',
  'fullstack',
  'frontend developer',
  'front end developer',
  'frontend engineer',
  'front end engineer',
  'backend developer',
  'back end developer',
  'backend engineer',
  'back end engineer',
  'devops',
  'site reliability',
  'sre engineer',
  'ml engineer',
  'machine learning engineer',
  'ai engineer',
  'llm engineer',
  'deep learning engineer',
  'computer vision engineer',
  'data scientist',
  'mobile app developer',
  'ios developer',
  'android developer',
  'flutter developer',
  'react native developer',
  'react developer',
  'angular developer',
  'vue developer',
  'next js developer',
  'nextjs developer',
  'node js developer',
  'nodejs developer',
  'django developer',
  'flask developer',
  'fastapi developer',
  'java developer',
  'golang developer',
  'rust developer',
  'c++ developer',
  'dotnet developer',
  'net developer',
  'unity developer',
  'game developer',
  'blockchain developer',
  'smart contract',
  'solidity developer',
  'web3 developer',
  'security engineer',
  'cybersecurity',
  'cloud architect',
  'solutions architect',
  'solution architect',
  'platform engineer',
  'embedded engineer',
  'firmware engineer',
  'qa engineer',
  'test engineer',
  'video editor',
  'video editing',
  'tutorial video',
  'tutorial videos',
  'edit videos',
  'graphic designer',
  'logo design',
  'ui ux designer',
  'ux designer',
  'ui designer',
  'wordpress developer',
  'shopify developer',
  'seo specialist',
  'seo manager',
  'social media manager',
  'content writer',
  'copywriter',
  'business development manager',
  'business development representative',
  'account executive',
  'sales representative',
  'sales executive',
  'sales manager',
  'sales development representative',
  'sdr ',
  'bdr ',
];

// স্পষ্ট স্ক্র্যাপিং/এক্সট্র্যাকশন/ইমেইল কালেকশন/ওয়েব অটোমেশন/ডাটা এন্ট্রি ফ্রেজ (বিবরণ বা টাইটেলে মিলতে হবে)
const CATEGORY_SCRAPING_PHRASES = [
  'web scraping',
  'website scraping',
  'web scraper',
  'web scrape',
  'site scraping',
  'site scraper',
  'data scraping',
  'data scraper',
  'data scrape',
  'scrape website',
  'scrape websites',
  'scrape data',
  'scrape product',
  'scrape products',
  'scrape price',
  'scrape prices',
  'scrape listing',
  'scrape listings',
  'scrape directory',
  'scrape directories',
  'scrape google',
  'scrape maps',
  'scrape linkedin',
  'scrape yellow pages',
  'scrape ecommerce',
  'scrape amazon',
  'scrape ebay',
  'scrape shopify',
  'scrape page',
  'scrape pages',
  'scrape url',
  'scrape urls',
  'scrape table',
  'scrape tables',
  'scrape email',
  'scrape emails',
  'scrape contact',
  'scrape contacts',
  'scrape leads',
  'scraping script',
  'scraping tool',
  'scraping bot',
  'scraping project',
  'scraping job',
  'scraper script',
  'scraper bot',
  'scraper tool',
  'scrapper',
  'scrapping',
  'web crawling',
  'web crawler',
  'site crawler',
  'crawl website',
  'crawl data',
  'scrapy',
  'beautifulsoup',
  'bs4',
  'cheerio',
  'data extraction',
  'extract data',
  'extracting data',
  'extract website',
  'extract product',
  'extract products',
  'extract price',
  'extract prices',
  'extract listing',
  'extract listings',
  'extract table',
  'extract tables',
  'extract info',
  'extract information',
  'extract details',
  'extract email',
  'extract emails',
  'extract contact',
  'extract contacts',
  'python scraping',
  'python scraper',
  'python scrape',
  'python web scraping',
  'data mining',
  'mine data',
];

const CATEGORY_AUTOMATION_PHRASES = [
  'python automation',
  'web automation',
  'website automation',
  'browser automation',
  'automate website',
  'automate web',
  'automate browser',
  'automate scraping',
  'automate data',
  'automate form',
  'automate forms',
  'automate login',
  'automate excel',
  'automate spreadsheet',
  'automate google sheet',
  'automate google sheets',
  'automate download',
  'automate upload',
  'automate listing',
  'automate booking',
  'automate checkout',
  'automation script',
  'automation bot',
  'scraping bot',
  'checkout bot',
  'listing bot',
  'booking bot',
  'selenium',
  'selenium webdriver',
  'playwright',
  'puppeteer',
  'python script to scrape',
  'python script to extract',
  'python script to automate',
  'python script to collect',
  'python bot',
  'script to scrape',
  'script to extract',
  'bot to scrape',
  'bot to automate',
];

const CATEGORY_DATA_ENTRY_PHRASES = [
  'data entry',
  'excel entry',
  'spreadsheet entry',
  'google sheet entry',
  'google sheets entry',
  'enter data',
  'entering data',
  'input data',
  'inputting data',
  'data typing',
  'type data',
  'pdf to excel',
  'pdf to csv',
  'pdf to word',
  'pdf to google sheet',
  'pdf to google sheets',
  'image to excel',
  'tables to excel',
  'table to excel',
  'into excel',
  'to excel',
  'into google sheet',
  'into google sheets',
  'to google sheets',
  'to csv',
  'into csv',
  'into spreadsheet',
  'copy paste',
  'copy and paste',
  'data collection',
  'collect data',
  'collecting data',
  'product upload',
  'product listing',
  'bulk upload',
  'upload products',
  'data cleaning',
  'data formatting',
  'manual data',
  'intuit quickbooks',
  'quickbooks',
  'quick books',
];

const CATEGORY_EMAIL_LEAD_PHRASES = [
  'email collection',
  'collect email',
  'collect emails',
  'collecting email',
  'collecting emails',
  'email scraping',
  'email scraper',
  'email extraction',
  'extract email',
  'extract emails',
  'email finding',
  'email finder',
  'find email',
  'find emails',
  'finding email',
  'finding emails',
  'company email',
  'company emails',
  'business email',
  'business emails',
  'corporate email',
  'corporate emails',
  'person email',
  'personal email',
  'verified email',
  'verified emails',
  'valid email',
  'valid emails',
  'email list',
  'email lists',
  'email database',
  'email harvesting',
  'email harvest',
  'contact list',
  'contact lists',
  'contact email',
  'contact emails',
  'contact extraction',
  'contact scraping',
  'contact research',
  'collect contacts',
  'find contacts',
  'b2b lead',
  'b2b leads',
  'b2b lead generation',
  'b2b list',
  'lead list',
  'leads list',
  'lead scraping',
  'lead research',
  'lead collection',
  'lead mining',
  'lead data',
  'prospect list',
  'prospects list',
  'prospecting list',
  'build a list',
  'list building',
  'linkedin leads',
  'linkedin scraping',
  'apollo io',
  'zoominfo',
  'skip tracing',
  'data research',
  'online research',
  'web research',
];

// শুধু প্রকৃত কোম্পানি/ব্যক্তির ইমেইল কালেকশন ও B2B লিড লিস্ট তৈরির স্পষ্ট ফ্রেজ (কোল্ড আউটরিচ, অ্যাডস বা কমিশন সেলস নয়)
const CORE_TITLE_OVERRIDE_PHRASES = [
  'web scraping',
  'data scraping',
  'scrape',
  'scraper',
  'scrapping',
  'scrapper',
  'data extraction',
  'extract data',
  'web crawler',
  'web crawling',
  'scrapy',
  'beautifulsoup',
  'selenium',
  'playwright',
  'puppeteer',
  'web automation',
  'browser automation',
  'python automation',
  'data entry',
  'email collection',
  'email scraping',
  'email list',
  'company email',
  'b2b lead',
  'b2b leads',
  'lead list',
  'prospect list',
  'quickbooks',
];

function containsAnyPhrase(paddedNorm: string, phrases: string[]): string | null {
  for (const p of phrases) {
    if (paddedNorm.includes(` ${p} `)) return p;
  }
  return null;
}

/**
 * অপ্রাসঙ্গিক জব বাদ দেয়:
 * - কোল্ড ইমেইল / কোল্ড কলিং / কোল্ড আউটরিচ / টেলিমার্কেটিং / অ্যাপয়েন্টমেন্ট সেটার / সেলস ক্লোজার
 * - সফটওয়্যার ইঞ্জিনিয়ার / ফুল-স্ট্যাক / ফ্রন্টএন্ড / ব্যাকএন্ড / DevOps / মোবাইল অ্যাপ / ভিডিও এডিটর ইত্যাদি
 *   (যদি টাইটেলেই স্পষ্টভাবে স্ক্র্যাপিং / ডাটা এন্ট্রি / ইমেইল কালেকশন / ওয়েব অটোমেশন না থাকে)
 */
export function hasIrrelevantRoleNoise(title: string, description: string): boolean {
  const normTitle = ` ${normalizeForMatch(title)} `;
  const normFull = ` ${normalizeForMatch(`${title}\n${description}`)} `;

  // ১. কোল্ড ইমেইল / কোল্ড আউটরিচ / কোল্ড কলিং সবসময় বাদ
  if (containsAnyPhrase(normFull, COLD_OUTREACH_PHRASES)) return true;

  // ২. টাইটেলে যদি সরাসরি ইউজারের কোর কাজ লেখা থাকে (যেমন "Scrape Product Prices", "B2B Email List") তবে রোল ফিল্টার দিয়ে বাদ দেওয়া হবে না
  if (containsAnyPhrase(normTitle, CORE_TITLE_OVERRIDE_PHRASES)) return false;

  // ৩. সফটওয়্যার ইঞ্জিনিয়ার / ফুল-স্ট্যাক / DevOps / ভিডিও এডিটর / সেলস ইত্যাদি টাইটেল বাদ
  for (const role of IRRELEVANT_TITLE_ROLES) {
    const cleanRole = role.trim();
    if (normTitle.includes(` ${cleanRole} `)) return true;
  }

  return false;
}

/**
 * কঠোর, ডেসক্রিপশন-ভিত্তিক নিশ ম্যাচিং:
 * শুধুমাত্র `Python` বা `Automation` ট্যাগ থাকলেই কখনো জব পাস করা হবে না।
 * জবের আসল টাইটেল ও ডেসক্রিপশন পড়ে যাচাই করবে:
 *   - ওয়েব স্ক্র্যাপিং / ডাটা স্ক্র্যাপিং / ডাটা এক্সট্র্যাকশন / ক্রলিং
 *   - ওয়েবসাইট / ব্রাউজার / পাইথন অটোমেশন (Selenium, Playwright, Puppeteer ইত্যাদি)
 *   - ডাটা এন্ট্রি / Excel / Google Sheets / Copy-Paste / QuickBooks
 *   - কোম্পানি বা ব্যক্তির ইমেইল কালেকশন / B2B লিড লিস্ট (কোল্ড আউটরিচ ছাড়া)
 */
export function isStrictTargetJobMatch(
  title: string,
  description: string,
  includeKeywords: string[],
  options?: { titleOnly?: boolean },
): { matched: boolean; matchedKeywords: string[]; category: string | null } {
  const normTitle = normalizeForMatch(title);
  const normDesc = options?.titleOnly ? '' : normalizeForMatch(description);
  const normText = options?.titleOnly ? normTitle : `${normTitle} ${normDesc}`.trim();
  const padded = ` ${normText} `;

  const hits = new Set<string>();
  let category: string | null = null;

  // ক্যাটাগরি ১: ওয়েব স্ক্র্যাপিং / ডাটা স্ক্র্যাপিং / এক্সট্র্যাকশন / ক্রলিং
  const scrapingHit = containsAnyPhrase(padded, CATEGORY_SCRAPING_PHRASES);
  const bareScrapeHit =
    padded.includes(' scrape ') ||
    padded.includes(' scraper ') ||
    padded.includes(' scrapers ') ||
    padded.includes(' scraping ') ||
    padded.includes(' scraped ') ||
    padded.includes(' scrapping ') ||
    padded.includes(' scrapper ');
  if (scrapingHit || bareScrapeHit) {
    category = 'scraping';
    hits.add(scrapingHit || 'scraping');
  }

  // ক্যাটাগরি ২: ওয়েবসাইট / ব্রাউজার / পাইথন অটোমেশন
  const autoHit = containsAnyPhrase(padded, CATEGORY_AUTOMATION_PHRASES);
  if (autoHit) {
    if (!category) category = 'automation';
    hits.add(autoHit);
  }

  // ক্যাটাগরি ৩: কোম্পানি/ব্যক্তির ইমেইল কালেকশন ও B2B লিড লিস্ট (কোল্ড আউটরিচ নয়)
  const emailLeadHit = containsAnyPhrase(padded, CATEGORY_EMAIL_LEAD_PHRASES);
  if (emailLeadHit) {
    if (!category) category = 'lead_email';
    hits.add(emailLeadHit);
  }

  // ক্যাটাগরি ৪: ডাটা এন্ট্রি / Excel / Google Sheets / QuickBooks
  const dataEntryHit = containsAnyPhrase(padded, CATEGORY_DATA_ENTRY_PHRASES);
  if (dataEntryHit) {
    if (!category) category = 'data_entry';
    hits.add(dataEntryHit);
  }

  // সাধারণ "lead generation" (যেমন অ্যাডস ক্যাম্পেইন বা সেলস পার্টনার) আর একা পাস করবে না।
  // উপরের CATEGORY_EMAIL_LEAD_PHRASES (email collection, company email, verified email,
  // b2b lead list, prospect list, contact list, email scraping ইত্যাদি) থাকতে হবে।

  // ইউজারের কাস্টম includeKeywords থেকে আসল টাইটেল+ডেসক্রিপশনে ম্যাচ করা কিওয়ার্ডগুলো সংগ্রহ
  // (python, automation, lead generation এককভাবে ব্রড হওয়ায় সেগুলো উপরের কঠোর যাচাই ছাড়া একা পাস করতে পারবে না)
  const userKwHits = matchIncludeKeywords(normText, includeKeywords).filter((kw) => {
    const n = normalizeForMatch(kw);
    return n !== 'python' && n !== 'automation' && n !== 'lead generation' && n !== 'leads generation';
  });
  for (const kw of userKwHits) {
    hits.add(kw);
    if (!category) category = 'custom_keyword';
  }

  // যদি এখনো কোনো সুস্পষ্ট কাজের প্রমাণ না থাকে — বাদ!
  if (!category || hits.size === 0) {
    return { matched: false, matchedKeywords: [], category: null };
  }

  return {
    matched: true,
    matchedKeywords: Array.from(hits),
    category,
  };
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

