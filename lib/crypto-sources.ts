import { parseNumber } from "./format";
import { fetchJson, settled } from "./http";
import type { FearGreed, Quote } from "./types";

type UpbitMarket = {
  market: string;
  korean_name: string;
  english_name: string;
};

type UpbitTicker = {
  market: string;
  trade_price: number;
  signed_change_price: number;
  signed_change_rate: number;
  acc_trade_price_24h: number;
};

type BinanceTicker = {
  symbol: string;
  lastPrice: string;
  priceChange: string;
  priceChangePercent: string;
  quoteVolume: string;
};

type CoinGeckoPrice = Record<string, { usd?: number; krw?: number }>;

type CoinGeckoMarket = {
  id: string;
  symbol: string;
  name: string;
  current_price: number;
  price_change_percentage_24h: number | null;
  total_volume: number;
};

const STABLES = new Set([
  "USDCUSDT",
  "FDUSDUSDT",
  "TUSDUSDT",
  "USDEUSDT",
  "DAIUSDT",
  "USD1USDT",
  "BFUSDUSDT",
  "EURUSDT",
]);

function isLeveraged(symbol: string): boolean {
  return /(UP|DOWN|BULL|BEAR)USDT$/.test(symbol);
}

export async function fetchUpbitMarkets(): Promise<UpbitMarket[]> {
  return fetchJson<UpbitMarket[]>("https://api.upbit.com/v1/market/all?isDetails=false");
}

export async function fetchUpbitTickers(markets: string[]): Promise<UpbitTicker[]> {
  const chunks: string[][] = [];
  for (let i = 0; i < markets.length; i += 100) chunks.push(markets.slice(i, i + 100));
  const pages = await Promise.all(
    chunks.map((chunk) =>
      fetchJson<UpbitTicker[]>(`https://api.upbit.com/v1/ticker?markets=${chunk.join(",")}`),
    ),
  );
  return pages.flat();
}

export function upbitQuote(ticker: UpbitTicker, name: string): Quote {
  const code = ticker.market.replace("KRW-", "");
  return {
    id: ticker.market,
    name,
    symbol: code,
    price: ticker.trade_price,
    change: ticker.signed_change_price,
    changePct: ticker.signed_change_rate * 100,
    currency: "KRW",
    href: `https://upbit.com/exchange?code=CRIX.UPBIT.${ticker.market}`,
    volumeLabel: undefined,
  };
}

