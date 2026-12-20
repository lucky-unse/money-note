import { decodeHtml, parseNumber } from "./format";
import { fetchJson, settled } from "./http";
import { shortIndustryName } from "./tags";
import type { Quote, SectorGroup } from "./types";

const NAVER_HEADERS = {
  Referer: "https://m.stock.naver.com/",
};

type NaverStock = {
  stockEndType?: string;
  itemCode?: string;
  stockName?: string;
  closePrice?: string;
  compareToPreviousClosePrice?: string;
  fluctuationsRatio?: string;
  accumulatedTradingValue?: string;
  sosok?: string;
};

type NaverIndex = {
  stockName?: string;
  closePrice?: string;
  compareToPreviousClosePrice?: string;
  fluctuationsRatio?: string;
  marketStatus?: string;
};

type ThemeList = {
  groups?: Array<{
    no: number;
    name: string;
    changeRate?: string;
    totalCount?: number;
  }>;
};

type ThemeDetail = {
  stocks?: NaverStock[];
  groupInfo?: { name?: string; changeRate?: string };
  themeDescription?: string;
};

type StockList = {
  stocks?: NaverStock[];
};

type IndustryList = {
  groups?: Array<{
    no: number;
    name: string;
    changeRate?: string;
    totalCount?: number;
  }>;
};

type IndustryDetail = {
  stocks?: NaverStock[];
  groupInfo?: { no?: number; name?: string; changeRate?: string };
};

type StockIntegration = {
  industryCode?: string;
  stockName?: string;
};

function stockHref(code: string): string {
  return `https://m.stock.naver.com/domestic/stock/${code}/total`;
}

function toQuote(stock: NaverStock): Quote | null {
  if (!stock.itemCode || stock.stockEndType === "etf") return null;
  const price = parseNumber(stock.closePrice);
  const change = parseNumber(stock.compareToPreviousClosePrice);
  const changePct = parseNumber(stock.fluctuationsRatio);
  const tradingMillion = parseNumber(stock.accumulatedTradingValue);
  return {
    id: stock.itemCode,
    name: stock.stockName || stock.itemCode,
    symbol: stock.itemCode,
    price,
    change,
    changePct,
    currency: "KRW",
    href: stockHref(stock.itemCode),
    volumeLabel:
      tradingMillion != null
        ? tradingMillion >= 1_000_000
          ? `${(tradingMillion / 1_000_000).toFixed(1)}조`
          : `${Math.round(tradingMillion / 100).toLocaleString("ko-KR")}억`
        : undefined,
  };
}

export async function fetchNaverIndex(code: "KOSPI" | "KOSDAQ"): Promise<Quote | null> {
  const data = await settled(
    fetchJson<NaverIndex>(`https://m.stock.naver.com/api/index/${code}/basic`, {
      headers: NAVER_HEADERS,
    }),
  );
  if (!data) return null;
  return {
    id: code,
    name: code === "KOSPI" ? "코스피" : "코스닥",
    symbol: code === "KOSPI" ? "^KS11" : "^KQ11",
    price: parseNumber(data.closePrice),
    change: parseNumber(data.compareToPreviousClosePrice),
    changePct: parseNumber(data.fluctuationsRatio),
    currency: "INDEX",
    href:
      code === "KOSPI"
        ? "https://m.stock.naver.com/domestic/index/KOSPI/total"
        : "https://m.stock.naver.com/domestic/index/KOSDAQ/total",
    hint: data.marketStatus === "OPEN" ? "장중" : "마감",
  };
}

const SKIP_THEME = /신규상장|우선주|스팩|관리종목|투자주의|투자경고/;

