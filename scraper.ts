/**
 * scraper.ts
 * --------------------------------------------------------------------------
 * ব্রাউজার বা লোকালহোস্ট ওয়েব পেজ ছাড়াই সরাসরি টার্মিনালে চালানোর স্ক্রাপার।
 *
 * বৈশিষ্ট্য:
 *  - Freelancer.com এর অফিসিয়াল পাবলিক API ব্যবহার করে (কোনো লগইন বা কুকি লাগে না)
 *  - আপনার একাউন্টের সেশন/লগইনের সাথে এর কোনো সম্পর্ক নেই
 *  - প্রতি ২ মিনিট পর পর (হালকা ±১০ সেকেন্ড জিটারসহ) নতুন জব খুঁজে আনে
 *  - শুধু নতুন জবগুলোই Telegram-এ পাঠায় (আগে পাঠানো জব কখনো ডুপ্লিকেট হয় না)
 *  - HTTP 429 রেট-লিমিট পেলে স্বয়ংক্রিয়ভাবে বিরতি বাড়িয়ে নিরাপদ থাকে
 *
 * চালানোর নিয়ম:
 *   npm run scraper
 *   অথবা Windows-এ start-scraper-windows.bat ডাবল-ক্লিক করুন
 */

import dns from 'dns';
import 'dotenv/config';
import crypto from 'crypto';
import type { DeliveryRecord, MatchedJob, ScanLogRecord } from './src/types.ts';
import {
  CHAT_ID_REGEX,
  TOKEN_REGEX,
  appendSentKeyToTxt,
  clampNumber,
  getJobSentKey,
  loadPersistedData,
  loadSentKeysFromTxt,
  savePersistedData,
} from './server/config.ts';
import {
  fetchFreelancerProjects,
  formatBudgetSummaryForLog,
  matchAndTransformProject,
} from './server/freelancer.ts';
import { fetchAndMatchTruelancerJobs } from './server/truelancer.ts';
import { fetchAndMatchRemoteBoardJobs } from './server/remoteBoards.ts';
import { PLATFORM_NAMES } from './server/keywords.ts';
import { formatTelegramJobHtml, telegramApiCall } from './server/telegram.ts';

// Windows/ISP-তে broken IPv6 রুটের কারণে fetch timeout এড়াতে IPv4 অগ্রাধিকার
dns.setDefaultResultOrder('ipv4first');

// --- কনফিগারেশন (.env থেকে পড়া হয়) ---
const BOT_TOKEN = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
const ENV_CHAT_ID = (process.env.TELEGRAM_CHAT_ID || '').trim();
const POLL_MINUTES = clampNumber(process.env.POLL_INTERVAL_MINUTES, 1, 60, 2);
// এক সাইকেলে সর্বোচ্চ কয়টি নতুন জব পাঠানো হবে (.env এ MAX_SEND_PER_CYCLE দিয়ে বদলাতে পারবেন)
const MAX_SEND_PER_CYCLE = clampNumber(process.env.MAX_SEND_PER_CYCLE, 1, 50, 20);
// --once ফ্ল্যাগ দিলে শুধু একবার স্ক্যান করে পরিষ্কারভাবে বন্ধ হয় (GitHub Actions / cron এর জন্য)
const RUN_ONCE = process.argv.includes('--once') || process.env.RUN_ONCE === 'true';

const persisted = loadPersistedData();
const CHAT_ID = ENV_CHAT_ID || persisted.telegramChatId.trim();

let isRunning = true;
let backoffExtraMs = 0;

/** টার্মিনালে পরিষ্কার সময়সহ লগ দেখানোর হেল্পার */
function log(message: string): void {
  const time = new Date().toLocaleTimeString('en-GB', { hour12: false });
  console.log(`[${time}] ${message}`);
}

/** নির্দিষ্ট মিলিসেকেন্ড অপেক্ষা করার হেল্পার */
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * একটি ম্যাচ করা জব Telegram-এ পাঠায় এবং ডেলিভারি হিস্ট্রি ও
 * ডুপ্লিকেট লিস্ট (data/radar-state.json) আপডেট করে।
 */
