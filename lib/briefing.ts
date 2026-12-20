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
  fetchNaverIndustries,
  fetchNaverIndustryMap,
  fetchNaverMainNews,
  fetchNaverMovers,
  fetchNaverStockIndustryCodes,
  fetchNaverThemes,
  fetchNaverValueLeaders,
  fetchNaverWatchQuotes,
} from "./naver";
import { enrichPeriodReturns } from "./returns";
import { fetchGoogleNews } from "./rss";
import {
  CRYPTO_SECTORS,
  US_NAMES,
  US_SECTORS,
  applyTags,
  cryptoSymbol,
  cryptoTagsFor,
  krTagsFor,
  usTagsFor,
} from "./tags";
import type { Briefing, MarketFlow, MarketId, NewsItem, Quote, SectorGroup } from "./types";
import { fetchUsdKrw, fetchYahooQuotes, fetchYahooSmaGap } from "./yahoo";
import { settled } from "./http";

const BRIEFING_TTL_MS = 6 * 60 * 1000;

const KR_WATCH = [
  { code: "005930", name: "삼성전자" },
  { code: "000660", name: "SK하이닉스" },
  { code: "005380", name: "현대차" },
  { code: "012450", name: "한화에어로스페이스" },
  { code: "196170", name: "알테오젠" },
  { code: "086520", name: "에코프로" },
];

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
  const google = await settled(fetchGoogleNews("코스피 OR 주도주 OR 특징주", 14));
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

function topMovers(stocks: Quote[], limit = 3): Quote[] {
  return [...stocks]
    .sort((a, b) => (b.changePct ?? -999) - (a.changePct ?? -999))
    .slice(0, limit);
}

function rankLeaders(sector: SectorGroup): SectorGroup {
  return { ...sector, stocks: topMovers(sector.stocks, 3) };
}

function gapLabel(gapPct: number | null | undefined): string {
  if (gapPct == null || !Number.isFinite(gapPct)) return "20일선 대비 확인 중";
  const sign = gapPct > 0 ? "+" : "";
  return `20일선 대비 ${sign}${gapPct.toFixed(1)}%`;
}

function buildFlow(opts: {
  gapPct: number | null;
  volumeValue: string;
  volumeDetail: string;
  leader?: SectorGroup;
  sentimentValue: string;
  sentimentDetail: string;
}): MarketFlow {
  return {
    filter: {
      label: "시장 필터",
      value: gapLabel(opts.gapPct),
      detail: opts.gapPct == null ? "지수 일봉 기준" : opts.gapPct >= 0 ? "20일선 위" : "20일선 아래",
    },
    volume: {
      label: "돈의 양",
      value: opts.volumeValue,
      detail: opts.volumeDetail,
    },
    direction: {
      label: "돈의 방향",
      value: opts.leader ? `${opts.leader.name} ${opts.leader.changePct == null ? "" : `${opts.leader.changePct > 0 ? "+" : ""}${opts.leader.changePct.toFixed(2)}%`}` : "주도섹터 확인 중",
      detail: opts.leader?.stocks[0] ? `1등 ${opts.leader.stocks[0].name}` : "구성 종목 기준",
    },
    sentiment: {
      label: "돈의 심리",
      value: opts.sentimentValue,
      detail: opts.sentimentDetail,
    },
  };
}

function tagKrQuote(
  quote: Quote,
  industryMap: Map<string, { name: string; changePct: number | null }>,
  industryCodes: Map<string, string>,
  themeByCode: Map<string, string>,
): Quote {
  const industryName = industryMap.get(industryCodes.get(quote.symbol) ?? "")?.name;
  const themeName = quote.theme || themeByCode.get(quote.symbol);
  return applyTags(quote, krTagsFor(quote.symbol, industryName, themeName), quote.sectorIds);
}

