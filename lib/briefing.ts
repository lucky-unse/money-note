import { cached } from "./cache";
import { upcomingEvents } from "./calendar";
import {
  fetchBinanceBtc,
  fetchBinanceMovers,
  fetchFearGreed,
  fetchUpbitMarkets,
  fetchUpbitTickers,
  upbitQuote,
} from "./crypto-sources";
import { formatEokFromKrw, formatUsdVolume } from "./format";
import {
  cryptoSessionLabel,
  formatKstHm,
  formatNewsTime,
  krSessionLabel,
  usSessionLabel,
} from "./kst";
import {
  fetchNaverIndex,
  fetchNaverMainNews,
  fetchNaverMovers,
  fetchNaverThemes,
  fetchNaverWatchQuotes,
} from "./naver";
import { fetchGoogleNews } from "./rss";
import type { Briefing, MarketId, NewsItem, Quote, SectorGroup } from "./types";
import { fetchUsdKrw, fetchYahooQuotes } from "./yahoo";
import { settled } from "./http";

const BRIEFING_TTL_MS = 6 * 60 * 1000;

const KR_WATCH = [
  { code: "005930", name: "삼성전자", theme: "반도체" },
  { code: "000660", name: "SK하이닉스", theme: "반도체" },
  { code: "005380", name: "현대차", theme: "자동차" },
  { code: "012450", name: "한화에어로스페이스", theme: "방산" },
  { code: "196170", name: "알테오젠", theme: "바이오" },
  { code: "086520", name: "에코프로", theme: "2차전지" },
];

const US_NAMES: Record<string, string> = {
  "^GSPC": "S&P 500",
  "^IXIC": "나스닥",
  "^DJI": "다우",
  "^VIX": "VIX",
  "^TNX": "미 10년물",
  NVDA: "엔비디아",
  AMD: "AMD",
  AVGO: "브로드컴",
  SOXL: "SOXL",
  SOXX: "SOXX",
  AAPL: "애플",
  MSFT: "마이크로소프트",
  META: "메타",
  GOOGL: "알파벳",
  AMZN: "아마존",
  TSLA: "테슬라",
  PLTR: "팔란티어",
  COIN: "코인베이스",
  MSTR: "스트래티지",
};

function stamp(storedAt: number) {
  return {
    updatedAt: new Date(storedAt).toISOString(),
    updatedAtKst: formatKstHm(storedAt),
  };
}

function newsFromGoogle(items: NewsItem[]): NewsItem[] {
  const cutoff = Date.now() - 48 * 60 * 60 * 1000;
  const valid = items.filter((item) => item.title && item.href && Number.isFinite(Date.parse(item.publishedAt)));
  const recent = valid.filter((item) => Date.parse(item.publishedAt) >= cutoff);
  const chosen = recent.length >= 5 ? recent : valid;
  const seen = new Set<string>();
  return chosen
    .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt))
    .filter((item) => {
      const key = item.title.replace(/\s+/g, "").slice(0, 28);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, 10);
}

async function krNews(): Promise<NewsItem[]> {
  const google = await settled(
    fetchGoogleNews("코스피 OR 주도주 OR 특징주", 14),
  );
  if (google && google.length) return newsFromGoogle(google);
  const naver = await settled(fetchNaverMainNews(10));
  const now = Date.now();
  return (naver ?? []).map((item, index) => ({
    id: `naver-${index}`,
    title: item.title,
    source: item.source,
    publishedAt: item.publishedAt,
    publishedLabel: formatNewsTime(item.publishedAt, now),
    href: item.href,
  }));
}

