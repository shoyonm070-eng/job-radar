/**
 * server/config.ts
 * --------------------------------------------------------------------------
 * কনফিগারেশন, ডিফল্ট স্কিল/কিওয়ার্ড, ইনপুট ভ্যালিডেশন ও লোকাল স্টেট সেভ/লোড হেল্পার।
 * Configuration, default skills/keywords, validation, and safe persistence.
 *
 * নিরাপত্তা নোট: এই ফাইলে কখনো Telegram Bot Token বা কোনো সিক্রেট
 * data/radar-state.json ফাইলে সংরক্ষণ করা হয় না।
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import type {
  DeliveryRecord,
  JobFilters,
  JobSource,
  ScanLogRecord,
  SkillItem,
  TelegramTemplateConfig,
} from '../src/types.ts';
import { SOURCE_PREFIX } from './keywords.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/** প্রজেক্টের মূল রুট ফোল্ডার */
export const ROOT_DIR = path.resolve(__dirname, '..');

/** সার্ভার পোর্ট (ডিফল্ট 3000) */
export const PORT = Number(process.env.PORT || 3000);

/** লোকাল স্টেট ফাইল ও পাঠানো জব আইডির .txt ফাইল পাথ */
export const DATA_DIR = path.resolve(ROOT_DIR, 'data');
export const STATE_FILE = path.resolve(DATA_DIR, 'radar-state.json');
export const SENT_IDS_TXT_FILE = path.resolve(DATA_DIR, 'sent_job_ids.txt');

/** অনুমোদিত এক্সটারনাল API ডোমেইন (নিরাপত্তার জন্য নির্দিষ্ট) */
export const FREELANCER_API_ORIGIN = 'https://www.freelancer.com';
export const TRUELANCER_API_ORIGIN = 'https://api.truelancer.com';
export const TRUELANCER_SITE_ORIGIN = 'https://www.truelancer.com';
export const TELEGRAM_API_ORIGIN = 'https://api.telegram.org';

/** Telegram Bot Token ও Chat ID ফরম্যাট যাচাইয়ের Regex */
export const TOKEN_REGEX = /^\d{5,15}:[A-Za-z0-9_-]{30,65}$/;
export const CHAT_ID_REGEX = /^(-?\d{5,20}|@[A-Za-z][A-Za-z0-9_]{3,31})$/;

/**
 * Freelancer.com এর লাইভ API কোনো কারণে সাময়িকভাবে পাওয়া না গেলে
 * ব্যাকআপ হিসেবে ব্যবহৃত অফিসিয়াল স্কিল তালিকা।
 */
