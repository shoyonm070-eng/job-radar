import { useEffect, useState } from 'react';
import { Check, Search, Send, Trash2 } from 'lucide-react';
import type {
  DetectedChat,
  Lang,
  MatchedJob,
  TelegramPublicConfig,
  TelegramTemplateConfig,
} from '../types';
import { TEXT } from '../i18n';
import { buildPreviewLines } from '../lib/telegramFormat';

interface TelegramSetupViewProps {
  config: TelegramPublicConfig;
  sampleJob: MatchedJob | null;
  lang: Lang;
  onSaveConfig: (payload: {
    botToken?: string;
    chatId?: string;
    pollIntervalMinutes?: number;
    autoSendNewMatches?: boolean;
    template?: TelegramTemplateConfig;
  }) => Promise<void>;
  onClearToken: () => Promise<void>;
  onDetectChats: (botToken?: string) => Promise<DetectedChat[]>;
  onSendTest: (payload: { botToken?: string; chatId?: string }) => Promise<void>;
}

const SAMPLE_PREVIEW_JOB: MatchedJob = {
  id: 40876318,
  title: 'Build a Responsive React & Node.js Admin Dashboard',
  url: 'https://www.freelancer.com',
  description:
    'Looking for an experienced developer to build a clean dashboard with REST API integration, filtering, and responsive tables.',
  previewDescription:
    'Looking for an experienced developer to build a clean dashboard with REST API integration.',
  type: 'fixed',
  currency: { code: 'USD', sign: '$', exchangeRate: 1 },
  budgetMin: 250,
  budgetMax: 750,
  budgetMinUsd: 250,
  budgetMaxUsd: 750,
  hourlyCommitmentHours: null,
  hourlyCommitmentInterval: null,
  bidCount: 8,
  bidAvg: 480,
  submittedAt: Math.floor(Date.now() / 1000) - 180,
  updatedAt: Math.floor(Date.now() / 1000) - 180,
  language: 'en',
  local: false,
  country: 'United States',
  countryCode: 'us',
  paymentVerified: true,
  depositMade: true,
  featured: true,
  urgent: false,
  nda: false,
  sealed: false,
  requiredSkills: [],
  matchedSkills: ['React.js', 'Node.js', 'JavaScript'],
  matchedKeywords: [],
  sentToTelegramAt: null,
};

