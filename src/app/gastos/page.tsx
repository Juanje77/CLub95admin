import Link from "next/link";
import GastosResumen from "../../components/GastosResumen";
import GastosClient, { type ConceptView, type ExtraView } from "../../components/GastosClient";
import Shell from "../../components/Shell";
import { monthLabel, shiftMonth, todayBA } from "../../domain/money";
import { requireAdmin } from "../../lib/auth";
import { db } from "../../lib/db";
import { expenseHistory, listExpenseAccounts, listExpenses, listExtraIncome, recurringStatus, type Category } from "../../services/expenses";

export const dynamic = "force-dynamic";

export default async function GastosPage({ searchParams }: { searchParams: Promise<{ mes?: string; concepto?: string; vista?: string; rango?: string }> }) {
  const user = await requireAdmin();
  const sp = await searchParams;
  const today = todayBA();
  const month = sp.mes && /^\d{4}-(0[1-9]|1[0-2])$/.test(sp.mes) ? sp.mes : today.slice(0, 7);
  const resumen = sp.vista === "resumen";
  const q = (m: string) => `/gastos?mes=${m}${resumen ? `&vista=resumen${sp.rango === "anio" ? "&rango=anio" : ""}` : ""}`;
  const header = (
    <>
      <div className="monthnav">
        <Link className="btn" href={q(shiftMonth(month, -1))} aria-label="Mes anterior">←</Link>
        <h1>Gastos · <span style={{ textTransform: "capitalize" }}>{monthLabel(month)}</span></h1>
        <Link className="btn" href={q(shiftMonth(month, 1))} aria-label="Mes siguiente">→</Link>
      </div>
      <nav className="seg" aria-label="Sección de gastos" style={{ margin: "6px 0 10px" }}>
        <Link href={`/gastos?mes=${month}`} aria-current={!resumen ? "page" : undefined} className="segl">Cargar gastos</Link>
        <Link href={`/gastos?mes=${month}&vista=resumen`} aria-current={resumen ? "page" : undefined} className="segl">Resumen</Link>
      </nav>
    </>
  );
  if (resumen) {
    return (
      <Shell user={user}>
        {header}
        <GastosResumen h={await expenseHistory(db, month, 12)} month={month} rango={sp.rango === "anio" ? "anio" : "mes"} />
      </Shell>
    );
  }
  const since = shiftMonth(month, -2) + "-01";
  const [{ rows }, recent, concepts, recurring, extra, accounts] = await Promise.all([
    listExpenses(db, { month, conceptId: sp.concepto || undefined }),
    db.expense.findMany({ where: { deletedAt: null, date: { gte: since } }, select: { conceptId: true } }),
    db.expenseConcept.findMany({ where: { deletedAt: null }, orderBy: { name: "asc" } }),
    recurringStatus(db, month),
    listExtraIncome(db, month),
    listExpenseAccounts(db),
  ]);
  const uses = new Map<string, number>();
  for (const e of recent) uses.set(e.conceptId, (uses.get(e.conceptId) ?? 0) + 1);
  const topConcepts = [...uses.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([id]) => id);
  const conceptViews: ConceptView[] = concepts.map((c) => ({ id: c.id, name: c.name, category: c.category as Category, active: c.active }));
  const extraViews: ExtraView[] = extra.map((e) => ({ id: e.id, date: e.date, concept: e.concept, amount: e.amount, note: e.note }));
  return (
    <Shell user={user}>
      {header}
      <GastosClient
        month={month}
        prevMonth={shiftMonth(month, -1)}
        nextMonth={shiftMonth(month, 1)}
        today={today}
        conceptFilter={sp.concepto ?? ""}
        concepts={conceptViews}
        rows={rows}
        recurring={recurring}
        extra={extraViews}
        topConcepts={topConcepts}
        accounts={accounts.map((a) => ({ key: a.key, label: a.label }))}
      />
    </Shell>
  );
}
