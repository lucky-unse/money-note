"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { ScannerItem, ScannerMarket, ScannerResponse, SetupKind } from "@/lib/scanner-types";

const MARKETS: Array<{ id: ScannerMarket; label: string; hint: string }> = [
  { id: "us", label: "미장", hint: "S&P500 · 나스닥100 · 러셀2000 (USD)" },
  { id: "kospi", label: "코스피", hint: "코스피 주요 유동성 종목 (KRW · 네이버 재무 반영)" },
  { id: "kosdaq", label: "코스닥", hint: "코스닥 주요 유동성 종목 (KRW · 네이버 재무 반영)" },
  { id: "crypto", label: "코인", hint: "바이낸스 USDT 주요 코인 (USDT)" },
];

const SETUP_FILTERS: Array<SetupKind | "전체셋업"> = [
  "전체셋업",
  "추세 눌림목",
  "돌파 직전",
  "박스권 돌파",
  "20일선 지지",
  "과매도 반등",
];

const ADOPT_KEY = "moneynote.scanner.adopted.v1";

function readAdopted(): string[] {
  try {
    const raw = localStorage.getItem(ADOPT_KEY);
    const parsed = raw ? (JSON.parse(raw) as string[]) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeAdopted(ids: string[]) {
  localStorage.setItem(ADOPT_KEY, JSON.stringify(ids));
}

function formatScannerPrice(value: number, item: ScannerItem): string {
  if (item.currency === "KRW" || item.market === "kr") {
    return `${Math.round(value).toLocaleString("ko-KR")}원`;
  }
  if (item.currency === "USDT") {
    const digits = value >= 1000 ? 2 : value >= 1 ? 4 : value >= 0.01 ? 4 : 6;
    return `${value.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits })} USDT`;
  }
  return value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function SetupCard({
  item,
  adopted,
  onToggle,
}: {
  item: ScannerItem;
  adopted: boolean;
  onToggle: (id: string) => void;
}) {
  return (
    <article className="setup-card">
      <div className="setup-top">
        <strong className="setup-ticker">{item.symbol}</strong>
        <span className="setup-score num">{item.score.toFixed(1)}</span>
      </div>
      <div className="setup-name">{item.name}</div>
      <div className="setup-tags">
        {item.setups.map((setup) => (
          <span className="setup-pill" key={setup}>
            {setup}
          </span>
        ))}
        {item.cautions.map((caution) => (
          <span className="caution-pill" key={caution}>
            {caution}
          </span>
        ))}
      </div>
      <div className="plan-grid">
        <div className="plan-box entry">
          <span>진입가</span>
          <strong className="num">{formatScannerPrice(item.entry, item)}</strong>
        </div>
        <div className="plan-box target">
          <span>목표가</span>
          <strong className="num">{formatScannerPrice(item.target, item)}</strong>
        </div>
        <div className="plan-box stop">
          <span>손절가</span>
          <strong className="num">{formatScannerPrice(item.stop, item)}</strong>
        </div>
      </div>
      <div className="setup-rr num">
        {item.rewardRisk.toFixed(2)}R · 리스크 {item.riskPct.toFixed(1)}%
      </div>
      <div className="setup-reasons">
        <strong>선정 근거</strong>
        <p>{(item.reasons ?? []).join(" · ")}</p>
        {item.scoreBreakdown?.length ? (
          <details>
            <summary>점수 상세</summary>
            <ul>
              {item.scoreBreakdown.map((row) => (
                <li key={row.label}>
                  {row.label} {row.points > 0 ? "+" : ""}
                  {row.points}
                  {row.maxPoints ? ` / ${row.maxPoints}` : ""}
                </li>
              ))}
            </ul>
          </details>
        ) : null}
      </div>
      <div className="setup-bottom">
        <div className="setup-meta">
          {item.scoreLabel ? <span className="fund-pill">{item.scoreLabel}</span> : null}
          <span className="setup-sector">{item.sector}</span>
        </div>
        <button
          type="button"
          className={`adopt-btn ${adopted ? "on" : ""}`}
          onClick={() => onToggle(item.id)}
        >
          {adopted ? "채택됨 ✓" : "채택"}
        </button>
      </div>
    </article>
  );
}

export default function SetupScanner() {
  const [market, setMarket] = useState<ScannerMarket>("us");
  const [data, setData] = useState<ScannerResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [adoptedOnly, setAdoptedOnly] = useState(false);
  const [setupFilter, setSetupFilter] = useState<SetupKind | "전체셋업">("전체셋업");
  const [adopted, setAdopted] = useState<string[]>([]);
  const [guideOpen, setGuideOpen] = useState(false);

  const load = useCallback(async (nextMarket: ScannerMarket, fresh = false) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/scanner?market=${nextMarket}${fresh ? "&fresh=1" : ""}`, {
        cache: "no-store",
      });
      const json = (await res.json()) as ScannerResponse & { error?: string };
      if (!res.ok) throw new Error(json.error || "셋업을 불러오지 못했습니다.");
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : "셋업을 불러오지 못했습니다.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setAdopted(readAdopted());
  }, []);

  useEffect(() => {
    void load(market, false);
  }, [load, market]);

  const toggleAdopt = (id: string) => {
    setAdopted((current) => {
      const next = current.includes(id) ? current.filter((item) => item !== id) : [...current, id];
      writeAdopted(next);
      return next;
    });
  };

  const visible = useMemo(() => {
    const items = data?.items ?? [];
    return items.filter((item) => {
      if (adoptedOnly && !adopted.includes(item.id)) return false;
      if (setupFilter !== "전체셋업" && !item.setups.includes(setupFilter)) return false;
      return true;
    });
  }, [adopted, adoptedOnly, data, setupFilter]);

  const adoptedCount = (data?.items ?? []).filter((item) => adopted.includes(item.id)).length;
  const marketMeta = MARKETS.find((item) => item.id === market);

  return (
    <section className="scanner">
      <div className="switcher scanner-switcher" role="tablist" aria-label="스캐너 시장 선택">
        {MARKETS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={market === item.id}
            onClick={() => {
              setMarket(item.id);
              setAdoptedOnly(false);
              setSetupFilter("전체셋업");
            }}
          >
            {item.label}
          </button>
        ))}
      </div>
      <p className="scanner-hint">{marketMeta?.hint}</p>
      <section className="scanner-guide">
        <strong>셋업 스캐너가 뭐하는 기능인가요?</strong>
        <p>
          매일 장 마감 기준으로, 코인은 바이낸스 일봉 마감 기준으로 상승 흐름과 거래량이 괜찮은 종목을 골라
          진입가·목표가·손절가와 손익비(R)를 계산해 줍니다. 마음에 드는 카드는 채택으로 따로 모아둘 수 있습니다.
        </p>
        <button type="button" className="reset-pill" onClick={() => setGuideOpen((open) => !open)}>
          {guideOpen ? "선정 조건 · 점수 기준 닫기" : "선정 조건 · 점수 기준 보기"}
        </button>
        {guideOpen ? (
          <div className="scanner-guide-body">
            <p>기본 점수 48점에서 시작해 아래 조건을 더하고 빼며, 최종 점수는 1~99로 맞춥니다.</p>
            <ul>
              <li>종가가 50일선 위이고 20일선이 50일선과 비슷하거나 위에 있으면 추세 정배열 +12</li>
              <li>셋업 가점: 추세 눌림목 +10, 박스권 돌파 +9, 돌파 직전 +7, 20일선 지지 +6, 과매도 반등 +5</li>
              <li>RSI가 45~65이면 +6, 상대거래량이 1.1배 이상 2.4배 미만이면 +4, 손익비 2R 이상이면 +5</li>
              <li>주의 감점: 과열 주의 −8, 변동성 확대 −4</li>
              <li>주의 태그: 미국 월간 옵션 만기 전후 거래량 급증은 만기 거래량, 20일 평균 대비 2배 이상은 거래량 급증, ATR이 가격의 3.5% 이상이면 변동성 확대, RSI 72 이상이면 과열 주의</li>
              <li>국장은 네이버 PER·PBR·EPS·배당으로 재무 점수를, 미장·코인은 거래대금으로 유동성 점수를 따로 보여 줍니다. 이 표시는 종합 점수에 더하지 않습니다.</li>
            </ul>
          </div>
        ) : null}
      </section>

      <div className="scanner-head">
        <strong>종목</strong>
        <span className="num">{visible.length}개</span>
      </div>
      <p className="note">
        장 마감·최근 일봉 스캔 {data?.scannedAtKst ?? "--:--"} KST
        {data ? ` · ${data.scannedCount}/${data.universeSize}종목 확인` : ""}
      </p>

      <div className="scanner-filters">
        <button
          type="button"
          className={`reset-pill ${adoptedOnly ? "" : "active"}`}
          onClick={() => setAdoptedOnly(false)}
        >
          전체
        </button>
        <button
          type="button"
          className={`reset-pill ${adoptedOnly ? "active" : ""}`}
          onClick={() => setAdoptedOnly(true)}
        >
          채택만 ({adoptedCount})
        </button>
        <select
          className="setup-select"
          value={setupFilter}
          onChange={(e) => setSetupFilter(e.target.value as SetupKind | "전체셋업")}
          aria-label="셋업 유형 필터"
        >
          {SETUP_FILTERS.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>
        <button className="refresh" type="button" disabled={loading} onClick={() => void load(market, true)}>
          {loading ? "스캔 중" : "다시 스캔"}
        </button>
      </div>

      {error ? <p className="error">{error}</p> : null}
      {data?.stale ? <p className="note">저장된 스캔 결과를 보여주고 있습니다.</p> : null}
      {loading && !data ? (
        <div className="layout">
          <div className="skeleton" />
          <div className="skeleton" />
        </div>
      ) : null}
      {!loading && visible.length === 0 ? <p className="empty">표시할 셋업이 없습니다.</p> : null}

      <div className="setup-list">
        {visible.map((item) => (
          <SetupCard key={item.id} item={item} adopted={adopted.includes(item.id)} onToggle={toggleAdopt} />
        ))}
      </div>

      {(data?.notes ?? []).map((note) => (
        <p className="note" key={note}>
          {note}
        </p>
      ))}
    </section>
  );
}
