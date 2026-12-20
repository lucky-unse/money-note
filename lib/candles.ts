const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36";

export type Candle = {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
};

const YAHOO_HOSTS = ["https://query1.finance.yahoo.com", "https://query2.finance.yahoo.com"];

async function fetchWithTimeout(url: string, timeoutMs = 4500, headers?: Record<string, string>): Promise<Response> {
  return fetch(url, {
    signal: AbortSignal.timeout(timeoutMs),
    cache: "no-store",
    headers: {
      "User-Agent": UA,
      Accept: "*/*",
      ...(headers ?? {}),
    },
  });
}

function finite(value: unknown): number | null {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

export async function fetchYahooCandles(symbol: string, timeoutMs = 4500): Promise<Candle[]> {
  let lastError: unknown;
  for (const host of YAHOO_HOSTS) {
    try {
      const res = await fetchWithTimeout(
        `${host}/v8/finance/chart/${encodeURIComponent(symbol)}?range=6mo&interval=1d`,
        timeoutMs,
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as {
        chart?: {
          result?: Array<{
            timestamp?: number[];
            indicators?: { quote?: Array<{ open?: Array<number | null>; high?: Array<number | null>; low?: Array<number | null>; close?: Array<number | null>; volume?: Array<number | null> }> };
          }>;
        };
      };
      const result = data.chart?.result?.[0];
      const quote = result?.indicators?.quote?.[0];
      const stamps = result?.timestamp ?? [];
      if (!quote || !stamps.length) throw new Error("empty chart");
      const candles: Candle[] = [];
      for (let i = 0; i < stamps.length; i += 1) {
        const open = finite(quote.open?.[i]);
        const high = finite(quote.high?.[i]);
        const low = finite(quote.low?.[i]);
        const close = finite(quote.close?.[i]);
        const volume = finite(quote.volume?.[i]) ?? 0;
        if (open == null || high == null || low == null || close == null) continue;
        candles.push({ time: stamps[i] * 1000, open, high, low, close, volume });
      }
      if (candles.length < 30) throw new Error("too few candles");
      return candles;
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error(`Yahoo candles failed for ${symbol}`);
}

export async function fetchNaverCandles(code: string, timeoutMs = 4500): Promise<Candle[]> {
  const res = await fetchWithTimeout(
    `https://fchart.stock.naver.com/sise.nhn?symbol=${encodeURIComponent(code)}&timeframe=day&count=120&requestType=0`,
    timeoutMs,
    { Referer: "https://finance.naver.com/" },
  );
  if (!res.ok) throw new Error(`Naver chart HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  let xml = buf.toString("utf8");
  if (xml.includes("\uFFFD")) {
    try {
      xml = new TextDecoder("euc-kr").decode(buf);
    } catch {
      xml = buf.toString("utf8");
    }
  }
  const candles: Candle[] = [];
  for (const match of xml.matchAll(/data="([^"]+)"/g)) {
    const [ymd, open, high, low, close, volume] = match[1].split("|");
    const candle: Candle = {
      time: Date.parse(`${ymd.slice(0, 4)}-${ymd.slice(4, 6)}-${ymd.slice(6, 8)}T00:00:00+09:00`),
      open: Number(open),
      high: Number(high),
      low: Number(low),
      close: Number(close),
      volume: Number(volume),
    };
    if ([candle.open, candle.high, candle.low, candle.close].every(Number.isFinite)) candles.push(candle);
  }
  if (candles.length < 30) throw new Error(`too few Naver candles for ${code}`);
  return candles;
}

export async function fetchUpbitCandles(market: string, timeoutMs = 4500): Promise<Candle[]> {
  const res = await fetchWithTimeout(
    `https://api.upbit.com/v1/candles/days?market=${encodeURIComponent(market)}&count=120`,
    timeoutMs,
  );
  if (!res.ok) throw new Error(`Upbit candles HTTP ${res.status}`);
  const rows = (await res.json()) as Array<{
    timestamp: number;
    opening_price: number;
    high_price: number;
    low_price: number;
    trade_price: number;
    candle_acc_trade_volume: number;
  }>;
  const candles = rows
    .map((row) => ({
      time: row.timestamp,
      open: row.opening_price,
      high: row.high_price,
      low: row.low_price,
      close: row.trade_price,
      volume: row.candle_acc_trade_volume,
    }))
    .filter((row) => Number.isFinite(row.close))
    .reverse();
  if (candles.length < 30) throw new Error(`too few Upbit candles for ${market}`);
  return candles;
}

export async function fetchBinanceCandles(symbol: string, timeoutMs = 4500): Promise<Candle[]> {
  const hosts = [
    `https://data-api.binance.vision/api/v3/klines?symbol=${encodeURIComponent(symbol)}&interval=1d&limit=120`,
    `https://api.binance.com/api/v3/klines?symbol=${encodeURIComponent(symbol)}&interval=1d&limit=120`,
  ];
  let lastError: unknown;
  for (const url of hosts) {
    try {
      const res = await fetchWithTimeout(url, timeoutMs);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const rows = (await res.json()) as Array<[number, string, string, string, string, string]>;
      const candles = rows.map((row) => ({
        time: row[0],
        open: Number(row[1]),
        high: Number(row[2]),
        low: Number(row[3]),
        close: Number(row[4]),
        volume: Number(row[5]),
      }));
      if (candles.length < 30) throw new Error("too few Binance candles");
      return candles;
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error(`Binance candles failed for ${symbol}`);
}

export async function mapPool<T, R>(items: T[], limit: number, worker: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  async function run() {
    while (next < items.length) {
      const index = next;
      next += 1;
      out[index] = await worker(items[index]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => run()));
  return out;
}
