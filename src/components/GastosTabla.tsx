"use client";
import { useEffect, useRef, useState } from "react";
import { removeExpense, saveExpenseRowAction } from "../app/actions";
import { formatARS } from "../domain/money";
import type { ExpenseListRow } from "../services/expenses";
import { useAction } from "./useAction";

const num = (s: string) => Number(s.replace(/[^\d]/g, "")) || 0;
const miles = (n: number) => n.toLocaleString("es-AR");
/** En la tabla alcanza con el nombre de la cuenta ("Brubank Juan"), sin el "Cuenta de Juan · " del frente. */
const short = (label: string) => label.split(" · ").pop() ?? label;
const ACCOUNT_MEMORY = "c95.expenseAccount";

interface Acc { key: string; label: string }
interface RowState { date: string; concept: string; amount: string; accountKey: string; description: string }

/**
 * Carga de gastos como en la planilla: una fila por gasto con fecha, concepto, monto, de dónde se pagó y detalle.
 * La primera fila es para cargar (Enter guarda y deja lista la siguiente, con la misma fecha y cuenta); las demás se corrigen ahí mismo.
 * El concepto se escribe: si no existe, se crea solo.
 */
export default function GastosTabla({ rows, concepts, accounts, today, preset }: { rows: ExpenseListRow[]; concepts: string[]; accounts: Acc[]; today: string; preset?: { concept: string; amount: string; n: number } }) {
  const { pending, run, toast } = useAction();
  const firstAcc = accounts[0]?.key ?? "";
  const [draft, setDraft] = useState<RowState>({ date: today, concept: "", amount: "", accountKey: firstAcc, description: "" });
  const conceptRef = useRef<HTMLInputElement>(null);
  const amountRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    try {
      const k = localStorage.getItem(ACCOUNT_MEMORY);
      if (k && accounts.some((a) => a.key === k)) setDraft((d) => ({ ...d, accountKey: k }));
    } catch { /* sin almacenamiento: queda la primera cuenta */ }
  }, [accounts]);

  // Un gasto fijo pendiente se manda a la fila de carga con su concepto y monto.
  useEffect(() => {
    if (!preset || preset.n === 0) return;
    setDraft((d) => ({ ...d, concept: preset.concept, amount: preset.amount }));
    amountRef.current?.focus();
    // Solo cuando se pide cargar otro gasto fijo (cambia `n`), no en cada dibujo de la página.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preset?.n]);

  const add = () => {
    if (!draft.concept.trim() || num(draft.amount) <= 0 || !draft.accountKey) return;
    try { localStorage.setItem(ACCOUNT_MEMORY, draft.accountKey); } catch { /* ignorar */ }
    run(() => saveExpenseRowAction({ ...draft, amount: num(draft.amount) }), () => {
      setDraft((d) => ({ ...d, concept: "", amount: "", description: "" }));
      conceptRef.current?.focus();
    });
  };
  const onEnter = (e: React.KeyboardEvent) => { if (e.key === "Enter") { e.preventDefault(); add(); } };
  const total = rows.reduce((s, r) => s + r.amount, 0);

  return (
    <div className="card" style={{ padding: 0 }}>
      <datalist id="conceptos-gasto">{concepts.map((c) => <option key={c} value={c} />)}</datalist>
      <div style={{ overflowX: "auto" }}>
        <table className="gtable" aria-label="Gastos del mes">
          <thead>
            <tr><th>Fecha</th><th>Concepto</th><th className="r">Monto</th><th>Pagado con</th><th>Detalle</th><th aria-label="Acciones" /></tr>
          </thead>
          <tbody>
            <tr className="newrow">
              <td data-label="Fecha"><input type="date" aria-label="Fecha del gasto nuevo" value={draft.date} max={today} onChange={(e) => setDraft({ ...draft, date: e.target.value })} onKeyDown={onEnter} /></td>
              <td data-label="Concepto"><input ref={conceptRef} list="conceptos-gasto" aria-label="Concepto del gasto nuevo" placeholder="Ej.: LUZ" value={draft.concept} onChange={(e) => setDraft({ ...draft, concept: e.target.value })} onKeyDown={onEnter} /></td>
              <td data-label="Monto"><input ref={amountRef} className="r" inputMode="numeric" aria-label="Monto del gasto nuevo" placeholder="0" value={draft.amount} onChange={(e) => setDraft({ ...draft, amount: e.target.value })} onKeyDown={onEnter} /></td>
              <td data-label="Pagado con">
                <select aria-label="Con qué se pagó el gasto nuevo" value={draft.accountKey} onChange={(e) => setDraft({ ...draft, accountKey: e.target.value })} onKeyDown={onEnter}>
                  {accounts.map((a) => <option key={a.key} value={a.key} title={a.label}>{short(a.label)}</option>)}
                </select>
              </td>
              <td data-label="Detalle"><input aria-label="Detalle del gasto nuevo" placeholder="(opcional)" value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} onKeyDown={onEnter} /></td>
              <td className="addcell"><button className="btn primary" type="button" disabled={pending || !draft.concept.trim() || num(draft.amount) <= 0} onClick={add}>Agregar</button></td>
            </tr>
            {rows.map((r) => <EditRow key={`${r.id}-${r.date}-${r.concept}-${r.amount}-${r.accountKey}-${r.description}`} r={r} accounts={accounts} today={today} pending={pending} run={run} />)}
            {rows.length === 0 && <tr><td colSpan={6} className="muted" style={{ padding: 10 }}>Todavía no hay gastos este mes.</td></tr>}
          </tbody>
          {rows.length > 0 && (
            <tfoot>
              <tr><td colSpan={2}><b>Total ({rows.length})</b></td><td className="r num"><b>{formatARS(total)}</b></td><td colSpan={3} /></tr>
            </tfoot>
          )}
        </table>
      </div>
      <p className="muted" style={{ margin: 0, padding: "8px 12px" }}>Escribí y apretá <b>Enter</b> para agregar. Para corregir un gasto, cambiá la celda y salí de ella: se guarda solo. Si el concepto no existe, se crea.</p>
      {toast}
    </div>
  );
}

