"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { formatChange, formatPct, formatPrice, toneClass } from "@/lib/format";
import {
  PREF_KEY,
  PREF_TTL_MS,
  cryptoSessionLabel,
  defaultMarketByKst,
  defaultThemeByKst,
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

function TagPills({ quote }: { quote: Quote }) {
  if (!quote.industry && !quote.theme) return null;
  return (
    <div className="tag-row">
      {quote.industry ? <span className="tag">{quote.industry}</span> : null}
      {quote.theme ? <span className="tag theme">{quote.theme}</span> : null}
    </div>
  );
}

function QuoteChip({ quote }: { quote: Quote }) {
  const tone = toneClass(quote.changePct ?? quote.change);
  const price =
    quote.id === "fng"
      ? quote.price == null
        ? "—"
        : String(Math.round(quote.price))
      : quote.id === "kimchi"
        ? formatPct(quote.price)
        : formatPrice(quote.price, quote.currency);
  const delta =
    quote.id === "fng" || quote.id === "kimchi"
      ? quote.hint || "—"
      : quote.changePct != null
        ? formatPct(quote.changePct)
        : formatChange(quote.change, quote.currency);
  const body = (
    <>
      <div className="label">{quote.name}</div>
      <div className={`price num ${quote.id === "kimchi" || quote.currency === "PCT" ? tone : ""}`}>{price}</div>
      <div className={`delta num ${quote.id === "fng" || quote.id === "kimchi" ? "flat" : tone}`}>{delta}</div>
      {quote.industry || quote.theme ? <TagPills quote={quote} /> : null}
    </>
  );
  if (quote.href) {
    return (
      <a className="quote-chip" href={quote.href} target="_blank" rel="noreferrer">
        {body}
      </a>
    );
  }
  return <div className="quote-chip">{body}</div>;
}

function QuoteRow({ quote }: { quote: Quote }) {
  const tone = toneClass(quote.changePct);
  const content = (
    <>
      <div>
        <div className="name">{quote.name}</div>
        <div className="sym num">
          {quote.symbol}
          {quote.volumeLabel ? ` · ${quote.volumeLabel}` : ""}
        </div>
        <TagPills quote={quote} />
      </div>
      <div className="right">
        <div className="num">{formatPrice(quote.price, quote.currency)}</div>
        <div className={`num ${tone}`}>{formatPct(quote.changePct)}</div>
      </div>
    </>
  );
  if (quote.href) {
    return (
      <a className="row" href={quote.href} target="_blank" rel="noreferrer">
        {content}
      </a>
    );
  }
  return <div className="row">{content}</div>;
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
        {sector.stocks.slice(0, 3).map((stock) => (
          <div className="lead-stock" key={`${sector.id}-${stock.id}`}>
            <span>{stock.name}</span>
            <span className={`num ${toneClass(stock.changePct)}`}>{formatPct(stock.changePct)}</span>
          </div>
        ))}
      </div>
    </button>
  );
}

