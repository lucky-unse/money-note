"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { ScannerItem, ScannerResponse, SetupKind } from "@/lib/scanner-types";
import type { MarketId } from "@/lib/types";

const MARKETS: Array<{ id: MarketId; label: string; hint: string }> = [
  { id: "us", label: "미장", hint: "S&P 500 · 나스닥100 · 러셀2000" },
  { id: "kr", label: "국장", hint: "KOSPI · KOSDAQ" },
  { id: "crypto", label: "코인", hint: "Upbit · Binance 주요 코인" },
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

function formatScannerPrice(value: number, market: MarketId): string {
  if (market === "kr") return `${Math.round(value).toLocaleString("ko-KR")}원`;
  if (market === "crypto") {
    if (value >= 1000) return `${Math.round(value).toLocaleString("ko-KR")}원`;
    if (value >= 1) return value.toLocaleString("ko-KR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return value.toLocaleString("ko-KR", { minimumFractionDigits: 4, maximumFractionDigits: 4 });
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
          <strong className="num">{formatScannerPrice(item.entry, item.market)}</strong>
        </div>
        <div className="plan-box target">
          <span>목표가</span>
          <strong className="num">{formatScannerPrice(item.target, item.market)}</strong>
        </div>
        <div className="plan-box stop">
          <span>손절가</span>
          <strong className="num">{formatScannerPrice(item.stop, item.market)}</strong>
        </div>
      </div>
      <div className="setup-rr num">
        {item.rewardRisk.toFixed(2)}R · 리스크 {item.riskPct.toFixed(1)}%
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
  const [market, setMarket] = useState<MarketId>("us");
  const [data, setData] = useState<ScannerResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [adoptedOnly, setAdoptedOnly] = useState(false);
  const [setupFilter, setSetupFilter] = useState<SetupKind | "전체셋업">("전체셋업");
  const [adopted, setAdopted] = useState<string[]>([]);

  const load = useCallback(async (nextMarket: MarketId, fresh = false) => {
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
