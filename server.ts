/**
 * server.ts
 * --------------------------------------------------------------------------
 * Freelancer Radar এর মূল Express সার্ভার।
 * কাজসমূহ:
 *  1. Freelancer.com থেকে ম্যাচ করা লাইভ জব স্ক্যান ও অটো-মনিটরিং চালানো
 *  2. Telegram Bot API দিয়ে ইনবক্স/গ্রুপ/চ্যানেলে অ্যালার্ট পাঠানো
 *  3. লোকাল ব্যবহারের জন্য পরিষ্কার ও যাচাইকৃত .zip ফোল্ডার এক্সপোর্ট করা
 *  4. ডেভেলপমেন্টে Vite ও প্রোডাকশনে dist/ ফোল্ডার সার্ভ করা
 */

import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import JSZip from 'jszip';
import type {
  DeliveryRecord,
  DetectedChat,
  JobFilters,
  JobSource,
  MatchedJob,
  RadarState,
  ScanLogRecord,
  SkillItem,
  TelegramPublicConfig,
  TelegramTemplateConfig,
} from './src/types.ts';
import {
  CHAT_ID_REGEX,
  PORT,
  ROOT_DIR,
  TOKEN_REGEX,
  appendSentKeyToTxt,
  clampNumber,
  clearSentJobIdsTxt,
  getJobSentKey,
  loadPersistedData,
  loadSentKeysFromTxt,
  sanitizeStringList,
  savePersistedData,
  type PersistedData,
} from './server/config.ts';
import {
  ensureSkillsCatalog,
  fetchFreelancerProjects,
  formatBudgetSummaryForLog,
  matchAndTransformProject,
} from './server/freelancer.ts';
import { fetchAndMatchTruelancerJobs } from './server/truelancer.ts';
import { fetchAndMatchRemoteBoardJobs } from './server/remoteBoards.ts';
import {
  escapeHtml,
  formatTelegramJobHtml,
  maskToken,
  telegramApiCall,
} from './server/telegram.ts';

// --- রানটাইম স্টেট (Bot Token শুধু মেমোরি বা process.env-এ থাকে, ফাইলে লেখা হয় না) ---
const persisted = loadPersistedData();
let runtimeBotToken = '';
let liveJobs: MatchedJob[] = [];
let lastScanAt: number | null = null;
let nextScanAt: number | null = null;
let isScanning = false;
let lastScanError: string | null = null;
let monitorTimer: ReturnType<typeof setInterval> | null = null;

/** ENV অথবা রানটাইমে দেয়া বৈধ Bot Token রিটার্ন করে */
function getEffectiveBotToken(): { token: string; source: 'env' | 'runtime' | 'none' } {
  const envToken = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  if (envToken && TOKEN_REGEX.test(envToken)) {
    return { token: envToken, source: 'env' };
  }
  if (runtimeBotToken && TOKEN_REGEX.test(runtimeBotToken)) {
    return { token: runtimeBotToken, source: 'runtime' };
  }
  return { token: '', source: 'none' };
}

/** সেভ করা অথবা ENV থেকে বৈধ Chat ID রিটার্ন করে */
function getEffectiveChatId(): { chatId: string; source: 'env' | 'saved' | 'none' } {
  const saved = persisted.telegramChatId.trim();
  if (saved && CHAT_ID_REGEX.test(saved)) {
    return { chatId: saved, source: 'saved' };
  }
  const envChat = (process.env.TELEGRAM_CHAT_ID || '').trim();
  if (envChat && CHAT_ID_REGEX.test(envChat)) {
    return { chatId: envChat, source: 'env' };
  }
  return { chatId: '', source: 'none' };
}

/** ফ্রন্টএন্ডের জন্য নিরাপদ Telegram কনফিগ তৈরি করে (আসল টোকেন কখনো পাঠায় না) */
function buildPublicTelegramConfig(): TelegramPublicConfig {
  const { token, source } = getEffectiveBotToken();
  const { chatId, source: chatIdSource } = getEffectiveChatId();
  return {
    tokenConfigured: Boolean(token),
    tokenMask: maskToken(token),
    tokenSource: source,
    chatId,
    chatIdSource,
    pollIntervalMinutes: persisted.pollIntervalMinutes,
    autoSendNewMatches: persisted.autoSendNewMatches,
    template: persisted.template,
  };
}