export default function MoneyNoteApp({
  initialMarket,
  initialBriefing,
}: {
  initialMarket: MarketId;
  initialBriefing: Briefing | null;
}) {
  const [market, setMarket] = useState<MarketId>(initialMarket);
  const [theme, setTheme] = useState<ThemeId>(defaultThemeByKst());
  const [briefing, setBriefing] = useState<Briefing | null>(initialBriefing);
  const [query, setQuery] = useState("");
  const [sectorFilter, setSectorFilter] = useState<string | null>(null);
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
    const nextTheme = pref?.theme ?? defaultThemeByKst();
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

  const onSelectSector = (id: string) => {
    setSectorFilter((current) => (current === id ? null : id));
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
      summary: active.summary.filter((item) => !q || quoteMatchesQuery(item, q) || item.id === "kimchi" || item.id === "fng"),
      leadingSectors: (active.leadingSectors ?? []).filter(
        (item) => !q || matchesQuery(q, item.name) || item.stocks.some((stock) => quoteMatchesQuery(stock, q)),
      ),
      sectors: [
        ...(sector
          ? [
              {
                ...sector,
                stocks: sector.stocks.filter((stock) => keepQuote(stock, sector.name)),
              },
            ]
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
      news: active.news.filter((item) => matchesQuery(q, item.title, item.source)),
      calendar: active.calendar.filter((item) => matchesQuery(q, item.title)),
    };
  }, [active, query, selectedSector]);

  const sectorTitle =
    market === "kr" ? "업종 · 대표 종목" : market === "us" ? "섹터별 핵심 종목" : "내러티브 · 거래대금";
  const moverTitle =
    market === "kr" ? "상승 주목 종목" : market === "us" ? "핵심 종목 등락" : "바이낸스 거래대금 상위";
  const newsTitle =
    market === "kr" ? "당일 뉴스 · 주요 공시" : market === "us" ? "미장 핵심 뉴스" : "코인 당일 속보";
  const calTitle =
    market === "kr" ? "증시 주요 일정" : market === "us" ? "미장 주요 일정" : "코인 매크로 일정";

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand-row">
          <div className="brand">
            <div className="mark" aria-hidden="true">
              <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
                <rect x="3" y="2.5" width="14" height="15" rx="2.2" stroke="currentColor" strokeWidth="1.6" />
                <path d="M6 7.2h8M6 10h5.2" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                <path d="M7.2 14.2 9.4 12l1.7 1.6 2.7-3.2" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </div>
            <div>
              <h1>오늘의 머니노트</h1>
              <p>
                {formatKstDateLabel()} · {market === "kr" ? "국장" : market === "us" ? "미장" : "코인"}
              </p>
            </div>
          </div>
          <div className="toolbar">
            <button className="icon-btn" type="button" onClick={onTheme} aria-label="테마 전환">
              {theme === "dark" ? "☀" : "☾"}
            </button>
          </div>
        </div>

        <div className="switcher" role="tablist" aria-label="시장 선택">
          {MARKETS.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={market === item.id}
              onClick={() => onMarket(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="meta-row">
          <div className="session">{sessionFor(market)}</div>
          <button
            className="refresh"
            type="button"
            disabled={loading}
            onClick={() => void load(market, true)}
          >
            {loading ? "갱신 중" : `마지막 갱신: ${active?.updatedAtKst ?? "--:--"} KST`}
          </button>
        </div>

        <input
          className="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="종목·코인·업종·테마 검색"
          aria-label="검색"
        />
      </header>

      {!ready || !filtered ? (
        <div className="layout">
          <div className="skeleton" />
          <div className="skeleton" />
        </div>
      ) : null}

      {error ? <p className="error">{error}</p> : null}
      {active?.stale ? <p className="note">저장된 시세를 보여주고 있습니다. 잠시 후 다시 갱신해 주세요.</p> : null}

      {filtered ? (
        <>
          <div className="strip">
            {filtered.summary.map((quote) => (
              <QuoteChip key={quote.id} quote={quote} />
            ))}
          </div>

          <section className="lead-wrap">
            <div className="lead-title-row">
              <h2>주도섹터 한눈에 보기</h2>
              <button
                type="button"
                className={`reset-pill ${sectorFilter ? "" : "active"}`}
                onClick={() => setSectorFilter(null)}
              >
                전체
              </button>
            </div>
            {selectedSector ? (
              <p className="note">지금 {selectedSector.name} 관련 종목만 보고 있습니다. 카드를 다시 누르거나 전체를 누르면 해제됩니다.</p>
            ) : (
              <p className="note">섹터 카드를 누르면 아래 목록이 해당 업종·테마로 좁혀집니다.</p>
            )}
            {filtered.leadingSectors.length === 0 ? <p className="empty">표시할 주도섹터가 없습니다.</p> : null}
            <div className="lead-grid">
              {filtered.leadingSectors.map((sector) => (
                <LeadingSectorCard
                  key={sector.id}
                  sector={sector}
                  selected={sectorFilter === sector.id}
                  onSelect={onSelectSector}
                />
              ))}
            </div>
          </section>

          <div className="layout">
            <div>
              <section className="card">
                <h2>{sectorTitle}</h2>
                {filtered.sectors.length === 0 ? <p className="empty">표시할 종목이 없습니다.</p> : null}
                {filtered.sectors.map((sector) => (
                  <div className="sector" key={sector.id}>
                    <div className="sector-head">
                      <strong>{sector.name}</strong>
                      <span className={`num ${toneClass(sector.changePct)}`}>
                        {sector.changePct == null ? "" : formatPct(sector.changePct)}
                      </span>
                    </div>
                    {sector.note ? <p className="sub">{sector.note}</p> : null}
                    {sector.stocks.map((stock) => (
                      <QuoteRow key={`${sector.id}-${stock.id}`} quote={stock} />
                    ))}
                  </div>
                ))}
              </section>

              <section className="card" style={{ marginTop: 12 }}>
                <h2>{moverTitle}</h2>
                {filtered.movers.length === 0 ? <p className="empty">표시할 종목이 없습니다.</p> : null}
                {filtered.movers.map((item) => (
                  <QuoteRow key={item.id} quote={item} />
                ))}
              </section>

              {market === "crypto" ? (
                <section className="card" style={{ marginTop: 12 }}>
                  <h2>바이낸스 급등 코인</h2>
                  {(filtered.secondaryMovers ?? []).map((item) => (
                    <QuoteRow key={item.id} quote={item} />
                  ))}
                </section>
              ) : null}
            </div>

            <div>
              <section className="card">
                <h2>{calTitle}</h2>
                {filtered.calendar.length === 0 ? <p className="empty">표시할 일정이 없습니다.</p> : null}
                {filtered.calendar.map((event) => (
                  <div className="cal-item" key={event.id}>
                    <div className={`badge ${event.dday === "D-DAY" ? "today" : ""}`}>{event.dday}</div>
                    <div>
                      <div className="title">{event.title}</div>
                      <div className="meta num">
                        {event.date.slice(5).replace("-", ".")}
                        {event.timeKst ? ` ${event.timeKst} KST` : ""}
                        {event.estimated ? " · 예상" : ""}
                      </div>
                    </div>
                  </div>
                ))}
              </section>

              <section className="card" style={{ marginTop: 12 }}>
                <h2>{newsTitle}</h2>
                {filtered.news.length === 0 ? <p className="empty">표시할 뉴스가 없습니다.</p> : null}
                {filtered.news.map((item) => (
                  <a className="news-item" key={item.id} href={item.href} target="_blank" rel="noreferrer">
                    <div className="badge">{item.publishedLabel || "뉴스"}</div>
                    <div>
                      <div className="title">{item.title}</div>
                      <div className="meta">{item.source}</div>
                    </div>
                  </a>
                ))}
                {active?.links?.length ? (
                  <div className="links">
                    {active.links.map((link) => (
                      <a key={link.href} href={link.href} target="_blank" rel="noreferrer">
                        {link.label}
                      </a>
                    ))}
                  </div>
                ) : null}
              </section>
            </div>
          </div>

          <footer className="footer">
            <div>투자 권유가 아니며 공개 시세·뉴스를 요약 제공합니다.</div>
            <div>출처: {(active?.sources ?? []).join(" · ")}</div>
            {(active?.notes ?? []).map((note) => (
              <div key={note}>{note}</div>
            ))}
          </footer>
        </>
      ) : null}
    </div>
  );
}
