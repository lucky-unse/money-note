import MoneyNoteApp from "@/components/MoneyNoteApp";
import { getBriefing } from "@/lib/briefing";
import { defaultMarketByKst } from "@/lib/kst";
import type { Briefing } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function Page() {
  const market = defaultMarketByKst();
  let initial: Briefing | null = null;
  try {
    initial = await getBriefing(market, false);
  } catch {
    initial = null;
  }
  return <MoneyNoteApp initialMarket={market} initialBriefing={initial} />;
}