/** ফ্রন্টএন্ডে পাঠানোর জন্য সম্পূর্ণ ড্যাশবোর্ড স্টেট সাজায় */
function buildPublicState(): RadarState {
  const sentFlSet = new Set(persisted.sentJobIds);
  const sentTlSet = new Set(persisted.sentTruelancerIds || []);
  const sentExtSet = new Set(persisted.sentExternalKeys || []);
  const deliveryMap = new Map<string, number>();
  for (const rec of persisted.deliveryHistory) {
    const key = getJobSentKey({ id: rec.jobId, source: rec.source, sourceKey: rec.sourceKey });
    if (rec.status === 'sent' && !deliveryMap.has(key)) {
      deliveryMap.set(key, rec.sentAt);
    }
  }
  const enrichedJobs = liveJobs.map((job) => {
    const key = getJobSentKey(job);
    const isSent =
      job.source === 'truelancer'
        ? sentTlSet.has(job.id)
        : !job.source || job.source === 'freelancer'
          ? sentFlSet.has(job.id)
          : sentExtSet.has(key);
    return {
      ...job,
      sentToTelegramAt: isSent
        ? deliveryMap.get(key) || job.sentToTelegramAt || Math.floor(Date.now() / 1000)
        : null,
    };
  });
  return {
    filters: persisted.filters,
    telegram: buildPublicTelegramConfig(),
    monitorEnabled: persisted.monitorEnabled,
    lastScanAt,
    nextScanAt,
    isScanning,
    lastScanError,
    jobs: enrichedJobs,
    sentJobIdsCount:
      persisted.sentJobIds.length +
      (persisted.sentTruelancerIds || []).length +
      (persisted.sentExternalKeys || []).length,
    deliveryHistory: persisted.deliveryHistory.slice(0, 100),
    scanLogs: persisted.scanLogs.slice(0, 50),
  };
}

/** একটি ম্যাচিং জব Telegram-এ পাঠায় এবং ডেলিভারি হিস্ট্রিতে রেকর্ড রাখে */
async function sendJobToTelegramInternal(
  job: MatchedJob,
  mode: 'auto' | 'manual',
): Promise<{ ok: boolean; error?: string }> {
  const { token } = getEffectiveBotToken();
  const { chatId } = getEffectiveChatId();

  if (!token) return { ok: false, error: 'Telegram Bot Token is not configured.' };
  if (!chatId) return { ok: false, error: 'Telegram Chat ID is not configured.' };

  const html = formatTelegramJobHtml(job, persisted.template);
  const replyMarkup = {
    inline_keyboard: [
      [
        {
          text: persisted.template.language === 'bn' ? 'প্রজেক্ট দেখুন' : 'Open Project',
          url: job.url,
        },
      ],
    ],
  };

  try {
    const result = await telegramApiCall(token, 'sendMessage', {
      chat_id: chatId,
      text: html,
      parse_mode: 'HTML',
      disable_web_page_preview: true,
      reply_markup: replyMarkup,
    });

    const sentKey = getJobSentKey(job);
    const budgetLabel = job.budgetLabelOverride || formatBudgetSummaryForLog(job);
    const record: DeliveryRecord = {
      id: crypto.randomUUID(),
      jobId: job.id,
      source: job.source || 'freelancer',
      sourceKey: sentKey,
      jobTitle: job.title,
      jobUrl: job.url,
      budgetLabel,
      matchedSkills: Array.from(new Set([...job.matchedSkills, ...job.matchedKeywords])),
      sentAt: Math.floor(Date.now() / 1000),
      mode,
      status: result.ok ? 'sent' : 'failed',
      error: result.ok ? undefined : result.description,
    };

    persisted.deliveryHistory.unshift(record);
    persisted.deliveryHistory = persisted.deliveryHistory.slice(0, 200);

    if (result.ok) {
      if (job.source === 'truelancer') {
        const list = persisted.sentTruelancerIds || [];
        if (!list.includes(job.id)) list.push(job.id);
        persisted.sentTruelancerIds = list;
      } else if (!job.source || job.source === 'freelancer') {
        if (!persisted.sentJobIds.includes(job.id)) {
          persisted.sentJobIds.push(job.id);
        }
      } else {
        const list = persisted.sentExternalKeys || [];
        if (!list.includes(sentKey)) list.push(sentKey);
        persisted.sentExternalKeys = list;
      }
      // সাথে সাথে data/sent_job_ids.txt ফাইলে সেভ করা হয়
      appendSentKeyToTxt(sentKey);
      job.sentToTelegramAt = record.sentAt;
    }

    savePersistedData(persisted);
    return result.ok
      ? { ok: true }
      : { ok: false, error: result.description || 'Failed to deliver message.' };
  } catch (err) {
    const msg = (err as Error).message || 'Telegram request failed.';
    const sentKey = getJobSentKey(job);
    persisted.deliveryHistory.unshift({
      id: crypto.randomUUID(),
      jobId: job.id,
      source: job.source || 'freelancer',
      sourceKey: sentKey,
      jobTitle: job.title,
      jobUrl: job.url,
      budgetLabel: job.budgetLabelOverride || formatBudgetSummaryForLog(job),
      matchedSkills: Array.from(new Set([...job.matchedSkills, ...job.matchedKeywords])),
      sentAt: Math.floor(Date.now() / 1000),
      mode,
      status: 'failed',
      error: msg,
    });
    persisted.deliveryHistory = persisted.deliveryHistory.slice(0, 200);
    savePersistedData(persisted);
    return { ok: false, error: msg };
  }
}

