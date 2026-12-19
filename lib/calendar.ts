import { ddayLabel } from "./kst";
import type { CalendarEvent, MarketId } from "./types";

type RawEvent = Omit<CalendarEvent, "dday">;

const KR_EVENTS: RawEvent[] = [
  { id: "kr-pce-1223", date: "2026-12-23", timeKst: "22:30", title: "미국 11월 PCE 물가", region: "US", kind: "macro" },
  { id: "kr-xmas", date: "2026-12-25", title: "성탄절 · 국내·미국 증시 휴장", region: "GLOBAL", kind: "holiday" },
  { id: "kr-div-1229", date: "2026-12-29", title: "국내 배당락일", region: "KR", kind: "market" },
  { id: "kr-last-1230", date: "2026-12-30", timeKst: "08:00", title: "국내 11월 산업활동동향 · 올해 마지막 거래일", region: "KR", kind: "market" },
  { id: "kr-cpi-1231", date: "2026-12-31", timeKst: "08:00", title: "국내 12월 소비자물가 · 연말 휴장", region: "KR", kind: "macro" },
  { id: "kr-fomc-min", date: "2026-12-31", timeKst: "04:00", title: "FOMC 의사록 공개", region: "US", kind: "macro" },
  { id: "kr-nye", date: "2027-01-01", title: "신정 · 국내 증시 휴장 · 12월 수출입동향", region: "KR", kind: "holiday" },
  { id: "kr-open-0104", date: "2027-01-04", timeKst: "10:00", title: "2027년 정규장 개장", region: "KR", kind: "market" },
  { id: "kr-ces", date: "2027-01-06", title: "CES 2027 개막", region: "GLOBAL", kind: "market" },
  { id: "kr-nfp-0108", date: "2027-01-08", timeKst: "22:30", title: "미국 12월 고용보고서", region: "US", kind: "macro" },
  { id: "kr-cpi-0113", date: "2027-01-13", timeKst: "22:30", title: "미국 12월 CPI", region: "US", kind: "macro" },
  { id: "kr-bok-0114", date: "2027-01-14", title: "한국은행 금통위 · 옵션 만기일", region: "KR", kind: "macro" },
  { id: "kr-fomc-0128", date: "2027-01-28", timeKst: "04:00", title: "FOMC 기준금리 결정", region: "US", kind: "macro" },
];

const US_EVENTS: RawEvent[] = [
  { id: "us-pce-1223", date: "2026-12-23", timeKst: "22:30", title: "11월 PCE · GDP 확정치", region: "US", kind: "macro" },
  { id: "us-xmas", date: "2026-12-25", title: "성탄절 · 미국 증시 휴장", region: "US", kind: "holiday" },
  { id: "us-fomc-min", date: "2026-12-31", timeKst: "04:00", title: "FOMC 의사록 공개", region: "US", kind: "macro" },
  { id: "us-nye", date: "2027-01-01", title: "신정 · 미국 증시 휴장", region: "US", kind: "holiday" },
  { id: "us-nfp", date: "2027-01-08", timeKst: "22:30", title: "12월 비농업 고용(NFP)", region: "US", kind: "macro" },
  { id: "us-cpi", date: "2027-01-13", timeKst: "22:30", title: "12월 CPI", region: "US", kind: "macro" },
  { id: "us-tsm", date: "2027-01-14", title: "TSMC 실적 발표", region: "US", kind: "earnings", estimated: true },
  { id: "us-opex", date: "2027-01-15", title: "미국 월간 옵션 만기", region: "US", kind: "expiry" },
  { id: "us-mlk", date: "2027-01-18", title: "마틴 루서 킹 데이 · 휴장", region: "US", kind: "holiday" },
  { id: "us-msft", date: "2027-01-27", title: "마이크로소프트 · 메타 · 테슬라 실적", region: "US", kind: "earnings", estimated: true },
  { id: "us-fomc", date: "2027-01-28", timeKst: "04:00", title: "FOMC 기준금리 결정", region: "US", kind: "macro" },
  { id: "us-aapl", date: "2027-01-28", title: "애플 실적 발표", region: "US", kind: "earnings" },
  { id: "us-pce-jan", date: "2027-01-28", timeKst: "22:30", title: "12월 PCE 물가", region: "US", kind: "macro" },
  { id: "us-nvda", date: "2027-02-24", title: "엔비디아 실적 발표", region: "US", kind: "earnings", estimated: true },
];

const CRYPTO_EVENTS: RawEvent[] = [
  { id: "c-pce", date: "2026-12-23", timeKst: "22:30", title: "미국 PCE · 위험자산 변동성 주목", region: "US", kind: "macro" },
  { id: "c-xmas", date: "2026-12-25", title: "성탄절 · 글로벌 유동성 얇아지는 구간", region: "GLOBAL", kind: "holiday" },
  { id: "c-nye", date: "2027-01-01", title: "신정 · 연초 포지션 재조정", region: "GLOBAL", kind: "market" },
  { id: "c-nfp", date: "2027-01-08", timeKst: "22:30", title: "미국 고용보고서 · 달러·코인 동조 여부", region: "US", kind: "macro" },
  { id: "c-cpi", date: "2027-01-13", timeKst: "22:30", title: "미국 CPI · 금리 경로 재점검", region: "US", kind: "macro" },
  { id: "c-bok", date: "2027-01-14", title: "한국은행 금통위 · 원화 유동성", region: "KR", kind: "macro" },
  { id: "c-fomc", date: "2027-01-28", timeKst: "04:00", title: "FOMC · 비트코인 매크로 이벤트", region: "US", kind: "macro" },
];

export function upcomingEvents(market: MarketId, now = Date.now(), limit = 8): CalendarEvent[] {
  const source = market === "kr" ? KR_EVENTS : market === "us" ? US_EVENTS : CRYPTO_EVENTS;
  return source
    .map((event) => {
      const dday = ddayLabel(event.date, now);
      return dday ? { ...event, dday } : null;
    })
    .filter((event): event is CalendarEvent => Boolean(event))
    .slice(0, limit);
}
