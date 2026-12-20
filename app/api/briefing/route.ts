import { NextRequest, NextResponse } from "next/server";
import { getBriefing } from "@/lib/briefing";
import type { MarketId } from "@/lib/types";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const MARKETS = new Set<MarketId>(["kr", "us", "crypto"]);

export async function GET(request: NextRequest) {
  const marketParam = request.nextUrl.searchParams.get("market") ?? "kr";
  const fresh = request.nextUrl.searchParams.get("fresh") === "1";
  if (!MARKETS.has(marketParam as MarketId)) {
    return NextResponse.json({ error: "market must be kr, us, or crypto" }, { status: 400 });
  }

  try {
    const data = await getBriefing(marketParam as MarketId, fresh);
    return NextResponse.json(data, {
      headers: {
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "briefing failed";
    return NextResponse.json(
      {
        error: message,
        market: marketParam,
        summary: [],
        volumeLeaders: [],
        flow: {
          filter: { label: "시장 필터", value: "—", detail: "" },
          volume: { label: "돈의 양", value: "—", detail: "" },
          direction: { label: "돈의 방향", value: "—", detail: "" },
          sentiment: { label: "돈의 심리", value: "—", detail: "" },
        },
        leadingSectors: [],
        sectors: [],
        movers: [],
        calendar: [],
        news: [],
        links: [],
        notes: ["시세를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요."],
        sources: [],
        stale: true,
      },
      { status: 502 },
    );
  }
}