/** Freelancer.com থেকে নতুন জব স্ক্যান করে ফিল্টার ও প্রয়োজনে Telegram-এ পাঠায় */
async function runScan(source: 'manual' | 'auto'): Promise<{
  ok: boolean;
  fetchedCount: number;
  matchedCount: number;
  newMatchesCount: number;
  sentCount: number;
  error?: string;
}> {
  if (isScanning) {
    return {
      ok: false,
      fetchedCount: 0,
      matchedCount: liveJobs.length,
      newMatchesCount: 0,
      sentCount: 0,
      error: 'A scan is already running.',
    };
  }
  isScanning = true;
  lastScanError = null;

  try {
    // প্রতি স্ক্যানে data/sent_job_ids.txt এর সর্বশেষ আইডি মিলিয়ে নেয়া হয়
    const latestTxt = loadSentKeysFromTxt();
    const sentFlSet = new Set([...persisted.sentJobIds, ...latestTxt.freelancerIds]);
    const sentTlSet = new Set([...(persisted.sentTruelancerIds || []), ...latestTxt.truelancerIds]);
    const sentExtSet = new Set([...(persisted.sentExternalKeys || []), ...latestTxt.externalKeys]);
    persisted.sentJobIds = Array.from(sentFlSet);
    persisted.sentTruelancerIds = Array.from(sentTlSet);
    persisted.sentExternalKeys = Array.from(sentExtSet);

    // Freelancer + Truelancer + ৭টি রিমোট/ফ্রিল্যান্স বোর্ড থেকে একসাথে নিরাপদভাবে ডেটা সংগ্রহ (Upwork বাদে)
    const [flResult, tlResult, rbResult] = await Promise.allSettled([
      fetchFreelancerProjects(persisted.filters),
      fetchAndMatchTruelancerJobs(
        persisted.filters,
        persisted.sentTruelancerIds,
        persisted.deliveryHistory,
      ),
      fetchAndMatchRemoteBoardJobs(persisted.filters, sentExtSet, persisted.deliveryHistory),
    ]);

    let totalFetched = 0;
    const matched: MatchedJob[] = [];
    const partialErrors: string[] = [];

    if (flResult.status === 'fulfilled') {
      totalFetched += flResult.value.length;
      for (const raw of flResult.value) {
        const transformed = matchAndTransformProject(
          raw,
          persisted.filters,
          persisted.sentJobIds,
          persisted.deliveryHistory,
        );
        if (transformed) matched.push({ ...transformed, source: 'freelancer', sourceKey: String(transformed.id) });
      }
    } else {
      partialErrors.push(`Freelancer: ${(flResult.reason as Error)?.message || 'failed'}`);
    }

    if (tlResult.status === 'fulfilled') {
      totalFetched += tlResult.value.fetchedCount;
      matched.push(...tlResult.value.jobs.map((j) => ({ ...j, sourceKey: `tl:${j.id}` })));
    } else {
      partialErrors.push(`Truelancer: ${(tlResult.reason as Error)?.message || 'failed'}`);
    }

    if (rbResult.status === 'fulfilled') {
      totalFetched += rbResult.value.fetchedCount;
      matched.push(...rbResult.value.jobs);
      if (rbResult.value.warnings.length > 0) {
        partialErrors.push(...rbResult.value.warnings.slice(0, 3));
      }
    } else {
      partialErrors.push(`RemoteBoards: ${(rbResult.reason as Error)?.message || 'failed'}`);
    }

    if (
      flResult.status === 'rejected' &&
      tlResult.status === 'rejected' &&
      rbResult.status === 'rejected'
    ) {
      throw new Error(partialErrors.join(' | '));
    }

    // সর্বশেষ পোস্টগুলো সবার উপরে রেখে ম্যাচ করা জবগুলো ক্যাশে রাখা হয়
    matched.sort((a, b) => b.submittedAt - a.submittedAt);
    liveJobs = matched.slice(0, 300);

    const newMatches = matched.filter((j) => {
      if (j.source === 'truelancer') return !sentTlSet.has(j.id);
      if (!j.source || j.source === 'freelancer') return !sentFlSet.has(j.id);
      return !sentExtSet.has(getJobSentKey(j));
    });

    let sentCount = 0;
    const { token } = getEffectiveBotToken();
    const { chatId } = getEffectiveChatId();

    const shouldAutoSend =
      persisted.autoSendNewMatches &&
      Boolean(token) &&
      Boolean(chatId) &&
      (source === 'auto' || persisted.monitorEnabled);

    if (shouldAutoSend && newMatches.length > 0) {
      // এক সাথে সর্বোচ্চ ২০টি নতুন জব পাঠানো হয় যাতে Telegram ফ্লাড লিমিট না লাগে
      const toSend = newMatches.slice(0, 20).reverse();
      for (const job of toSend) {
        const sendRes = await sendJobToTelegramInternal(job, 'auto');
        if (sendRes.ok) sentCount += 1;
        await new Promise((r) => setTimeout(r, 700));
      }
    }

    lastScanAt = Math.floor(Date.now() / 1000);
    if (persisted.monitorEnabled) {
      nextScanAt = lastScanAt + persisted.pollIntervalMinutes * 60;
    }

    const log: ScanLogRecord = {
      id: crypto.randomUUID(),
      timestamp: lastScanAt,
      source,
      fetchedCount: totalFetched,
      matchedCount: matched.length,
      newMatchesCount: newMatches.length,
      sentCount,
      status: 'ok',
      error: partialErrors.length > 0 ? partialErrors.join(' | ') : undefined,
    };
    persisted.scanLogs.unshift(log);
    persisted.scanLogs = persisted.scanLogs.slice(0, 100);
    savePersistedData(persisted);

    return {
      ok: true,
      fetchedCount: totalFetched,
      matchedCount: matched.length,
      newMatchesCount: newMatches.length,
      sentCount,
    };
  } catch (err) {
    const errorMsg = (err as Error).message || 'Failed to reach Freelancer.com API.';
    lastScanError = errorMsg;
    lastScanAt = Math.floor(Date.now() / 1000);
    if (persisted.monitorEnabled) {
      nextScanAt = lastScanAt + persisted.pollIntervalMinutes * 60;
    }
    persisted.scanLogs.unshift({
      id: crypto.randomUUID(),
      timestamp: lastScanAt,
      source,
      fetchedCount: 0,
      matchedCount: 0,
      newMatchesCount: 0,
      sentCount: 0,
      status: 'error',
      error: errorMsg,
    });
    persisted.scanLogs = persisted.scanLogs.slice(0, 100);
    savePersistedData(persisted);
    return {
      ok: false,
      fetchedCount: 0,
      matchedCount: 0,
      newMatchesCount: 0,
      sentCount: 0,
      error: errorMsg,
    };
  } finally {
    isScanning = false;
  }
}

