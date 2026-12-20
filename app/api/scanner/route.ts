import { NextRequest, NextResponse } from "next/server";
import { getScanner } from "@/lib/scanner";
import type { ScannerMarket } from "@/lib/scanner-types";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 10;

const MARKETS = new Set<ScannerMarket>(["kr", "kospi", "kosdaq", "us", "crypto"]);

export async function GET(request: NextRequest) {
  const marketParam = request.nextUrl.searchParams.get("market") ?? "us";
  const fresh = request.nextUrl.searchParams.get("fresh") === "1";
  if (!MARKETS.has(marketParam as ScannerMarket)) {
    return NextResponse.json({ error: "market must be us, kospi, kosdaq, kr, or crypto" }, { status: 400 });
  }

  try {
    const data = await getScanner(marketParam as ScannerMarket, fresh);
    return NextResponse.json(data, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "scanner failed";
    return NextResponse.json(
      {
        error: message,
        market: marketParam,
        scannedAt: new Date().toISOString(),
        scannedAtKst: "--:--",
        universeSize: 0,
        scannedCount: 0,
        items: [],
        notes: ["셋업 스캔에 실패했습니다. 잠시 후 다시 시도해 주세요."],
        stale: true,
      },
      { status: 502 },
    );
  }
}
