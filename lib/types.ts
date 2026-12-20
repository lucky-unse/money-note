export type MarketId = "kr" | "us" | "crypto";
export type ThemeId = "light" | "dark";

export type Quote = {
  id: string;
  name: string;
  symbol: string;
  price: number | null;
  change: number | null;
  changePct: number | null;
  change5dPct?: number | null;
  change20dPct?: number | null;
  currency?: "KRW" | "USD" | "USDT" | "PCT" | "INDEX" | "POINT";
  href?: string;
  volumeLabel?: string;
  hint?: string;
  industry?: string;
  theme?: string;
  tags?: string[];
  sectorIds?: string[];
};

export type SectorGroup = {
  id: string;
  name: string;
  changePct: number | null;
  note?: string;
  stocks: Quote[];
};

export type CalendarEvent = {
  id: string;
  date: string;
  timeKst?: string;
  title: string;
  region: "KR" | "US" | "GLOBAL";
  kind: "macro" | "holiday" | "expiry" | "earnings" | "market";
  dday: string;
  estimated?: boolean;
};

export type NewsItem = {
  id: string;
  title: string;
  source: string;
  publishedAt: string;
  publishedLabel: string;
  href: string;
};

export type FearGreed = {
  value: number;
  label: string;
  previous: number | null;
  updatedLabel: string;
};

export type KimchiPremium = {
  pct: number;
  upbitKrw: number;
  binanceUsdt: number;
  usdKrw: number;
  fairKrw: number;
};

export type FlowBox = {
  label: string;
  value: string;
  detail: string;
};

export type MarketFlow = {
  filter: FlowBox;
  volume: FlowBox;
  direction: FlowBox;
  sentiment: FlowBox;
};

export type Briefing = {
  market: MarketId;
  updatedAt: string;
  updatedAtKst: string;
  stale: boolean;
  sessionLabel: string;
  summary: Quote[];
  volumeLeaders: Quote[];
  flow: MarketFlow;
  leadingSectors: SectorGroup[];
  sectors: SectorGroup[];
  movers: Quote[];
  secondaryMovers?: Quote[];
  calendar: CalendarEvent[];
  news: NewsItem[];
  links: { label: string; href: string }[];
  fearGreed?: FearGreed;
  kimchi?: KimchiPremium | null;
  notes: string[];
  sources: string[];
};

export type Prefs = {
  market?: MarketId;
  theme?: ThemeId;
  savedAt: number;
};