/** ব্যাকগ্রাউন্ড অটো-মনিটরিং টাইমার চালু বা বন্ধ করে */
function restartMonitorTimer(): void {
  if (monitorTimer) {
    clearInterval(monitorTimer);
    monitorTimer = null;
  }
  if (persisted.monitorEnabled) {
    const intervalMs = Math.max(1, persisted.pollIntervalMinutes) * 60 * 1000;
    nextScanAt = Math.floor(Date.now() / 1000) + Math.max(1, persisted.pollIntervalMinutes) * 60;
    monitorTimer = setInterval(() => {
      void runScan('auto');
    }, intervalMs);
  } else {
    nextScanAt = null;
  }
}

/**
 * Windows Explorer, WinRAR, 7-Zip, macOS ও Linux-এ ১০০% কাজ করে এমন
 * স্ট্যান্ডার্ড .zip আর্কাইভ তৈরি করে (কোনো .env বা সিক্রেট ছাড়া)।
 */
async function buildLocalProjectZip(): Promise<Buffer> {
  const zip = new JSZip();

  const allowlistedFiles = [
    'package.json',
    'tsconfig.json',
    'vite.config.ts',
    'index.html',
    'metadata.json',
    '.env.example',
    '.gitignore',
    '.github/workflows/scraper.yml',
    'README.md',
    'start-windows.bat',
    'start-mac-linux.sh',
    'start-scraper-windows.bat',
    'start-scraper-mac-linux.sh',
    'scraper.ts',
    'server.ts',
    'server/config.ts',
    'server/keywords.ts',
    'server/freelancer.ts',
    'server/truelancer.ts',
    'server/remoteBoards.ts',
    'server/telegram.ts',
    'src/main.tsx',
    'src/App.tsx',
    'src/index.css',
    'src/types.ts',
    'src/i18n.ts',
    'src/lib/telegramFormat.ts',
    'src/components/Sidebar.tsx',
    'src/components/JobFeedView.tsx',
    'src/components/JobDetailDrawer.tsx',
    'src/components/SkillsFiltersView.tsx',
    'src/components/TelegramSetupView.tsx',
    'src/components/DeliveryLogView.tsx',
  ];

  for (const relPath of allowlistedFiles) {
    const resolved = path.resolve(ROOT_DIR, relPath);
    if (!resolved.startsWith(ROOT_DIR + path.sep)) continue;
    if (!fs.existsSync(resolved)) continue;

    let text = fs.readFileSync(resolved, 'utf8');
    // OS অনুযায়ী সঠিক লাইন-এন্ডিং নিশ্চিত করা (.bat -> CRLF, .sh -> LF)
    if (relPath.endsWith('.bat')) {
      text = text.replace(/\r?\n/g, '\r\n');
    } else if (relPath.endsWith('.sh')) {
      text = text.replace(/\r\n/g, '\n');
    }

    zip.file(`freelancer-radar/${relPath}`, Buffer.from(text, 'utf8'), {
      createFolders: false,
      compression: 'DEFLATE',
    });
  }

  // বর্তমান নন-সিক্রেট স্কিল ও ফিল্টারসহ পরিষ্কার data/radar-state.json যুক্ত করা
  const exportState: PersistedData = {
    filters: persisted.filters,
    telegramChatId: '',
    pollIntervalMinutes: persisted.pollIntervalMinutes,
    autoSendNewMatches: persisted.autoSendNewMatches,
    template: persisted.template,
    monitorEnabled: false,
    sentJobIds: [],
    sentTruelancerIds: [],
    sentExternalKeys: [],
    deliveryHistory: [],
    scanLogs: [],
  };
  zip.file(
    'freelancer-radar/data/radar-state.json',
    Buffer.from(JSON.stringify(exportState, null, 2), 'utf8'),
    { createFolders: false, compression: 'DEFLATE' },
  );
  zip.file(
    'freelancer-radar/data/sent_job_ids.txt',
    Buffer.from(
      '# Telegram-এ পাঠানো জব আইডি (প্রতি লাইনে একটি আইডি)\n# Freelancer.com: শুধু সংখ্যা (যেমন 40876444)\n# Truelancer.com: tl: প্রিফিক্সসহ (যেমন tl:665224)\n# অন্যান্য রিমোট/ATS সাইট: rm:, ro:, wwr:, him:, wn:, jc:, ab:, rwfa:, jp:, py:, fdw:, hn:, wk:, gob:, lj:, nd: প্রিফিক্সসহ\n# এই তালিকার কোনো আইডি দ্বিতীয়বার Telegram-এ পাঠানো হবে না।\n',
      'utf8',
    ),
    { createFolders: false, compression: 'DEFLATE' },
  );

  // platform: 'DOS' + createFolders: false = সব Windows/Mac/Linux টুলে সর্বোচ্চ সামঞ্জস্য
  const buffer = await zip.generateAsync({
    type: 'nodebuffer',
    platform: 'DOS',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  // PK\x03\x04 ZIP ম্যাজিক হেডার নিশ্চিত করা
  if (
    buffer.length < 4 ||
    buffer[0] !== 0x50 ||
    buffer[1] !== 0x4b ||
    buffer[2] !== 0x03 ||
    buffer[3] !== 0x04
  ) {
    throw new Error('Generated archive failed ZIP header validation.');
  }

  return buffer;
}

/** মূল Express অ্যাপ তৈরি ও চালু করা */
async function createServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // --- API রাউটগুলো ---

  // বর্তমান ড্যাশবোর্ড স্টেট (জব তালিকা, ফিল্টার, লগ, নিরাপদ Telegram অবস্থা)
  app.get('/api/state', (_req, res) => {
    res.json(buildPublicState());
  });

  // Freelancer.com এর ৩,৫০০+ অফিসিয়াল স্কিল থেকে লাইভ সার্চ
  app.get('/api/skills', async (req, res) => {
    const query = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const catalog = await ensureSkillsCatalog();
    if (!query) {
      res.json({ skills: catalog.slice(0, 40) });
      return;
    }
    const matches = catalog
      .filter(
        (s) =>
          s.name.toLowerCase().includes(query) ||
          (s.category && s.category.toLowerCase().includes(query)),
      )
      .sort((a, b) => {
        const aStart = a.name.toLowerCase().startsWith(query) ? 0 : 1;
        const bStart = b.name.toLowerCase().startsWith(query) ? 0 : 1;
        if (aStart !== bStart) return aStart - bStart;
        return a.name.length - b.name.length;
      })
      .slice(0, 30);
    res.json({ skills: matches });
  });

  // স্কিল ও ফিল্টার আপডেট করে সেভ করা
  app.put('/api/config/filters', (req, res) => {
    const body = req.body as Partial<JobFilters> | undefined;
    if (!body || typeof body !== 'object') {
      res.status(400).json({ error: 'Invalid filter payload.' });
      return;
    }

    const validSkills: SkillItem[] = Array.isArray(body.skills)
      ? body.skills
          .filter(
            (s): s is SkillItem =>
              Boolean(s) &&
              Number.isInteger(s.id) &&
              s.id > 0 &&
              typeof s.name === 'string' &&
              s.name.trim().length > 0,
          )
          .slice(0, 30)
          .map((s) => ({
            id: s.id,
            name: s.name.trim().slice(0, 80),
            seoUrl: typeof s.seoUrl === 'string' ? s.seoUrl.trim().slice(0, 80) : String(s.id),
            category: typeof s.category === 'string' ? s.category.trim().slice(0, 80) : undefined,
          }))
      : persisted.filters.skills;

    const projectType =
      body.projectType === 'fixed' || body.projectType === 'hourly' ? body.projectType : 'all';

    persisted.filters = {
      skills: validSkills,
      includeKeywords: sanitizeStringList(body.includeKeywords, 20, 40),
      excludeKeywords: sanitizeStringList(body.excludeKeywords, 30, 40),
      projectType,
      minBudgetUsd: clampNumber(body.minBudgetUsd, 0, 1000000, 0),
      maxBudgetUsd: clampNumber(body.maxBudgetUsd, 0, 1000000, 0),
      maxBids: clampNumber(body.maxBids, 0, 500, 0),
      minMatchedSkills: clampNumber(body.minMatchedSkills, 1, 10, 1),
      language:
        typeof body.language === 'string' && /^[a-z]{2,3}$|^all$/.test(body.language)
          ? body.language
          : 'en',
      excludeLocal: Boolean(body.excludeLocal),
      urgentOrFeaturedOnly: Boolean(body.urgentOrFeaturedOnly),
    };

    liveJobs = [];
    savePersistedData(persisted);
    res.json({ ok: true, state: buildPublicState() });
  });

  // Telegram Bot Token (শুধু মেমোরিতে), Chat ID, বিরতি ও টেমপ্লেট সেভ করা
  app.put('/api/config/telegram', (req, res) => {
    const body = req.body as {
      botToken?: string;
      chatId?: string;
      pollIntervalMinutes?: number;
      autoSendNewMatches?: boolean;
      template?: Partial<TelegramTemplateConfig>;
    };

    if (!body || typeof body !== 'object') {
      res.status(400).json({ error: 'Invalid Telegram configuration.' });
      return;
    }

    if (typeof body.botToken === 'string' && body.botToken.trim().length > 0) {
      const token = body.botToken.trim();
      if (!TOKEN_REGEX.test(token)) {
        res.status(400).json({
          error:
            'Invalid Bot Token format. Copy the exact token from @BotFather (e.g. 123456789:AAH...).',
        });
        return;
      }
      runtimeBotToken = token;
    }

    if (typeof body.chatId === 'string') {
      const chatId = body.chatId.trim();
      if (chatId && !CHAT_ID_REGEX.test(chatId)) {
        res.status(400).json({
          error:
            'Invalid Chat ID format. Use a numeric ID (e.g. 123456789 or -100...) or @channelname.',
        });
        return;
      }
      persisted.telegramChatId = chatId;
    }

    if (body.pollIntervalMinutes !== undefined) {
      persisted.pollIntervalMinutes = clampNumber(body.pollIntervalMinutes, 1, 60, 2);
      if (persisted.monitorEnabled) restartMonitorTimer();
    }

    if (typeof body.autoSendNewMatches === 'boolean') {
      persisted.autoSendNewMatches = body.autoSendNewMatches;
    }

    if (body.template && typeof body.template === 'object') {
      const tpl = body.template;
      persisted.template = {
        language: tpl.language === 'en' ? 'en' : 'bn',
        headerText:
          typeof tpl.headerText === 'string'
            ? tpl.headerText.trim().slice(0, 80)
            : persisted.template.headerText,
        includeDescription:
          typeof tpl.includeDescription === 'boolean'
            ? tpl.includeDescription
            : persisted.template.includeDescription,
        descriptionLength: clampNumber(
          tpl.descriptionLength,
          80,
          600,
          persisted.template.descriptionLength,
        ),
        includeSkills:
          typeof tpl.includeSkills === 'boolean'
            ? tpl.includeSkills
            : persisted.template.includeSkills,
        includeBids:
          typeof tpl.includeBids === 'boolean' ? tpl.includeBids : persisted.template.includeBids,
        includeBudgetUsd:
          typeof tpl.includeBudgetUsd === 'boolean'
            ? tpl.includeBudgetUsd
            : persisted.template.includeBudgetUsd,
      };
    }

    savePersistedData(persisted);
    res.json({ ok: true, state: buildPublicState() });
  });

  // রানটাইম Bot Token মুছে ফেলা
  app.delete('/api/config/telegram/token', (_req, res) => {
    runtimeBotToken = '';
    res.json({ ok: true, state: buildPublicState() });
  });

  // বটে আসা সাম্প্রতিক মেসেজ থেকে Chat ID অটো-ডিটেক্ট করা
  app.post('/api/telegram/detect-chat', async (req, res) => {
    const providedToken =
      typeof req.body?.botToken === 'string' ? req.body.botToken.trim() : '';
    const token = providedToken || getEffectiveBotToken().token;

    if (!token || !TOKEN_REGEX.test(token)) {
      res.status(400).json({ error: 'Enter a valid Telegram Bot Token first.' });
      return;
    }

    try {
      const result = await telegramApiCall(token, 'getUpdates', { limit: 25 });
      if (!result.ok) {
        res.status(400).json({ error: result.description || 'Could not fetch Telegram updates.' });
        return;
      }

      const updates = Array.isArray(result.result) ? result.result : [];
      const seen = new Map<string, DetectedChat>();

      type TelegramChatShape = {
        id?: number;
        title?: string;
        first_name?: string;
        last_name?: string;
        username?: string;
        type?: string;
      };
      for (const u of updates as Array<{
        message?: { chat?: TelegramChatShape };
        channel_post?: { chat?: TelegramChatShape };
        my_chat_member?: { chat?: TelegramChatShape };
      }>) {
        const chat = u.message?.chat || u.channel_post?.chat || u.my_chat_member?.chat;
        if (!chat || chat.id === undefined) continue;
        const idStr = String(chat.id);
        if (seen.has(idStr)) continue;
        const title =
          chat.title ||
          [chat.first_name, chat.last_name].filter(Boolean).join(' ') ||
          (chat.username ? `@${chat.username}` : idStr);
        seen.set(idStr, {
          id: idStr,
          title,
          username: chat.username ? `@${chat.username}` : null,
          type: chat.type || 'private',
        });
      }

      res.json({ ok: true, chats: Array.from(seen.values()) });
    } catch (err) {
      res.status(502).json({ error: (err as Error).message || 'Telegram API unreachable.' });
    }
  });

  // Telegram কানেকশন যাচাই করতে টেস্ট মেসেজ পাঠানো
  app.post('/api/telegram/test', async (req, res) => {
    const providedToken =
      typeof req.body?.botToken === 'string' && req.body.botToken.trim().length > 0
        ? req.body.botToken.trim()
        : '';
    const providedChatId =
      typeof req.body?.chatId === 'string' && req.body.chatId.trim().length > 0
        ? req.body.chatId.trim()
        : '';

    const token = providedToken || getEffectiveBotToken().token;
    const chatId = providedChatId || getEffectiveChatId().chatId;

    if (!token || !TOKEN_REGEX.test(token)) {
      res.status(400).json({ error: 'Valid Telegram Bot Token is required.' });
      return;
    }
    if (!chatId || !CHAT_ID_REGEX.test(chatId)) {
      res.status(400).json({ error: 'Valid Telegram Chat ID or @channel is required.' });
      return;
    }

    const isBn = persisted.template.language === 'bn';
    const testText = isBn
      ? `<b>Freelancer Radar — টেস্ট অ্যালার্ট</b>\n\nআপনার Telegram বট সফলভাবে কানেক্ট হয়েছে!\n\n<b>নির্বাচিত স্কিল:</b> ${escapeHtml(
          persisted.filters.skills.map((s) => s.name).join(', ') || 'সব',
        )}\n<b>স্ক্যান বিরতি:</b> প্রতি ${persisted.pollIntervalMinutes} মিনিটে`
      : `<b>Freelancer Radar — Test Alert</b>\n\nYour Telegram bot is connected and ready!\n\n<b>Active Skills:</b> ${escapeHtml(
          persisted.filters.skills.map((s) => s.name).join(', ') || 'All',
        )}\n<b>Scan Interval:</b> Every ${persisted.pollIntervalMinutes} min`;

    try {
      const result = await telegramApiCall(token, 'sendMessage', {
        chat_id: chatId,
        text: testText,
        parse_mode: 'HTML',
        disable_web_page_preview: true,
      });
      if (!result.ok) {
        res.status(400).json({ error: result.description || 'Failed to send test message.' });
        return;
      }
      res.json({ ok: true });
    } catch (err) {
      res.status(502).json({ error: (err as Error).message || 'Could not reach Telegram API.' });
    }
  });

  // নির্দিষ্ট একটি জব ম্যানুয়ালি Telegram-এ পাঠানো
  app.post('/api/telegram/send-job', async (req, res) => {
    const jobId = Number(req.body?.jobId);
    const validSources: JobSource[] = [
      'freelancer',
      'truelancer',
      'remotive',
      'remoteok',
      'weworkremotely',
      'himalayas',
      'workingnomads',
      'jobicy',
      'arbeitnow',
      'realworkfromanywhere',
      'jobspresso',
      'pythonjobs',
      'fourdayweek',
      'hackernews',
      'workable',
      'getonbrd',
      'landingjobs',
      'nodesk',
    ];
    const reqSource =
      typeof req.body?.source === 'string' && validSources.includes(req.body.source as JobSource)
        ? (req.body.source as JobSource)
        : undefined;
    if (!Number.isInteger(jobId) || jobId <= 0) {
      res.status(400).json({ error: 'Valid jobId is required.' });
      return;
    }
    const job = liveJobs.find((j) =>
      reqSource ? j.id === jobId && (j.source || 'freelancer') === reqSource : j.id === jobId,
    );
    if (!job) {
      res.status(404).json({ error: 'Job not found in current scan cache. Please scan again.' });
      return;
    }
    const result = await sendJobToTelegramInternal(job, 'manual');
    if (!result.ok) {
      res.status(400).json({ error: result.error || 'Failed to send job to Telegram.' });
      return;
    }
    res.json({ ok: true, state: buildPublicState() });
  });

  // ম্যানুয়াল স্ক্যান চালানো
  app.post('/api/scan', async (_req, res) => {
    const result = await runScan('manual');
    res.status(result.ok ? 200 : 502).json({ ...result, state: buildPublicState() });
  });

  // অটো-মনিটরিং চালু/বন্ধ করা
  app.post('/api/monitor/toggle', (req, res) => {
    const enabled =
      typeof req.body?.enabled === 'boolean' ? req.body.enabled : !persisted.monitorEnabled;
    persisted.monitorEnabled = enabled;
    savePersistedData(persisted);
    restartMonitorTimer();
    if (enabled && liveJobs.length === 0) {
      void runScan('auto');
    }
    res.json({ ok: true, state: buildPublicState() });
  });

  // হিস্ট্রি বা ডুপ্লিকেট ক্যাশ পরিষ্কার করা
  app.delete('/api/history', (req, res) => {
    const scope = req.query.scope === 'cache' ? 'cache' : 'logs';
    if (scope === 'cache') {
      persisted.sentJobIds = [];
      persisted.sentTruelancerIds = [];
      persisted.sentExternalKeys = [];
      clearSentJobIdsTxt();
      for (const j of liveJobs) j.sentToTelegramAt = null;
    } else {
      persisted.deliveryHistory = [];
      persisted.scanLogs = [];
    }
    savePersistedData(persisted);
    res.json({ ok: true, state: buildPublicState() });
  });

  // লোকাল চালানোর জন্য পরিষ্কার ও যাচাইকৃত .zip ডাউনলোড
  app.get('/api/export/zip', async (_req, res) => {
    try {
      const buffer = await buildLocalProjectZip();
      res.status(200);
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', 'attachment; filename="freelancer-radar-local.zip"');
      res.setHeader('Content-Length', String(buffer.length));
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.end(buffer);
    } catch (err) {
      res.status(500).json({ error: (err as Error).message || 'Failed to build ZIP archive.' });
    }
  });

  // --- ডেভেলপমেন্টে Vite মিডলওয়্যার এবং প্রোডাকশনে dist/ ফোল্ডার সার্ভ করা ---
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(ROOT_DIR, 'dist');
    app.use(express.static(distDir));
    app.use((_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  if (persisted.monitorEnabled) {
    restartMonitorTimer();
  }

  // সার্ভার চালু হওয়ার পর স্কিল ক্যাটালগ ও প্রথম স্ক্যান ব্যাকগ্রাউন্ডে চালানো
  void ensureSkillsCatalog();
  void runScan('auto');

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Freelancer Radar listening on http://localhost:${PORT}`);
  });
}

void createServer();