export const FALLBACK_SKILLS: SkillItem[] = [
  { id: 3, name: 'PHP', seoUrl: 'php', category: 'Websites, IT & Software' },
  { id: 9, name: 'JavaScript', seoUrl: 'javascript', category: 'Websites, IT & Software' },
  { id: 13, name: 'Python', seoUrl: 'python', category: 'Websites, IT & Software' },
  { id: 20, name: 'Graphic Design', seoUrl: 'graphic_design', category: 'Design, Media & Architecture' },
  { id: 32, name: 'Logo Design', seoUrl: 'logo_design', category: 'Design, Media & Architecture' },
  { id: 36, name: 'Data Processing', seoUrl: 'data_processing', category: 'Data Entry & Admin' },
  { id: 38, name: 'SEO', seoUrl: 'seo', category: 'Sales & Marketing' },
  { id: 39, name: 'Data Entry', seoUrl: 'data_entry', category: 'Data Entry & Admin' },
  { id: 44, name: 'Mobile App Development', seoUrl: 'mobile_app_development', category: 'Mobile Phones & Computing' },
  { id: 55, name: 'Excel', seoUrl: 'excel', category: 'Data Entry & Admin' },
  { id: 57, name: 'Photoshop', seoUrl: 'photoshop', category: 'Design, Media & Architecture' },
  { id: 59, name: 'Android', seoUrl: 'android', category: 'Mobile Phones & Computing' },
  { id: 69, name: 'WordPress', seoUrl: 'wordpress', category: 'Websites, IT & Software' },
  { id: 95, name: 'Web Scraping', seoUrl: 'web_scraping', category: 'Websites, IT & Software' },
  { id: 115, name: 'User Interface / IA', seoUrl: 'user_interface_ia', category: 'Design, Media & Architecture' },
  { id: 116, name: 'Software Architecture', seoUrl: 'software_architecture', category: 'Websites, IT & Software' },
  { id: 129, name: 'Virtual Assistant', seoUrl: 'virtual_assistant', category: 'Data Entry & Admin' },
  { id: 180, name: 'Intuit QuickBooks', seoUrl: 'intuit_quickbooks', category: 'Business, Accounting, Human Resources & Legal' },
  { id: 334, name: 'Data Mining', seoUrl: 'data_mining', category: 'Engineering & Science' },
  { id: 500, name: 'Node.js', seoUrl: 'nodejs', category: 'Websites, IT & Software' },
  { id: 759, name: 'React.js', seoUrl: 'react_js', category: 'Websites, IT & Software' },
  { id: 1040, name: 'Web Crawling', seoUrl: 'web_crawling', category: 'Websites, IT & Software' },
  { id: 1051, name: 'Scrapy', seoUrl: 'scrapy', category: 'Websites, IT & Software' },
  { id: 1075, name: 'Data Scraping', seoUrl: 'data_scraping', category: 'Data Entry & Admin' },
  { id: 1077, name: 'Data Extraction', seoUrl: 'data_extraction', category: 'Data Entry & Admin' },
  { id: 1097, name: 'BeautifulSoup', seoUrl: 'beautifulsoup', category: 'Websites, IT & Software' },
  { id: 1112, name: 'Selenium Webdriver', seoUrl: 'selenium_webdriver', category: 'Websites, IT & Software' },
  { id: 1314, name: 'React Native', seoUrl: 'react_native', category: 'Websites, IT & Software' },
  { id: 1315, name: 'Flutter', seoUrl: 'flutter', category: 'Mobile Phones & Computing' },
  { id: 1679, name: 'Selenium', seoUrl: 'selenium', category: 'Websites, IT & Software' },
  { id: 1683, name: 'Lead Generation', seoUrl: 'lead_generation', category: 'Sales & Marketing' },
  { id: 1936, name: 'Figma', seoUrl: 'figma', category: 'Design, Media & Architecture' },
  { id: 1977, name: 'Automation', seoUrl: 'automation', category: 'Websites, IT & Software' },
];

/**
 * ডিস্কে সেভ হওয়া নন-সিক্রেট ডেটার গঠন।
 * (Bot Token এখানে কখনো রাখা হয় না।)
 */
export interface PersistedData {
  filters: JobFilters;
  telegramChatId: string;
  pollIntervalMinutes: number;
  autoSendNewMatches: boolean;
  template: TelegramTemplateConfig;
  monitorEnabled: boolean;
  sentJobIds: number[];
  sentTruelancerIds?: number[];
  sentExternalKeys?: string[];
  deliveryHistory: DeliveryRecord[];
  scanLogs: ScanLogRecord[];
}

/**
 * প্রথমবার চালু করার সময় ডিফল্ট স্কিল ও কিওয়ার্ড কনফিগারেশন।
 * এখানে আপনার চাওয়া সবগুলো স্ক্র্যাপিং, ডেটা এক্সট্র্যাকশন ও Python অটোমেশন স্কিল দেয়া আছে।
 */
