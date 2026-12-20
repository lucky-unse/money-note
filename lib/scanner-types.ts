import type { MarketId } from "./types";

export type ScannerMarket = MarketId | "kospi" | "kosdaq";

export type SetupKind = "추세 눌림목" | "돌파 직전" | "박스권 돌파" | "20일선 지지" | "과매도 반등";
export type CautionKind = "만기 거래량" | "거래량 급증" | "변동성 확대" | "과열 주의";

export type ScoreBreakdown = {
  label: string;
  points: number;
  maxPoints: number;
};

export type ScannerItem = {
  id: string;
  market: ScannerMarket;
  symbol: string;
  name: string;
  score: number;
  setups: SetupKind[];
  cautions: CautionKind[];
  entry: number;
  target: number;
  stop: number;
  rewardRisk: number;
  riskPct: number;
  sector: string;
  scoreLabel?: string;
  reasons: string[];
  scoreBreakdown: ScoreBreakdown[];
  currency: "USD" | "KRW" | "USDT";
  lastClose: number;
  changePct: number | null;
  asOf: string;
};

export type ScannerResponse = {
  market: ScannerMarket;
  scannedAt: string;
  scannedAtKst: string;
  universeSize: number;
  scannedCount: number;
  items: ScannerItem[];
  notes: string[];
  stale?: boolean;
};
