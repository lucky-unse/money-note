import type { MarketId, ThemeId } from "./types";

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
export const PREF_TTL_MS = 6 * 60 * 60 * 1000;
export const PREF_KEY = "moneynote.pref.v1";

export function kstNow(now = Date.now()): Date {
  return new Date(now + KST_OFFSET_MS);
}

export function kstHour(now = Date.now()): number {
  return kstNow(now).getUTCHours();
}

export function isNightKst(now = Date.now()): boolean {
  const hour = kstHour(now);
  return hour >= 22 || hour < 7;
}

export function defaultMarketByKst(now = Date.now()): MarketId {
  return isNightKst(now) ? "us" : "kr";
}

export function defaultThemeByKst(now = Date.now()): ThemeId {
  return isNightKst(now) ? "dark" : "light";
}

export function kstYmd(now = Date.now()): string {
  const d = kstNow(now);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function formatKstHm(now = Date.now()): string {
  const d = kstNow(now);
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const mm = String(d.getUTCMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

export function formatKstDateLabel(now = Date.now()): string {
  const d = kstNow(now);
  const week = ["일", "월", "화", "수", "목", "금", "토"][d.getUTCDay()];
  return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 (${week})`;
}

export function formatNewsTime(isoOrMs: string | number, now = Date.now()): string {
  const ts = typeof isoOrMs === "number" ? isoOrMs : Date.parse(isoOrMs);
  if (!Number.isFinite(ts)) return "";
  const diffMin = Math.round((now - ts) / 60000);
  if (diffMin < 1) return "방금";
  if (diffMin < 60) return `${diffMin}분 전`;
  const d = kstNow(ts);
  const today = kstYmd(now);
  const ymd = kstYmd(ts);
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const mm = String(d.getUTCMinutes()).padStart(2, "0");
  if (ymd === today) return `${hh}:${mm}`;
  return `${d.getUTCMonth() + 1}.${d.getUTCDate()} ${hh}:${mm}`;
}

export function daysUntilKst(dateYmd: string, now = Date.now()): number {
  const [y, m, d] = dateYmd.split("-").map(Number);
  const target = Date.UTC(y, m - 1, d);
  const today = kstYmd(now);
  const [ty, tm, td] = today.split("-").map(Number);
  const base = Date.UTC(ty, tm - 1, td);
  return Math.round((target - base) / 86400000);
}

export function ddayLabel(dateYmd: string, now = Date.now()): string | null {
  const diff = daysUntilKst(dateYmd, now);
  if (diff < 0) return null;
  if (diff === 0) return "D-DAY";
  return `D-${diff}`;
}

export function krSessionLabel(now = Date.now()): string {
  const d = kstNow(now);
  const day = d.getUTCDay();
  const minutes = d.getUTCHours() * 60 + d.getUTCMinutes();
  if (day === 0 || day === 6) return "주말 휴장 · 직전 거래일 기준";
  if (minutes < 9 * 60) return "개장 전 · 직전 종가 기준";
  if (minutes <= 15 * 60 + 30) return "정규장 진행 중";
  return "장 마감 · 당일 종가 기준";
}

export function usSessionLabel(now = Date.now()): string {
  const d = kstNow(now);
  const day = d.getUTCDay();
  const minutes = d.getUTCHours() * 60 + d.getUTCMinutes();
  // Cash session in KST during US standard time: 23:30–06:00.
  const inSession =
    (day >= 1 && day <= 4 && minutes >= 23 * 60 + 30) ||
    (day >= 2 && day <= 5 && minutes < 6 * 60);
  if (inSession) return "미국 정규장 진행 중";
  if (day === 0 || day === 6) return "주말 휴장 · 직전 거래일 기준";
  return "미국장 마감 · 직전 종가 기준";
}

export function cryptoSessionLabel(): string {
  return "24시간 거래 · 실시간 공개 시세";
}