export function defaultPersistedData(): PersistedData {
  return {
    filters: {
      skills: [
        { id: 95, name: 'Web Scraping', seoUrl: 'web_scraping', category: 'Websites, IT & Software' },
        { id: 1075, name: 'Data Scraping', seoUrl: 'data_scraping', category: 'Data Entry & Admin' },
        { id: 1077, name: 'Data Extraction', seoUrl: 'data_extraction', category: 'Data Entry & Admin' },
        { id: 13, name: 'Python', seoUrl: 'python', category: 'Websites, IT & Software' },
        { id: 1977, name: 'Automation', seoUrl: 'automation', category: 'Websites, IT & Software' },
        { id: 1040, name: 'Web Crawling', seoUrl: 'web_crawling', category: 'Websites, IT & Software' },
        { id: 1051, name: 'Scrapy', seoUrl: 'scrapy', category: 'Websites, IT & Software' },
        { id: 1097, name: 'BeautifulSoup', seoUrl: 'beautifulsoup', category: 'Websites, IT & Software' },
        { id: 1679, name: 'Selenium', seoUrl: 'selenium', category: 'Websites, IT & Software' },
        { id: 1112, name: 'Selenium Webdriver', seoUrl: 'selenium_webdriver', category: 'Websites, IT & Software' },
        { id: 334, name: 'Data Mining', seoUrl: 'data_mining', category: 'Engineering & Science' },
        { id: 39, name: 'Data Entry', seoUrl: 'data_entry', category: 'Data Entry & Admin' },
        { id: 180, name: 'Intuit QuickBooks', seoUrl: 'intuit_quickbooks', category: 'Business, Accounting, Human Resources & Legal' },
        { id: 1683, name: 'Lead Generation', seoUrl: 'lead_generation', category: 'Sales & Marketing' },
      ],
      // এই শব্দগুলোর অন্তত একটি টাইটেল/বিবরণে (অথবা হাই-প্রিসিশন স্কিল ট্যাগে) থাকলেই জব ম্যাচ হবে
      includeKeywords: [
        'web scraping',
        'data scraping',
        'data extraction',
        'scraping',
        'python web scraping',
        'python automation',
        'web automation',
        'browser automation',
        'playwright',
        'puppeteer',
        'selenium',
        'email scraping',
        'email collection',
        'email list',
        'b2b lead generation',
        'b2b leads',
        'data entry',
        'data mining',
        'quickbooks',
        'lead generation',
      ],
      // এই শব্দগুলো থাকলে জব বাদ যাবে
      excludeKeywords: [
        'unpaid',
        'homework',
        'assignment',
        'cold email',
        'cold outreach',
        'cold lead',
        'cold calling',
        'telemarketing',
        'appointment setter',
        'software engineer',
        'full stack',
        'devops',
      ],
      projectType: 'all',
      minBudgetUsd: 0,
      maxBudgetUsd: 0,
      maxBids: 0,
      minMatchedSkills: 1,
      language: 'en',
      excludeLocal: true,
      urgentOrFeaturedOnly: false,
    },
    telegramChatId: '',
    pollIntervalMinutes: 2,
    autoSendNewMatches: true,
    template: {
      language: 'bn',
      headerText: 'নতুন ম্যাচিং জব — Freelancer.com',
      includeDescription: true,
      descriptionLength: 240,
      includeSkills: true,
      includeBids: true,
      includeBudgetUsd: true,
    },
    monitorEnabled: false,
    sentJobIds: [],
    sentTruelancerIds: [],
    sentExternalKeys: [],
    deliveryHistory: [],
    scanLogs: [],
  };
}

/** সংখ্যাকে নিরাপদ সীমার (min..max) মধ্যে রাখে */
export function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.round(num)));
}

/** স্ট্রিং তালিকা পরিষ্কার ও ডুপ্লিকেট মুক্ত করে */
export function sanitizeStringList(input: unknown, maxItems = 30, maxLen = 60): string[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of input) {
    if (typeof item !== 'string') continue;
    const clean = item.trim().slice(0, maxLen);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= maxItems) break;
  }
  return out;
}

/** পাথ ট্রাভার্সাল আটকাতে ফাইল পাথ DATA_DIR এর ভেতরে আছে কিনা নিশ্চিত করে */
function ensureConfinedPath(targetFile: string): string {
  const resolved = path.resolve(targetFile);
  if (!resolved.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Invalid data file path');
  }
  return resolved;
}

const SENT_IDS_HEADER =
  '# Telegram-এ পাঠানো জব আইডি (প্রতি লাইনে একটি আইডি)\n# Freelancer.com: শুধু সংখ্যা (যেমন 40876444)\n# Truelancer.com: tl: প্রিফিক্সসহ (যেমন tl:665224)\n# অন্যান্য রিমোট/ATS সাইট: rm:, ro:, wwr:, him:, wn:, jc:, ab:, rwfa:, jp:, py:, fdw:, hn:, wk:, gob:, lj:, nd: প্রিফিক্সসহ\n# এই তালিকার কোনো আইডি দ্বিতীয়বার Telegram-এ পাঠানো হবে না।\n';

/** প্ল্যাটফর্ম অনুযায়ী ইউনিক ডুপ্লিকেট-প্রতিরোধ কী তৈরি করে */
export function getJobSentKey(job: { id: number; source?: JobSource; sourceKey?: string }): string {
  if (job.sourceKey && /^([a-z]{2,4}:)?[a-z0-9_-]+$/i.test(job.sourceKey)) {
    return job.sourceKey.toLowerCase();
  }
  const src: JobSource = job.source || 'freelancer';
  const prefix = SOURCE_PREFIX[src];
  return prefix ? `${prefix}:${job.id}` : String(job.id);
}

