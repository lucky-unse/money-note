import { cached } from "./cache";
import {
  fetchBinanceCandles,
  fetchNaverCandles,
  fetchUpbitCandles,
  fetchYahooCandles,
  mapPool,
  type Candle,
} from "./candles";
import { parseNumber } from "./format";
import { fetchJson, settled } from "./http";
import { atr, ema, highest, isNearMonthlyExpiry, lowest, rsi, sma } from "./indicators";
import { formatKstHm } from "./kst";
import type { CautionKind, ScannerItem, ScannerResponse, ScoreBreakdown, SetupKind } from "./scanner-types";
import { CRYPTO_TAGS, KR_TAGS, cryptoTagsFor } from "./tags";
import type { ScannerMarket } from "./scanner-types";

const SCANNER_TTL_MS = 15 * 60 * 1000;

type UniverseItem = {
  symbol: string;
  name: string;
  sector: string;
  yahoo?: string;
  upbit?: string;
  binance?: string;
  krCode?: string;
};

const US_UNIVERSE: UniverseItem[] = [
  { symbol: "LLY", name: "Lilly (Eli)", sector: "Health Care" },
  { symbol: "NVO", name: "Novo Nordisk", sector: "Health Care" },
  { symbol: "UNH", name: "UnitedHealth", sector: "Health Care" },
  { symbol: "JNJ", name: "Johnson & Johnson", sector: "Health Care" },
  { symbol: "ABBV", name: "AbbVie", sector: "Health Care" },
  { symbol: "MRK", name: "Merck", sector: "Health Care" },
  { symbol: "NVDA", name: "NVIDIA", sector: "Tech/AI" },
  { symbol: "AMD", name: "AMD", sector: "Tech/AI" },
  { symbol: "AVGO", name: "Broadcom", sector: "Tech/AI" },
  { symbol: "AAPL", name: "Apple", sector: "Tech/AI" },
  { symbol: "MSFT", name: "Microsoft", sector: "Tech/AI" },
  { symbol: "GOOGL", name: "Alphabet", sector: "Tech/AI" },
  { symbol: "AMZN", name: "Amazon", sector: "Tech/AI" },
  { symbol: "META", name: "Meta", sector: "Tech/AI" },
  { symbol: "PLTR", name: "Palantir", sector: "Tech/AI" },
  { symbol: "CRM", name: "Salesforce", sector: "Tech/AI" },
  { symbol: "CAT", name: "Caterpillar", sector: "Industrials" },
  { symbol: "GE", name: "GE Aerospace", sector: "Industrials" },
  { symbol: "ETN", name: "Eaton", sector: "Industrials" },
  { symbol: "GEV", name: "GE Vernova", sector: "Industrials" },
  { symbol: "XOM", name: "Exxon Mobil", sector: "Energy" },
  { symbol: "CVX", name: "Chevron", sector: "Energy" },
  { symbol: "CEG", name: "Constellation Energy", sector: "Energy" },
  { symbol: "VST", name: "Vistra", sector: "Energy" },
  { symbol: "JPM", name: "JPMorgan", sector: "Financials" },
  { symbol: "V", name: "Visa", sector: "Financials" },
  { symbol: "MA", name: "Mastercard", sector: "Financials" },
  { symbol: "GS", name: "Goldman Sachs", sector: "Financials" },
  { symbol: "COST", name: "Costco", sector: "Consumer" },
  { symbol: "WMT", name: "Walmart", sector: "Consumer" },
  { symbol: "HD", name: "Home Depot", sector: "Consumer" },
  { symbol: "NKE", name: "Nike", sector: "Consumer" },
  { symbol: "LMT", name: "Lockheed Martin", sector: "Aerospace/Defense" },
  { symbol: "RKLB", name: "Rocket Lab", sector: "Aerospace/Quantum" },
  { symbol: "IONQ", name: "IonQ", sector: "Aerospace/Quantum" },
  { symbol: "RGTI", name: "Rigetti", sector: "Aerospace/Quantum" },
  { symbol: "SOFI", name: "SoFi", sector: "Small-cap/Fintech" },
  { symbol: "HOOD", name: "Robinhood", sector: "Small-cap/Fintech" },
];

