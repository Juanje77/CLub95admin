import Link from "next/link";
import GastosResumen from "../../components/GastosResumen";
import Shell from "../../components/Shell";
import { monthLabel, shiftMonth, todayBA } from "../../domain/money";
import { requireAdmin } from "../../lib/auth";
import { db } from "../../lib/db";
import { expenseHistory } from "../../services/expenses";

export const dynamic = "force-dynamic";

/** Sección propia: resumen de gastos tipo estado de resultados, del mes o de los últimos 12 meses. */
export default async function ResumenPage({ searchParams }: { searchParams: Promise<{ mes?: string; rango?: string }> }) {
  const user = await requireAdmin();
  const sp = await searchParams;
  const month = sp.mes && /^\d{4}-(0[1-9]|1[0-2])$/.test(sp.mes) ? sp.mes : todayBA().slice(0, 7);
  const rango = sp.rango === "anio" ? "anio" : "mes";
  const q = (m: string) => `/resumen?mes=${m}${rango === "anio" ? "&rango=anio" : ""}`;
  return (
    <Shell user={user}>
      <div className="monthnav">
        <Link className="btn" href={q(shiftMonth(month, -1))} aria-label="Mes anterior">←</Link>
        <h1>Resumen de gastos · <span style={{ textTransform: "capitalize" }}>{monthLabel(month)}</span></h1>
        <Link className="btn" href={q(shiftMonth(month, 1))} aria-label="Mes siguiente">→</Link>
      </div>
      <GastosResumen h={await expenseHistory(db, month, 12)} month={month} rango={rango} />
      <p className="muted" style={{ marginTop: 6 }}>Para cargar o corregir gastos, andá a <Link href={`/gastos?mes=${month}`}>Gastos</Link>.</p>
    </Shell>
  );
}