/**
 * data/sent_job_ids.txt ফাইল থেকে আগে পাঠানো সব প্ল্যাটফর্মের জব কী পড়ে।
 * পুরোনো শুধু-সংখ্যা (Freelancer) এবং tl: (Truelancer) ফরম্যাট ১০০% সাপোর্ট করে।
 */
export function loadSentKeysFromTxt(): {
  freelancerIds: number[];
  truelancerIds: number[];
  externalKeys: string[];
  allKeys: Set<string>;
} {
  const freelancerSet = new Set<number>();
  const truelancerSet = new Set<number>();
  const externalSet = new Set<string>();
  const allKeys = new Set<string>();

  try {
    const filePath = ensureConfinedPath(SENT_IDS_TXT_FILE);
    if (!fs.existsSync(filePath)) {
      return { freelancerIds: [], truelancerIds: [], externalKeys: [], allKeys };
    }
    const raw = fs.readFileSync(filePath, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim().toLowerCase();
      if (!trimmed || trimmed.startsWith('#')) continue;
      if (/^[a-z]{2,4}:[a-z0-9_-]+$/.test(trimmed)) {
        allKeys.add(trimmed);
        if (trimmed.startsWith('tl:')) {
          const num = Number(trimmed.slice(3));
          if (Number.isInteger(num) && num > 0) truelancerSet.add(num);
        } else {
          externalSet.add(trimmed);
        }
      } else if (/^\d+$/.test(trimmed)) {
        const num = Number(trimmed);
        if (Number.isInteger(num) && num > 0) {
          freelancerSet.add(num);
          allKeys.add(String(num));
        }
      }
    }
  } catch {
    // নিরাপদে খালি রিটার্ন
  }
  return {
    freelancerIds: Array.from(freelancerSet),
    truelancerIds: Array.from(truelancerSet),
    externalKeys: Array.from(externalSet),
    allKeys,
  };
}

/** ব্যাকওয়ার্ড সামঞ্জস্যের জন্য শুধু Freelancer ID তালিকা রিটার্ন করে */
export function loadSentJobIdsFromTxt(): number[] {
  return loadSentKeysFromTxt().freelancerIds;
}

/** একটি পাঠানো জব কী (সংখ্যা বা prefix:id) data/sent_job_ids.txt ফাইলে যুক্ত করে */
export function appendSentKeyToTxt(rawKey: string): void {
  const key = rawKey.trim().toLowerCase();
  if (!/^([a-z]{2,4}:)?[a-z0-9_-]+$/.test(key)) return;
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const filePath = ensureConfinedPath(SENT_IDS_TXT_FILE);
    const { allKeys } = loadSentKeysFromTxt();
    if (!fs.existsSync(filePath)) {
      fs.writeFileSync(filePath, `${SENT_IDS_HEADER}${key}\n`, 'utf8');
      return;
    }
    if (allKeys.has(key)) return;
    const current = fs.readFileSync(filePath, 'utf8');
    const prefix = current.length > 0 && !current.endsWith('\n') ? '\n' : '';
    fs.appendFileSync(filePath, `${prefix}${key}\n`, 'utf8');
  } catch (err) {
    console.error('Failed to append job ID to sent_job_ids.txt:', (err as Error).message);
  }
}

/** নতুন একটি পাঠানো Freelancer জব আইডি data/sent_job_ids.txt ফাইলের শেষে যুক্ত করে */
export function appendSentJobIdToTxt(jobId: number): void {
  if (!Number.isInteger(jobId) || jobId <= 0) return;
  appendSentKeyToTxt(String(jobId));
}

/** ডুপ্লিকেট লিস্ট রিসেট করলে data/sent_job_ids.txt ফাইলটি পরিষ্কার করে */
export function clearSentJobIdsTxt(): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const filePath = ensureConfinedPath(SENT_IDS_TXT_FILE);
    fs.writeFileSync(filePath, SENT_IDS_HEADER, 'utf8');
  } catch (err) {
    console.error('Failed to clear sent_job_ids.txt:', (err as Error).message);
  }
}