async function buildKr(): Promise<Briefing> {
  const [kospiNaver, kosdaqNaver, yahoo, themes, industries, industryMap, movers, watch, news, valueLeaders, smaGap, fearGreed] = await Promise.all([
    fetchNaverIndex("KOSPI"),
    fetchNaverIndex("KOSDAQ"),
    fetchYahooQuotes(["^KS11", "^KQ11", "KRW=X"], {
      "^KS11": "코스피",
      "^KQ11": "코스닥",
      "KRW=X": "원/달러",
    }),
    settled(fetchNaverThemes(8)),
    settled(fetchNaverIndustries(6)),
    settled(fetchNaverIndustryMap()),
    settled(fetchNaverMovers()),
    settled(fetchNaverWatchQuotes(KR_WATCH)),
    krNews(),
    settled(fetchNaverValueLeaders(10)),
    settled(fetchYahooSmaGap("^KS11")),
    settled(fetchFearGreed()),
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

  const liveThemes = themes ?? [];
  const liveIndustries = industries ?? [];
  const leadingSectors = (liveThemes.length ? liveThemes : liveIndustries).map((sector) =>
    rankLeaders({
      ...sector,
      stocks: sector.stocks,
    }),
  );

  const themeByCode = new Map<string, string>();
  for (const sector of liveThemes) {
    for (const stock of sector.stocks) {
      if (!themeByCode.has(stock.symbol)) themeByCode.set(stock.symbol, sector.name);
    }
  }

  const watchQuotes = (watch ?? []).map((quote) => {
    const meta = KR_WATCH.find((item) => item.code === quote.symbol);
    return meta ? { ...quote, name: meta.name } : quote;
  });

  const uniqueCodes = [
    ...watchQuotes.map((q) => q.symbol),
    ...(movers ?? []).map((q) => q.symbol),
    ...liveThemes.flatMap((sector) => sector.stocks.map((q) => q.symbol)),
    ...liveIndustries.flatMap((sector) => sector.stocks.map((q) => q.symbol)),
    ...(valueLeaders ?? []).map((q) => q.symbol),
  ];
  const industryCodes = (await settled(fetchNaverStockIndustryCodes(uniqueCodes))) ?? new Map<string, string>();
  const industriesByCode = industryMap ?? new Map<string, { name: string; changePct: number | null }>();

  const taggedLeading = leadingSectors.map((sector) =>
    rankLeaders({
      ...sector,
      stocks: sector.stocks.map((quote) => tagKrQuote(quote, industriesByCode, industryCodes, themeByCode)),
    }),
  );
  const taggedWatch = watchQuotes.map((quote) => tagKrQuote(quote, industriesByCode, industryCodes, themeByCode));
  const taggedMovers = (movers ?? []).map((quote) => tagKrQuote(quote, industriesByCode, industryCodes, themeByCode));
  const taggedLeaders = (valueLeaders ?? []).map((quote) => tagKrQuote(quote, industriesByCode, industryCodes, themeByCode));
  const taggedIndustries = liveIndustries.map((sector) => ({
    ...sector,
    stocks: sector.stocks.map((quote) => tagKrQuote(quote, industriesByCode, industryCodes, themeByCode)),
  }));

  const watchAvg =
    taggedWatch.length > 0
      ? taggedWatch.reduce((sum, s) => sum + (s.changePct ?? 0), 0) / taggedWatch.length
      : null;

  const taggedThemeLists = liveThemes.map((sector) => ({
    ...sector,
    stocks: sector.stocks
      .slice(0, 4)
      .map((quote) => tagKrQuote(quote, industriesByCode, industryCodes, themeByCode)),
  }));

  const sectors: SectorGroup[] = [
    ...taggedThemeLists,
    ...taggedIndustries.slice(0, 4),
    {
      id: "core-watch",
      name: "대표 종목",
      changePct: watchAvg,
      note: "삼성전자 · SK하이닉스 · 현대차 · 한화에어로 · 알테오젠 · 에코프로",
      stocks: taggedWatch,
    },
  ];

  const storedAt = Date.now();
  return {
    market: "kr",
    ...stamp(storedAt),
    stale: false,
    sessionLabel: krSessionLabel(storedAt),
    summary,
    volumeLeaders: taggedLeaders,
    flow: buildFlow({
      gapPct: smaGap?.gapPct ?? null,
      volumeValue: taggedLeaders[0]?.volumeLabel ? `1위 ${taggedLeaders[0].name} ${taggedLeaders[0].volumeLabel}` : "거래대금 확인 중",
      volumeDetail: "코스피·코스닥 거래대금 상위",
      leader: taggedLeading[0],
      sentimentValue: fearGreed ? `${fearGreed.value} ${fearGreed.label}` : "공포탐욕 확인 중",
      sentimentDetail: "Alternative.me 기준",
    }),
    leadingSectors: taggedLeading,
    sectors,
    movers: taggedMovers,
    calendar: upcomingEvents("kr", storedAt),
    news,
    links: [
      { label: "DART 공시 검색", href: "https://dart.fss.or.kr/dsab007/main.do" },
      { label: "네이버 공시", href: "https://finance.naver.com/news/news_list.naver?mode=LSS2D&section_id=101&section_id2=258" },
      { label: "네이버 특징주", href: "https://finance.naver.com/sise/sise_upper.naver" },
    ],
    notes: [
      "국장 시세는 네이버 금융·Yahoo Finance 공개 시세를 사용하며 지연될 수 있습니다.",
      "주도섹터는 네이버 테마·업종 등락률과 구성 종목 시세를 기준으로 합니다.",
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
    ...US_SECTORS.flatMap((sector) => sector.symbols),
    "SOXX",
    "SMH",
    "COIN",
    "MSTR",
    "SOXS",
    "SQQQ",
  ];
  const [quotes, news, smaGap, fearGreed] = await Promise.all([
    fetchYahooQuotes(symbols, US_NAMES),
    settled(fetchGoogleNews("미국증시 OR 나스닥 OR 엔비디아", 14)),
    settled(fetchYahooSmaGap("^GSPC")),
    settled(fetchFearGreed()),
  ]);
  const map = new Map(
    quotes.map((q) => {
      const hrefQuote = withUsHref(q);
      const tagged = q.symbol.startsWith("^") ? hrefQuote : applyTags(hrefQuote, usTagsFor(q.symbol));
      return [q.symbol, tagged] as const;
    }),
  );
  const pick = (symbol: string) => {
    const quote = map.get(symbol) ?? emptyQuote(symbol, US_NAMES[symbol] ?? symbol);
    if (symbol.startsWith("^")) return quote;
    return applyTags(quote, usTagsFor(symbol));
  };

  const leadingSectors: SectorGroup[] = US_SECTORS.map((sector) => {
    const stocks = sector.symbols.map((symbol) =>
      applyTags(pick(symbol), usTagsFor(symbol), [sector.id]),
    );
    return rankLeaders({
      id: sector.id,
      name: sector.name,
      changePct: avgPct(stocks),
      stocks,
    });
  }).sort((a, b) => (b.changePct ?? -999) - (a.changePct ?? -999));

  const volumeLeaders = [...new Set(US_SECTORS.flatMap((sector) => sector.symbols))]
    .map((symbol) => pick(symbol))
    .sort((a, b) => Number(b.hint ?? 0) - Number(a.hint ?? 0))
    .slice(0, 10);

  const sectors: SectorGroup[] = US_SECTORS.map((sector) => {
    const stocks = sector.symbols.map((symbol) => applyTags(pick(symbol), usTagsFor(symbol), [sector.id]));
    return {
      id: sector.id,
      name: sector.name,
      changePct: avgPct(stocks),
      stocks,
    };
  });

  const movers = [...new Set(US_SECTORS.flatMap((sector) => sector.symbols).concat(["COIN", "MSTR"]))]
    .map((symbol) => pick(symbol))
    .sort((a, b) => Math.abs(b.changePct ?? 0) - Math.abs(a.changePct ?? 0))
    .slice(0, 8);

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
    volumeLeaders,
    flow: buildFlow({
      gapPct: smaGap?.gapPct ?? null,
      volumeValue: volumeLeaders[0]?.volumeLabel ? `1위 ${volumeLeaders[0].name} ${volumeLeaders[0].volumeLabel}` : "거래대금 확인 중",
      volumeDetail: "스캔 유니버스 달러 거래대금",
      leader: leadingSectors[0],
      sentimentValue: fearGreed ? `${fearGreed.value} ${fearGreed.label}` : "공포탐욕 확인 중",
      sentimentDetail: pick("^VIX").price != null ? `VIX ${pick("^VIX").price?.toFixed(2)}` : "Alternative.me 기준",
    }),
    leadingSectors,
    sectors,
    movers,
    calendar: upcomingEvents("us", storedAt),
    news: newsFromGoogle(news ?? []),
    links: [
      { label: "Yahoo Finance", href: "https://finance.yahoo.com/" },
      { label: "나스닥", href: "https://www.nasdaq.com/" },
    ],
    notes: ["미장 시세는 Yahoo Finance 공개 차트 API 기준이며 지연될 수 있습니다.", "주도섹터 평균 등락률은 구성 종목의 실시간 등락률 평균입니다."],
    sources: ["Yahoo Finance", "Google 뉴스"],
  };
}

async function buildCrypto(): Promise<Briefing> {
  const [markets, usdKrw, binanceBtc, fearGreed, binanceMovers, news, smaGap] = await Promise.all([
    fetchUpbitMarkets(),
    fetchUsdKrw(),
    fetchBinanceBtc(),
    fetchFearGreed(),
    fetchBinanceMovers(),
    settled(fetchGoogleNews("비트코인 OR 업비트 OR 암호화폐", 14)),
    settled(fetchYahooSmaGap("BTC-USD")),
  ]);

  const krwMarkets = markets.filter((m) => m.market.startsWith("KRW-"));
  const nameMap = new Map(krwMarkets.map((m) => [m.market, m.korean_name]));
  const tickers = await fetchUpbitTickers(krwMarkets.map((m) => m.market));
  const tickerMap = new Map(tickers.map((t) => [t.market, t]));

  const tagCoin = (quote: Quote, sectorIds?: string[]) =>
    applyTags(quote, cryptoTagsFor(quote.symbol, quote.name), sectorIds);

  const btc = tickerMap.get("KRW-BTC");
  const eth = tickerMap.get("KRW-ETH");
  const btcQuote = tagCoin(btc ? upbitQuote(btc, "비트코인") : emptyQuote("KRW-BTC", "비트코인"));
  const ethQuote = tagCoin(eth ? upbitQuote(eth, "이더리움") : emptyQuote("KRW-ETH", "이더리움"));

  const binanceQuote: Quote = tagCoin({
    id: "BTCUSDT",
    name: "BTC/USDT",
    symbol: "BTCUSDT",
    price: binanceBtc?.price ?? null,
    change: binanceBtc?.change ?? null,
    changePct: binanceBtc?.changePct ?? null,
    currency: "USDT",
    href: "https://www.binance.com/en/trade/BTC_USDT",
  });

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
      const quote = tagCoin(upbitQuote(ticker, nameMap.get(ticker.market) ?? ticker.market));
      return {
        ...quote,
        volumeLabel: formatEokFromKrw(ticker.acc_trade_price_24h),
        hint: String(ticker.acc_trade_price_24h),
      };
    })
    .filter((q) => q.price != null);

  const quoteBySymbol = new Map(ranked.map((quote) => [cryptoSymbol(quote.symbol), quote]));

  const leadingSectors: SectorGroup[] = CRYPTO_SECTORS.map((sector) => {
    const stocks = sector.symbols
      .map((symbol) => quoteBySymbol.get(symbol))
      .filter((quote): quote is NonNullable<typeof quote> => quote != null)
      .map((quote) => tagCoin(quote, [sector.id]));
    return {
      id: sector.id,
      name: sector.name,
      changePct: avgPct(stocks),
      stocks: topMovers(stocks, 3),
    };
  })
    .filter((sector) => sector.stocks.length > 0)
    .sort((a, b) => (b.changePct ?? -999) - (a.changePct ?? -999));

  const sectorLists: SectorGroup[] = CRYPTO_SECTORS.map((sector) => {
    const stocks = sector.symbols
      .map((symbol) => quoteBySymbol.get(symbol))
      .filter((quote): quote is NonNullable<typeof quote> => quote != null)
      .map((quote) => tagCoin(quote, [sector.id]));
    return {
      id: sector.id,
      name: sector.name,
      changePct: avgPct(stocks),
      stocks,
    };
  }).filter((sector) => sector.stocks.length > 0);

  const volumeLeaders = [...ranked]
    .sort((a, b) => Number(b.hint ?? 0) - Number(a.hint ?? 0))
    .slice(0, 10);
  const topVolume = volumeLeaders.slice(0, 8);
  const topGainers = [...ranked]
    .filter((q) => Number(q.hint ?? 0) >= 1_000_000_000)
    .sort((a, b) => (b.changePct ?? -999) - (a.changePct ?? -999))
    .slice(0, 8);

  const binanceVolume = binanceMovers.volume.map((q) =>
    tagCoin({
      ...q,
      volumeLabel: formatUsdVolume(Number(q.hint ?? 0) || null),
    }),
  );
  const binanceGainers = binanceMovers.gainers.map((q) => tagCoin(q));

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
    volumeLeaders,
    flow: buildFlow({
      gapPct: smaGap?.gapPct ?? null,
      volumeValue: volumeLeaders[0]?.volumeLabel ? `1위 ${volumeLeaders[0].name} ${volumeLeaders[0].volumeLabel}` : "거래대금 확인 중",
      volumeDetail: "업비트 KRW 24시간 거래대금",
      leader: leadingSectors[0],
      sentimentValue: fearGreed ? `${fearGreed.value} ${fearGreed.label}` : "공포탐욕 확인 중",
      sentimentDetail: kimchi ? `김프 ${kimchi.pct.toFixed(2)}%` : "Alternative.me 기준",
    }),
    leadingSectors,
    sectors: [
      ...sectorLists,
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
    secondaryMovers: binanceGainers,
    calendar: upcomingEvents("crypto", storedAt),
    news: newsFromGoogle(news ?? []),
    links: [
      { label: "업비트", href: "https://upbit.com/" },
      { label: "공포탐욕지수", href: "https://alternative.me/crypto/fear-and-greed-index/" },
    ],
    notes: [
      "김치프리미엄 = 업비트 BTC/KRW ÷ (바이낸스 BTC/USDT × 원/달러) − 1.",
      `바이낸스 주목 코인 출처: ${binanceMovers.source}.`,
      "코인 주도섹터 평균 등락률은 업비트 KRW 마켓 구성 코인의 24시간 등락률 평균입니다.",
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

  const data = {
    ...result.data,
    stale: result.stale,
    ...stamp(result.storedAt),
    calendar: upcomingEvents(market, Date.now()),
  };
  await enrichPeriodReturns(market, [
    data.volumeLeaders ?? [],
    data.movers ?? [],
    data.secondaryMovers ?? [],
    ...(data.leadingSectors ?? []).map((sector) => sector.stocks),
    ...(data.sectors ?? []).map((sector) => sector.stocks),
  ]);
  return data;
}
