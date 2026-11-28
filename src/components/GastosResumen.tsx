import Link from "next/link";
import { formatARS, monthLabel } from "../domain/money";
import type { Category, ExpenseHistory } from "../services/expenses";
import { HBars } from "./Charts";

const CAT_LABEL: Record<Category, string> = { ESTRUCTURA: "Gastos de estructura", VARIABLE: "Gastos variables", INVERSION: "Inversiones", REPOSICION: "Reposición de mercadería" };
const CAT_ORDER: Category[] = ["ESTRUCTURA", "VARIABLE", "INVERSION", "REPOSICION"];
const MES_CORTO = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const short = (m: string) => `${MES_CORTO[Number(m.slice(5, 7)) - 1]} ${m.slice(2, 4)}`;
const cell = (n: number) => (n === 0 ? <span className="muted">–</span> : formatARS(n));

/**
 * Resumen de gastos armado como un estado de resultados: categorías con sus conceptos, subtotal por categoría y total.
 * Vista "mes": el mes contra el anterior y la variación. Vista "12 meses": una columna por mes, total y promedio.
 */
export default function GastosResumen({ h, month, rango }: { h: ExpenseHistory; month: string; rango: "mes" | "anio" }) {
  const n = h.months.length;
  const cols = rango === "mes" ? [n - 2, n - 1] : h.months.map((_, i) => i);
  const val = (perMonth: number[], i: number) => perMonth[i] ?? 0;
  const catPer = (c: Category) => h.months.map((m) => m.byCategory[c]);
  const totPer = h.months.map((m) => m.total);
  const cur = h.months[n - 1]!;
  const prev = h.months[n - 2]!;
  const variation = (a: number, b: number) => {
    const d = a - b;
    if (d === 0) return <span className="muted">–</span>;
    return <span className={d > 0 ? "errc" : "okc"}>{d > 0 ? "+" : "−"}{formatARS(Math.abs(d))}{b > 0 ? ` (${d > 0 ? "+" : "−"}${Math.round((Math.abs(d) / b) * 100)}%)` : ""}</span>;
  };
  const extraCols = rango === "mes" ? 1 : 2; // variación | total + promedio
  const tail = (per: number[], bold = false) => {
    const B = ({ children }: { children: React.ReactNode }) => (bold ? <b>{children}</b> : <>{children}</>);
    if (rango === "mes") return <td className="r"><B>{variation(val(per, n - 1), val(per, n - 2))}</B></td>;
    const total = per.reduce((s, x) => s + x, 0);
    const withData = per.filter((x) => x > 0).length;
    return (
      <>
        <td className="r tot"><B>{cell(total)}</B></td>
        <td className="r"><B>{cell(withData ? Math.round(total / withData) : 0)}</B></td>
      </>
    );
  };

  return (
    <>
      <nav className="seg" aria-label="Período del resumen" style={{ margin: "6px 0 10px", maxWidth: 520 }}>
        <Link href={`/gastos?mes=${month}&vista=resumen`} aria-current={rango === "mes" ? "page" : undefined} className="segl">Mes ({monthLabel(month)})</Link>
        <Link href={`/gastos?mes=${month}&vista=resumen&rango=anio`} aria-current={rango === "anio" ? "page" : undefined} className="segl">Últimos 12 meses</Link>
      </nav>

      <div className="kpis">
        {rango === "mes" ? (
          <>
            <div className="card"><div className="muted">Total de {monthLabel(month)}</div><div className="num big2">{formatARS(cur.total)}</div></div>
            <div className="card"><div className="muted">Mes anterior</div><div className="num big2">{formatARS(prev.total)}</div></div>
            <div className="card"><div className="muted">Variación</div><div className="num big2">{variation(cur.total, prev.total)}</div></div>
            <div className="card"><div className="muted">Promedio 12 meses</div><div className="num big2">{formatARS(h.average)}</div></div>
          </>
        ) : (
          <>
            <div className="card"><div className="muted">Total 12 meses</div><div className="num big2">{formatARS(h.total)}</div></div>
            <div className="card"><div className="muted">Promedio mensual</div><div className="num big2">{formatARS(h.average)}</div></div>
            <div className="card"><div className="muted">Estructura</div><div className="num big2">{formatARS(h.byCategory.ESTRUCTURA)}</div></div>
            <div className="card"><div className="muted">Variables</div><div className="num big2">{formatARS(h.byCategory.VARIABLE)}</div></div>
          </>
        )}
      </div>

      <h2>Estado de gastos {rango === "mes" ? `· ${monthLabel(month)}` : `· ${monthLabel(h.months[0]!.month)} a ${monthLabel(month)}`}</h2>
      <div className="card" style={{ padding: 0 }}>
        <div style={{ overflowX: "auto" }}>
          <table className="eerr" aria-label="Estado de gastos">
            <thead>
              <tr>
                <th>Concepto</th>
                {cols.map((i) => <th key={i} className="r">{rango === "mes" ? monthLabel(h.months[i]!.month) : short(h.months[i]!.month)}</th>)}
                {rango === "mes" ? <th className="r">Variación</th> : <><th className="r">Total</th><th className="r">Promedio</th></>}
              </tr>
            </thead>
            <tbody>
              {CAT_ORDER.map((c) => {
                const items = h.byConcept.filter((x) => x.category === c && cols.some((i) => (x.perMonth[i] ?? 0) > 0));
                const per = catPer(c);
                return (
                  <CatBlock key={c}>
                    <tr className="sec"><td colSpan={1 + cols.length + extraCols}>{CAT_LABEL[c]}</td></tr>
                    {items.map((x) => (
                      <tr key={x.concept}>
                        <td className="sub">{x.concept}</td>
                        {cols.map((i) => <td key={i} className="r">{cell(val(x.perMonth, i))}</td>)}
                        {tail(x.perMonth)}
                      </tr>
                    ))}
                    {items.length === 0 && <tr><td className="sub muted" colSpan={1 + cols.length + extraCols}>Sin gastos</td></tr>}
                    <tr className="subtot">
                      <td>Total {CAT_LABEL[c].toLowerCase()}</td>
                      {cols.map((i) => <td key={i} className="r">{cell(per[i]!)}</td>)}
                      {tail(per, true)}
                    </tr>
                  </CatBlock>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="grand">
                <td>TOTAL GASTOS</td>
                {cols.map((i) => <td key={i} className="r">{formatARS(totPer[i]!)}</td>)}
                {tail(totPer, true)}
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
      <p className="muted" style={{ marginTop: 6 }}>
        Para ver los gastos contra los ingresos y el resultado del mes, mirá el <Link href={`/panel?mes=${month}`}>Panel del dueño</Link>.
      </p>

      {rango === "anio" && (
        <>
          <h2>Gastos por mes</h2>
          <div className="card">
            <HBars ariaLabel="Total de gastos por mes" items={h.months.map((m) => ({ label: short(m.month), value: m.total }))} />
          </div>
        </>
      )}
    </>
  );
}

function CatBlock({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