async function sendJob(job: MatchedJob): Promise<boolean> {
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
    const res = await telegramApiCall(BOT_TOKEN, 'sendMessage', {
      chat_id: CHAT_ID,
      text: html,
      parse_mode: 'HTML',
      disable_web_page_preview: true,
      reply_markup: replyMarkup,
    });

    const sentKey = getJobSentKey(job);
    const record: DeliveryRecord = {
      id: crypto.randomUUID(),
      jobId: job.id,
      source: job.source || 'freelancer',
      sourceKey: sentKey,
      jobTitle: job.title,
      jobUrl: job.url,
      budgetLabel: job.budgetLabelOverride || formatBudgetSummaryForLog(job),
      matchedSkills: Array.from(new Set([...job.matchedSkills, ...job.matchedKeywords])),
      sentAt: Math.floor(Date.now() / 1000),
      mode: 'auto',
      status: res.ok ? 'sent' : 'failed',
      error: res.ok ? undefined : res.description,
    };

    persisted.deliveryHistory.unshift(record);
    persisted.deliveryHistory = persisted.deliveryHistory.slice(0, 200);

    if (res.ok) {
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
      // সাথে সাথে data/sent_job_ids.txt ফাইলে সেভ করা হয় যাতে দ্বিতীয়বার না যায়
      appendSentKeyToTxt(sentKey);
      savePersistedData(persisted);
      return true;
    }

    log(`Telegram send failed for #${job.id}: ${res.description || 'Unknown error'}`);
    savePersistedData(persisted);
    return false;
  } catch (err) {
    log(`Telegram error for #${job.id}: ${(err as Error).message}`);
    return false;
  }
}

/**
 * একবার সম্পূর্ণ স্ক্যান চালায়:
 *  ১) Freelancer.com পাবলিক API থেকে ডেটা আনে
 *  ২) শুধু আপনার স্কিল ও স্ট্রিক্ট কিওয়ার্ড ম্যাচ করে
 *  ৩) আগে কখনো পাঠানো হয়নি এমন নতুন জব Telegram-এ পাঠায়
 */