function krItem(symbol: string, name: string, sector: string, board: "KS" | "KQ"): UniverseItem {
  return {
    symbol,
    name,
    sector: KR_TAGS[symbol]?.industry ?? sector,
    krCode: symbol,
    yahoo: `${symbol}.${board}`,
  };
}

const KOSPI_UNIVERSE: UniverseItem[] = [
  krItem("005930", "삼성전자", "반도체", "KS"),
  krItem("000660", "SK하이닉스", "반도체", "KS"),
  krItem("009150", "삼성전기", "전자부품", "KS"),
  krItem("009540", "HD한국조선해양", "조선", "KS"),
  krItem("329180", "HD현대중공업", "조선", "KS"),
  krItem("042660", "한화오션", "조선", "KS"),
  krItem("010140", "삼성중공업", "조선", "KS"),
  krItem("012450", "한화에어로스페이스", "방산", "KS"),
  krItem("047810", "한국항공우주", "방산", "KS"),
  krItem("079550", "LIG디펜스앤에어로스페이스", "방산", "KS"),
  krItem("064350", "현대로템", "방산", "KS"),
  krItem("034020", "두산에너빌리티", "전력기기", "KS"),
  krItem("267260", "HD현대일렉트릭", "전력기기", "KS"),
  krItem("010120", "LS ELECTRIC", "전력기기", "KS"),
  krItem("068270", "셀트리온", "바이오", "KS"),
  krItem("207940", "삼성바이오로직스", "바이오", "KS"),
  krItem("005380", "현대차", "자동차", "KS"),
  krItem("000270", "기아", "자동차", "KS"),
  krItem("012330", "현대모비스", "자동차부품", "KS"),
  krItem("105560", "KB금융", "은행", "KS"),
  krItem("055550", "신한지주", "은행", "KS"),
  krItem("086790", "하나금융지주", "은행", "KS"),
  krItem("035420", "NAVER", "인터넷", "KS"),
  krItem("035720", "카카오", "인터넷", "KS"),
  krItem("373220", "LG에너지솔루션", "2차전지", "KS"),
  krItem("006400", "삼성SDI", "2차전지", "KS"),
  krItem("003670", "포스코퓨처엠", "2차전지", "KS"),
  krItem("051910", "LG화학", "화학", "KS"),
];

const KOSDAQ_UNIVERSE: UniverseItem[] = [
  krItem("196170", "알테오젠", "바이오", "KQ"),
  krItem("028300", "HLB", "바이오", "KQ"),
  krItem("145020", "휴젤", "바이오", "KQ"),
  krItem("214150", "클래시스", "바이오", "KQ"),
  krItem("214450", "파마리서치", "바이오", "KQ"),
  krItem("298380", "에이비엘바이오", "바이오", "KQ"),
  krItem("141080", "리가켐바이오", "바이오", "KQ"),
  krItem("068760", "셀트리온제약", "제약", "KQ"),
  krItem("058470", "리노공업", "반도체", "KQ"),
  krItem("039030", "이오테크닉스", "반도체", "KQ"),
  krItem("240810", "원익IPS", "반도체", "KQ"),
  krItem("036930", "주성엔지니어링", "반도체", "KQ"),
  krItem("403870", "HPSP", "반도체", "KQ"),
  krItem("357780", "솔브레인", "반도체", "KQ"),
  krItem("086520", "에코프로", "2차전지", "KQ"),
  krItem("247540", "에코프로비엠", "2차전지", "KQ"),
  krItem("078600", "대주전자재료", "2차전지", "KQ"),
  krItem("277810", "레인보우로보틱스", "로봇", "KQ"),
  krItem("108490", "로보티즈", "로봇", "KQ"),
  krItem("090710", "휴림로봇", "로봇", "KQ"),
  krItem("053800", "안랩", "보안", "KQ"),
  krItem("035900", "JYP Ent.", "엔터", "KQ"),
  krItem("041510", "에스엠", "엔터", "KQ"),
  krItem("122870", "와이지엔터테인먼트", "엔터", "KQ"),
  krItem("263750", "펄어비스", "게임", "KQ"),
  krItem("293490", "카카오게임즈", "게임", "KQ"),
  krItem("095340", "ISC", "반도체", "KQ"),
  krItem("039200", "오스코텍", "바이오", "KQ"),
];

const KR_UNIVERSE: UniverseItem[] = [...KOSPI_UNIVERSE, ...KOSDAQ_UNIVERSE];