async function buildKr(): Promise<Briefing> {
  const [kospiNaver, kosdaqNaver, yahoo, themes, movers, watch, news] = await Promise.all([
    fetchNaverIndex("KOSPI"),
    fetchNaverIndex("KOSDAQ"),
    fetchYahooQuotes(["^KS11", "^KQ11", "KRW=X"], {
      "^KS11": "코스피",
      "^KQ11": "코스닥",
      "KRW=X": "원/달러",
    }),
    settled(fetchNaverThemes(5)),
    settled(fetchNaverMovers()),
    settled(fetchNaverWatchQuotes(KR_WATCH)),
    krNews(),
  ]);

  const yahooMap = new Map(yahoo.map((q) => [q.symbol, q]));
  const summary: Quote[] = [
    kospiNaver ?? yahooMap.get("^KS11") ?? emptyQuote("^KS11", "코스피"),
    kosdaqNaver ?? yahooMap.get("^KQ11") ?? emptyQuote("^KQ11", "코스닥"),
    {
      ...(yahooMap.get("KRW=X") ?? emptyQuote("KRW=X", "원/달러")),
      name: "원/달러",
      currency: "KRW",
      href: "https://finance.yahoo.com/quote/KRW=X",
    },
  ];

  const watchQuotes = (watch ?? []).map((quote) => {
    const meta = KR_WATCH.find((item) => item.code === quote.symbol);
    return meta ? { ...quote, name: meta.name, hint: meta.theme } : quote;
  });
  const watchAvg =
    watchQuotes.length > 0
      ? watchQuotes.reduce((sum, s) => sum + (s.changePct ?? 0), 0) / watchQuotes.length
      : null;

  const liveThemes = themes ?? [];
  const sectors: SectorGroup[] = [
    ...liveThemes,
    {
      id: "core-watch",
      name: "대표 종목",
      changePct: watchAvg,
      note: "삼성전자 · SK하이닉스 · 현대차 · 한화에어로 · 알테오젠 · 에코프로",
      stocks: watchQuotes,
    },
  ];

  const storedAt = Date.now();
  return {
    market: "kr",
    ...stamp(storedAt),
    stale: false,
    sessionLabel: krSessionLabel(storedAt),
    summary,
    sectors,
    movers: movers ?? [],
    calendar: upcomingEvents("kr", storedAt),
    news,
    links: [
      { label: "DART 공시 검색", href: "https://dart.fss.or.kr/dsab007/main.do" },
      { label: "네이버 공시", href: "https://finance.naver.com/news/news_list.naver?mode=LSS2D&section_id=101&section_id2=258" },
      { label: "네이버 특징주", href: "https://finance.naver.com/sise/sise_upper.naver" },
    ],
    notes: [
      "국장 시세는 네이버 금융·Yahoo Finance 공개 시세를 사용하며 지연될 수 있습니다.",
      "주도 테마는 네이버 테마 등락률 기준입니다.",
    ],
    sources: ["네이버 금융", "Yahoo Finance", "Google 뉴스", "DART"],
  };
}

