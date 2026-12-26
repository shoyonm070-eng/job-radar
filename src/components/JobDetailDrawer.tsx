import { ArrowUpRight, Check, Send, X } from 'lucide-react';
import type { JobSource, Lang, MatchedJob, TelegramTemplateConfig } from '../types';
import { formatBudgetNative, formatBudgetUsd, formatRelativeTime, TEXT } from '../i18n';
import { buildPreviewLines, getPlatformLabel } from '../lib/telegramFormat';

interface JobDetailDrawerProps {
  job: MatchedJob | null;
  lang: Lang;
  template: TelegramTemplateConfig;
  telegramReady: boolean;
  isSending: boolean;
  onClose: () => void;
  onSendJob: (jobId: number, source?: JobSource) => void;
}

export function JobDetailDrawer({
  job,
  lang,
  template,
  telegramReady,
  isSending,
  onClose,
  onSendJob,
}: JobDetailDrawerProps) {
  if (!job) return null;
  const t = TEXT[lang];

  const nativeBudget = formatBudgetNative(
    job.currency.sign,
    job.currency.code,
    job.budgetMin,
    job.budgetMax,
    job.type,
  );
  const usdBudget =
    job.currency.code !== 'USD'
      ? formatBudgetUsd(job.budgetMinUsd, job.budgetMaxUsd, job.type)
      : null;

  const previewLines = buildPreviewLines(job, template);

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        className="fixed inset-0 bg-slate-900/35 backdrop-blur-[1px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={job.title}
        className="relative z-10 flex h-full w-full max-w-xl flex-col bg-white border-l border-slate-200 shadow-xl"
      >
        <div className="flex items-start justify-between gap-4 px-6 py-5 border-b border-slate-200">
          <div className="min-w-0">
            <h2 className="font-display text-lg font-bold text-slate-900 leading-snug">
              {job.title}
            </h2>
            <p className="mt-1 text-xs text-slate-500 tabular-nums">
              <span
                className={`font-semibold ${
                  job.source === 'truelancer'
                    ? 'text-indigo-700'
                    : !job.source || job.source === 'freelancer'
                      ? 'text-sky-700'
                      : 'text-teal-700'
                }`}
              >
                {getPlatformLabel(job.source)}
              </span>{' '}
              · #{job.id} · {formatRelativeTime(job.submittedAt, lang)}
              {(!job.source || job.source === 'freelancer' || job.source === 'truelancer') && (
                <> · {job.type === 'hourly' ? t.hourly : t.fixedPrice}</>
              )}
              {job.sentToTelegramAt && (
                <>
                  {' · '}
                  <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                    <Check className="h-3 w-3" aria-hidden="true" />
                    {t.sentBadge}
                  </span>
                </>
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.drawerClose}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-6 space-y-6">
          {/* Key numbers row */}
          <dl className="grid grid-cols-2 sm:grid-cols-3 gap-4 pb-6 border-b border-slate-200">
            <div>
              <dt className="text-xs text-slate-500">{t.colBudget}</dt>
              <dd className="mt-1 font-mono text-sm font-semibold text-slate-900 tabular-nums">
                {nativeBudget}
              </dd>
              {usdBudget && (
                <dd className="font-mono text-xs text-slate-500 tabular-nums">{usdBudget}</dd>
              )}
            </div>
            <div>
              <dt className="text-xs text-slate-500">{t.bids}</dt>
              <dd className="mt-1 font-mono text-sm font-semibold text-slate-900 tabular-nums">
                {job.bidCount}
              </dd>
              {job.bidAvg !== null && (
                <dd className="font-mono text-xs text-slate-500 tabular-nums">
                  {t.drawerAvgBid}: {job.currency.sign}
                  {Math.round(job.bidAvg).toLocaleString('en-US')}
                </dd>
              )}
            </div>
            <div>
              <dt className="text-xs text-slate-500">
                {lang === 'bn' ? 'ক্লায়েন্ট' : 'Client'}
              </dt>
              <dd className="mt-1 text-sm font-medium text-slate-900">
                {job.country || (job.local ? t.localLabel : t.drawerGlobal)}
              </dd>
              <dd className="text-xs text-slate-600 mt-0.5">
                {lang === 'bn' ? 'পেমেন্ট' : 'Payment'}:{' '}
                <span
                  className={
                    job.paymentVerified === true
                      ? 'font-semibold text-emerald-700'
                      : job.paymentVerified === false
                        ? 'text-slate-500'
                        : 'text-slate-400'
                  }
                >
                  {job.paymentVerified === true
                    ? lang === 'bn'
                      ? 'ভেরিফাইড'
                      : 'Verified'
                    : job.paymentVerified === false
                      ? lang === 'bn'
                        ? 'নয়'
                        : 'No'
                      : lang === 'bn'
                        ? 'অজানা'
                        : 'Unknown'}
                </span>
                {' · '}
                {lang === 'bn' ? 'ডিপোজিট' : 'Deposit'}:{' '}
                <span
                  className={
                    job.depositMade === true
                      ? 'font-semibold text-emerald-700'
                      : job.depositMade === false
                        ? 'text-slate-500'
                        : 'text-slate-400'
                  }
                >
                  {job.source === 'truelancer' && job.depositMade === null
                    ? lang === 'bn'
                      ? 'তথ্য নেই'
                      : 'N/A'
                    : job.depositMade === true
                      ? lang === 'bn'
                        ? 'ওপেন'
                        : 'Yes'
                      : job.depositMade === false
                        ? lang === 'bn'
                          ? 'না'
                          : 'No'
                        : lang === 'bn'
                          ? 'অজানা'
                          : 'Unknown'}
                </span>
              </dd>
            </div>
          </dl>

          {/* Skills */}
          <div className="space-y-2 pb-6 border-b border-slate-200">
            <h3 className="text-xs font-semibold text-slate-900">{t.drawerMatchedSkills}</h3>
            <p className="text-sm font-medium text-sky-700">
              {job.matchedSkills.length > 0 || job.matchedKeywords.length > 0
                ? Array.from(new Set([...job.matchedSkills, ...job.matchedKeywords])).join(' · ')
                : '—'}
            </p>
            <h3 className="pt-2 text-xs font-semibold text-slate-500">{t.drawerRequiredSkills}</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              {job.requiredSkills.map((s) => s.name).join(' · ')}
            </p>
          </div>

          {/* Full project description */}
          <div className="space-y-2 pb-6 border-b border-slate-200">
            <h3 className="text-xs font-semibold text-slate-900">{t.drawerDescription}</h3>
            <div className="text-sm text-slate-700 whitespace-pre-wrap leading-relaxed">
              {job.description || job.previewDescription}
            </div>
          </div>

          {/* Faithful Telegram preview */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold text-slate-900">{t.drawerTelegramPreview}</h3>
            <div className="rounded-xl bg-[#EEF2F6] p-4 border border-slate-200">
              <div className="bg-white rounded-lg rounded-tl-sm p-3.5 shadow-xs space-y-1.5 text-[13px] leading-relaxed text-slate-800">
                {previewLines.map((line, idx) => (
                  <p
                    key={idx}
                    className={`${line.bold ? 'font-semibold text-slate-900' : ''} ${
                      line.muted ? 'text-slate-600 pt-1 text-xs' : ''
                    }`}
                  >
                    {line.label && (
                      <span className="font-semibold text-slate-900">{line.label}: </span>
                    )}
                    {line.text}
                  </p>
                ))}
                <div className="pt-2 border-t border-slate-100">
                  <span className="text-xs font-semibold text-sky-700">
                    {template.language === 'bn'
                      ? !job.source || job.source === 'freelancer' || job.source === 'truelancer'
                        ? `${getPlatformLabel(job.source)}-এ দেখুন ও বিড করুন →`
                        : `${getPlatformLabel(job.source)}-এ সরাসরি অ্যাপ্লাই করুন →`
                      : !job.source || job.source === 'freelancer' || job.source === 'truelancer'
                        ? `View & Bid on ${getPlatformLabel(job.source)} →`
                        : `Apply directly on ${getPlatformLabel(job.source)} →`}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3 px-6 py-4 border-t border-slate-200 bg-slate-50">
          <button
            type="button"
            disabled={isSending || !telegramReady}
            onClick={() => onSendJob(job.id, job.source || 'freelancer')}
            className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-sky-600 text-white text-sm font-semibold hover:bg-sky-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
          >
            <Send className="h-4 w-4" aria-hidden="true" />
            <span>
              {isSending
                ? t.sending
                : job.sentToTelegramAt
                  ? t.resendTelegram
                  : t.sendTelegram}
            </span>
          </button>
          <a
            href={job.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            <span>
              {!job.source || job.source === 'freelancer'
                ? t.openFreelancer
                : lang === 'bn'
                  ? `${getPlatformLabel(job.source)}-এ অ্যাপ্লাই`
                  : `Apply on ${getPlatformLabel(job.source)}`}
            </span>
            <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
          </a>
        </div>
      </aside>
    </div>
  );
}
