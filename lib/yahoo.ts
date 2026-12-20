import { formatUsdVolume, parseNumber } from "./format";
import { fetchJson, settled } from "./http";
import type { Quote } from "./types";

type SparkMeta = {
  currency?: string;
  symbol?: string;
  shortName?: string;
  regularMarketPrice?: number;
  regularMarketChangePercent?: number;
  regularMarketVolume?: number;
  chartPreviousClose?: number;
  previousClose?: number;
  regularMarketTime?: number;
};

type SparkResponse = {
  spark?: {
    result?: Array<{
      symbol?: string;
      response?: Array<{ meta?: SparkMeta }>;
    }>;
  };
};

type ChartResponse = {
  chart?: {
    result?: Array<{ meta?: SparkMeta }>;
  };
};

const YAHOO_HOSTS = [
  "https://query1.finance.yahoo.com",
  "https://query2.finance.yahoo.com",
];

function quoteFromMeta(meta: SparkMeta, fallbackName?: string, href?: string): Quote {
  const price = parseNumber(meta.regularMarketPrice);
  const prev = parseNumber(meta.chartPreviousClose) ?? parseNumber(meta.previousClose);
  const changePct = parseNumber(meta.regularMarketChangePercent);
  const change =
    price != null && prev != null
      ? price - prev
      : price != null && changePct != null
        ? price - price / (1 + changePct / 100)
        : null;
  const symbol = meta.symbol ?? "";
  return {
    id: symbol,
    name: fallbackName || meta.shortName || symbol,
    symbol,
    price,
    change,
    changePct,
    currency: meta.currency === "KRW" ? "KRW" : meta.currency === "USD" ? "USD" : "INDEX",
    href,
    volumeLabel:
      meta.regularMarketVolume != null && price != null
        ? formatUsdVolume(meta.regularMarketVolume * price)
        : undefined,
    hint: meta.regularMarketVolume != null && price != null ? String(meta.regularMarketVolume * price) : undefined,
  };
}

async function sparkChunk(symbols: string[]): Promise<Quote[]> {
  const joined = symbols.map(encodeURIComponent).join(",");
  let lastError: unknown;
  for (const host of YAHOO_HOSTS) {
    try {
      const data = await fetchJson<SparkResponse>(
        `${host}/v7/finance/spark?symbols=${joined}&range=1d&interval=1d`,
      );
      const rows = data.spark?.result ?? [];
      return rows
        .map((row) => {
          const meta = row.response?.[0]?.meta;
          if (!meta) return null;
          return quoteFromMeta({ ...meta, symbol: meta.symbol || row.symbol });
        })
        .filter((q): q is Quote => Boolean(q));
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Yahoo spark failed");
}

async function chartOne(symbol: string): Promise<Quote | null> {
  for (const host of YAHOO_HOSTS) {
    const data = await settled(
      fetchJson<ChartResponse>(
        `${host}/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=5d`,
      ),
    );
    const meta = data?.chart?.result?.[0]?.meta;
    if (meta) return quoteFromMeta({ ...meta, symbol: meta.symbol || symbol });
  }
  return null;
}

export async function fetchYahooQuotes(
  symbols: string[],
  names?: Record<string, string>,
): Promise<Quote[]> {
  const unique = [...new Set(symbols)];
  const chunks: string[][] = [];
  for (let i = 0; i < unique.length; i += 18) chunks.push(unique.slice(i, i + 18));

  const collected: Quote[] = [];
  for (const chunk of chunks) {
    const spark = await settled(sparkChunk(chunk));
    if (spark && spark.length) {
      collected.push(...spark);
      const got = new Set(spark.map((q) => q.symbol));
      const missing = chunk.filter((s) => !got.has(s));
      if (missing.length) {
        const extras = await Promise.all(missing.map((s) => chartOne(s)));
        collected.push(...extras.filter((q): q is Quote => Boolean(q)));
      }
    } else {
      const extras = await Promise.all(chunk.map((s) => chartOne(s)));
      collected.push(...extras.filter((q): q is Quote => Boolean(q)));
    }
  }

  const bySymbol = new Map(collected.map((q) => [q.symbol, q]));
  return unique.map((symbol) => {
    const found = bySymbol.get(symbol);
    if (!found) {
      return {
        id: symbol,
        name: names?.[symbol] ?? symbol,
        symbol,
        price: null,
        change: null,
        changePct: null,
      };
    }
    return {
      ...found,
      name: names?.[symbol] ?? found.name,
      id: symbol,
    };
  });
}

export async function fetchUsdKrw(): Promise<number | null> {
  const quotes = await fetchYahooQuotes(["KRW=X"]);
  return quotes[0]?.price ?? null;
}

export async function fetchYahooSmaGap(symbol: string): Promise<{ last: number; sma20: number; gapPct: number } | null> {
  for (const host of YAHOO_HOSTS) {
    const data = await settled(
      fetchJson<{
        chart?: { result?: Array<{ indicators?: { quote?: Array<{ close?: Array<number | null> }> } }> };
      }>(`${host}/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=3mo`),
    );
    const closes = (data?.chart?.result?.[0]?.indicators?.quote?.[0]?.close ?? []).filter(
      (value): value is number => typeof value === "number" && Number.isFinite(value),
    );
    if (closes.length >= 20) {
      const last = closes[closes.length - 1];
      const sma20 = closes.slice(-20).reduce((sum, value) => sum + value, 0) / 20;
      return { last, sma20, gapPct: ((last - sma20) / sma20) * 100 };
    }
  }
  return null;
}
