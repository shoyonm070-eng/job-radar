import { useState } from 'react';
import {
  Briefcase,
  Download,
  History,
  Pause,
  Play,
  Radar,
  Send,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type { Lang } from '../types';
import { TEXT } from '../i18n';

export type TabId = 'feed' | 'skills' | 'telegram' | 'history';

interface SidebarProps {
  activeTab: TabId;
  onSelectTab: (tab: TabId) => void;
  lang: Lang;
  monitorEnabled: boolean;
  pollIntervalMinutes: number;
  nextScanCountdown: string | null;
  onToggleMonitor: () => void;
  telegramReady: boolean;
  unsentCount: number;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onNotify: (kind: 'success' | 'error', text: string) => void;
}

export function Sidebar({
  activeTab,
  onSelectTab,
  lang,
  monitorEnabled,
  pollIntervalMinutes,
  nextScanCountdown,
  onToggleMonitor,
  telegramReady,
  unsentCount,
  mobileOpen,
  onCloseMobile,
  onNotify,
}: SidebarProps) {
  const t = TEXT[lang];
  const [downloadingZip, setDownloadingZip] = useState(false);

  /**
   * সরাসরি <a> লিঙ্কের বদলে fetch() দিয়ে ZIP এনে ম্যাজিক হেডার (PK\x03\x04)
   * যাচাই করে ডাউনলোড করা হয়—যাতে iframe বা প্রক্সিতে কখনো invalid zip না নামে।
   */
  const handleDownloadZip = async () => {
    if (downloadingZip) return;
    setDownloadingZip(true);
    try {
      const res = await fetch('/api/export/zip', { cache: 'no-store' });
      if (!res.ok) {
        throw new Error(
          lang === 'bn'
            ? `ZIP ডাউনলোড করা যায়নি (HTTP ${res.status})`
            : `Failed to download ZIP (HTTP ${res.status})`,
        );
      }
      const arrayBuf = await res.arrayBuffer();
      const bytes = new Uint8Array(arrayBuf);
      const isValidZip =
        bytes.length > 22 &&
        bytes[0] === 0x50 &&
        bytes[1] === 0x4b &&
        bytes[2] === 0x03 &&
        bytes[3] === 0x04;

      if (!isValidZip) {
        throw new Error(
          lang === 'bn'
            ? 'সার্ভার থেকে সঠিক ZIP ফাইল পাওয়া যায়নি। পেজটি রিফ্রেশ করে আবার চেষ্টা করুন।'
            : 'Invalid ZIP response received. Please refresh and try again.',
        );
      }

      const blob = new Blob([bytes], { type: 'application/zip' });
      const blobUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = 'freelancer-radar-local.zip';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(blobUrl), 2500);

      onNotify(
        'success',
        lang === 'bn'
          ? 'freelancer-radar-local.zip সফলভাবে ডাউনলোড হয়েছে!'
          : 'freelancer-radar-local.zip downloaded!',
      );
    } catch (err) {
      onNotify(
        'error',
        (err as Error).message ||
          (lang === 'bn' ? 'ZIP তৈরি করতে সমস্যা হয়েছে।' : 'Failed to export ZIP.'),
      );
    } finally {
      setDownloadingZip(false);
    }
  };

  const items: Array<{ id: TabId; label: string; icon: typeof Briefcase; count?: number; warn?: boolean }> = [
    { id: 'feed', label: t.navFeed, icon: Briefcase, count: unsentCount > 0 ? unsentCount : undefined },
    { id: 'skills', label: t.navSkills, icon: SlidersHorizontal },
    { id: 'telegram', label: t.navTelegram, icon: Send, warn: !telegramReady },
    { id: 'history', label: t.navHistory, icon: History },
  ];

  const content = (
    <div className="flex h-full w-64 flex-col bg-white border-r border-slate-200">
      <div className="flex h-16 items-center justify-between px-5 border-b border-slate-200">
        <button
          type="button"
          onClick={() => {
            onSelectTab('feed');
            onCloseMobile();
          }}
          className="flex items-center gap-2.5 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-600 rounded-md"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-white shrink-0">
            <Radar className="h-4 w-4" aria-hidden="true" />
          </span>
          <span className="font-display text-[17px] font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            {t.brand}
          </span>
        </button>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label={t.drawerClose}
          className="lg:hidden flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <nav className="flex-1 px-3 py-4 space-y-1" aria-label="Main navigation">
        {items.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectTab(item.id);
                onCloseMobile();
              }}
              className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-600 ${
                active
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{item.label}</span>
              </span>
              {item.count !== undefined && (
                <span
                  className={`font-mono text-xs tabular-nums ${
                    active ? 'text-slate-300' : 'text-sky-700 font-semibold'
                  }`}
                >
                  {item.count}
                </span>
              )}
              {item.warn && item.count === undefined && (
                <span
                  className={`text-[11px] font-medium ${
                    active ? 'text-amber-300' : 'text-amber-700'
                  }`}
                >
                  {lang === 'bn' ? 'সেট করুন' : 'Setup'}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="p-4 border-t border-slate-200">
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-slate-900">{t.autoMonitor}</p>
              <p className="text-xs text-slate-500 tabular-nums">
                {monitorEnabled ? t.monitorOn : t.monitorOff} · {t.everyMin(pollIntervalMinutes)}
              </p>
            </div>
          </div>
          {monitorEnabled && nextScanCountdown && (
            <p className="text-xs text-slate-600 tabular-nums font-mono">
              {t.nextScanIn}: {nextScanCountdown}
            </p>
          )}
          <button
            type="button"
            onClick={onToggleMonitor}
            className={`w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-600 ${
              monitorEnabled
                ? 'bg-slate-100 text-slate-900 hover:bg-slate-200'
                : 'bg-sky-600 text-white hover:bg-sky-700'
            }`}
          >
            {monitorEnabled ? (
              <>
                <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{lang === 'bn' ? 'মনিটরিং বন্ধ করুন' : 'Pause Monitoring'}</span>
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{lang === 'bn' ? 'অটো-মনিটরিং চালু করুন' : 'Start Auto-Monitor'}</span>
              </>
            )}
          </button>

          <button
            type="button"
            disabled={downloadingZip}
            onClick={handleDownloadZip}
            className="w-full flex items-center justify-center gap-2 px-4 py-2 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-600"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {downloadingZip
                ? lang === 'bn'
                  ? 'ZIP তৈরি হচ্ছে...'
                  : 'Preparing ZIP...'
                : lang === 'bn'
                  ? 'লোকাল ZIP ডাউনলোড'
                  : 'Download Local ZIP'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block lg:w-64 lg:shrink-0 lg:sticky lg:top-0 lg:h-screen">
        {content}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-[1px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full">{content}</div>
        </div>
      )}
    </>
  );
}