async function buildUs(): Promise<Briefing> {
  const symbols = [
    "^GSPC",
    "^IXIC",
    "^DJI",
    "^VIX",
    "^TNX",
    "NVDA",
    "AMD",
    "AVGO",
    "SOXL",
    "SOXX",
    "AAPL",
    "MSFT",
    "META",
    "GOOGL",
    "AMZN",
    "TSLA",
    "PLTR",
    "COIN",
    "MSTR",
  ];
  const [quotes, news] = await Promise.all([
    fetchYahooQuotes(symbols, US_NAMES),
    settled(fetchGoogleNews("미국증시 OR 나스닥 OR 엔비디아", 14)),
  ]);
  const map = new Map(quotes.map((q) => [q.symbol, withUsHref(q)]));
  const pick = (symbol: string) => map.get(symbol) ?? emptyQuote(symbol, US_NAMES[symbol] ?? symbol);

  const sectors: SectorGroup[] = [
    {
      id: "semi",
      name: "반도체 · AI",
      changePct: avgPct(["NVDA", "AMD", "AVGO", "SOXL", "SOXX"].map(pick)),
      stocks: ["NVDA", "AMD", "AVGO", "SOXL", "SOXX"].map(pick),
    },
    {
      id: "bigtech",
      name: "빅테크",
      changePct: avgPct(["AAPL", "MSFT", "META", "GOOGL", "AMZN"].map(pick)),
      stocks: ["AAPL", "MSFT", "META", "GOOGL", "AMZN"].map(pick),
    },
    {
      id: "proxy",
      name: "EV · 우주 · 크립토 프록시",
      changePct: avgPct(["TSLA", "PLTR", "COIN", "MSTR"].map(pick)),
      stocks: ["TSLA", "PLTR", "COIN", "MSTR"].map(pick),
    },
  ];

  const movers = ["NVDA", "AMD", "AVGO", "AAPL", "MSFT", "META", "TSLA", "PLTR", "COIN", "MSTR"]
    .map(pick)
    .sort((a, b) => Math.abs(b.changePct ?? 0) - Math.abs(a.changePct ?? 0))
    .slice(0, 6);

  const storedAt = Date.now();
  return {
    market: "us",
    ...stamp(storedAt),
    stale: false,
    sessionLabel: usSessionLabel(storedAt),
    summary: ["^GSPC", "^IXIC", "^DJI", "^VIX", "^TNX"].map((symbol) => {
      const q = pick(symbol);
      return {
        ...q,
        currency: symbol === "^TNX" ? "PCT" : symbol === "^VIX" ? "POINT" : "INDEX",
      };
    }),
    sectors,
    movers,
    calendar: upcomingEvents("us", storedAt),
    news: newsFromGoogle(news ?? []),
    links: [
      { label: "Yahoo Finance", href: "https://finance.yahoo.com/" },
      { label: "나스닥", href: "https://www.nasdaq.com/" },
    ],
    notes: ["미장 시세는 Yahoo Finance 공개 차트 API 기준이며 지연될 수 있습니다."],
    sources: ["Yahoo Finance", "Google 뉴스"],
  };
}