function isKrScannerMarket(market: ScannerMarket): boolean {
  return market === "kr" || market === "kospi" || market === "kosdaq";
}

const CRYPTO_NAMES: Record<string, string> = {
  BTC: "Bitcoin",
  ETH: "Ethereum",
  SOL: "Solana",
  XRP: "XRP",
  ADA: "Cardano",
  AVAX: "Avalanche",
  SUI: "Sui",
  DOGE: "Dogecoin",
  LINK: "Chainlink",
  DOT: "Polkadot",
  NEAR: "NEAR",
  APT: "Aptos",
  ARB: "Arbitrum",
  OP: "Optimism",
  UNI: "Uniswap",
  AAVE: "Aave",
  ONDO: "Ondo",
  TAO: "Bittensor",
  RENDER: "Render",
  FIL: "Filecoin",
  ATOM: "Cosmos",
  BCH: "Bitcoin Cash",
  ETC: "Ethereum Classic",
  HBAR: "Hedera",
  INJ: "Injective",
  SEI: "Sei",
  TIA: "Celestia",
  STX: "Stacks",
  IMX: "Immutable",
  POL: "Polygon",
};

const CRYPTO_UNIVERSE: UniverseItem[] = Object.keys(CRYPTO_NAMES).map((symbol) => ({
  symbol,
  name: CRYPTO_NAMES[symbol],
  sector: CRYPTO_TAGS[symbol]?.theme ?? cryptoTagsFor(symbol).theme,
  upbit: `KRW-${symbol}`,
  binance: `${symbol}USDT`,
}));

function roundPrice(value: number, market: ScannerMarket, currency: ScannerItem["currency"]): number {
  if (isKrScannerMarket(market) || currency === "KRW") return Math.round(value);
  if (currency === "USDT") {
    if (value >= 1000) return Math.round(value * 100) / 100;
    if (value >= 1) return Math.round(value * 10000) / 10000;
    if (value >= 0.01) return Math.round(value * 1e6) / 1e6;
    return Math.round(value * 1e8) / 1e8;
  }
  return Math.round(value * 100) / 100;
}

