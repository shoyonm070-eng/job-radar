export type Lang = 'bn' | 'en';

export type ProjectTypeFilter = 'all' | 'fixed' | 'hourly';

export type JobSource =
  | 'freelancer'
  | 'truelancer'
  | 'remotive'
  | 'remoteok'
  | 'weworkremotely'
  | 'himalayas'
  | 'workingnomads'
  | 'jobicy'
  | 'arbeitnow'
  | 'realworkfromanywhere'
  | 'jobspresso'
  | 'pythonjobs'
  | 'fourdayweek'
  | 'hackernews'
  | 'workable'
  | 'getonbrd'
  | 'landingjobs'
  | 'nodesk';

export interface SkillItem {
  id: number;
  name: string;
  seoUrl: string;
  category?: string;
}

export interface JobFilters {
  skills: SkillItem[];
  includeKeywords: string[];
  excludeKeywords: string[];
  projectType: ProjectTypeFilter;
  minBudgetUsd: number;
  maxBudgetUsd: number;
  maxBids: number;
  minMatchedSkills: number;
  language: string;
  excludeLocal: boolean;
  urgentOrFeaturedOnly: boolean;
}

export interface TelegramTemplateConfig {
  language: Lang;
  headerText: string;
  includeDescription: boolean;
  descriptionLength: number;
  includeSkills: boolean;
  includeBids: boolean;
  includeBudgetUsd: boolean;
}

export interface TelegramPublicConfig {
  tokenConfigured: boolean;
  tokenMask: string;
  tokenSource: 'env' | 'runtime' | 'none';
  chatId: string;
  chatIdSource: 'env' | 'saved' | 'none';
  pollIntervalMinutes: number;
  autoSendNewMatches: boolean;
  template: TelegramTemplateConfig;
}

export interface JobCurrency {
  code: string;
  sign: string;
  exchangeRate: number;
}

export interface MatchedJob {
  id: number;
  source?: JobSource;
  sourceKey?: string;
  company?: string | null;
  budgetLabelOverride?: string | null;
  title: string;
  url: string;
  description: string;
  previewDescription: string;
  type: 'fixed' | 'hourly';
  currency: JobCurrency;
  budgetMin: number;
  budgetMax: number;
  budgetMinUsd: number;
  budgetMaxUsd: number;
  hourlyCommitmentHours: number | null;
  hourlyCommitmentInterval: string | null;
  bidCount: number;
  bidAvg: number | null;
  submittedAt: number;
  updatedAt: number;
  language: string;
  local: boolean;
  country: string | null;
  countryCode: string | null;
  paymentVerified: boolean | null;
  depositMade: boolean | null;
  featured: boolean;
  urgent: boolean;
  nda: boolean;
  sealed: boolean;
  requiredSkills: SkillItem[];
  matchedSkills: string[];
  matchedKeywords: string[];
  sentToTelegramAt: number | null;
}

export interface DeliveryRecord {
  id: string;
  jobId: number;
  source?: JobSource;
  sourceKey?: string;
  jobTitle: string;
  jobUrl: string;
  budgetLabel: string;
  matchedSkills: string[];
  sentAt: number;
  mode: 'auto' | 'manual';
  status: 'sent' | 'failed';
  error?: string;
}

export interface ScanLogRecord {
  id: string;
  timestamp: number;
  source: 'manual' | 'auto';
  fetchedCount: number;
  matchedCount: number;
  newMatchesCount: number;
  sentCount: number;
  status: 'ok' | 'error';
  error?: string;
}

export interface DetectedChat {
  id: string;
  title: string;
  username: string | null;
  type: string;
}

export interface RadarState {
  filters: JobFilters;
  telegram: TelegramPublicConfig;
  monitorEnabled: boolean;
  lastScanAt: number | null;
  nextScanAt: number | null;
  isScanning: boolean;
  lastScanError: string | null;
  jobs: MatchedJob[];
  sentJobIdsCount: number;
  deliveryHistory: DeliveryRecord[];
  scanLogs: ScanLogRecord[];
}
