/**
 * server/telegram.ts
 * --------------------------------------------------------------------------
 * Telegram Bot API কল, নিরাপদ HTML মেসেজ ফরম্যাটিং এবং টোকেন মাস্কিং হেল্পার।
 * সব ইউজার ও জব টেক্সট পাঠানোর আগে HTML এস্কেপ করা হয়।
 */

import dns from 'dns';
import https from 'https';
import type { JobSource, MatchedJob, TelegramTemplateConfig } from '../src/types.ts';
import { TELEGRAM_API_ORIGIN, TOKEN_REGEX, clampNumber } from './config.ts';
import { formatBudgetSummaryForLog } from './freelancer.ts';
import { PLATFORM_NAMES } from './keywords.ts';

// Windows ও কিছু ISP-তে broken IPv6 রুটের কারণে Node fetch ১০ সেকেন্ডে আটকে "fetch failed" দেয়।
// তাই IPv4 অগ্রাধিকার দেওয়া হচ্ছে।
dns.setDefaultResultOrder('ipv4first');

/** Telegram HTML parse_mode এর জন্য স্পেশাল ক্যারেক্টার নিরাপদ করে */
export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** UI-তে দেখানোর জন্য বট টোকেন লুকিয়ে আংশিক দেখায় */
export function maskToken(token: string): string {
  if (!token) return '';
  if (token.length <= 10) return '••••';
  return `${token.slice(0, 4)}••••${token.slice(-4)}`;
}

/** জবটি কতক্ষণ আগে পোস্ট হয়েছে তা বাংলা বা ইংরেজিতে সাজিয়ে দেয় */
function formatPostedAgo(unixSeconds: number, isBn: boolean): string {
  const now = Math.floor(Date.now() / 1000);
  const diff = Math.max(0, now - unixSeconds);

  if (diff < 60) {
    return isBn ? 'এইমাত্র' : 'just now';
  }
  const mins = Math.floor(diff / 60);
  if (mins < 60) {
    return isBn ? `${mins} মিনিট আগে` : `${mins}m ago`;
  }
  const hours = Math.floor(mins / 60);
  const remMins = mins % 60;
  if (hours < 24) {
    if (isBn) {
      return remMins > 0 ? `${hours} ঘণ্টা ${remMins} মিনিট আগে` : `${hours} ঘণ্টা আগে`;
    }
    return remMins > 0 ? `${hours}h ${remMins}m ago` : `${hours}h ago`;
  }
  const days = Math.floor(hours / 24);
  return isBn ? `${days} দিন আগে` : `${days}d ago`;
}

/** দুই অক্ষরের ISO দেশ কোড থেকে পতাকা ইমোজি তৈরি করে */
function countryFlag(code: string | null): string {
  if (!code || !/^[a-zA-Z]{2}$/.test(code)) return '';
  const upper = code.toUpperCase();
  return String.fromCodePoint(
    0x1f1e6 + upper.charCodeAt(0) - 65,
    0x1f1e6 + upper.charCodeAt(1) - 65,
  );
}

/** পেমেন্ট/ডিপোজিট বুলিয়ান স্ট্যাটাস বাংলা বা ইংরেজিতে সাজিয়ে দেয় */
function formatVerifyStatus(value: boolean | null, isBn: boolean): string {
  if (value === true) return isBn ? '✅ হ্যাঁ' : '✅ Yes';
  if (value === false) return isBn ? '❌ না' : '❌ No';
  return isBn ? 'অজানা' : 'Unknown';
}

