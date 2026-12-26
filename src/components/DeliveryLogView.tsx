import { useState } from 'react';
import { ArrowUpRight, RotateCcw, Trash2 } from 'lucide-react';
import type { DeliveryRecord, Lang, ScanLogRecord } from '../types';
import { formatRelativeTime, TEXT } from '../i18n';

interface DeliveryLogViewProps {
  deliveryHistory: DeliveryRecord[];
  scanLogs: ScanLogRecord[];
  sentJobIdsCount: number;
  lang: Lang;
  onClearHistory: () => Promise<void>;
  onResetCache: () => Promise<void>;
}

export function DeliveryLogView({
  deliveryHistory,
  scanLogs,
  sentJobIdsCount,
  lang,
  onClearHistory,
  onResetCache,
}: DeliveryLogViewProps) {
  const t = TEXT[lang];
  const [tab, setTab] = useState<'sent' | 'scans'>('sent');

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-slate-900">{t.historyTitle}</h2>
          <p className="mt-1 text-sm text-slate-600">{t.historySubtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onResetCache}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {t.resetSentCache} ({sentJobIdsCount})
            </span>
          </button>
          <button
            type="button"
            onClick={onClearHistory}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-xs font-medium text-red-700 hover:bg-red-50 whitespace-nowrap shrink-0"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t.clearHistory}</span>
          </button>
        </div>
      </div>

      {/* Segmented switcher */}
      <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
        <button
          type="button"
          onClick={() => setTab('sent')}
          className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
            tab === 'sent'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          {t.historyTabSent} ({deliveryHistory.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('scans')}
          className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
            tab === 'scans'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          {t.historyTabScans} ({scanLogs.length})
        </button>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {tab === 'sent' ? (
          deliveryHistory.length === 0 ? (
            <div className="py-14 px-6 text-center max-w-md mx-auto">
              <h3 className="text-base font-semibold text-slate-900">{t.emptySentTitle}</h3>
              <p className="mt-1.5 text-sm text-slate-600">{t.emptySentDesc}</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left border-collapse">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <tr>
                    <th className="px-4 py-3 whitespace-nowrap">{t.colTime}</th>
                    <th className="px-4 py-3">{t.colProject}</th>
                    <th className="px-4 py-3 whitespace-nowrap">{t.colBudget}</th>
                    <th className="px-4 py-3 whitespace-nowrap">{t.colMode}</th>
                    <th className="px-4 py-3 whitespace-nowrap text-right">{t.colStatus}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {deliveryHistory.map((rec) => (
                    <tr key={rec.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 text-xs text-slate-500 tabular-nums whitespace-nowrap">
                        {formatRelativeTime(rec.sentAt, lang)}
                      </td>
                      <td className="px-4 py-3 min-w-[220px]">
                        <a
                          href={rec.jobUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-medium text-slate-900 hover:text-sky-700"
                        >
                          <span className="line-clamp-1">{rec.jobTitle}</span>
                          <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                        </a>
                        {rec.matchedSkills.length > 0 && (
                          <p className="text-xs text-slate-500 mt-0.5">
                            {rec.matchedSkills.join(', ')}
                          </p>
                        )}
                        {rec.error && (
                          <p className="text-xs text-red-700 mt-0.5">{rec.error}</p>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">
                        {rec.budgetLabel}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600 whitespace-nowrap">
                        {rec.mode === 'auto' ? t.modeAuto : t.modeManual}
                      </td>
                      <td className="px-4 py-3 text-xs font-semibold text-right whitespace-nowrap">
                        <span
                          className={
                            rec.status === 'sent' ? 'text-emerald-700' : 'text-red-700'
                          }
                        >
                          {rec.status === 'sent' ? t.statusSent : t.statusFailed}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : scanLogs.length === 0 ? (
          <div className="py-14 px-6 text-center max-w-md mx-auto">
            <h3 className="text-base font-semibold text-slate-900">{t.emptyScansTitle}</h3>
            <p className="mt-1.5 text-sm text-slate-600">{t.emptyScansDesc}</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left border-collapse">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3 whitespace-nowrap">{t.colTime}</th>
                  <th className="px-4 py-3 whitespace-nowrap">{t.colMode}</th>
                  <th className="px-4 py-3 text-right whitespace-nowrap">{t.colFetched}</th>
                  <th className="px-4 py-3 text-right whitespace-nowrap">{t.colMatched}</th>
                  <th className="px-4 py-3 text-right whitespace-nowrap">{t.colNew}</th>
                  <th className="px-4 py-3 text-right whitespace-nowrap">{t.colSent}</th>
                  <th className="px-4 py-3 text-right whitespace-nowrap">{t.colStatus}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {scanLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 text-xs text-slate-500 tabular-nums whitespace-nowrap">
                      {formatRelativeTime(log.timestamp, lang)}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700 whitespace-nowrap">
                      {log.source === 'auto' ? t.modeAuto : t.modeManual}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-right tabular-nums text-slate-700">
                      {log.fetchedCount}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-right tabular-nums text-slate-900 font-medium">
                      {log.matchedCount}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-right tabular-nums text-sky-700 font-medium">
                      {log.newMatchesCount}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-right tabular-nums text-emerald-700 font-medium">
                      {log.sentCount}
                    </td>
                    <td className="px-4 py-3 text-xs text-right font-semibold whitespace-nowrap">
                      <span className={log.status === 'ok' ? 'text-emerald-700' : 'text-red-700'}>
                        {log.status === 'ok' ? (lang === 'bn' ? 'সফল' : 'OK') : t.statusFailed}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
