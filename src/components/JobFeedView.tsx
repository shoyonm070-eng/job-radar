import { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowUpRight,
  Check,
  Search,
  Send,
  SlidersHorizontal,
} from 'lucide-react';
import type { JobSource, Lang, MatchedJob } from '../types';
import { formatBudgetNative, formatBudgetUsd, formatRelativeTime, TEXT } from '../i18n';
import { getPlatformLabel, PLATFORM_LABELS } from '../lib/telegramFormat';

type FeedFilter = 'all' | 'new' | 'sent' | 'lowBids';
type SourceFilter = 'all' | JobSource;
type SortMode = 'newest' | 'budgetHigh' | 'lowestBids' | 'bestMatch';

interface JobFeedViewProps {
  jobs: MatchedJob[];
  lang: Lang;
  isLoading: boolean;
  isScanning: boolean;
  lastScanError: string | null;
  skillsCount: number;
  telegramReady: boolean;
  sendingJobId: number | null;
  onSelectJob: (job: MatchedJob) => void;
  onSendJob: (jobId: number, source?: JobSource) => void;
  onScanNow: () => void;
  onGoToSkills: () => void;
  onGoToTelegram: () => void;
}

export function JobFeedView({
  jobs,
  lang,
  isLoading,
  isScanning,
  lastScanError,
  skillsCount,
  telegramReady,
  sendingJobId,
  onSelectJob,
  onSendJob,
  onScanNow,
  onGoToSkills,
  onGoToTelegram,
}: JobFeedViewProps) {
  const t = TEXT[lang];
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<FeedFilter>('all');
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>('all');
  const [sort, setSort] = useState<SortMode>('newest');

  const unsentCount = useMemo(() => jobs.filter((j) => !j.sentToTelegramAt).length, [jobs]);
  const sentCount = useMemo(() => jobs.filter((j) => Boolean(j.sentToTelegramAt)).length, [jobs]);

  const filteredJobs = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = jobs.filter((job) => {
      const src = job.source || 'freelancer';
      if (sourceFilter !== 'all' && src !== sourceFilter) return false;
      if (filter === 'new' && job.sentToTelegramAt) return false;
      if (filter === 'sent' && !job.sentToTelegramAt) return false;
      if (filter === 'lowBids' && job.bidCount > 15) return false;
      if (!q) return true;
      return (
        job.title.toLowerCase().includes(q) ||
        job.description.toLowerCase().includes(q) ||
        job.matchedSkills.some((s) => s.toLowerCase().includes(q)) ||
        job.matchedKeywords.some((k) => k.toLowerCase().includes(q)) ||
        job.requiredSkills.some((s) => s.name.toLowerCase().includes(q))
      );
    });

    const sorted = [...list];
    if (sort === 'newest') sorted.sort((a, b) => b.submittedAt - a.submittedAt);
    if (sort === 'budgetHigh') sorted.sort((a, b) => b.budgetMaxUsd - a.budgetMaxUsd);
    if (sort === 'lowestBids') sorted.sort((a, b) => a.bidCount - b.bidCount);
    if (sort === 'bestMatch') {
      sorted.sort(
        (a, b) =>
          b.matchedSkills.length +
          b.matchedKeywords.length -
          (a.matchedSkills.length + a.matchedKeywords.length),
      );
    }
    return sorted;
  }, [jobs, query, filter, sourceFilter, sort]);

  return (
    <div className="space-y-6">
      {/* Compact 4-column summary strip (flat divider-separated, zero card soup) */}
      <section className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-xl divide-y lg:divide-y-0 divide-x-0 lg:divide-x divide-slate-200">
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">{t.statMatched}</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {jobs.length}
          </p>
        </div>
        <div className="p-5 border-l border-slate-200">
          <p className="text-xs font-medium text-slate-500">{t.statUnsent}</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold text-sky-700 tabular-nums">
            {unsentCount}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">{t.statSent}</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold text-emerald-700 tabular-nums">
            {sentCount}
          </p>
        </div>
        <div className="p-5 border-l border-slate-200">
          <p className="text-xs font-medium text-slate-500">{t.statSkills}</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {skillsCount}
          </p>
        </div>
      </section>

      {/* Quiet actionable notice if Telegram isn't connected yet */}
      {!telegramReady && (
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 px-4 py-3 bg-sky-50/70 border border-sky-200 rounded-xl">
          <p className="text-sm text-slate-800">{t.telegramNotReadyBanner}</p>
          <button
            type="button"
            onClick={onGoToTelegram}
            className="inline-flex items-center justify-center px-4 py-2 rounded-lg bg-sky-600 text-white text-xs font-semibold hover:bg-sky-700 transition-colors whitespace-nowrap shrink-0"
          >
            {t.goToTelegram}
          </button>
        </div>
      )}

      {/* Real API error banner */}
      {lastScanError && (
        <div className="flex items-start gap-3 px-4 py-3 bg-red-50 border border-red-200 rounded-xl text-sm text-red-800">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-red-600" aria-hidden="true" />
          <div className="min-w-0">
            <p className="font-semibold">
              {lang === 'bn' ? 'সর্বশেষ স্ক্যানে সমস্যা হয়েছে' : 'Last scan encountered an error'}
            </p>
            <p className="text-xs text-red-700 mt-0.5 break-words">{lastScanError}</p>
          </div>
        </div>
      )}

      {/* Toolbar: Search + Segmented Filter Tabs + Sort */}
      <div className="flex flex-col md:flex-row md:items-center gap-3">
        <div className="relative flex-1 min-w-0">
          <Search
            className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.searchPlaceholder}
            className="w-full h-10 pl-10 pr-4 rounded-lg bg-white border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-600 focus:border-sky-600"
          />
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg overflow-x-auto shrink-0">
          {(
            [
              { id: 'all', label: t.filterAll },
              { id: 'new', label: t.filterNew },
              { id: 'sent', label: t.filterSent },
              { id: 'lowBids', label: t.filterLowBids },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                filter === tab.id
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <select
          value={sourceFilter}
          onChange={(e) => setSourceFilter(e.target.value as SourceFilter)}
          aria-label="Filter platform"
          className="h-10 px-3 rounded-lg bg-white border border-slate-200 text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-sky-600 shrink-0"
        >
          <option value="all">{lang === 'bn' ? 'সব সাইট (Upwork বাদে)' : 'All Sites (No Upwork)'}</option>
          {(Object.keys(PLATFORM_LABELS) as JobSource[]).map((key) => (
            <option key={key} value={key}>
              {PLATFORM_LABELS[key]}
            </option>
          ))}
        </select>

        <select
          value={sort}
          onChange={(e) => setSort(e.target.value as SortMode)}
          aria-label="Sort jobs"
          className="h-10 px-3 rounded-lg bg-white border border-slate-200 text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-sky-600 shrink-0"
        >
          <option value="newest">{t.sortNewest}</option>
          <option value="budgetHigh">{t.sortBudgetHigh}</option>
          <option value="lowestBids">{t.sortLowestBids}</option>
          <option value="bestMatch">{t.sortBestMatch}</option>
        </select>
      </div>

      {/* Main job list container */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {isLoading || (isScanning && jobs.length === 0) ? (
          <div className="divide-y divide-slate-200">
            {[0, 1, 2, 3, 4].map((i) => (
              <div key={i} className="p-5 space-y-3 animate-pulse">
                <div className="h-4 w-2/3 bg-slate-200 rounded" />
                <div className="h-3 w-full bg-slate-100 rounded" />
                <div className="h-3 w-1/2 bg-slate-100 rounded" />
              </div>
            ))}
          </div>
        ) : skillsCount === 0 && jobs.length === 0 ? (
          <div className="py-16 px-6 text-center max-w-md mx-auto">
            <SlidersHorizontal className="h-8 w-8 text-slate-400 mx-auto" aria-hidden="true" />
            <h3 className="mt-4 text-base font-semibold text-slate-900">{t.noSkillsTitle}</h3>
            <p className="mt-1.5 text-sm text-slate-600">{t.noSkillsDesc}</p>
            <button
              type="button"
              onClick={onGoToSkills}
              className="mt-5 px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 transition-colors"
            >
              {t.goToSkills}
            </button>
          </div>
        ) : jobs.length === 0 ? (
          <div className="py-16 px-6 text-center max-w-md mx-auto">
            <h3 className="text-base font-semibold text-slate-900">{t.emptyFeedTitle}</h3>
            <p className="mt-1.5 text-sm text-slate-600">{t.emptyFeedDesc}</p>
            <div className="mt-5 flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={onScanNow}
                className="px-4 py-2 rounded-lg bg-sky-600 text-white text-sm font-medium hover:bg-sky-700 transition-colors"
              >
                {t.scanNow}
              </button>
              <button
                type="button"
                onClick={onGoToSkills}
                className="px-4 py-2 rounded-lg bg-slate-100 text-slate-800 text-sm font-medium hover:bg-slate-200 transition-colors"
              >
                {t.goToSkills}
              </button>
            </div>
          </div>
        ) : filteredJobs.length === 0 ? (
          <div className="py-14 px-6 text-center max-w-md mx-auto">
            <h3 className="text-base font-semibold text-slate-900">{t.emptyFilteredTitle}</h3>
            <p className="mt-1.5 text-sm text-slate-600">{t.emptyFilteredDesc}</p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {filteredJobs.map((job) => {
              const nativeBudget = formatBudgetNative(
                job.currency.sign,
                job.currency.code,
                job.budgetMin,
                job.budgetMax,
                job.type,
              );
              const usdText =
                job.currency.code !== 'USD'
                  ? formatBudgetUsd(job.budgetMinUsd, job.budgetMaxUsd, job.type)
                  : null;
              const isSending = sendingJobId === job.id;

              return (
                <article
                  key={job.id}
                  className="p-5 hover:bg-slate-50/80 transition-colors flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4"
                >
                  <button
                    type="button"
                    onClick={() => onSelectJob(job)}
                    className="flex-1 min-w-0 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-600 rounded-md"
                  >
                    <h3 className="text-[15px] font-semibold text-slate-900 leading-snug hover:text-sky-700 transition-colors">
                      {job.title}
                    </h3>

                    {/* Unboxed clean metadata row (zero-pill discipline) */}
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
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
                      </span>
                      <span aria-hidden="true">·</span>
                      {!job.source || job.source === 'freelancer' || job.source === 'truelancer' ? (
                        <>
                          <span className="font-mono tabular-nums font-medium text-slate-900">
                            {nativeBudget}
                          </span>
                          {usdText && (
                            <span className="font-mono tabular-nums text-slate-500">({usdText})</span>
                          )}
                          <span aria-hidden="true">·</span>
                          <span>{job.type === 'hourly' ? t.hourly : t.fixedPrice}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {job.bidCount} {t.bids}
                          </span>
                        </>
                      ) : (
                        <>
                          <span className="font-mono tabular-nums font-medium text-slate-900">
                            {job.budgetLabelOverride || (lang === 'bn' ? 'আলোচনা সাপেক্ষে' : 'Listed on site')}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="text-emerald-700 font-medium">
                            {lang === 'bn' ? 'সহজ অ্যাপ্লাই' : 'Easy Apply'}
                          </span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{formatRelativeTime(job.submittedAt, lang)}</span>
                      {job.country && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-slate-700 font-medium">{job.country}</span>
                        </>
                      )}
                      {job.paymentVerified === true && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-medium text-emerald-700">
                            {lang === 'bn' ? 'পেমেন্ট ভেরিফাইড' : 'Payment Verified'}
                          </span>
                        </>
                      )}
                      {job.depositMade === true && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-medium text-emerald-700">
                            {lang === 'bn' ? 'ডিপোজিট ওপেন' : 'Deposit Made'}
                          </span>
                        </>
                      )}
                      {job.urgent && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-semibold text-amber-700">{t.urgentLabel}</span>
                        </>
                      )}
                      {job.featured && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-semibold text-sky-700">{t.featuredLabel}</span>
                        </>
                      )}
                      {job.sentToTelegramAt && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                            <Check className="h-3 w-3" aria-hidden="true" />
                            {t.sentBadge}
                          </span>
                        </>
                      )}
                    </div>

                    <p className="mt-2 text-sm text-slate-600 line-clamp-2 leading-relaxed max-w-3xl">
                      {job.previewDescription || job.description}
                    </p>

                    <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                      <span className="font-semibold text-slate-700">
                        {t.matchedLabel}:
                      </span>
                      {job.matchedSkills.length > 0 && (
                        <span className="text-sky-800 font-medium">
                          {job.matchedSkills.join(', ')}
                        </span>
                      )}
                      {job.matchedSkills.length > 0 && job.matchedKeywords.length > 0 && (
                        <span className="text-slate-300" aria-hidden="true">
                          ·
                        </span>
                      )}
                      {job.matchedKeywords.length > 0 && (
                        <span className="text-slate-600">
                          {job.matchedKeywords.join(', ')}
                        </span>
                      )}
                    </div>
                  </button>

                  <div className="flex items-center gap-2 shrink-0 lg:pt-0.5">
                    <button
                      type="button"
                      disabled={isSending || !telegramReady}
                      onClick={() => onSendJob(job.id, job.source || 'freelancer')}
                      title={!telegramReady ? t.telegramNotReadyBanner : undefined}
                      className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 disabled:cursor-not-allowed ${
                        job.sentToTelegramAt
                          ? 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                          : 'bg-sky-600 text-white hover:bg-sky-700'
                      }`}
                    >
                      <Send className="h-3.5 w-3.5" aria-hidden="true" />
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
                      className="inline-flex items-center justify-center gap-1 px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
                    >
                      <span>{lang === 'bn' ? 'দেখুন' : 'Open'}</span>
                      <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </a>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