async function fetchBinanceTickers(): Promise<BinanceTicker[]> {
  const hosts = [
    "https://data-api.binance.vision/api/v3/ticker/24hr",
    "https://api.binance.com/api/v3/ticker/24hr",
  ];
  let lastError: unknown;
  for (const host of hosts) {
    try {
      return await fetchJson<BinanceTicker[]>(host, { timeoutMs: 12000 });
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Binance unavailable");
}

export async function fetchBinanceBtc(): Promise<{ price: number; change: number; changePct: number } | null> {
  const hosts = [
    "https://data-api.binance.vision/api/v3/ticker/24hr?symbol=BTCUSDT",
    "https://api.binance.com/api/v3/ticker/24hr?symbol=BTCUSDT",
  ];
  for (const host of hosts) {
    const data = await settled(fetchJson<BinanceTicker>(host));
    const price = parseNumber(data?.lastPrice);
    if (price != null) {
      return {
        price,
        change: parseNumber(data?.priceChange) ?? 0,
        changePct: parseNumber(data?.priceChangePercent) ?? 0,
      };
    }
  }
  const cg = await settled(
    fetchJson<CoinGeckoPrice>(
      "https://api.coingecko.com/api/v3/simple/price?ids=bitcoin&vs_currencies=usd&include_24hr_change=true",
    ),
  );
  const price = cg?.bitcoin?.usd;
  if (price == null) return null;
  return { price, change: 0, changePct: 0 };
}

export async function fetchBinanceMovers(): Promise<{ volume: Quote[]; gainers: Quote[]; source: string }> {
  try {
    const all = await fetchBinanceTickers();
    const usdt = all.filter(
      (row) =>
        row.symbol.endsWith("USDT") &&
        !STABLES.has(row.symbol) &&
        !isLeveraged(row.symbol) &&
        (parseNumber(row.quoteVolume) ?? 0) > 0,
    );
    const toQuote = (row: BinanceTicker): Quote => ({
      id: row.symbol,
      name: row.symbol.replace("USDT", ""),
      symbol: row.symbol.replace("USDT", ""),
      price: parseNumber(row.lastPrice),
      change: parseNumber(row.priceChange),
      changePct: parseNumber(row.priceChangePercent),
      currency: "USDT",
      href: `https://www.binance.com/en/trade/${row.symbol.replace("USDT", "")}_USDT`,
      volumeLabel: undefined,
    });
    const volume = [...usdt]
      .sort((a, b) => (parseNumber(b.quoteVolume) ?? 0) - (parseNumber(a.quoteVolume) ?? 0))
      .slice(0, 8)
      .map((row) => ({
        ...toQuote(row),
        hint: parseNumber(row.quoteVolume)?.toString(),
      }));
    const gainers = [...usdt]
      .filter((row) => (parseNumber(row.quoteVolume) ?? 0) >= 5_000_000)
      .sort((a, b) => (parseNumber(b.priceChangePercent) ?? -999) - (parseNumber(a.priceChangePercent) ?? -999))
      .slice(0, 8)
      .map(toQuote);
    return { volume, gainers, source: "Binance" };
  } catch {
    const markets = await fetchJson<CoinGeckoMarket[]>(
      "https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&order=volume_desc&per_page=40&page=1",
    );
    const filtered = markets.filter((m) => !["usdt", "usdc", "dai", "fdusd", "usde"].includes(m.symbol));
    const volume = filtered.slice(0, 8).map((m) => ({
      id: m.id,
      name: m.name,
      symbol: m.symbol.toUpperCase(),
      price: m.current_price,
      change: null,
      changePct: m.price_change_percentage_24h,
      currency: "USD" as const,
      href: `https://www.coingecko.com/en/coins/${m.id}`,
    }));
    const gainers = [...filtered]
      .sort((a, b) => (b.price_change_percentage_24h ?? -999) - (a.price_change_percentage_24h ?? -999))
      .slice(0, 8)
      .map((m) => ({
        id: `${m.id}-g`,
        name: m.name,
        symbol: m.symbol.toUpperCase(),
        price: m.current_price,
        change: null,
        changePct: m.price_change_percentage_24h,
        currency: "USD" as const,
        href: `https://www.coingecko.com/en/coins/${m.id}`,
      }));
    return { volume, gainers, source: "CoinGecko" };
  }
}

const FNG_LABEL: Record<string, string> = {
  "Extreme Fear": "극단적 공포",
  Fear: "공포",
  Neutral: "중립",
  Greed: "탐욕",
  "Extreme Greed": "극단적 탐욕",
};

export async function fetchFearGreed(): Promise<FearGreed | null> {
  const data = await settled(
    fetchJson<{
      data?: Array<{ value: string; value_classification: string; timestamp: string }>;
    }>("https://api.alternative.me/fng/?limit=2"),
  );
  const current = data?.data?.[0];
  if (!current) return null;
  const value = Number(current.value);
  const previous = data?.data?.[1] ? Number(data.data[1].value) : null;
  const ts = Number(current.timestamp) * 1000;
  const labelTime = Number.isFinite(ts)
    ? new Date(ts + 9 * 3600 * 1000).toISOString().slice(5, 10).replace("-", ".")
    : "";
  return {
    value,
    label: FNG_LABEL[current.value_classification] ?? current.value_classification,
    previous: Number.isFinite(previous) ? previous : null,
    updatedLabel: labelTime,
  };
}
