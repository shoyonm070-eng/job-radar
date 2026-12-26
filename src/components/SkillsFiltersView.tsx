import { useEffect, useState } from 'react';
import { Plus, Search, X } from 'lucide-react';
import type { JobFilters, Lang, ProjectTypeFilter, SkillItem } from '../types';
import { POPULAR_SKILL_PRESETS, TEXT } from '../i18n';

interface SkillsFiltersViewProps {
  filters: JobFilters;
  lang: Lang;
  onSave: (next: JobFilters) => Promise<void>;
}

export function SkillsFiltersView({ filters, lang, onSave }: SkillsFiltersViewProps) {
  const t = TEXT[lang];
  const [draft, setDraft] = useState<JobFilters>(filters);
  const [includeText, setIncludeText] = useState(filters.includeKeywords.join(', '));
  const [excludeText, setExcludeText] = useState(filters.excludeKeywords.join(', '));
  const [skillQuery, setSkillQuery] = useState('');
  const [skillResults, setSkillResults] = useState<SkillItem[]>([]);
  const [searchingSkills, setSearchingSkills] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setDraft(filters);
    setIncludeText(filters.includeKeywords.join(', '));
    setExcludeText(filters.excludeKeywords.join(', '));
  }, [filters]);

  useEffect(() => {
    const q = skillQuery.trim();
    if (!q) {
      setSkillResults([]);
      return;
    }
    let cancelled = false;
    setSearchingSkills(true);
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/skills?q=${encodeURIComponent(q)}`);
        const data = (await res.json()) as { skills?: SkillItem[] };
        if (!cancelled && Array.isArray(data.skills)) {
          setSkillResults(data.skills);
        }
      } catch {
        if (!cancelled) setSkillResults([]);
      } finally {
        if (!cancelled) setSearchingSkills(false);
      }
    }, 220);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [skillQuery]);

  const addSkill = (skill: SkillItem) => {
    setDraft((prev) => {
      if (prev.skills.some((s) => s.id === skill.id)) return prev;
      return { ...prev, skills: [...prev.skills, skill].slice(0, 30) };
    });
  };

  const removeSkill = (id: number) => {
    setDraft((prev) => ({ ...prev, skills: prev.skills.filter((s) => s.id !== id) }));
  };

  const addPreset = (skills: SkillItem[]) => {
    setDraft((prev) => {
      const existing = new Set(prev.skills.map((s) => s.id));
      const next = [...prev.skills];
      for (const s of skills) {
        if (!existing.has(s.id)) {
          next.push(s);
          existing.add(s.id);
        }
      }
      return { ...prev, skills: next.slice(0, 30) };
    });
  };

  const parseList = (raw: string) =>
    raw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSave({
        ...draft,
        includeKeywords: parseList(includeText),
        excludeKeywords: parseList(excludeText),
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-8 max-w-4xl">
      <div>
        <h2 className="font-display text-2xl font-bold text-slate-900">{t.skillsTitle}</h2>
        <p className="mt-1 text-sm text-slate-600 max-w-2xl">{t.skillsSubtitle}</p>
      </div>

      {/* Skills Picker */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex items-center justify-between gap-4">
          <h3 className="text-sm font-semibold text-slate-900">
            {t.selectedSkills} ({draft.skills.length}/30)
          </h3>
        </div>

        {draft.skills.length === 0 ? (
          <p className="text-sm text-slate-500">{t.noSkillsSelected}</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {draft.skills.map((skill) => (
              <button
                key={skill.id}
                type="button"
                onClick={() => removeSkill(skill.id)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-700 transition-colors"
                title={lang === 'bn' ? 'সরাতে ক্লিক করুন' : 'Click to remove'}
              >
                <span>{skill.name}</span>
                <X className="h-3 w-3 opacity-80" aria-hidden="true" />
              </button>
            ))}
          </div>
        )}

        {/* Live Freelancer.com skill search */}
        <div className="relative pt-1">
          <Search
            className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="text"
            value={skillQuery}
            onChange={(e) => setSkillQuery(e.target.value)}
            placeholder={t.searchSkillsPlaceholder}
            className="w-full h-11 pl-10 pr-4 rounded-lg bg-slate-50 border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-600 focus:bg-white"
          />
        </div>

        {searchingSkills && (
          <p className="text-xs text-slate-500">{lang === 'bn' ? 'খোঁজা হচ্ছে...' : 'Searching...'}</p>
        )}

        {skillResults.length > 0 && (
          <div className="border border-slate-200 rounded-lg divide-y divide-slate-100 max-h-60 overflow-y-auto">
            {skillResults.map((skill) => {
              const selected = draft.skills.some((s) => s.id === skill.id);
              return (
                <button
                  key={skill.id}
                  type="button"
                  disabled={selected}
                  onClick={() => addSkill(skill)}
                  className="w-full flex items-center justify-between gap-3 px-4 py-2.5 text-left text-sm hover:bg-slate-50 disabled:opacity-50 disabled:cursor-default transition-colors"
                >
                  <span className="min-w-0">
                    <span className="font-medium text-slate-900">{skill.name}</span>
                    {skill.category && (
                      <span className="ml-2 text-xs text-slate-500">· {skill.category}</span>
                    )}
                  </span>
                  <span className="text-xs font-semibold text-sky-700 shrink-0">
                    {selected ? (lang === 'bn' ? 'যুক্ত আছে' : 'Added') : lang === 'bn' ? '+ যোগ করুন' : '+ Add'}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* Quick presets */}
        <div className="pt-2 border-t border-slate-200 space-y-3">
          <p className="text-xs font-semibold text-slate-600">{t.quickPresets}</p>
          <div className="flex flex-wrap gap-2">
            {POPULAR_SKILL_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => addPreset(preset.skills)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 hover:border-slate-300 transition-colors"
              >
                <Plus className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                <span>{lang === 'bn' ? preset.labelBn : preset.labelEn}</span>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Keyword rules */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <h3 className="text-sm font-semibold text-slate-900">{t.keywordsSection}</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-slate-700">{t.includeKeywords}</span>
            <input
              type="text"
              value={includeText}
              onChange={(e) => setIncludeText(e.target.value)}
              placeholder={t.includePlaceholder}
              className="w-full h-10 px-3.5 rounded-lg border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-600"
            />
          </label>
          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-slate-700">{t.excludeKeywords}</span>
            <input
              type="text"
              value={excludeText}
              onChange={(e) => setExcludeText(e.target.value)}
              placeholder={t.excludePlaceholder}
              className="w-full h-10 px-3.5 rounded-lg border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-600"
            />
          </label>
        </div>
      </section>

      {/* Numeric & toggle filters */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <h3 className="text-sm font-semibold text-slate-900">{t.criteriaSection}</h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-slate-700">{t.projectType}</span>
            <select
              value={draft.projectType}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, projectType: e.target.value as ProjectTypeFilter }))
              }
              className="w-full h-10 px-3 rounded-lg border border-slate-200 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-600"
            >
              <option value="all">{t.typeAll}</option>
              <option value="fixed">{t.typeFixed}</option>
              <option value="hourly">{t.typeHourly}</option>
            </select>
          </label>

          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-slate-700">{t.minBudgetUsd}</span>
            <input
              type="number"
              min={0}
              value={draft.minBudgetUsd}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, minBudgetUsd: Math.max(0, Number(e.target.value) || 0) }))
              }
              className="w-full h-10 px-3 rounded-lg border border-slate-200 font-mono text-sm tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-600"
            />
          </label>

          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-slate-700">{t.maxBudgetUsd}</span>
            <input
              type="number"
              min={0}
              value={draft.maxBudgetUsd}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, maxBudgetUsd: Math.max(0, Number(e.target.value) || 0) }))
              }
              className="w-full h-10 px-3 rounded-lg border border-slate-200 font-mono text-sm tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-600"
            />
          </label>

          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-slate-700">{t.maxBidsLabel}</span>
            <input
              type="number"
              min={0}
              max={500}
              value={draft.maxBids}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, maxBids: Math.max(0, Number(e.target.value) || 0) }))
              }
              className="w-full h-10 px-3 rounded-lg border border-slate-200 font-mono text-sm tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-600"
            />
          </label>

          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-slate-700">{t.minMatchedSkillsLabel}</span>
            <input
              type="number"
              min={1}
              max={10}
              value={draft.minMatchedSkills}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  minMatchedSkills: Math.min(10, Math.max(1, Number(e.target.value) || 1)),
                }))
              }
              className="w-full h-10 px-3 rounded-lg border border-slate-200 font-mono text-sm tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-600"
            />
          </label>

          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-slate-700">{t.languageLabel}</span>
            <select
              value={draft.language}
              onChange={(e) => setDraft((prev) => ({ ...prev, language: e.target.value }))}
              className="w-full h-10 px-3 rounded-lg border border-slate-200 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-600"
            >
              <option value="en">English (EN)</option>
              <option value="all">{t.langAll}</option>
              <option value="bn">Bengali (BN)</option>
              <option value="es">Spanish (ES)</option>
              <option value="fr">French (FR)</option>
              <option value="de">German (DE)</option>
            </select>
          </label>
        </div>

        <div className="pt-2 flex flex-col sm:flex-row gap-4">
          <label className="inline-flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={draft.excludeLocal}
              onChange={(e) => setDraft((prev) => ({ ...prev, excludeLocal: e.target.checked }))}
              className="h-4 w-4 rounded border-slate-300 text-sky-600 focus:ring-sky-600"
            />
            <span>{t.excludeLocal}</span>
          </label>

          <label className="inline-flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={draft.urgentOrFeaturedOnly}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, urgentOrFeaturedOnly: e.target.checked }))
              }
              className="h-4 w-4 rounded border-slate-300 text-sky-600 focus:ring-sky-600"
            />
            <span>{t.urgentFeaturedOnly}</span>
          </label>
        </div>
      </section>

      <div className="flex items-center justify-end">
        <button
          type="submit"
          disabled={saving}
          className="px-6 py-2.5 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 transition-colors disabled:opacity-60 whitespace-nowrap shrink-0"
        >
          {saving ? t.savingFilters : t.saveFilters}
        </button>
      </div>
    </form>
  );
}
