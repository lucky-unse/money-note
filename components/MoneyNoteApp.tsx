"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import SetupScanner from "@/components/SetupScanner";
import { formatPct, formatPrice, toneClass } from "@/lib/format";
import {
  PREF_KEY,
  PREF_TTL_MS,
  cryptoSessionLabel,
  defaultMarketByKst,
  formatKstDateLabel,
  krSessionLabel,
  usSessionLabel,
} from "@/lib/kst";
import { quoteMatchesSector, quoteSearchText } from "@/lib/tags";
import type { Briefing, MarketId, Prefs, Quote, SectorGroup, ThemeId } from "@/lib/types";

const MARKETS: Array<{ id: MarketId; label: string }> = [
  { id: "kr", label: "국장" },
  { id: "us", label: "미장" },
  { id: "crypto", label: "코인" },
];

const NEWS_THEMES: Array<{ tag: string; keys: string[] }> = [
  { tag: "반도체", keys: ["반도체", "하이닉스", "엔비디아", "hbm", "삼성전자"] },
  { tag: "AI", keys: ["ai", "인공지능", "gpu"] },
  { tag: "양자·보안", keys: ["양자", "보안", "해킹"] },
  { tag: "로봇", keys: ["로봇"] },
  { tag: "바이오", keys: ["바이오", "제약", "신약"] },
  { tag: "2차전지", keys: ["2차전지", "배터리", "에코프로"] },
  { tag: "원전·전력", keys: ["원전", "전력", "변압"] },
  { tag: "조선·방산", keys: ["조선", "방산", "수주"] },
  { tag: "코인", keys: ["비트코인", "이더리움", "코인", "업비트"] },
];

type ViewId = "briefing" | "scanner";

function readPrefs(): Prefs | null {
  try {
    const raw = localStorage.getItem(PREF_KEY);
    if (!raw) return null;
    const pref = JSON.parse(raw) as Prefs;
    if (!pref.savedAt || Date.now() - pref.savedAt > PREF_TTL_MS) return null;
    return pref;
  } catch {
    return null;
  }
}

function writePrefs(next: Prefs) {
  localStorage.setItem(PREF_KEY, JSON.stringify(next));
}

function applyTheme(theme: ThemeId) {
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme;
}

function matchesQuery(query: string, ...parts: Array<string | undefined>) {
  if (!query) return true;
  const q = query.trim().toLowerCase();
  return parts.some((part) => (part ?? "").toLowerCase().includes(q));
}

function quoteMatchesQuery(quote: Quote, query: string) {
  return matchesQuery(query, ...quoteSearchText(quote));
}

function sessionFor(market: MarketId): string {
  if (market === "kr") return krSessionLabel();
  if (market === "us") return usSessionLabel();
  return cryptoSessionLabel();
}

function newsTheme(title: string): string {
  const hay = title.toLowerCase();
  return NEWS_THEMES.find((item) => item.keys.some((key) => hay.includes(key)))?.tag ?? "시황";
}

function signedPct(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "—";
  const arrow = value > 0 ? "▲" : value < 0 ? "▼" : "";
  return `${arrow}${formatPct(value).replace("+", "")}`;
}

function TagPills({ quote }: { quote: Quote }) {
  if (!quote.industry && !quote.theme) return null;
  return (
    <span className="inline-tags">
      {quote.industry ? <span className="tag">{quote.industry}</span> : null}
      {quote.theme && quote.theme !== quote.industry ? <span className="tag theme">{quote.theme}</span> : null}
    </span>
  );
}