async function scanOnce(): Promise<void> {
  const startedAt = Date.now();
  try {
    // প্রতি স্ক্যানেই data/sent_job_ids.txt পুনরায় পড়া হয় (সব প্ল্যাটফর্মের আইডিসহ)
    const latestTxt = loadSentKeysFromTxt();
    const sentFlSet = new Set([...persisted.sentJobIds, ...latestTxt.freelancerIds]);
    const sentTlSet = new Set([...(persisted.sentTruelancerIds || []), ...latestTxt.truelancerIds]);
    const sentExtSet = new Set([...(persisted.sentExternalKeys || []), ...latestTxt.externalKeys]);
    persisted.sentJobIds = Array.from(sentFlSet);
    persisted.sentTruelancerIds = Array.from(sentTlSet);
    persisted.sentExternalKeys = Array.from(sentExtSet);

    // Freelancer + Truelancer + ৭টি রিমোট বোর্ড থেকে একসাথে নিরাপদভাবে ডেটা সংগ্রহ (Upwork বাদে)
    const [flResult, tlResult, rbResult] = await Promise.allSettled([
      fetchFreelancerProjects(persisted.filters),
      fetchAndMatchTruelancerJobs(
        persisted.filters,
        persisted.sentTruelancerIds,
        persisted.deliveryHistory,
      ),
      fetchAndMatchRemoteBoardJobs(persisted.filters, sentExtSet, persisted.deliveryHistory),
    ]);

    let flFetched = 0;
    let flMatched = 0;
    let tlFetched = 0;
    let tlMatched = 0;
    let rbFetched = 0;
    let rbMatched = 0;
    const matched: MatchedJob[] = [];

    if (flResult.status === 'fulfilled') {
      flFetched = flResult.value.length;
      for (const raw of flResult.value) {
        const job = matchAndTransformProject(
          raw,
          persisted.filters,
          persisted.sentJobIds,
          persisted.deliveryHistory,
        );
        if (job) {
          matched.push({ ...job, source: 'freelancer', sourceKey: String(job.id) });
          flMatched += 1;
        }
      }
    } else {
      log(`Freelancer warning: ${(flResult.reason as Error)?.message || 'failed'}`);
    }

    if (tlResult.status === 'fulfilled') {
      tlFetched = tlResult.value.fetchedCount;
      tlMatched = tlResult.value.jobs.length;
      matched.push(...tlResult.value.jobs.map((j) => ({ ...j, sourceKey: `tl:${j.id}` })));
    } else {
      log(`Truelancer warning: ${(tlResult.reason as Error)?.message || 'failed'}`);
    }

    if (rbResult.status === 'fulfilled') {
      rbFetched = rbResult.value.fetchedCount;
      rbMatched = rbResult.value.jobs.length;
      matched.push(...rbResult.value.jobs);
      for (const w of rbResult.value.warnings) log(`Board warning: ${w}`);
    } else {
      log(`Remote boards warning: ${(rbResult.reason as Error)?.message || 'failed'}`);
    }

    if (
      flResult.status === 'rejected' &&
      tlResult.status === 'rejected' &&
      rbResult.status === 'rejected'
    ) {
      throw new Error('All job sources failed');
    }

    // সর্বশেষ পোস্টগুলো আগে সাজাই
    matched.sort((a, b) => b.submittedAt - a.submittedAt);

    // আগে পাঠানো জব বাদ দিয়ে শুধু নতুন জবগুলো বেছে নিই
    const newJobs = matched.filter((j) => {
      if (j.source === 'truelancer') return !sentTlSet.has(j.id);
      if (!j.source || j.source === 'freelancer') return !sentFlSet.has(j.id);
      return !sentExtSet.has(getJobSentKey(j));
    });

    let sentCount = 0;
    if (newJobs.length > 0 && BOT_TOKEN && CHAT_ID) {
      const toSend = newJobs.slice(0, MAX_SEND_PER_CYCLE).reverse();
      for (const job of toSend) {
        const ok = await sendJob(job);
        if (ok) {
          sentCount += 1;
          const pName = PLATFORM_NAMES[job.source || 'freelancer'] || 'Freelancer.com';
          const budgetTxt = job.budgetLabelOverride || formatBudgetSummaryForLog(job);
          const isMkt = !job.source || job.source === 'freelancer' || job.source === 'truelancer';
          if (isMkt) {
            const pay = job.paymentVerified === true ? 'Yes' : job.paymentVerified === false ? 'No' : '?';
            const dep =
              job.source === 'truelancer' && job.depositMade === null
                ? 'N/A'
                : job.depositMade === true
                  ? 'Yes'
                  : job.depositMade === false
                    ? 'No'
                    : '?';
            log(
              `  SENT [${pName}] -> #${job.id} | ${job.title} | ${budgetTxt} | ${job.country || 'Unknown'} | Pay: ${pay} | Dep: ${dep}`,
            );
          } else {
            log(`  SENT [${pName}] -> ${job.title} | ${budgetTxt} | ${job.country || 'Worldwide'}`);
          }
        }
        // Telegram রেট-লিমিট এড়াতে প্রতি মেসেজের মাঝে সামান্য বিরতি
        await sleep(800);
      }
    }

    // সফল হলে রেট-লিমিট ব্যাকঅফ রিসেট
    backoffExtraMs = 0;

    const totalFetched = flFetched + tlFetched + rbFetched;
    const scanLog: ScanLogRecord = {
      id: crypto.randomUUID(),
      timestamp: Math.floor(Date.now() / 1000),
      source: 'auto',
      fetchedCount: totalFetched,
      matchedCount: matched.length,
      newMatchesCount: newJobs.length,
      sentCount,
      status: 'ok',
    };
    persisted.scanLogs.unshift(scanLog);
    persisted.scanLogs = persisted.scanLogs.slice(0, 100);
    savePersistedData(persisted);

    const took = ((Date.now() - startedAt) / 1000).toFixed(1);
    log(
      `Scan OK (${took}s) | fetched: ${totalFetched} (FL:${flFetched} TL:${tlFetched} Boards:${rbFetched}) | matched: ${matched.length} (FL:${flMatched} TL:${tlMatched} Boards:${rbMatched}) | new: ${newJobs.length} | sent: ${sentCount}`,
    );
  } catch (err) {
    const msg = (err as Error).message || 'Unknown error';
    // HTTP 429 রেট-লিমিট হলে নিরাপদভাবে বিরতি বাড়ানো হয়
    if (msg.includes('429')) {
      backoffExtraMs = Math.min(10 * 60 * 1000, backoffExtraMs + 2 * 60 * 1000);
      log(`Rate limited (HTTP 429). Adding safe cooldown: +${backoffExtraMs / 60000}m`);
    } else {
      log(`Scan error: ${msg}`);
    }
  }
}