export function TelegramSetupView({
  config,
  sampleJob,
  lang,
  onSaveConfig,
  onClearToken,
  onDetectChats,
  onSendTest,
}: TelegramSetupViewProps) {
  const t = TEXT[lang];
  const [botToken, setBotToken] = useState('');
  const [chatId, setChatId] = useState(config.chatId);
  const [pollInterval, setPollInterval] = useState(config.pollIntervalMinutes);
  const [autoSend, setAutoSend] = useState(config.autoSendNewMatches);
  const [template, setTemplate] = useState<TelegramTemplateConfig>(config.template);
  const [detectedChats, setDetectedChats] = useState<DetectedChat[]>([]);
  const [detecting, setDetecting] = useState(false);
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    setChatId(config.chatId);
    setPollInterval(config.pollIntervalMinutes);
    setAutoSend(config.autoSendNewMatches);
    setTemplate(config.template);
  }, [config]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setSaving(true);
    try {
      await onSaveConfig({
        botToken: botToken.trim() || undefined,
        chatId: chatId.trim(),
        pollIntervalMinutes: pollInterval,
        autoSendNewMatches: autoSend,
        template,
      });
      setBotToken('');
    } catch (err) {
      setLocalError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const handleDetect = async () => {
    setLocalError(null);
    setDetecting(true);
    try {
      const chats = await onDetectChats(botToken.trim() || undefined);
      setDetectedChats(chats);
      if (chats.length === 0) {
        setLocalError(
          lang === 'bn'
            ? 'কোনো সাম্প্রতিক মেসেজ পাওয়া যায়নি। আগে আপনার বটে Telegram থেকে "/start" পাঠান, তারপর আবার চেষ্টা করুন।'
            : 'No recent messages found. Send "/start" to your bot on Telegram first, then try again.',
        );
      } else if (chats.length === 1) {
        setChatId(chats[0].id);
      }
    } catch (err) {
      setLocalError((err as Error).message);
    } finally {
      setDetecting(false);
    }
  };

  const handleTest = async () => {
    setLocalError(null);
    setTesting(true);
    try {
      await onSendTest({
        botToken: botToken.trim() || undefined,
        chatId: chatId.trim() || undefined,
      });
    } catch (err) {
      setLocalError((err as Error).message);
    } finally {
      setTesting(false);
    }
  };

  const previewLines = buildPreviewLines(sampleJob || SAMPLE_PREVIEW_JOB, template);

  return (
    <div className="space-y-8 max-w-5xl">
      <div>
        <h2 className="font-display text-2xl font-bold text-slate-900">{t.tgTitle}</h2>
        <p className="mt-1 text-sm text-slate-600 max-w-2xl">{t.tgSubtitle}</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form onSubmit={handleSave} className="lg:col-span-7 space-y-6">
          {/* Credentials */}
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="tg-bot-token" className="text-xs font-semibold text-slate-800">
                  {t.tgTokenLabel}
                </label>
                {config.tokenConfigured && (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    {t.tgTokenConfigured} ({config.tokenMask})
                  </span>
                )}
              </div>
              <input
                id="tg-bot-token"
                type="password"
                autoComplete="off"
                value={botToken}
                onChange={(e) => setBotToken(e.target.value)}
                placeholder={
                  config.tokenConfigured
                    ? lang === 'bn'
                      ? 'পরিবর্তন করতে নতুন টোকেন পেস্ট করুন...'
                      : 'Paste a new token to replace...'
                    : t.tgTokenPlaceholder
                }
                className="w-full h-10 px-3.5 rounded-lg border border-slate-200 font-mono text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-600"
              />
              <div className="flex items-center justify-between gap-2 pt-0.5">
                <p className="text-xs text-slate-500">
                  {config.tokenSource === 'env'
                    ? t.tgTokenFromEnv
                    : config.tokenSource === 'runtime'
                      ? t.tgTokenInMemory
                      : t.tgSecurityNote}
                </p>
                {config.tokenSource === 'runtime' && (
                  <button
                    type="button"
                    onClick={onClearToken}
                    className="inline-flex items-center gap-1 text-xs font-medium text-red-700 hover:underline whitespace-nowrap shrink-0"
                  >
                    <Trash2 className="h-3 w-3" aria-hidden="true" />
                    {t.tgClearToken}
                  </button>
                )}
              </div>
            </div>

            <div className="space-y-2 pt-2 border-t border-slate-200">
              <label htmlFor="tg-chat-id" className="block text-xs font-semibold text-slate-800">
                {t.tgChatIdLabel}
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  id="tg-chat-id"
                  type="text"
                  value={chatId}
                  onChange={(e) => setChatId(e.target.value)}
                  placeholder={t.tgChatIdPlaceholder}
                  className="flex-1 h-10 px-3.5 rounded-lg border border-slate-200 font-mono text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-600"
                />
                <button
                  type="button"
                  disabled={detecting}
                  onClick={handleDetect}
                  className="inline-flex items-center justify-center gap-1.5 px-4 h-10 rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800 hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
                >
                  <Search className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{detecting ? t.tgDetecting : t.tgDetectChat}</span>
                </button>
              </div>
              <p className="text-xs text-slate-500">{t.tgDetectHint}</p>

              {detectedChats.length > 0 && (
                <div className="pt-2 space-y-1.5">
                  <p className="text-xs font-semibold text-slate-700">{t.tgDetectedChats}</p>
                  <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg overflow-hidden">
                    {detectedChats.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setChatId(c.id)}
                        className="w-full flex items-center justify-between px-3.5 py-2 text-left text-xs hover:bg-sky-50 transition-colors"
                      >
                        <span className="font-medium text-slate-900">
                          {c.title}
                          {c.username && <span className="text-slate-500"> · {c.username}</span>}
                        </span>
                        <span className="font-mono text-sky-700 tabular-nums">{c.id}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {localError && (
              <p className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5">
                {localError}
              </p>
            )}
          </section>

          {/* Automation & Template Controls */}
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <h3 className="text-sm font-semibold text-slate-900">{t.tgAutoSettings}</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-700">{t.tgPollInterval}</span>
                <input
                  type="number"
                  min={1}
                  max={60}
                  value={pollInterval}
                  onChange={(e) =>
                    setPollInterval(Math.min(60, Math.max(1, Number(e.target.value) || 2)))
                  }
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 font-mono text-sm tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-600"
                />
              </label>

              <label className="inline-flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer sm:pt-5">
                <input
                  type="checkbox"
                  checked={autoSend}
                  onChange={(e) => setAutoSend(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-sky-600 focus:ring-sky-600"
                />
                <span>{t.tgAutoSend}</span>
              </label>
            </div>

            <div className="pt-4 border-t border-slate-200 space-y-4">
              <h3 className="text-sm font-semibold text-slate-900">{t.tgTemplateTitle}</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-slate-700">{t.tgTemplateLang}</span>
                  <select
                    value={template.language}
                    onChange={(e) =>
                      setTemplate((prev) => ({
                        ...prev,
                        language: e.target.value === 'en' ? 'en' : 'bn',
                      }))
                    }
                    className="w-full h-10 px-3 rounded-lg border border-slate-200 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-600"
                  >
                    <option value="bn">বাংলা (Bengali)</option>
                    <option value="en">English</option>
                  </select>
                </label>

                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-slate-700">{t.tgHeaderLabel}</span>
                  <input
                    type="text"
                    value={template.headerText}
                    onChange={(e) =>
                      setTemplate((prev) => ({ ...prev, headerText: e.target.value }))
                    }
                    className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-600"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-sm text-slate-700">
                <label className="inline-flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={template.includeSkills}
                    onChange={(e) =>
                      setTemplate((prev) => ({ ...prev, includeSkills: e.target.checked }))
                    }
                    className="h-4 w-4 rounded border-slate-300 text-sky-600"
                  />
                  <span>{t.tgIncludeSkills}</span>
                </label>
                <label className="inline-flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={template.includeBids}
                    onChange={(e) =>
                      setTemplate((prev) => ({ ...prev, includeBids: e.target.checked }))
                    }
                    className="h-4 w-4 rounded border-slate-300 text-sky-600"
                  />
                  <span>{t.tgIncludeBids}</span>
                </label>
                <label className="inline-flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={template.includeBudgetUsd}
                    onChange={(e) =>
                      setTemplate((prev) => ({ ...prev, includeBudgetUsd: e.target.checked }))
                    }
                    className="h-4 w-4 rounded border-slate-300 text-sky-600"
                  />
                  <span>{t.tgIncludeUsd}</span>
                </label>
                <label className="inline-flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={template.includeDescription}
                    onChange={(e) =>
                      setTemplate((prev) => ({ ...prev, includeDescription: e.target.checked }))
                    }
                    className="h-4 w-4 rounded border-slate-300 text-sky-600"
                  />
                  <span>{t.tgIncludeDesc}</span>
                </label>
              </div>
            </div>
          </section>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 transition-colors disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              {saving ? t.savingFilters : t.tgSaveConfig}
            </button>
            <button
              type="button"
              disabled={testing}
              onClick={handleTest}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-sky-600 text-white text-sm font-semibold hover:bg-sky-700 transition-colors disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
              <span>{testing ? t.tgTesting : t.tgTestAlert}</span>
            </button>
          </div>
        </form>

        {/* Right column: live Telegram message preview + 4-step guide */}
        <div className="lg:col-span-5 space-y-6">
          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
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
                      ? 'Freelancer.com-এ দেখুন ও বিড করুন →'
                      : 'View & Bid on Freelancer.com →'}
                  </span>
                </div>
              </div>
            </div>
          </section>

          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">{t.tgGuideTitle}</h3>
            <ol className="space-y-2.5 text-sm text-slate-700">
              {t.tgGuideSteps.map((step, i) => (
                <li key={i} className="flex items-start gap-2.5">
                  <span className="font-mono text-xs font-semibold text-sky-700 pt-0.5 tabular-nums shrink-0">
                    0{i + 1}.
                  </span>
                  <span className="leading-relaxed">{step}</span>
                </li>
              ))}
            </ol>
          </section>
        </div>
      </div>
    </div>
  );
}
