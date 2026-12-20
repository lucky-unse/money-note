import { cached } from "./cache";
import {
  fetchBinanceCandles,
  fetchNaverCandles,
  fetchUpbitCandles,
  fetchYahooCandles,
  mapPool,
  type Candle,
} from "./candles";
import type { MarketId, Quote } from "./types";

const RETURN_TTL_MS = 15 * 60 * 1000;

export type PeriodReturns = {
  change5dPct: number | null;
  change20dPct: number | null;
};

function periodChange(candles: Candle[], days: number): number | null {
  if (candles.length <= days) return null;
  const last = candles[candles.length - 1]?.close;
  const prev = candles[candles.length - 1 - days]?.close;
  if (!Number.isFinite(last) || !Number.isFinite(prev) || !prev) return null;
  return ((last - prev) / prev) * 100;
}

async function loadCandles(market: MarketId, quote: Quote): Promise<Candle[] | null> {
  try {
    if (market === "kr") return await fetchNaverCandles(quote.symbol);
    if (market === "us") return await fetchYahooCandles(quote.symbol);
    try {
      return await fetchUpbitCandles(quote.id.startsWith("KRW-") ? quote.id : `KRW-${quote.symbol}`);
    } catch {
      return await fetchBinanceCandles(`${quote.symbol.replace(/USDT$/, "")}USDT`);
    }
  } catch {
    return null;
  }
}

async function returnsFor(market: MarketId, quote: Quote): Promise<PeriodReturns> {
  const key = `returns:${market}:${quote.id || quote.symbol}`;
  const hit = await cached(
    key,
    RETURN_TTL_MS,
    async () => {
      const candles = await loadCandles(market, quote);
      if (!candles) return { change5dPct: null, change20dPct: null };
      return {
        change5dPct: periodChange(candles, 5),
        change20dPct: periodChange(candles, 20),
      };
    },
    { minFreshMs: 20_000 },
  );
  return hit.data;
}

function walkQuotes(quotes: Quote[], visit: (quote: Quote) => void) {
  for (const quote of quotes) visit(quote);
}

export async function enrichPeriodReturns(market: MarketId, groups: Quote[][]): Promise<void> {
  const unique = new Map<string, Quote>();
  for (const group of groups) {
    walkQuotes(group, (quote) => {
      if (!quote.symbol || quote.currency === "INDEX" || quote.currency === "POINT" || quote.currency === "PCT") return;
      const key = quote.id || quote.symbol;
      if (!unique.has(key)) unique.set(key, quote);
    });
  }
  const entries = [...unique.values()];
  const computed = await mapPool(entries, 10, async (quote) => ({
    key: quote.id || quote.symbol,
    returns: await returnsFor(market, quote),
  }));
  const byKey = new Map(computed.map((item) => [item.key, item.returns]));
  for (const group of groups) {
    walkQuotes(group, (quote) => {
      const found = byKey.get(quote.id || quote.symbol);
      if (!found) return;
      quote.change5dPct = found.change5dPct;
      quote.change20dPct = found.change20dPct;
    });
  }
}