function LeadingSectorCard({
  sector,
  selected,
  onSelect,
}: {
  sector: SectorGroup;
  selected: boolean;
  onSelect: (id: string) => void;
}) {
  const leaders = [...sector.stocks]
    .sort((a, b) => (b.changePct ?? -999) - (a.changePct ?? -999))
    .slice(0, 3);
  return (
    <button
      type="button"
      className={`lead-card ${selected ? "selected" : ""}`}
      onClick={() => onSelect(sector.id)}
      aria-pressed={selected}
    >
      <div className="lead-head">
        <strong>{sector.name}</strong>
        <span className={`num ${toneClass(sector.changePct)}`}>
          {sector.changePct == null ? "—" : formatPct(sector.changePct)}
        </span>
      </div>
      <div className="lead-stocks">
        {leaders.map((stock, index) => (
          <div className={`lead-stock rank-${index + 1}`} key={`${sector.id}-${stock.id}`}>
            <span className={`rank-badge rank-${index + 1}`}>{index + 1}</span>
            <span className="lead-name">{stock.name}</span>
            <span className={`num ${toneClass(stock.changePct)}`}>{formatPct(stock.changePct)}</span>
            <span className="lead-vol num">{stock.volumeLabel ?? ""}</span>
          </div>
        ))}
      </div>
    </button>
  );
}

type ReturnPeriod = 1 | 5 | 20;

function periodReturn(quote: Quote, period: ReturnPeriod): number | null {
  if (period === 5) return quote.change5dPct ?? null;
  if (period === 20) return quote.change20dPct ?? null;
  return quote.changePct;
}

function FeatureTable({
  rows,
  empty,
  period = 1,
}: {
  rows: Quote[];
  empty: string;
  period?: ReturnPeriod;
}) {
  if (!rows.length) return <p className="empty">{empty}</p>;
  return (
    <div className="scan-table">
      <div className="scan-row head">
        <span>순위</span>
        <span>종목</span>
        <span>{period === 1 ? "1일" : period === 5 ? "5일" : "20일"}</span>
        <span>대금</span>
      </div>
      {rows.map((quote, index) => {
        const shown = periodReturn(quote, period);
        const hot = Math.abs(shown ?? 0) >= (period === 1 ? 7 : period === 5 ? 10 : 15);
        const body = (
          <>
            <span className="num rank-n">{index + 1}</span>
            <span className="scan-name">
              <strong>{quote.name}</strong>
              <TagPills quote={quote} />
              <em>{quote.volumeLabel ? `거래대금 ${quote.volumeLabel}` : quote.symbol}</em>
            </span>
            <span className={`num ${toneClass(shown)}`}>{signedPct(shown)}</span>
            <span className="num vol">{quote.volumeLabel ?? "—"}</span>
          </>
        );
        const className = `scan-row ${hot ? "hot" : ""}`;
        if (quote.href) {
          return (
            <a className={className} key={quote.id} href={quote.href} target="_blank" rel="noreferrer">
              {body}
            </a>
          );
        }
        return (
          <div className={className} key={quote.id}>
            {body}
          </div>
        );
      })}
    </div>
  );
}