function classify(candles: Candle[], market: ScannerMarket, currency: ScannerItem["currency"]): {
  setups: SetupKind[];
  cautions: CautionKind[];
  score: number;
  entry: number;
  target: number;
  stop: number;
  rewardRisk: number;
  riskPct: number;
  lastClose: number;
  changePct: number | null;
  avgVolume: number;
  relVolume: number;
  rsi14: number;
  uptrend: boolean;
  nearEma10: boolean;
} | null {
  if (candles.length < 55) return null;
  const closes = candles.map((c) => c.close);
  const highs = candles.map((c) => c.high);
  const lows = candles.map((c) => c.low);
  const volumes = candles.map((c) => c.volume);
  const last = candles[candles.length - 1];
  const prev = candles[candles.length - 2];
  const sma20 = sma(closes, 20);
  const sma50 = sma(closes, 50);
  const ema10 = ema(closes, 10);
  const atr14 = atr(candles, 14);
  const rsi14 = rsi(closes, 14);
  const high20 = highest(highs.slice(0, -1), 20) ?? highest(highs, 20);
  const low20 = lowest(lows, 20);
  const avgVolume = sma(volumes.slice(0, -1), 20) ?? sma(volumes, 20);
  if (sma20 == null || sma50 == null || ema10 == null || atr14 == null || rsi14 == null || high20 == null || low20 == null || avgVolume == null) {
    return null;
  }

  const relVolume = avgVolume > 0 ? last.volume / avgVolume : 1;
  const setups: SetupKind[] = [];
  const nearSma20 = Math.abs(last.close - sma20) <= atr14 * 0.8;
  const uptrend = last.close > sma50 && sma20 >= sma50 * 0.995;
  if (uptrend && last.close <= sma20 * 1.02 && last.close >= sma20 - atr14 && rsi14 >= 38 && rsi14 <= 62) {
    setups.push("추세 눌림목");
  }
  if (last.close < high20 && (high20 - last.close) / last.close <= 0.025 && last.close > sma20) {
    setups.push("돌파 직전");
  }
  if (last.close > high20 && relVolume >= 1.15) {
    setups.push("박스권 돌파");
  }
  if (nearSma20 && last.close >= sma20 * 0.985 && sma20 > (sma(closes.slice(0, -5), 20) ?? sma20) && rsi14 >= 40) {
    setups.push("20일선 지지");
  }
  const prevRsi = rsi(closes.slice(0, -1), 14);
  if (rsi14 <= 38 && last.close > prev.close && (prevRsi == null || rsi14 >= prevRsi)) {
    setups.push("과매도 반등");
  }
  if (!setups.length) {
    if (rsi14 <= 42 && last.close >= prev.close) setups.push("과매도 반등");
    else if (last.close >= high20 * 0.985) setups.push(last.close > high20 ? "박스권 돌파" : "돌파 직전");
    else if (Math.abs(last.close - sma20) / last.close <= 0.03) setups.push("20일선 지지");
    else if (last.close > sma20) setups.push("추세 눌림목");
  }
  if (!setups.length) return null;

  const cautions: CautionKind[] = [];
  if (market === "us" && isNearMonthlyExpiry(last.time) && relVolume >= 1.4) cautions.push("만기 거래량");
  if (relVolume >= 2) cautions.push("거래량 급증");
  const atrPct = atr14 / last.close;
  if (atrPct >= 0.035) cautions.push("변동성 확대");
  if (rsi14 >= 72) cautions.push("과열 주의");

  const swingLow = lowest(lows, 8) ?? last.low;
  const entry = last.close;
  let stop = Math.min(swingLow, entry - atr14 * 1.15);
  if (stop >= entry) stop = entry - atr14;
  const risk = entry - stop;
  if (risk <= 0) return null;
  const target = entry + Math.max(risk * 2.2, atr14 * 2.4);
  const rewardRisk = (target - entry) / risk;
  const riskPct = (risk / entry) * 100;

  let score = 48;
  if (uptrend) score += 12;
  if (setups.includes("추세 눌림목")) score += 10;
  if (setups.includes("박스권 돌파")) score += 9;
  if (setups.includes("돌파 직전")) score += 7;
  if (setups.includes("20일선 지지")) score += 6;
  if (setups.includes("과매도 반등")) score += 5;
  if (rsi14 >= 45 && rsi14 <= 65) score += 6;
  if (relVolume >= 1.1 && relVolume < 2.4) score += 4;
  if (rewardRisk >= 2) score += 5;
  if (cautions.includes("과열 주의")) score -= 8;
  if (cautions.includes("변동성 확대")) score -= 4;
  score = Math.max(1, Math.min(99, score));

  return {
    setups,
    cautions,
    score: Math.round(score * 10) / 10,
    entry: roundPrice(entry, market, currency),
    target: roundPrice(target, market, currency),
    stop: roundPrice(stop, market, currency),
    rewardRisk: Math.round(rewardRisk * 100) / 100,
    riskPct: Math.round(riskPct * 10) / 10,
    lastClose: last.close,
    changePct: prev.close ? ((last.close - prev.close) / prev.close) * 100 : null,
    avgVolume,
    relVolume,
    rsi14,
    uptrend,
    nearEma10: Math.abs(last.close - ema10) <= atr14,
  };
}

function buildScoreDetail(
  setup: NonNullable<ReturnType<typeof classify>>,
  scoreLabel?: string,
): { reasons: string[]; scoreBreakdown: ScoreBreakdown[] } {
  const breakdown: ScoreBreakdown[] = [{ label: "기본 점수", points: 48, maxPoints: 48 }];
  const reasons: string[] = [];
  if (setup.uptrend) {
    breakdown.push({ label: "20·50일선 정배열", points: 12, maxPoints: 12 });
    reasons.push("20·50일선 정배열");
  }
  if (setup.nearEma10) reasons.push("10일선 부근");
  const setupPoints: Record<SetupKind, number> = {
    "추세 눌림목": 10,
    "박스권 돌파": 9,
    "돌파 직전": 7,
    "20일선 지지": 6,
    "과매도 반등": 5,
  };
  for (const name of setup.setups) {
    breakdown.push({ label: name, points: setupPoints[name], maxPoints: setupPoints[name] });
    reasons.push(name);
  }
  reasons.push(`RSI ${setup.rsi14.toFixed(0)}`);
  if (setup.rsi14 >= 45 && setup.rsi14 <= 65) {
    breakdown.push({ label: "RSI 안정 구간", points: 6, maxPoints: 6 });
  }
  if (setup.relVolume >= 1.1 && setup.relVolume < 2.4) {
    breakdown.push({ label: "거래량 확인", points: 4, maxPoints: 4 });
    reasons.push(`거래량 ${setup.relVolume.toFixed(1)}배`);
  } else {
    reasons.push(`거래량 ${setup.relVolume.toFixed(1)}배`);
  }
  if (setup.rewardRisk >= 2) {
    breakdown.push({ label: "손익비 2R 이상", points: 5, maxPoints: 5 });
  }
  reasons.push(`손익비 ${setup.rewardRisk.toFixed(2)}R`);
  if (setup.cautions.includes("과열 주의")) {
    breakdown.push({ label: "과열 주의", points: -8, maxPoints: 0 });
  }
  if (setup.cautions.includes("변동성 확대")) {
    breakdown.push({ label: "변동성 확대", points: -4, maxPoints: 0 });
  }
  if (scoreLabel) reasons.push(scoreLabel);
  return { reasons, scoreBreakdown: breakdown };
}

