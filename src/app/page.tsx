import Link from "next/link";
import PlanillaGrid from "../components/PlanillaGrid";
import Shell, { loadAlerts } from "../components/Shell";
import { monthLabel, shiftMonth, todayBA } from "../domain/money";
import { requireUser } from "../lib/auth";
import { db } from "../lib/db";
import { isAdmin } from "../services/common";
import { getMonthGrid } from "../services/grid";

export const dynamic = "force-dynamic";

export default async function Home({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const today = todayBA();
  const month = sp.mes && /^\d{4}-(0[1-9]|1[0-2])$/.test(sp.mes) ? sp.mes : today.slice(0, 7);
  const [grid, alerts] = await Promise.all([getMonthGrid(db, month), loadAlerts(user)]);

  return (
    <Shell user={user} alertCount={alerts.length} wide>
      {alerts.length > 0 && (
        <Link href="/alertas" className={`alert ${alerts[0]!.severity} alertline`} style={{ display: "block", textDecoration: "none", color: "inherit" }}>
          <span className="alerttext">{alerts[0]!.message}</span>
          {alerts.length > 1 ? <b> · ver los {alerts.length} avisos →</b> : <b> →</b>}
        </Link>
      )}
      <PlanillaGrid
        grid={grid}
        viewer={{ id: user.id, isAdmin: isAdmin(user) }}
        prevMonth={shiftMonth(month, -1)}
        nextMonth={shiftMonth(month, 1)}
        monthLabel={monthLabel(month)}
      />
    </Shell>
  );
}