export default function MoneyNoteApp({
  initialMarket,
  initialBriefing,
}: {
  initialMarket: MarketId;
  initialBriefing: Briefing | null;
}) {
  const [view, setView] = useState<ViewId>("briefing");
  const [market, setMarket] = useState<MarketId>(initialMarket);
  const [theme, setTheme] = useState<ThemeId>("light");
  const [briefing, setBriefing] = useState<Briefing | null>(initialBriefing);
  const [query, setQuery] = useState("");
  const [sectorFilter, setSectorFilter] = useState<string | null>(null);
  const [leadersOpen, setLeadersOpen] = useState(false);
  const [returnPeriod, setReturnPeriod] = useState<ReturnPeriod>(1);
  const [loading, setLoading] = useState(!initialBriefing);
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const requestId = useRef(0);
  const cacheRef = useRef<Partial<Record<MarketId, Briefing>>>(
    initialBriefing ? { [initialBriefing.market]: initialBriefing } : {},
  );

  const persist = useCallback((nextMarket: MarketId, nextTheme: ThemeId) => {
    writePrefs({ market: nextMarket, theme: nextTheme, savedAt: Date.now() });
  }, []);

  const load = useCallback(async (nextMarket: MarketId, fresh = false) => {
    const id = ++requestId.current;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/briefing?market=${nextMarket}${fresh ? "&fresh=1" : ""}`, {
        cache: "no-store",
      });
      const data = (await res.json()) as Briefing & { error?: string };
      if (id !== requestId.current) return;
      if (!res.ok || data.market !== nextMarket) throw new Error(data.error || "시세를 불러오지 못했습니다.");
      cacheRef.current[nextMarket] = data;
      setBriefing(data);
    } catch (err) {
      if (id !== requestId.current) return;
      setError(err instanceof Error ? err.message : "시세를 불러오지 못했습니다.");
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const pref = readPrefs();
    const nextMarket = pref?.market ?? defaultMarketByKst();
    const nextTheme = pref?.theme ?? "light";
    setMarket(nextMarket);
    setTheme(nextTheme);
    applyTheme(nextTheme);
    document.documentElement.dataset.market = nextMarket;
    setReady(true);
    if (nextMarket !== initialMarket || !initialBriefing) {
      void load(nextMarket, false);
    }
    if ("serviceWorker" in navigator) {
      void navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    }
  }, [initialBriefing, initialMarket, load]);

  const onMarket = (next: MarketId) => {
    setMarket(next);
    persist(next, theme);
    document.documentElement.dataset.market = next;
    setSectorFilter(null);
    setLeadersOpen(false);
    const cached = cacheRef.current[next];
    if (cached) setBriefing(cached);
    void load(next, false);
  };

  const onTheme = () => {
    const next = theme === "light" ? "dark" : "light";
    setTheme(next);
    applyTheme(next);
    persist(market, next);
  };

  const active = briefing?.market === market ? briefing : null;
  const leadingSectors = active?.leadingSectors ?? [];
  const selectedSector = leadingSectors.find((sector) => sector.id === sectorFilter) ?? null;

  const filtered = useMemo(() => {
    if (!active) return null;
    const q = query.trim();
    const sector = selectedSector;
    const keepQuote = (item: Quote, sectorName?: string) => {
      if (q && !quoteMatchesQuery(item, q) && !matchesQuery(q, sectorName)) return false;
      if (sector && !quoteMatchesSector(item, sector) && sectorName !== sector.name) return false;
      return true;
    };
    return {
      ...active,
      volumeLeaders: (active.volumeLeaders ?? []).filter((item) => keepQuote(item)),
      leadingSectors: (active.leadingSectors ?? []).filter(
        (item) => !q || matchesQuery(q, item.name) || item.stocks.some((stock) => quoteMatchesQuery(stock, q)),
      ),
      sectors: [
        ...(sector
          ? [{ ...sector, stocks: sector.stocks.filter((stock) => keepQuote(stock, sector.name)) }]
          : []),
        ...active.sectors
          .filter((item) => item.id !== sector?.id)
          .map((item) => ({
            ...item,
            stocks: item.stocks.filter((stock) => keepQuote(stock, item.name)),
          })),
      ].filter((item) => item.stocks.length > 0),
      movers: active.movers.filter((item) => keepQuote(item)),
      secondaryMovers: (active.secondaryMovers ?? []).filter((item) => keepQuote(item)),
      news: active.news.filter((item) => matchesQuery(q, item.title, item.source, newsTheme(item.title))),
    };
  }, [active, query, selectedSector]);

  const featureRows = useMemo(() => {
    if (!filtered) return [];
    const pool = [...filtered.movers, ...filtered.sectors.flatMap((sector) => sector.stocks)];
    const seen = new Set<string>();
    return pool
      .filter((item) => {
        if (seen.has(item.id)) return false;
        seen.add(item.id);
        return true;
      })
      .sort((a, b) => {
        const left = periodReturn(a, returnPeriod);
        const right = periodReturn(b, returnPeriod);
        if (left == null && right == null) return 0;
        if (left == null) return 1;
        if (right == null) return -1;
        return right - left;
      })
      .slice(0, 10);
  }, [filtered, returnPeriod]);

  const volumeLeaders = filtered?.volumeLeaders ?? active?.volumeLeaders ?? [];
  const topTicker = volumeLeaders[0];

  return (
    <div className="app note-app">
      <header className="topbar compact-top">
        <div className="brand-row">
          <div className="brand">
            <div className="mark" aria-hidden="true">
              노
            </div>
            <div>
              <h1>오늘의 머니노트</h1>
              <p>
                {formatKstDateLabel()} · {view === "scanner" ? "장 마감 셋업" : market === "kr" ? "국장" : market === "us" ? "미장" : "코인"}
              </p>
            </div>
          </div>
          <button className="icon-btn" type="button" onClick={onTheme} aria-label="테마 전환">
            {theme === "dark" ? "☀" : "☾"}
          </button>
        </div>

        <div className="pill-nav" role="tablist" aria-label="보기 선택">
          {MARKETS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={view === "briefing" && market === item.id ? "on" : ""}
              onClick={() => {
                setView("briefing");
                onMarket(item.id);
              }}
            >
              {item.label}
            </button>
          ))}
          <button
            type="button"
            className={view === "scanner" ? "on" : ""}
            onClick={() => setView("scanner")}
          >
            셋업 스캐너
          </button>
        </div>
      </header>

      {view === "scanner" ? <SetupScanner /> : null}

      {view === "briefing" ? (
        <>
          <button
            type="button"
            className="ticker-strip"
            onClick={() => setLeadersOpen((open) => !open)}
            aria-expanded={leadersOpen}
          >
            <span className="ticker-kicker">거래대금</span>
            {topTicker ? (
              <span className="ticker-main">
                <b>1</b> {topTicker.name} {topTicker.volumeLabel ?? ""}{" "}
                <em className={toneClass(topTicker.changePct)}>{formatPct(topTicker.changePct)}</em>
              </span>
            ) : (
              <span className="ticker-main">거래대금 상위 불러오는 중</span>
            )}
            <span className="ticker-more">{leadersOpen ? "접기" : "TOP 10"}</span>
          </button>
          {leadersOpen ? (
            <ol className="ticker-list">
              {volumeLeaders.slice(0, 10).map((quote, index) => (
                <li key={quote.id}>
                  <span className="num">{index + 1}</span>
                  <strong>{quote.name}</strong>
                  <span className="num">{quote.volumeLabel ?? "—"}</span>
                  <span className={`num ${toneClass(quote.changePct)}`}>{formatPct(quote.changePct)}</span>
                </li>
              ))}
            </ol>
          ) : (
            <div className="ticker-scroll">
              {volumeLeaders.slice(0, 10).map((quote, index) => (
                <span className="ticker-chip" key={quote.id}>
                  <b>{index + 1}</b> {quote.name} {quote.volumeLabel ?? ""}{" "}
                  <em className={toneClass(quote.changePct)}>{formatPct(quote.changePct)}</em>
                </span>
              ))}
            </div>
          )}

          <div className="meta-row tight">
            <div className="session">{sessionFor(market)}</div>
            <button className="refresh" type="button" disabled={loading} onClick={() => void load(market, true)}>
              {loading ? "갱신 중" : `${active?.updatedAtKst ?? "--:--"} KST`}
            </button>
          </div>

          <input
            className="search compact-search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="종목·코인·업종·테마 검색"
            aria-label="검색"
          />

          {!ready || !filtered ? (
            <div className="layout">
              <div className="skeleton" />
              <div className="skeleton" />
            </div>
          ) : null}
          {error ? <p className="error">{error}</p> : null}
          {active?.stale ? <p className="note">저장된 시세를 보여주고 있습니다.</p> : null}

          {filtered ? (
            <>
              <div className="news-theme-bar">
                {(filtered.news.length ? filtered.news : active?.news ?? []).slice(0, 6).map((item) => (
                  <a key={item.id} href={item.href} target="_blank" rel="noreferrer" className="news-chip">
                    <span>{newsTheme(item.title)}</span>
                    {item.title}
                  </a>
                ))}
              </div>

              <div className="metric-bar">
                {(active?.summary ?? []).map((quote) => (
                  <div className="metric-chip" key={quote.id}>
                    <span>{quote.name}</span>
                    <strong className="num">
                      {quote.id === "fng"
                        ? quote.price == null
                          ? "—"
                          : Math.round(quote.price)
                        : quote.id === "kimchi"
                          ? formatPct(quote.price)
                          : formatPrice(quote.price, quote.currency)}
                    </strong>
                    <em className={`num ${toneClass(quote.changePct ?? quote.change)}`}>
                      {quote.id === "fng" || quote.id === "kimchi" ? quote.hint || "—" : signedPct(quote.changePct)}
                    </em>
                  </div>
                ))}
              </div>

              {active?.flow ? (
                <section className="flow-grid">
                  {[active.flow.filter, active.flow.volume, active.flow.direction, active.flow.sentiment].map((box) => (
                    <article className="flow-box" key={box.label}>
                      <span>{box.label}</span>
                      <strong>{box.value}</strong>
                      <em>{box.detail}</em>
                    </article>
                  ))}
                </section>
              ) : null}

              <section className="lead-wrap">
                <div className="lead-title-row">
                  <h2>주도섹터 · 대장주 1·2·3 한눈에 보기</h2>
                  <button
                    type="button"
                    className={`reset-pill ${sectorFilter ? "" : "active"}`}
                    onClick={() => setSectorFilter(null)}
                  >
                    전체
                  </button>
                </div>
                <div className="lead-grid">
                  {filtered.leadingSectors.map((sector) => (
                    <LeadingSectorCard
                      key={sector.id}
                      sector={sector}
                      selected={sectorFilter === sector.id}
                      onSelect={(id) => setSectorFilter((current) => (current === id ? null : id))}
                    />
                  ))}
                </div>
              </section>

              <section className="note-block">
                <div className="lead-title-row">
                  <h2>1초 종목압축 · 특징주</h2>
                  <div className="period-toggle" role="tablist" aria-label="등락 기간">
                    {([1, 5, 20] as ReturnPeriod[]).map((period) => (
                      <button
                        key={period}
                        type="button"
                        className={returnPeriod === period ? "on" : ""}
                        onClick={() => setReturnPeriod(period)}
                      >
                        {period}일
                      </button>
                    ))}
                  </div>
                </div>
                <p className="note">
                  {returnPeriod === 1 ? "1일(전일 대비)" : returnPeriod === 5 ? "5일(약 1주)" : "20일(약 1개월)"} · 선택한 기간 수익률 순
                </p>
                <FeatureTable rows={featureRows} empty="표시할 특징주가 없습니다." period={returnPeriod} />
              </section>

              <section className="note-block">
                <div className="lead-title-row">
                  <h2>{selectedSector ? selectedSector.name : "업종 · 테마 종목"}</h2>
                </div>
                {filtered.sectors.slice(0, 6).map((sector) => (
                  <div className="sector-block" key={sector.id}>
                    <div className="sector-head">
                      <strong>{sector.name}</strong>
                      <span className={`num ${toneClass(sector.changePct)}`}>
                        {sector.changePct == null ? "" : formatPct(sector.changePct)}
                      </span>
                    </div>
                    <FeatureTable rows={sector.stocks.slice(0, 6)} empty="표시할 종목이 없습니다." />
                  </div>
                ))}
              </section>

              <div className="layout compact-bottom">
                <section className="note-block">
                  <h2>{market === "kr" ? "증시 주요 일정" : market === "us" ? "미장 주요 일정" : "코인 매크로 일정"}</h2>
                  {(active?.calendar ?? []).slice(0, 6).map((event) => (
                    <div className="mini-row" key={event.id}>
                      <b>{event.dday}</b>
                      <span>{event.title}</span>
                    </div>
                  ))}
                </section>
                <section className="note-block">
                  <h2>{market === "kr" ? "당일 뉴스" : market === "us" ? "미장 뉴스" : "코인 속보"}</h2>
                  {filtered.news.slice(0, 6).map((item) => (
                    <a className="mini-row" key={item.id} href={item.href} target="_blank" rel="noreferrer">
                      <b>{newsTheme(item.title)}</b>
                      <span>{item.title}</span>
                    </a>
                  ))}
                </section>
              </div>

              <footer className="footer">
                <div>투자 권유가 아니며 공개 시세·뉴스를 요약 제공합니다.</div>
                <div>출처: {(active?.sources ?? []).join(" · ")}</div>
              </footer>
            </>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