function liquidityScore(
  avgVolume: number,
  lastClose: number,
  market: ScannerMarket,
  currency: ScannerItem["currency"],
): string {
  const notional = avgVolume * lastClose;
  let score = 4;
  if (market === "crypto") {
    if (currency === "USDT") {
      if (notional >= 1e9) score = 10;
      else if (notional >= 3e8) score = 9;
      else if (notional >= 1e8) score = 8;
      else if (notional >= 3e7) score = 7;
      else if (notional >= 1e7) score = 6;
      else score = 5;
    } else if (notional >= 5e10) score = 10;
    else if (notional >= 2e10) score = 9;
    else if (notional >= 8e9) score = 8;
    else if (notional >= 3e9) score = 7;
    else if (notional >= 1e9) score = 6;
    else score = 5;
    return `유동성 ${score}/10`;
  }
  if (notional >= 2e9) score = 10;
  else if (notional >= 8e8) score = 9;
  else if (notional >= 3e8) score = 8;
  else if (notional >= 1e8) score = 7;
  else if (notional >= 3e7) score = 6;
  else score = 5;
  return `유동성 ${score}/10`;
}

async function krFinancialScore(code: string): Promise<string | null> {
  const data = await settled(
    fetchJson<{ totalInfos?: Array<{ code?: string; value?: string }> }>(
      `https://m.stock.naver.com/api/stock/${code}/integration`,
      { timeoutMs: 4500, headers: { Referer: "https://m.stock.naver.com/" } },
    ),
  );
  if (!data?.totalInfos?.length) return null;
  const map = new Map(data.totalInfos.map((item) => [item.code ?? "", item.value ?? ""]));
  const metric = (value: string | undefined) => parseNumber((value ?? "").replace(/[^0-9.+-]/g, ""));
  const per = metric(map.get("per"));
  const pbr = metric(map.get("pbr"));
  const eps = metric(map.get("eps"));
  const div = metric(map.get("dividendYieldRatio"));
  if (per == null && pbr == null && eps == null) return null;
  let score = 4;
  if (eps != null && eps > 0) score += 2;
  if (per != null && per > 0 && per <= 12) score += 3;
  else if (per != null && per > 0 && per <= 25) score += 2;
  else if (per != null && per > 0) score += 1;
  if (pbr != null && pbr > 0 && pbr <= 1.5) score += 3;
  else if (pbr != null && pbr > 0 && pbr <= 3) score += 2;
  else if (pbr != null && pbr > 0) score += 1;
  if (div != null && div >= 2) score += 2;
  else if (div != null && div > 0) score += 1;
  return `재무 ${Math.min(14, score)}/14`;
}

async function loadCandles(
  item: UniverseItem,
  market: ScannerMarket,
): Promise<{ candles: Candle[]; currency: ScannerItem["currency"] } | null> {
  try {
    if (market === "us") return { candles: await fetchYahooCandles(item.symbol), currency: "USD" };
    if (isKrScannerMarket(market)) {
      try {
        return { candles: await fetchNaverCandles(item.krCode ?? item.symbol), currency: "KRW" };
      } catch {
        if (item.yahoo) return { candles: await fetchYahooCandles(item.yahoo), currency: "KRW" };
        throw new Error("KR candles failed");
      }
    }
    try {
      return {
        candles: await fetchBinanceCandles(item.binance ?? `${item.symbol}USDT`),
        currency: "USDT",
      };
    } catch {
      return {
        candles: await fetchUpbitCandles(item.upbit ?? `KRW-${item.symbol}`),
        currency: "KRW",
      };
    }
  } catch {
    return null;
  }
}