export async function fetchNaverThemes(limit = 8): Promise<SectorGroup[]> {
  const list = await fetchJson<ThemeList>(
    "https://m.stock.naver.com/api/stocks/theme?page=1&pageSize=16",
    { headers: NAVER_HEADERS },
  );
  const groups = (list.groups ?? []).filter((group) => !SKIP_THEME.test(group.name)).slice(0, limit);
  const details = await Promise.all(
    groups.map(async (group) => {
      const detail = await settled(
        fetchJson<ThemeDetail>(
          `https://m.stock.naver.com/api/stocks/theme/${group.no}?page=1&pageSize=12`,
          { headers: NAVER_HEADERS },
        ),
      );
      const stocks = (detail?.stocks ?? [])
        .map(toQuote)
        .filter((q): q is Quote => Boolean(q))
        .sort((a, b) => (b.changePct ?? -999) - (a.changePct ?? -999))
        .slice(0, 8)
        .map((quote) => ({
          ...quote,
          theme: group.name,
          sectorIds: [`theme-${group.no}`],
        }));
      return {
        id: `theme-${group.no}`,
        name: group.name,
        changePct: parseNumber(detail?.groupInfo?.changeRate ?? group.changeRate),
        note: detail?.themeDescription?.slice(0, 72),
        stocks,
      } satisfies SectorGroup;
    }),
  );
  return details.filter((g) => g.stocks.length > 0);
}

export async function fetchNaverIndustryMap(): Promise<Map<string, { name: string; changePct: number | null }>> {
  const list = await fetchJson<IndustryList>(
    "https://m.stock.naver.com/api/stocks/industry?page=1&pageSize=100",
    { headers: NAVER_HEADERS },
  );
  const map = new Map<string, { name: string; changePct: number | null }>();
  for (const group of list.groups ?? []) {
    map.set(String(group.no), {
      name: shortIndustryName(group.name) ?? group.name,
      changePct: parseNumber(group.changeRate),
    });
  }
  return map;
}

export async function fetchNaverIndustries(limit = 6): Promise<SectorGroup[]> {
  const list = await fetchJson<IndustryList>(
    "https://m.stock.naver.com/api/stocks/industry?page=1&pageSize=12",
    { headers: NAVER_HEADERS },
  );
  const groups = (list.groups ?? []).filter((group) => group.name !== "기타").slice(0, limit);
  const details = await Promise.all(
    groups.map(async (group) => {
      const detail = await settled(
        fetchJson<IndustryDetail>(
          `https://m.stock.naver.com/api/stocks/industry/${group.no}?page=1&pageSize=8`,
          { headers: NAVER_HEADERS },
        ),
      );
      const industry = shortIndustryName(group.name) ?? group.name;
      const stocks = (detail?.stocks ?? [])
        .map(toQuote)
        .filter((q): q is Quote => Boolean(q))
        .sort((a, b) => (b.changePct ?? -999) - (a.changePct ?? -999))
        .slice(0, 4)
        .map((quote) => ({
          ...quote,
          industry,
          sectorIds: [`industry-${group.no}`],
        }));
      return {
        id: `industry-${group.no}`,
        name: industry,
        changePct: parseNumber(detail?.groupInfo?.changeRate ?? group.changeRate),
        note: "네이버 업종 등락률",
        stocks,
      } satisfies SectorGroup;
    }),
  );
  return details.filter((g) => g.stocks.length > 0);
}

export async function fetchNaverStockIndustryCodes(codes: string[]): Promise<Map<string, string>> {
  const unique = [...new Set(codes)].slice(0, 60);
  const entries = await Promise.all(
    unique.map(async (code) => {
      const data = await settled(
        fetchJson<StockIntegration>(`https://m.stock.naver.com/api/stock/${code}/integration`, {
          headers: NAVER_HEADERS,
        }),
      );
      return data?.industryCode ? ([code, String(data.industryCode)] as const) : null;
    }),
  );
  return new Map(entries.filter((entry): entry is readonly [string, string] => Boolean(entry)));
}