/** মূল লুপ: প্রতি POLL_MINUTES মিনিট পর পর (+ হালকা জিটার) স্ক্যান চালায় */
async function main(): Promise<void> {
  console.log('====================================================');
  console.log('  Multi-Site Job Radar — Headless Scraper (No Upwork)');
  console.log('====================================================');
  console.log(`Sources  : 18 live sites (Upwork excluded)`);
  console.log(`           Freelancer, Truelancer, Workable (Global ATS), GetOnBoard,`);
  console.log(`           Landing.jobs, NoDesk, WeWorkRemotely (4 feeds), Remotive,`);
  console.log(`           RemoteOK, Himalayas, Working Nomads, Jobicy, Arbeitnow,`);
  console.log(`           RealWorkFromAnywhere, Jobspresso, Python.org Jobs,`);
  console.log(`           4DayWeek.io, Hacker News (Hiring & Freelance)`);
  console.log(`Skills   : ${persisted.filters.skills.map((s) => s.name).join(', ')}`);
  console.log(`Keywords : ${persisted.filters.includeKeywords.join(', ')}`);
  console.log(`Interval : ${RUN_ONCE ? 'Single scan (--once mode)' : `Every ${POLL_MINUTES} minute(s) (with polite jitter)`}`);
  console.log(`Account  : Uses public read-only APIs (NO login / NO cookies)`);

  if (!BOT_TOKEN || !TOKEN_REGEX.test(BOT_TOKEN)) {
    console.log('');
    console.log('WARNING: Valid TELEGRAM_BOT_TOKEN not found in .env!');
    console.log('The scraper will still scan & log matching jobs here,');
    console.log('but Telegram sending is paused until you set TELEGRAM_BOT_TOKEN in .env.');
  } else if (!CHAT_ID || !CHAT_ID_REGEX.test(CHAT_ID)) {
    console.log('');
    console.log('WARNING: Valid TELEGRAM_CHAT_ID not found in .env or data/radar-state.json!');
    console.log('Telegram sending is paused until you set TELEGRAM_CHAT_ID in .env.');
  } else {
    console.log(`Telegram : Checking connection (Chat ID: ${CHAT_ID})...`);
    try {
      const me = await telegramApiCall(BOT_TOKEN, 'getMe');
      if (me.ok) {
        const botUser = (me.result as { username?: string } | undefined)?.username;
        console.log(`Telegram : Connected${botUser ? ` (@${botUser})` : ''} ✓`);
      } else {
        console.log(`Telegram : Auth warning — ${me.description || 'Check TELEGRAM_BOT_TOKEN'}`);
      }
    } catch (err) {
      console.log(`Telegram : Connection failed — ${(err as Error).message}`);
      console.log(`           Tip: Check if your ISP blocks api.telegram.org.`);
      console.log(`           Try changing DNS to 1.1.1.1 / 8.8.8.8 or turning on a VPN.`);
    }
  }

  console.log('Press Ctrl+C anytime to stop.\n');

  // পরিষ্কারভাবে বন্ধ করার হ্যান্ডলার
  process.on('SIGINT', () => {
    log('Stopping scraper cleanly...');
    isRunning = false;
    process.exit(0);
  });
  process.on('SIGTERM', () => {
    isRunning = false;
    process.exit(0);
  });

  if (RUN_ONCE) {
    await scanOnce();
    log('Single scan finished cleanly (--once). Exiting.');
    process.exit(0);
  }

  // মূল রিপিট লুপ
  while (isRunning) {
    await scanOnce();
    if (!isRunning) break;

    // ২ মিনিট ± ১০ সেকেন্ড হালকা জিটার যাতে রিকোয়েস্ট স্বাভাবিক থাকে
    const jitterMs = Math.floor((Math.random() - 0.5) * 20_000);
    const waitMs = Math.max(60_000, POLL_MINUTES * 60_000 + jitterMs + backoffExtraMs);
    log(`Next scan in ${Math.round(waitMs / 1000)}s...\n`);
    await sleep(waitMs);
  }
}

void main();