/** একটি ম্যাচিং জবকে সুন্দর বাংলা/ইংরেজি Telegram HTML মেসেজে রূপান্তর করে */
export function formatTelegramJobHtml(job: MatchedJob, template: TelegramTemplateConfig): string {
  const isBn = template.language === 'bn';
  const src: JobSource = job.source || 'freelancer';
  const isMarketplace = src === 'freelancer' || src === 'truelancer';
  const isTruelancer = src === 'truelancer';
  const platformName = PLATFORM_NAMES[src] || 'Freelancer.com';

  const rawHeader = template.headerText.trim();
  const resolvedHeader = rawHeader
    ? rawHeader.replace(/Freelancer\.com/gi, platformName)
    : isBn
      ? `নতুন ম্যাচিং জব — ${platformName}`
      : `New Matching Job — ${platformName}`;
  const header = escapeHtml(resolvedHeader);
  const title = escapeHtml(job.title);
  const postedAgo = escapeHtml(formatPostedAgo(job.submittedAt, isBn));

  const lines: string[] = [`<b>${header}</b>`, '', `<b>${title}</b>`, ''];
  lines.push(`<b>${isBn ? 'প্ল্যাটফর্ম' : 'Platform'}:</b> ${escapeHtml(platformName)}`);
  lines.push(`<b>${isBn ? 'পোস্ট হয়েছে' : 'Posted'}:</b> ${postedAgo}`);

  if (isMarketplace) {
    const typeLabel =
      job.type === 'hourly' ? (isBn ? 'ঘণ্টাভিত্তিক' : 'Hourly') : isBn ? 'ফিক্সড' : 'Fixed';
    const nativeBudget = escapeHtml(formatBudgetSummaryForLog(job));
    const fmtUsd = (n: number) => Math.round(n).toLocaleString('en-US');
    const usdSuffix =
      template.includeBudgetUsd && job.currency.code !== 'USD'
        ? ` (~$${fmtUsd(job.budgetMinUsd)}${
            Math.round(job.budgetMaxUsd) !== Math.round(job.budgetMinUsd)
              ? `–$${fmtUsd(job.budgetMaxUsd)}`
              : ''
          } USD)`
        : '';
    lines.push(
      `<b>${isBn ? 'বাজেট' : 'Budget'}:</b> ${nativeBudget}${escapeHtml(usdSuffix)} · ${typeLabel}`,
    );

    if (template.includeBids) {
      const avg =
        job.bidAvg !== null
          ? ` (${isBn ? 'গড়' : 'avg'} ${escapeHtml(job.currency.sign)}${Math.round(job.bidAvg).toLocaleString('en-US')})`
          : '';
      lines.push(`<b>${isBn ? 'বিড' : 'Bids'}:</b> ${job.bidCount}${avg}`);
    }

    const flag = countryFlag(job.countryCode);
    const countryLabel = job.country
      ? `${flag ? `${flag} ` : ''}${escapeHtml(job.country)}`
      : isBn
        ? 'অজানা'
        : 'Unknown';
    lines.push(`<b>${isBn ? 'দেশ' : 'Country'}:</b> ${countryLabel}`);
    lines.push(
      `<b>${isBn ? 'পেমেন্ট ভেরিফাইড' : 'Payment Verified'}:</b> ${formatVerifyStatus(job.paymentVerified, isBn)}`,
    );
    const depositText =
      isTruelancer && job.depositMade === null
        ? isBn
          ? 'তথ্য নেই (Truelancer)'
          : 'N/A (Truelancer)'
        : formatVerifyStatus(job.depositMade, isBn);
    lines.push(`<b>${isBn ? 'ডিপোজিট ওপেন' : 'Deposit Made'}:</b> ${depositText}`);
  } else {
    const salaryText =
      job.budgetLabelOverride || (isBn ? 'সাইটে উল্লেখ আছে / আলোচনা সাপেক্ষে' : 'Listed on site / Negotiable');
    lines.push(`<b>${isBn ? 'বেতন/বাজেট' : 'Compensation'}:</b> ${escapeHtml(salaryText)}`);
    if (job.country) {
      lines.push(`<b>${isBn ? 'অবস্থান' : 'Location'}:</b> ${escapeHtml(job.country)}`);
    }
    lines.push(
      `<b>${isBn ? 'অ্যাপ্লাই পদ্ধতি' : 'Apply'}:</b> ${
        isBn ? 'সহজ ডাইরেক্ট অ্যাপ্লাই (Upwork নয়)' : 'Easy Direct Apply (Non-Upwork)'
      }`,
    );
  }

  // ম্যাচ করা স্কিল ও কিওয়ার্ড একসাথে ডুপ্লিকেট বাদ দিয়ে দেখায়
  if (template.includeSkills && (job.matchedSkills.length > 0 || job.matchedKeywords.length > 0)) {
    const merged = Array.from(new Set([...job.matchedSkills, ...job.matchedKeywords]));
    lines.push(
      `<b>${isBn ? 'ম্যাচ করা স্কিল/কিওয়ার্ড' : 'Matched'}:</b> ${escapeHtml(merged.join(', '))}`,
    );
  }

  const tags: string[] = [];
  if (job.urgent) tags.push(isBn ? 'জরুরি' : 'Urgent');
  if (job.featured) tags.push(isBn ? 'ফিচার্ড' : 'Featured');
  if (job.nda) tags.push('NDA');
  if (tags.length > 0) {
    lines.push(`<b>${isBn ? 'ট্যাগ' : 'Flags'}:</b> ${escapeHtml(tags.join(' · '))}`);
  }

  if (template.includeDescription) {
    const raw = (job.description || job.previewDescription || '').replace(/\s+/g, ' ').trim();
    const maxLen = clampNumber(template.descriptionLength, 80, 600, 240);
    if (raw) {
      const clipped = raw.length > maxLen ? `${raw.slice(0, maxLen).trim()}...` : raw;
      lines.push('', escapeHtml(clipped));
    }
  }

  lines.push(
    '',
    `<a href="${escapeHtml(job.url)}">${
      isBn
        ? isMarketplace
          ? `${platformName}-এ দেখুন ও বিড করুন →`
          : `${platformName}-এ সরাসরি অ্যাপ্লাই করুন →`
        : isMarketplace
          ? `View & Bid on ${platformName} →`
          : `Apply directly on ${platformName} →`
    }</a>`,
  );
  return lines.join('\n');
}