async function buildCrypto(): Promise<Briefing> {
  const [markets, usdKrw, binanceBtc, fearGreed, binanceMovers, news] = await Promise.all([
    fetchUpbitMarkets(),
    fetchUsdKrw(),
    fetchBinanceBtc(),
    fetchFearGreed(),
    fetchBinanceMovers(),
    settled(fetchGoogleNews("비트코인 OR 업비트 OR 암호화폐", 14)),
  ]);

  const krwMarkets = markets.filter((m) => m.market.startsWith("KRW-"));
  const nameMap = new Map(krwMarkets.map((m) => [m.market, m.korean_name]));
  const tickers = await fetchUpbitTickers(krwMarkets.map((m) => m.market));
  const tickerMap = new Map(tickers.map((t) => [t.market, t]));

  const btc = tickerMap.get("KRW-BTC");
  const eth = tickerMap.get("KRW-ETH");
  const btcQuote = btc ? upbitQuote(btc, "비트코인") : emptyQuote("KRW-BTC", "비트코인");
  const ethQuote = eth ? upbitQuote(eth, "이더리움") : emptyQuote("KRW-ETH", "이더리움");

  const binanceQuote: Quote = {
    id: "BTCUSDT",
    name: "BTC/USDT",
    symbol: "BTCUSDT",
    price: binanceBtc?.price ?? null,
    change: binanceBtc?.change ?? null,
    changePct: binanceBtc?.changePct ?? null,
    currency: "USDT",
    href: "https://www.binance.com/en/trade/BTC_USDT",
  };

  let kimchi = null;
  if (btc && binanceBtc?.price && usdKrw) {
    const fairKrw = binanceBtc.price * usdKrw;
    kimchi = {
      pct: (btc.trade_price / fairKrw - 1) * 100,
      upbitKrw: btc.trade_price,
      binanceUsdt: binanceBtc.price,
      usdKrw,
      fairKrw,
    };
  }

  const ranked = tickers
    .map((ticker) => {
      const quote = upbitQuote(ticker, nameMap.get(ticker.market) ?? ticker.market);
      return {
        ...quote,
        volumeLabel: formatEokFromKrw(ticker.acc_trade_price_24h),
        hint: String(ticker.acc_trade_price_24h),
      };
    })
    .filter((q) => q.price != null);

  const topVolume = [...ranked]
    .sort((a, b) => Number(b.hint ?? 0) - Number(a.hint ?? 0))
    .slice(0, 8);
  const topGainers = [...ranked]
    .filter((q) => Number(q.hint ?? 0) >= 1_000_000_000)
    .sort((a, b) => (b.changePct ?? -999) - (a.changePct ?? -999))
    .slice(0, 8);

  const binanceVolume = binanceMovers.volume.map((q) => ({
    ...q,
    volumeLabel: formatUsdVolume(Number(q.hint ?? 0) || null),
  }));

  const summary: Quote[] = [
    { ...btcQuote, name: "BTC/KRW" },
    { ...ethQuote, name: "ETH/KRW" },
    binanceQuote,
    {
      id: "kimchi",
      name: "김치프리미엄",
      symbol: "KIMCHI",
      price: kimchi?.pct ?? null,
      change: null,
      changePct: kimchi?.pct ?? null,
      currency: "PCT",
      hint: kimchi ? `공정가 ${Math.round(kimchi.fairKrw).toLocaleString("ko-KR")}원` : "계산 불가",
    },
    {
      id: "fng",
      name: "공포탐욕",
      symbol: "FNG",
      price: fearGreed?.value ?? null,
      change: fearGreed && fearGreed.previous != null ? fearGreed.value - fearGreed.previous : null,
      changePct: null,
      currency: "POINT",
      hint: fearGreed?.label,
    },
  ];

  const storedAt = Date.now();
  return {
    market: "crypto",
    ...stamp(storedAt),
    stale: false,
    sessionLabel: cryptoSessionLabel(),
    summary,
    sectors: [
      {
        id: "upbit-volume",
        name: "업비트 거래대금 상위",
        changePct: null,
        stocks: topVolume,
      },
      {
        id: "upbit-gainers",
        name: "업비트 급등 코인",
        changePct: null,
        note: "24시간 거래대금 10억 원 이상",
        stocks: topGainers,
      },
    ],
    movers: binanceVolume,
    secondaryMovers: binanceMovers.gainers,
    calendar: upcomingEvents("crypto", storedAt),
    news: newsFromGoogle(news ?? []),
    links: [
      { label: "업비트", href: "https://upbit.com/" },
      { label: "공포탐욕지수", href: "https://alternative.me/crypto/fear-and-greed-index/" },
    ],
    notes: [
      "김치프리미엄 = 업비트 BTC/KRW ÷ (바이낸스 BTC/USDT × 원/달러) − 1.",
      `바이낸스 주목 코인 출처: ${binanceMovers.source}.`,
    ],
    sources: ["업비트", binanceMovers.source, "Yahoo Finance", "Alternative.me", "Google 뉴스"],
    fearGreed: fearGreed ?? undefined,
    kimchi,
  };
}

function emptyQuote(symbol: string, name: string): Quote {
  return { id: symbol, name, symbol, price: null, change: null, changePct: null };
}

function withUsHref(quote: Quote): Quote {
  return {
    ...quote,
    href: quote.symbol.startsWith("^")
      ? `https://finance.yahoo.com/quote/${encodeURIComponent(quote.symbol)}`
      : `https://finance.yahoo.com/quote/${quote.symbol}`,
  };
}

function avgPct(quotes: Quote[]): number | null {
  const vals = quotes.map((q) => q.changePct).filter((v): v is number => v != null);
  if (!vals.length) return null;
  return vals.reduce((a, b) => a + b, 0) / vals.length;
}

export async function getBriefing(market: MarketId, fresh = false): Promise<Briefing> {
  const result = await cached(
    `briefing:${market}`,
    BRIEFING_TTL_MS,
    async () => {
      if (market === "kr") return buildKr();
      if (market === "us") return buildUs();
      return buildCrypto();
    },
    { fresh, minFreshMs: 20_000 },
  );

  return {
    ...result.data,
    stale: result.stale,
    ...stamp(result.storedAt),
    calendar: upcomingEvents(market, Date.now()),
  };
}
