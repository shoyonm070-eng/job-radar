import type { JobSource, MatchedJob, TelegramTemplateConfig } from '../types';
import { formatBudgetNative, formatBudgetUsd, formatRelativeTime } from '../i18n';

export const PLATFORM_LABELS: Record<JobSource, string> = {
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

export function getPlatformLabel(source?: JobSource): string {
  return PLATFORM_LABELS[source || 'freelancer'] || 'Freelancer.com';
}

export function buildPreviewLines(
  job: MatchedJob,
  template: TelegramTemplateConfig,
): Array<{ label?: string; text: string; bold?: boolean; muted?: boolean }> {
  const isBn = template.language === 'bn';
  const src: JobSource = job.source || 'freelancer';
  const isMarketplace = src === 'freelancer' || src === 'truelancer';
  const isTruelancer = src === 'truelancer';
  const platformName = getPlatformLabel(src);
  const lines: Array<{ label?: string; text: string; bold?: boolean; muted?: boolean }> = [];

  const rawHeader = template.headerText.trim();
  const header = rawHeader
    ? rawHeader.replace(/Freelancer\.com/gi, platformName)
    : isBn
      ? `নতুন ম্যাচিং জব — ${platformName}`
      : `New Matching Job — ${platformName}`;
  lines.push({ text: header, bold: true });
  lines.push({ text: job.title, bold: true });
  lines.push({
    label: isBn ? 'প্ল্যাটফর্ম' : 'Platform',
    text: platformName,
  });
  lines.push({
    label: isBn ? 'পোস্ট হয়েছে' : 'Posted',
    text: formatRelativeTime(job.submittedAt, template.language),
  });

  if (isMarketplace) {
    const nativeBudget = formatBudgetNative(
      job.currency.sign,
      job.currency.code,
      job.budgetMin,
      job.budgetMax,
      job.type,
    );
    const showUsd = template.includeBudgetUsd && job.currency.code !== 'USD';
    const usdSuffix = showUsd
      ? ` (${formatBudgetUsd(job.budgetMinUsd, job.budgetMaxUsd, job.type)})`
      : '';
    lines.push({
      label: isBn ? 'বাজেট' : 'Budget',
      text: `${nativeBudget}${usdSuffix} · ${
        job.type === 'hourly' ? (isBn ? 'ঘণ্টাভিত্তিক' : 'Hourly') : isBn ? 'ফিক্সড' : 'Fixed'
      }`,
    });

    if (template.includeBids) {
      const avgPart =
        job.bidAvg !== null
          ? ` (${isBn ? 'গড়' : 'avg'} ${job.currency.sign}${Math.round(job.bidAvg).toLocaleString('en-US')})`
          : '';
      lines.push({
        label: isBn ? 'বিড' : 'Bids',
        text: `${job.bidCount}${avgPart}`,
      });
    }

    const flag =
      job.countryCode && /^[a-zA-Z]{2}$/.test(job.countryCode)
        ? String.fromCodePoint(
            0x1f1e6 + job.countryCode.toUpperCase().charCodeAt(0) - 65,
            0x1f1e6 + job.countryCode.toUpperCase().charCodeAt(1) - 65,
          )
        : '';
    lines.push({
      label: isBn ? 'দেশ' : 'Country',
      text: job.country ? `${flag ? `${flag} ` : ''}${job.country}` : isBn ? 'অজানা' : 'Unknown',
    });

    const formatStatus = (v: boolean | null) =>
      v === true ? (isBn ? '✅ হ্যাঁ' : '✅ Yes') : v === false ? (isBn ? '❌ না' : '❌ No') : isBn ? 'অজানা' : 'Unknown';

    lines.push({
      label: isBn ? 'পেমেন্ট ভেরিফাইড' : 'Payment Verified',
      text: formatStatus(job.paymentVerified),
    });
    lines.push({
      label: isBn ? 'ডিপোজিট ওপেন' : 'Deposit Made',
      text:
        isTruelancer && job.depositMade === null
          ? isBn
            ? 'তথ্য নেই (Truelancer)'
            : 'N/A (Truelancer)'
          : formatStatus(job.depositMade),
    });
  } else {
    lines.push({
      label: isBn ? 'বেতন/বাজেট' : 'Compensation',
      text:
        job.budgetLabelOverride ||
        (isBn ? 'সাইটে উল্লেখ আছে / আলোচনা সাপেক্ষে' : 'Listed on site / Negotiable'),
    });
    if (job.country) {
      lines.push({ label: isBn ? 'অবস্থান' : 'Location', text: job.country });
    }
    lines.push({
      label: isBn ? 'অ্যাপ্লাই পদ্ধতি' : 'Apply',
      text: isBn ? 'সহজ ডাইরেক্ট অ্যাপ্লাই (Upwork নয়)' : 'Easy Direct Apply (Non-Upwork)',
    });
  }

  if (template.includeSkills && (job.matchedSkills.length > 0 || job.matchedKeywords.length > 0)) {
    const merged = Array.from(new Set([...job.matchedSkills, ...job.matchedKeywords]));
    lines.push({
      label: isBn ? 'ম্যাচ করা স্কিল/কিওয়ার্ড' : 'Matched',
      text: merged.join(', '),
    });
  }

  if (template.includeDescription) {
    const raw = (job.description || job.previewDescription || '').replace(/\s+/g, ' ').trim();
    const maxLen = Math.min(Math.max(template.descriptionLength || 220, 80), 600);
    if (raw) {
      const clipped = raw.length > maxLen ? `${raw.slice(0, maxLen).trim()}...` : raw;
      lines.push({ text: clipped, muted: true });
    }
  }

  return lines;
}