async function scanMarket(market: ScannerMarket): Promise<ScannerResponse> {
  const universe =
    market === "us"
      ? US_UNIVERSE
      : market === "kospi"
        ? KOSPI_UNIVERSE
        : market === "kosdaq"
          ? KOSDAQ_UNIVERSE
          : market === "kr"
            ? KR_UNIVERSE
            : CRYPTO_UNIVERSE;
  const loaded = await mapPool(universe, 10, async (item) => {
    const loadedCandles = await loadCandles(item, market);
    return { item, loadedCandles };
  });

  const scored: Array<ScannerItem & { avgVolume: number }> = [];
  let scannedCount = 0;
  for (const row of loaded) {
    if (!row.loadedCandles) continue;
    scannedCount += 1;
    const { candles, currency } = row.loadedCandles;
    const setup = classify(candles, market, currency);
    if (!setup) continue;
    const last = candles[candles.length - 1];
    const sector =
      market === "us"
        ? row.item.sector
        : isKrScannerMarket(market)
          ? KR_TAGS[row.item.symbol]?.industry ?? row.item.sector
          : CRYPTO_TAGS[row.item.symbol]?.theme ?? row.item.sector;
    const scoreLabel = liquidityScore(setup.avgVolume, setup.lastClose, market, currency);
    const detail = buildScoreDetail(setup, scoreLabel);
    scored.push({
      id: `${market}:${row.item.symbol}`,
      market,
      symbol: row.item.symbol,
      name: row.item.name,
      score: setup.score,
      setups: setup.setups,
      cautions: setup.cautions,
      entry: setup.entry,
      target: setup.target,
      stop: setup.stop,
      rewardRisk: setup.rewardRisk,
      riskPct: setup.riskPct,
      sector: market === "us" ? row.item.sector : sector,
      scoreLabel,
      reasons: detail.reasons,
      scoreBreakdown: detail.scoreBreakdown,
      currency,
      lastClose: setup.lastClose,
      changePct: setup.changePct,
      asOf: new Date(last.time).toISOString(),
      avgVolume: setup.avgVolume,
    });
  }

  scored.sort((a, b) => b.score - a.score || (b.changePct ?? 0) - (a.changePct ?? 0));
  const top = scored.slice(0, 12);

  if (isKrScannerMarket(market)) {
    await mapPool(top, 6, async (item) => {
      const label = await krFinancialScore(item.symbol);
      if (label) {
        item.scoreLabel = label;
        item.reasons = item.reasons.map((reason) => (reason.startsWith("유동성 ") ? label : reason));
        if (!item.reasons.includes(label)) item.reasons.push(label);
      }
      return item;
    });
  }

  const storedAt = Date.now();
  return {
    market,
    scannedAt: new Date(storedAt).toISOString(),
    scannedAtKst: formatKstHm(storedAt),
    universeSize: universe.length,
    scannedCount,
    items: top.map(({ avgVolume: _avg, ...item }) => item),
    notes: [
      "셋업은 최근 일봉 60~120개의 SMA·EMA·ATR·RSI·거래량으로 계산합니다.",
      market === "us"
        ? "미장 재무 원천이 제한되어 확인 가능한 유동성 점수만 표시합니다."
        : isKrScannerMarket(market)
          ? "코스피·코스닥 재무 점수는 네이버 금융 PER·PBR·EPS·배당 지표로 계산합니다."
          : "코인 셋업은 바이낸스 USDT 일봉을 우선 사용하며, 가격 통화는 실제 캔들 통화와 일치합니다.",
    ],
  };
}

export async function getScanner(market: ScannerMarket, fresh = false): Promise<ScannerResponse> {
  const result = await cached(`scanner:${market}`, SCANNER_TTL_MS, () => scanMarket(market), {
    fresh,
    minFreshMs: 20_000,
  });
  return { ...result.data, stale: result.stale };
}