export async function fetchNaverValueLeaders(limit = 10): Promise<Quote[]> {
  const [kospi, kosdaq] = await Promise.all([
    settled(
      fetchJson<StockList>("https://m.stock.naver.com/api/stocks/priceTop/KOSPI?page=1&pageSize=12", {
        headers: NAVER_HEADERS,
      }),
    ),
    settled(
      fetchJson<StockList>("https://m.stock.naver.com/api/stocks/priceTop/KOSDAQ?page=1&pageSize=12", {
        headers: NAVER_HEADERS,
      }),
    ),
  ]);
  const merged = [...(kospi?.stocks ?? []), ...(kosdaq?.stocks ?? [])]
    .map((stock) => {
      const quote = toQuote(stock);
      if (!quote) return null;
      return { quote, value: parseNumber(stock.accumulatedTradingValue) ?? 0 };
    })
    .filter((item): item is { quote: Quote; value: number } => Boolean(item))
    .sort((a, b) => b.value - a.value);
  const seen = new Set<string>();
  const unique: Quote[] = [];
  for (const item of merged) {
    if (seen.has(item.quote.id)) continue;
    seen.add(item.quote.id);
    unique.push({ ...item.quote, hint: String(item.value) });
    if (unique.length >= limit) break;
  }
  return unique;
}

export async function fetchNaverMovers(): Promise<Quote[]> {
  const [kospi, kosdaq] = await Promise.all([
    settled(
      fetchJson<StockList>("https://m.stock.naver.com/api/stocks/up/KOSPI?page=1&pageSize=12", {
        headers: NAVER_HEADERS,
      }),
    ),
    settled(
      fetchJson<StockList>("https://m.stock.naver.com/api/stocks/up/KOSDAQ?page=1&pageSize=12", {
        headers: NAVER_HEADERS,
      }),
    ),
  ]);
  const merged = [...(kospi?.stocks ?? []), ...(kosdaq?.stocks ?? [])]
    .map(toQuote)
    .filter((q): q is Quote => Boolean(q))
    .sort((a, b) => (b.changePct ?? -999) - (a.changePct ?? -999));
  const seen = new Set<string>();
  const unique: Quote[] = [];
  for (const item of merged) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    unique.push(item);
    if (unique.length >= 8) break;
  }
  return unique;
}

export async function fetchNaverWatchQuotes(codes: Array<{ code: string; name: string }>): Promise<Quote[]> {
  const results = await Promise.all(
    codes.map(async ({ code, name }) => {
      const data = await settled(
        fetchJson<NaverStock & { stockName?: string }>(
          `https://m.stock.naver.com/api/stock/${code}/basic`,
          { headers: NAVER_HEADERS },
        ),
      );
      if (!data) return null;
      const quote = toQuote({ ...data, itemCode: code, stockName: data.stockName || name, stockEndType: "stock" });
      return quote;
    }),
  );
  return results.filter((q): q is Quote => Boolean(q));
}

type NaverNewsList = Array<{
  tit?: string;
  ohnm?: string;
  oid?: string;
  aid?: string;
  dt?: string;
}>;

export async function fetchNaverMainNews(limit = 8): Promise<
  Array<{ title: string; source: string; href: string; publishedAt: string }>
> {
  const data = await fetchJson<NaverNewsList>(
    `https://m.stock.naver.com/api/news/list?category=mainnews&page=1&pageSize=${limit}`,
    { headers: NAVER_HEADERS },
  );
  return (data ?? [])
    .filter((item) => item.tit && item.oid && item.aid)
    .map((item) => {
      const raw = item.dt ?? "";
      const publishedAt =
        raw.length >= 12
          ? `${raw.slice(0, 4)}-${raw.slice(4, 6)}-${raw.slice(6, 8)}T${raw.slice(8, 10)}:${raw.slice(10, 12)}:00+09:00`
          : new Date().toISOString();
      return {
        title: decodeHtml(item.tit || ""),
        source: item.ohnm || "네이버 금융",
        href: `https://n.news.naver.com/mnews/article/${item.oid}/${item.aid}`,
        publishedAt,
      };
    });
}