/** data/radar-state.json ও data/sent_job_ids.txt থেকে সংরক্ষিত ফিল্টার, হিস্ট্রি ও আইডি পড়ে */
export function loadPersistedData(): PersistedData {
  const fallback = defaultPersistedData();
  const txtKeys = loadSentKeysFromTxt();
  try {
    const filePath = ensureConfinedPath(STATE_FILE);
    if (!fs.existsSync(filePath)) {
      return {
        ...fallback,
        sentJobIds: txtKeys.freelancerIds,
        sentTruelancerIds: txtKeys.truelancerIds,
        sentExternalKeys: txtKeys.externalKeys,
      };
    }
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<PersistedData>;
    const jsonIds = Array.isArray(parsed.sentJobIds)
      ? parsed.sentJobIds.filter((n) => Number.isInteger(n) && n > 0)
      : [];
    const jsonTlIds = Array.isArray(parsed.sentTruelancerIds)
      ? parsed.sentTruelancerIds.filter((n) => Number.isInteger(n) && n > 0)
      : [];
    const jsonExtKeys = Array.isArray(parsed.sentExternalKeys)
      ? parsed.sentExternalKeys.filter((k) => typeof k === 'string' && /^[a-z]{2,4}:[a-z0-9_-]+$/i.test(k))
      : [];
    // JSON ও .txt উভয় ফাইলের আইডি একত্রিত করে ডুপ্লিকেট বাদ দেওয়া হয়
    const mergedSentIds = Array.from(new Set([...txtKeys.freelancerIds, ...jsonIds]));
    const mergedTlIds = Array.from(new Set([...txtKeys.truelancerIds, ...jsonTlIds]));
    const mergedExtKeys = Array.from(
      new Set([...txtKeys.externalKeys, ...jsonExtKeys.map((k) => k.toLowerCase())]),
    );
    return {
      filters: {
        ...fallback.filters,
        ...(parsed.filters || {}),
        skills: Array.isArray(parsed.filters?.skills) ? parsed.filters.skills : fallback.filters.skills,
        includeKeywords: Array.isArray(parsed.filters?.includeKeywords)
          ? parsed.filters.includeKeywords
          : fallback.filters.includeKeywords,
        excludeKeywords: Array.isArray(parsed.filters?.excludeKeywords)
          ? parsed.filters.excludeKeywords
          : fallback.filters.excludeKeywords,
      },
      telegramChatId: typeof parsed.telegramChatId === 'string' ? parsed.telegramChatId : '',
      pollIntervalMinutes: clampNumber(parsed.pollIntervalMinutes, 1, 60, 2),
      autoSendNewMatches:
        typeof parsed.autoSendNewMatches === 'boolean' ? parsed.autoSendNewMatches : true,
      template: {
        ...fallback.template,
        ...(parsed.template || {}),
      },
      monitorEnabled: Boolean(parsed.monitorEnabled),
      sentJobIds: mergedSentIds,
      sentTruelancerIds: mergedTlIds,
      sentExternalKeys: mergedExtKeys,
      deliveryHistory: Array.isArray(parsed.deliveryHistory)
        ? parsed.deliveryHistory.slice(0, 200)
        : [],
      scanLogs: Array.isArray(parsed.scanLogs) ? parsed.scanLogs.slice(0, 100) : [],
    };
  } catch {
    return {
      ...fallback,
      sentJobIds: txtKeys.freelancerIds,
      sentTruelancerIds: txtKeys.truelancerIds,
      sentExternalKeys: txtKeys.externalKeys,
    };
  }
}

/** নন-সিক্রেট স্টেট নিরাপদভাবে data/radar-state.json ফাইলে সেভ করে */
export function savePersistedData(data: PersistedData): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const filePath = ensureConfinedPath(STATE_FILE);
    const safePayload: PersistedData = {
      filters: data.filters,
      telegramChatId: data.telegramChatId,
      pollIntervalMinutes: data.pollIntervalMinutes,
      autoSendNewMatches: data.autoSendNewMatches,
      template: data.template,
      monitorEnabled: data.monitorEnabled,
      sentJobIds: data.sentJobIds.slice(-5000),
      sentTruelancerIds: (data.sentTruelancerIds || []).slice(-5000),
      sentExternalKeys: (data.sentExternalKeys || []).slice(-5000),
      deliveryHistory: data.deliveryHistory.slice(0, 200),
      scanLogs: data.scanLogs.slice(0, 100),
    };
    fs.writeFileSync(filePath, JSON.stringify(safePayload, null, 2), 'utf8');
  } catch (err) {
    console.error('Failed to persist non-secret radar state:', (err as Error).message);
  }
}