interface TelegramHttpResponse {
  statusCode: number;
  bodyText: string;
}

/** Node.js https.request দিয়ে নির্দিষ্ট IP family ও দীর্ঘ টাইমআউটে নিরাপদ কল করে */
function telegramHttpsRequest(
  hostname: string,
  path: string,
  payload: string | null,
  family: 4 | 0,
  timeoutMs: number,
): Promise<TelegramHttpResponse> {
  return new Promise((resolve, reject) => {
    const req = https.request(
      {
        hostname,
        port: 443,
        path,
        method: payload !== null ? 'POST' : 'GET',
        family,
        headers:
          payload !== null
            ? {
                'Content-Type': 'application/json',
                'Content-Length': Buffer.byteLength(payload, 'utf8'),
              }
            : undefined,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => {
          resolve({
            statusCode: res.statusCode || 0,
            bodyText: Buffer.concat(chunks).toString('utf8'),
          });
        });
      },
    );

    req.setTimeout(timeoutMs, () => {
      const err = new Error(`Connection timed out after ${Math.round(timeoutMs / 1000)}s`) as Error & {
        code?: string;
      };
      err.code = 'ETIMEDOUT';
      req.destroy(err);
    });

    req.on('error', (err) => reject(err));

    if (payload !== null) {
      req.write(payload, 'utf8');
    }
    req.end();
  });
}

/** আসল নেটওয়ার্ক এরর কোড ও বার্তা বের করে (টোকেন কখনো প্রকাশ করে না) */
function describeNetworkError(err: unknown): string {
  const e = err as { code?: string; message?: string; cause?: { code?: string; message?: string } };
  const code = e?.code || e?.cause?.code || '';
  const msg = e?.message || e?.cause?.message || 'Unknown network error';
  const safeMsg = msg.replace(/bot\d+:[A-Za-z0-9_-]+/g, 'bot***');
  return code && !safeMsg.includes(code) ? `${code}: ${safeMsg}` : safeMsg;
}

/** Telegram Bot API-তে IPv4-অগ্রাধিকার, ২০ সেকেন্ড টাইমআউট ও ১ বার অটো-রিট্রাইসহ নিরাপদ HTTP অনুরোধ পাঠায় */
export async function telegramApiCall(
  token: string,
  method: 'sendMessage' | 'getUpdates' | 'getMe',
  body?: Record<string, unknown>,
): Promise<{ ok: boolean; result?: unknown; description?: string }> {
  if (!TOKEN_REGEX.test(token)) {
    throw new Error('Invalid Telegram Bot Token format.');
  }
  const hostname = new URL(TELEGRAM_API_ORIGIN).hostname;
  const reqPath = `/bot${token}/${method}`;
  const payload = body ? JSON.stringify(body) : null;

  let httpRes: TelegramHttpResponse;
  try {
    // প্রথমে IPv4 (family: 4) দিয়ে চেষ্টা করা হয় যাতে broken IPv6 রুটে আটকে না যায়
    httpRes = await telegramHttpsRequest(hostname, reqPath, payload, 4, 20000);
  } catch (firstErr) {
    // সাময়িক সমস্যা বা IPv6-only নেটওয়ার্ক হলে ১ বার dual-stack (family: 0) রিট্রাই করা হয়
    await new Promise((r) => setTimeout(r, 900));
    try {
      httpRes = await telegramHttpsRequest(hostname, reqPath, payload, 0, 20000);
    } catch (retryErr) {
      throw new Error(describeNetworkError(retryErr || firstErr));
    }
  }

  let data: { ok?: boolean; result?: unknown; description?: string } = {};
  try {
    data = JSON.parse(httpRes.bodyText) as { ok?: boolean; result?: unknown; description?: string };
  } catch {
    return { ok: false, description: `Telegram HTTP ${httpRes.statusCode} (invalid JSON)` };
  }

  if (httpRes.statusCode < 200 || httpRes.statusCode >= 300 || !data.ok) {
    const errMsg =
      typeof data.description === 'string'
        ? data.description
        : `Telegram HTTP ${httpRes.statusCode}`;
    return { ok: false, description: errMsg };
  }
  return { ok: true, result: data.result };
}
