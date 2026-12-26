/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Menu, RefreshCw } from 'lucide-react';
import type {
  DetectedChat,
  JobFilters,
  Lang,
  MatchedJob,
  RadarState,
  TelegramTemplateConfig,
} from './types';
import { formatRelativeTime, TEXT } from './i18n';
import { Sidebar, type TabId } from './components/Sidebar';
import { JobFeedView } from './components/JobFeedView';
import { JobDetailDrawer } from './components/JobDetailDrawer';
import { SkillsFiltersView } from './components/SkillsFiltersView';
import { TelegramSetupView } from './components/TelegramSetupView';
import { DeliveryLogView } from './components/DeliveryLogView';

interface ToastMessage {
  id: number;
  kind: 'success' | 'error';
  text: string;
}

const LANG_STORAGE_KEY = 'freelancer_radar_lang';

function formatCountdown(nextScanAt: number | null, nowSec: number): string | null {
  if (!nextScanAt) return null;
  const remaining = Math.max(0, nextScanAt - nowSec);
  const mins = Math.floor(remaining / 60);
  const secs = remaining % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export default function App() {
  const [lang, setLang] = useState<Lang>(() => {
    try {
      const saved = window.localStorage.getItem(LANG_STORAGE_KEY);
      return saved === 'en' ? 'en' : 'bn';
    } catch {
      return 'bn';
    }
  });
  const [activeTab, setActiveTab] = useState<TabId>('feed');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [state, setState] = useState<RadarState | null>(null);
  const [loading, setLoading] = useState(true);
  const [scanningLocal, setScanningLocal] = useState(false);
  const [sendingJobId, setSendingJobId] = useState<number | null>(null);
  const [selectedJobId, setSelectedJobId] = useState<number | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [nowSec, setNowSec] = useState(() => Math.floor(Date.now() / 1000));

  const t = TEXT[lang];

  const showToast = useCallback((kind: 'success' | 'error', text: string) => {
    setToast({ id: Date.now(), kind, text });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 4200);
    return () => clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    try {
      window.localStorage.setItem(LANG_STORAGE_KEY, lang);
    } catch {
      // ignore storage quota failures
    }
    document.documentElement.lang = lang;
  }, [lang]);

  const fetchState = useCallback(async (isInitial = false) => {
    try {
      const res = await fetch('/api/state');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as RadarState;
      setState(data);
    } catch (err) {
      if (isInitial) {
        showToast('error', (err as Error).message || 'Could not load server state.');
      }
    } finally {
      if (isInitial) setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void fetchState(true);
    const poll = setInterval(() => {
      void fetchState(false);
    }, 6000);
    return () => clearInterval(poll);
  }, [fetchState]);

  useEffect(() => {
    const tick = setInterval(() => {
      setNowSec(Math.floor(Date.now() / 1000));
    }, 1000);
    return () => clearInterval(tick);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedJobId(null);
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const selectedJob: MatchedJob | null = useMemo(() => {
    if (!state || selectedJobId === null) return null;
    return state.jobs.find((j) => j.id === selectedJobId) || null;
  }, [state, selectedJobId]);

  const unsentCount = useMemo(() => {
    if (!state) return 0;
    return state.jobs.filter((j) => !j.sentToTelegramAt).length;
  }, [state]);

  const telegramReady = Boolean(state?.telegram.tokenConfigured && state?.telegram.chatId);
  const isScanning = scanningLocal || Boolean(state?.isScanning);
  const nextScanCountdown = state?.monitorEnabled ? formatCountdown(state.nextScanAt, nowSec) : null;

  const handleScanNow = async () => {
    setScanningLocal(true);
    try {
      const res = await fetch('/api/scan', { method: 'POST' });
      const data = (await res.json()) as {
        ok?: boolean;
        matchedCount?: number;
        newMatchesCount?: number;
        sentCount?: number;
        error?: string;
        state?: RadarState;
      };
      if (data.state) setState(data.state);
      if (!res.ok || !data.ok) {
        showToast('error', data.error || 'Scan failed.');
      } else {
        showToast(
          'success',
          t.scanDoneToast(
            data.matchedCount || 0,
            data.newMatchesCount || 0,
            data.sentCount || 0,
          ),
        );
      }
    } catch (err) {
      showToast('error', (err as Error).message || 'Network error while scanning.');
    } finally {
      setScanningLocal(false);
    }
  };

  const handleSaveFilters = async (nextFilters: JobFilters) => {
    const res = await fetch('/api/config/filters', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(nextFilters),
    });
    const data = (await res.json()) as { ok?: boolean; error?: string; state?: RadarState };
    if (!res.ok || !data.ok) {
      showToast('error', data.error || 'Failed to save filters.');
      throw new Error(data.error || 'Failed to save filters.');
    }
    if (data.state) setState(data.state);
    showToast('success', t.filtersSaved);
    void handleScanNow();
  };

  const handleSaveTelegram = async (payload: {
    botToken?: string;
    chatId?: string;
    pollIntervalMinutes?: number;
    autoSendNewMatches?: boolean;
    template?: TelegramTemplateConfig;
  }) => {
    const res = await fetch('/api/config/telegram', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as { ok?: boolean; error?: string; state?: RadarState };
    if (!res.ok || !data.ok) {
      throw new Error(data.error || 'Failed to save Telegram settings.');
    }
    if (data.state) setState(data.state);
    showToast('success', t.tgSaved);
  };

  const handleClearToken = async () => {
    const res = await fetch('/api/config/telegram/token', { method: 'DELETE' });
    const data = (await res.json()) as { state?: RadarState };
    if (data.state) setState(data.state);
    showToast('success', lang === 'bn' ? 'টোকেন মুছে ফেলা হয়েছে।' : 'Bot token cleared.');
  };

  const handleDetectChats = async (botToken?: string): Promise<DetectedChat[]> => {
    const res = await fetch('/api/telegram/detect-chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ botToken }),
    });
    const data = (await res.json()) as { ok?: boolean; chats?: DetectedChat[]; error?: string };
    if (!res.ok || !data.ok) {
      throw new Error(data.error || 'Failed to detect Telegram chat ID.');
    }
    return data.chats || [];
  };

  const handleSendTest = async (payload: { botToken?: string; chatId?: string }) => {
    const res = await fetch('/api/telegram/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as { ok?: boolean; error?: string };
    if (!res.ok || !data.ok) {
      throw new Error(data.error || 'Failed to send test alert.');
    }
    showToast('success', t.tgTestSent);
  };

  const handleSendJob = async (jobId: number, source?: import('./types').JobSource) => {
    setSendingJobId(jobId);
    try {
      const res = await fetch('/api/telegram/send-job', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jobId, source }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string; state?: RadarState };
      if (data.state) setState(data.state);
      if (!res.ok || !data.ok) {
        showToast('error', data.error || 'Failed to send job.');
      } else {
        showToast('success', t.jobSentToast);
      }
    } catch (err) {
      showToast('error', (err as Error).message || 'Network error while sending.');
    } finally {
      setSendingJobId(null);
    }
  };

  const handleToggleMonitor = async () => {
    if (!state) return;
    const nextEnabled = !state.monitorEnabled;
    if (nextEnabled && !telegramReady) {
      setActiveTab('telegram');
      showToast('error', t.telegramNotReadyBanner);
      return;
    }
    try {
      const res = await fetch('/api/monitor/toggle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: nextEnabled }),
      });
      const data = (await res.json()) as { ok?: boolean; state?: RadarState };
      if (data.state) setState(data.state);
      showToast('success', nextEnabled ? t.monitorStartedToast : t.monitorStoppedToast);
    } catch (err) {
      showToast('error', (err as Error).message || 'Could not update monitor state.');
    }
  };

  const handleClearHistory = async () => {
    const res = await fetch('/api/history?scope=logs', { method: 'DELETE' });
    const data = (await res.json()) as { state?: RadarState };
    if (data.state) setState(data.state);
    showToast('success', t.historyClearedToast);
  };

  const handleResetCache = async () => {
    const res = await fetch('/api/history?scope=cache', { method: 'DELETE' });
    const data = (await res.json()) as { state?: RadarState };
    if (data.state) setState(data.state);
    showToast('success', t.cacheResetToast);
  };

  const pageTitleMap: Record<TabId, string> = {
    feed: t.navFeed,
    skills: t.navSkills,
    telegram: t.navTelegram,
    history: t.navHistory,
  };

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        lang={lang}
        monitorEnabled={Boolean(state?.monitorEnabled)}
        pollIntervalMinutes={state?.telegram.pollIntervalMinutes ?? 2}
        nextScanCountdown={nextScanCountdown}
        onToggleMonitor={handleToggleMonitor}
        telegramReady={telegramReady}
        unsentCount={unsentCount}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        onNotify={showToast}
      />

      <div className="flex-1 flex flex-col min-w-0">
        {/* Top bar */}
        <header className="sticky top-0 z-30 h-16 bg-white border-b border-slate-200 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open menu"
              className="lg:hidden flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <h1 className="font-display text-lg font-bold text-slate-900 truncate leading-tight">
                {pageTitleMap[activeTab]}
              </h1>
              <p className="hidden sm:block text-xs text-slate-500 tabular-nums truncate">
                {t.lastScan}:{' '}
                {state?.lastScanAt ? formatRelativeTime(state.lastScanAt, lang) : t.neverScanned}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <div className="flex items-center p-0.5 bg-slate-100 rounded-lg border border-slate-200">
              <button
                type="button"
                onClick={() => setLang('bn')}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  lang === 'bn' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                BN
              </button>
              <button
                type="button"
                onClick={() => setLang('en')}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  lang === 'en' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                EN
              </button>
            </div>

            <button
              type="button"
              disabled={isScanning}
              onClick={handleScanNow}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-slate-900 text-white text-xs sm:text-sm font-semibold hover:bg-slate-800 transition-colors disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isScanning ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>{isScanning ? t.scanning : t.scanNow}</span>
            </button>
          </div>
        </header>

        {/* Main workspace content */}
        <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
          {activeTab === 'feed' && (
            <JobFeedView
              jobs={state?.jobs || []}
              lang={lang}
              isLoading={loading}
              isScanning={isScanning}
              lastScanError={state?.lastScanError ?? null}
              skillsCount={state?.filters.skills.length ?? 0}
              telegramReady={telegramReady}
              sendingJobId={sendingJobId}
              onSelectJob={(job) => setSelectedJobId(job.id)}
              onSendJob={handleSendJob}
              onScanNow={handleScanNow}
              onGoToSkills={() => setActiveTab('skills')}
              onGoToTelegram={() => setActiveTab('telegram')}
            />
          )}

          {activeTab === 'skills' && state && (
            <SkillsFiltersView
              filters={state.filters}
              lang={lang}
              onSave={handleSaveFilters}
            />
          )}

          {activeTab === 'telegram' && state && (
            <TelegramSetupView
              config={state.telegram}
              sampleJob={state.jobs[0] || null}
              lang={lang}
              onSaveConfig={handleSaveTelegram}
              onClearToken={handleClearToken}
              onDetectChats={handleDetectChats}
              onSendTest={handleSendTest}
            />
          )}

          {activeTab === 'history' && state && (
            <DeliveryLogView
              deliveryHistory={state.deliveryHistory}
              scanLogs={state.scanLogs}
              sentJobIdsCount={state.sentJobIdsCount}
              lang={lang}
              onClearHistory={handleClearHistory}
              onResetCache={handleResetCache}
            />
          )}
        </main>
      </div>

      {/* Job Detail Drawer */}
      {state && (
        <JobDetailDrawer
          job={selectedJob}
          lang={lang}
          template={state.telegram.template}
          telegramReady={telegramReady}
          isSending={selectedJob !== null && sendingJobId === selectedJob.id}
          onClose={() => setSelectedJobId(null)}
          onSendJob={handleSendJob}
        />
      )}

      {/* Subtle transient feedback toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-5 right-5 z-50 max-w-sm px-4 py-3 rounded-xl border text-sm font-medium shadow-lg transition-opacity ${
            toast.kind === 'error'
              ? 'bg-red-50 border-red-200 text-red-900'
              : 'bg-slate-900 border-slate-800 text-white'
          }`}
        >
          {toast.text}
        </div>
      )}
    </div>
  );
}