/** Fila ya cargada: cada celda se corrige en el lugar y se guarda al salir de ella si cambió. */
// Las acciones van por el `useAction` de la tabla: así el aviso no se pierde cuando la fila se vuelve a dibujar o se borra.
function EditRow({ r, accounts, today, pending, run }: { r: ExpenseListRow; accounts: Acc[]; today: string; pending: boolean; run: ReturnType<typeof useAction>["run"] }) {
  const initial: RowState = { date: r.date, concept: r.concept, amount: miles(r.amount), accountKey: r.accountKey ?? "", description: r.description ?? "" };
  const [v, setV] = useState<RowState>(initial);
  const dirty = JSON.stringify(v) !== JSON.stringify(initial);
  const save = (next: RowState = v) => {
    if (JSON.stringify(next) === JSON.stringify(initial)) return;
    if (!next.concept.trim() || num(next.amount) <= 0) { setV(initial); return; }
    run(() => saveExpenseRowAction({ id: r.id, ...next, accountKey: next.accountKey || null, amount: num(next.amount) }));
  };
  const blurSave = () => save();
  const onEnter = (e: React.KeyboardEvent<HTMLInputElement>) => { if (e.key === "Enter") e.currentTarget.blur(); };
  return (
    <tr className={dirty ? "dirty" : undefined}>
      <td data-label="Fecha"><input type="date" aria-label={`Fecha de ${r.concept}`} value={v.date} max={today} onChange={(e) => setV({ ...v, date: e.target.value })} onBlur={blurSave} onKeyDown={onEnter} /></td>
      <td data-label="Concepto"><input list="conceptos-gasto" aria-label={`Concepto de ${r.concept}`} value={v.concept} onChange={(e) => setV({ ...v, concept: e.target.value })} onBlur={blurSave} onKeyDown={onEnter} /></td>
      <td data-label="Monto"><input className="r" inputMode="numeric" aria-label={`Monto de ${r.concept}`} value={v.amount} onChange={(e) => setV({ ...v, amount: e.target.value })} onBlur={blurSave} onKeyDown={onEnter} /></td>
      <td data-label="Pagado con">
        <select aria-label={`Con qué se pagó ${r.concept}`} value={v.accountKey} onChange={(e) => { const next = { ...v, accountKey: e.target.value }; setV(next); save(next); }}>
          {!v.accountKey && <option value="">Sin indicar</option>}
          {accounts.map((a) => <option key={a.key} value={a.key} title={a.label}>{short(a.label)}</option>)}
        </select>
      </td>
      <td data-label="Detalle"><input aria-label={`Detalle de ${r.concept}`} value={v.description} onChange={(e) => setV({ ...v, description: e.target.value })} onBlur={blurSave} onKeyDown={onEnter} /></td>
      <td className="acts">
        {r.hasReceipt && <a href={`/api/comprobante/${r.id}`} target="_blank" rel="noreferrer" aria-label="Ver comprobante">📎</a>}
        <button className="btn danger" type="button" disabled={pending} aria-label={`Borrar ${r.concept}`} onClick={() => { if (confirm(`¿Borrar el gasto ${r.concept} de ${formatARS(r.amount)}? Queda registrado quién lo borró.`)) run(() => removeExpense({ id: r.id })); }}>✕</button>
      </td>
    </tr>
  );
}
