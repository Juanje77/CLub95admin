"use client";
import { useState } from "react";
import { savePlanPrice } from "../app/actions";
import { formatARS } from "../domain/money";
import { useAction } from "./useAction";

const num = (s: string) => Number(s.replace(/[^\d]/g, "")) || 0;
const PLANS = [["BLACK", "Black"], ["GOLD", "Gold"]] as const;
const TYPES = [["CORTE", "Corte"], ["CORTE_BARBA", "Corte y barba"]] as const;

/** Precios por sesión de los planes de socios: una fila por plan y tipo, con el precio nuevo y desde cuándo rige. */
export default function PreciosPlanes({ prices, today }: { prices: Record<string, Record<string, number>>; today: string }) {
  const { pending, run, toast } = useAction();
  return (
    <div className="card" style={{ padding: 0 }}>
      <div style={{ overflowX: "auto" }}>
        <table className="gtable" aria-label="Precios de los planes de socios" style={{ minWidth: 560 }}>
          <thead><tr><th>Plan</th><th>Tipo</th><th className="r">Precio actual</th><th className="r">Precio nuevo</th><th>Rige desde</th><th /></tr></thead>
          <tbody>
            {PLANS.flatMap(([plan, planLabel]) => TYPES.map(([type, typeLabel]) => (
              <PlanRow key={plan + type} plan={plan} type={type} label={`${planLabel}`} typeLabel={typeLabel} current={prices[plan]?.[type] ?? 0} today={today} pending={pending} run={run} />
            )))}
          </tbody>
        </table>
      </div>
      <p className="muted" style={{ margin: 0, padding: "8px 12px" }}>El precio nuevo lo toman los socios nuevos y los socios de ese plan que pagaban el precio del plan, desde la fecha elegida. Los que tienen un precio propio no cambian (se cambian en su ficha).</p>
      {toast}
    </div>
  );
}

function PlanRow({ plan, type, label, typeLabel, current, today, pending, run }: { plan: string; type: string; label: string; typeLabel: string; current: number; today: string; pending: boolean; run: ReturnType<typeof useAction>["run"] }) {
  const [price, setPrice] = useState("");
  const [from, setFrom] = useState(today);
  const save = () => { if (num(price) > 0) run(() => savePlanPrice({ plan, serviceType: type, price: num(price), validFrom: from }), () => setPrice("")); };
  return (
    <tr>
      <td><b>{label}</b></td>
      <td>{typeLabel}</td>
      <td className="r num">{formatARS(current)}</td>
      <td><input className="r" inputMode="numeric" aria-label={`Precio nuevo ${label} ${typeLabel}`} placeholder={current.toLocaleString("es-AR")} value={price} onChange={(e) => setPrice(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); save(); } }} /></td>
      <td><input type="date" aria-label={`Rige desde ${label} ${typeLabel}`} value={from} onChange={(e) => setFrom(e.target.value)} /></td>
      <td><button className="btn primary" type="button" disabled={pending || num(price) <= 0} onClick={save}>Guardar</button></td>
    </tr>
  );
}
