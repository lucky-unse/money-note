import type { Candle } from "./candles";

export function sma(values: number[], period: number): number | null {
  if (values.length < period) return null;
  const slice = values.slice(-period);
  return slice.reduce((sum, value) => sum + value, 0) / period;
}

export function ema(values: number[], period: number): number | null {
  if (values.length < period) return null;
  const k = 2 / (period + 1);
  let current = values.slice(0, period).reduce((sum, value) => sum + value, 0) / period;
  for (let i = period; i < values.length; i += 1) {
    current = values[i] * k + current * (1 - k);
  }
  return current;
}

export function rsi(closes: number[], period = 14): number | null {
  if (closes.length < period + 1) return null;
  let gain = 0;
  let loss = 0;
  for (let i = 1; i <= period; i += 1) {
    const delta = closes[i] - closes[i - 1];
    if (delta >= 0) gain += delta;
    else loss -= delta;
  }
  gain /= period;
  loss /= period;
  for (let i = period + 1; i < closes.length; i += 1) {
    const delta = closes[i] - closes[i - 1];
    gain = (gain * (period - 1) + Math.max(delta, 0)) / period;
    loss = (loss * (period - 1) + Math.max(-delta, 0)) / period;
  }
  if (loss === 0) return 100;
  const rs = gain / loss;
  return 100 - 100 / (1 + rs);
}

export function atr(candles: Candle[], period = 14): number | null {
  if (candles.length < period + 1) return null;
  const ranges: number[] = [];
  for (let i = 1; i < candles.length; i += 1) {
    const prev = candles[i - 1].close;
    const high = candles[i].high;
    const low = candles[i].low;
    ranges.push(Math.max(high - low, Math.abs(high - prev), Math.abs(low - prev)));
  }
  if (ranges.length < period) return null;
  let current = ranges.slice(0, period).reduce((sum, value) => sum + value, 0) / period;
  for (let i = period; i < ranges.length; i += 1) {
    current = (current * (period - 1) + ranges[i]) / period;
  }
  return current;
}

export function highest(values: number[], period: number): number | null {
  if (values.length < period) return null;
  return Math.max(...values.slice(-period));
}

export function lowest(values: number[], period: number): number | null {
  if (values.length < period) return null;
  return Math.min(...values.slice(-period));
}

export function thirdFriday(year: number, monthIndex: number): Date {
  const first = new Date(Date.UTC(year, monthIndex, 1));
  const weekday = first.getUTCDay();
  const firstFriday = 1 + ((5 - weekday + 7) % 7);
  return new Date(Date.UTC(year, monthIndex, firstFriday + 14));
}

export function isNearMonthlyExpiry(time: number): boolean {
  const date = new Date(time);
  const expiry = thirdFriday(date.getUTCFullYear(), date.getUTCMonth());
  const diffDays = Math.abs(date.getTime() - expiry.getTime()) / 86400000;
  return diffDays <= 1.5;
}
