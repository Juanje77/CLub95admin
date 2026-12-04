"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { changeMembersTiming, copyMonthSessions, editMember, removeMembers, saveMemberPayment, saveMemberRow, saveMemberSessions } from "../app/actions";
import { PAY_TIMING_LABEL, type StatementRow } from "../domain/members";
import { formatARS, formatDate, monthLabel } from "../domain/money";
import type { MemberRow, MembersMonth } from "../services/members";
import { MemberDrawer, MemberPanel, PLAN_LABEL, STATUS_CHIP, STATUS_LABEL, TYPE_LABEL, ViewSwitch, type LedgerView, type PriceTable } from "./SociosGrid";
import { useAction } from "./useAction";

const n = (v: number) => (v ? v.toLocaleString("es-AR") : "");
const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const num = (s: string) => Number(s.replace(/[^\d]/g, "")) || 0;
type Filter = "todos" | "cobrar" | "deben";

type Run = ReturnType<typeof useAction>["run"];
const TIMING_SHORT: Record<string, string> = { ADELANTADO: "Adelantado", FIN: "Fin de mes", INICIO: "Inicio mes sig." };
const METHOD_MEMORY = "c95.memberPayMethod";
const rememberedMethod = () => { try { return localStorage.getItem(METHOD_MEMORY) === "EFECTIVO" ? "EFECTIVO" : "BANCO"; } catch { return "BANCO"; } };

/** Fila para dar de alta un socio en la planilla: nombre, plan, tipo, barbero, cómo paga, sesiones y cobro del mes. Enter guarda. */
function NewMemberRow({ month, today, barbers, prices, run, pending, selecting }: { month: string; today: string; barbers: { id: string; name: string }[]; prices: PriceTable; run: Run; pending: boolean; selecting: boolean }) {
  const blank = { name: "", plan: "BLACK", serviceType: "CORTE", userId: barbers[0]?.id ?? "", payTiming: "ADELANTADO", sessions: "", amount: "", price: "" };
  const [v, setV] = useState(blank);
  const [method, setMethod] = useState("BANCO");
  useEffect(() => setMethod(rememberedMethod()), []);
  const planPrice = prices[v.plan]?.[v.serviceType as "CORTE" | "CORTE_BARBA"] ?? 0;
  const price = num(v.price) || planPrice;
  const add = () => {
    if (!v.name.trim()) return;
    try { localStorage.setItem(METHOD_MEMORY, method); } catch { /* ignorar */ }
    run(() => saveMemberRow({ name: v.name, plan: v.plan, serviceType: v.serviceType, userId: v.userId || null, payTiming: v.payTiming, price: num(v.price) || null, month, sessions: num(v.sessions), amount: num(v.amount), method, date: today }), () => setV({ ...blank, plan: v.plan, serviceType: v.serviceType, userId: v.userId, payTiming: v.payTiming }));
  };
  const enter = (e: React.KeyboardEvent) => { if (e.key === "Enter") { e.preventDefault(); add(); } };
  return (
    <tr className="newrow">
      <th className="sticky label">
        <input className="name" aria-label="Nombre del socio nuevo" placeholder="+ Nombre del socio nuevo" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} onKeyDown={enter} />
      </th>
      {selecting && <td />}
      <td><select aria-label="Plan del socio nuevo" value={v.plan} onChange={(e) => setV({ ...v, plan: e.target.value })} onKeyDown={enter}><option value="BLACK">Black</option><option value="GOLD">Gold</option></select></td>
      <td><select aria-label="Tipo del socio nuevo" value={v.serviceType} onChange={(e) => setV({ ...v, serviceType: e.target.value })} onKeyDown={enter}><option value="CORTE">Corte</option><option value="CORTE_BARBA">Corte y barba</option></select></td>
      <td><select aria-label="Barbero del socio nuevo" value={v.userId} onChange={(e) => setV({ ...v, userId: e.target.value })} onKeyDown={enter}><option value="">Sin asignar</option>{barbers.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></td>
      <td><select aria-label="Cómo paga el socio nuevo" value={v.payTiming} onChange={(e) => setV({ ...v, payTiming: e.target.value })} onKeyDown={enter}>{Object.entries(TIMING_SHORT).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></td>
      <td><input className="cell" inputMode="numeric" aria-label="Sesiones del socio nuevo" placeholder="0" value={v.sessions} onChange={(e) => setV({ ...v, sessions: e.target.value.replace(/[^\d]/g, "") })} onKeyDown={enter} /></td>
      <td><input className="cell money" inputMode="numeric" aria-label="Precio por sesión del socio nuevo" placeholder={n(planPrice)} title="Vacío = el precio del plan" value={v.price} onChange={(e) => setV({ ...v, price: e.target.value })} onKeyDown={enter} /></td>
      <td className="muted">{n(price * num(v.sessions))}</td>
      <td /><td />
      <td><input className="cell money" inputMode="numeric" aria-label="Cobro del socio nuevo" placeholder="$" value={v.amount} onChange={(e) => setV({ ...v, amount: e.target.value })} onKeyDown={enter} /></td>
      <td><select aria-label="Medio del cobro del socio nuevo" value={method} onChange={(e) => setMethod(e.target.value)} onKeyDown={enter}><option value="BANCO">Transf.</option><option value="EFECTIVO">Efectivo</option></select></td>
      <td><button type="button" className="btn primary" disabled={pending || !v.name.trim()} onClick={add}>Agregar</button></td>
    </tr>
  );
}

/** Cobro en la misma fila: monto + medio y Enter. Se imputa al mes que se está mirando. */
function CobroCells({ m, month, today, run, pending }: { m: MemberRow; month: string; today: string; run: Run; pending: boolean }) {
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState("BANCO");
  useEffect(() => setMethod(rememberedMethod()), []);
  const cobrar = () => {
    if (num(amount) <= 0) return;
    try { localStorage.setItem(METHOD_MEMORY, method); } catch { /* ignorar */ }
    run(() => saveMemberPayment({ memberId: m.id, date: today, amount: num(amount), method, period: month, note: "" }), () => setAmount(""));
  };
  const owed = Math.max(m.charged - m.paid, 0);
  return (
    <>
      <td><input className="cell money" inputMode="numeric" aria-label={`Cobrar a ${m.name}`} placeholder={owed ? n(owed) : "$"} value={amount} onChange={(e) => setAmount(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); cobrar(); } }} /></td>
      <td><select aria-label={`Medio del cobro de ${m.name}`} value={method} onChange={(e) => setMethod(e.target.value)}><option value="BANCO">Transf.</option><option value="EFECTIVO">Efectivo</option></select></td>
      <td><button type="button" className="btn" disabled={pending || num(amount) <= 0} onClick={cobrar} aria-label={`Registrar cobro de ${m.name}`}>Cobrar</button></td>
    </>
  );
}

/** Datos del socio editables en la fila (plan, tipo, barbero y cómo paga): se guardan al cambiar. */
function MemberSelects({ m, barbers, run }: { m: MemberRow; barbers: { id: string; name: string }[]; run: Run }) {
  const save = (patch: Partial<{ plan: string; serviceType: string; userId: string | null; payTiming: string }>) =>
    run(() => editMember({ id: m.id, name: m.name, plan: m.plan, payTiming: m.payTiming, userId: m.userId, serviceType: m.serviceType, phone: m.phone ?? "", active: m.active, ...patch }));
  return (
    <>
      <td><select aria-label={`Plan de ${m.name}`} value={m.plan} onChange={(e) => save({ plan: e.target.value })}><option value="BLACK">Black</option><option value="GOLD">Gold</option></select></td>
      <td><select aria-label={`Tipo de ${m.name}`} value={m.serviceType} onChange={(e) => save({ serviceType: e.target.value })}><option value="CORTE">Corte</option><option value="CORTE_BARBA">Corte y barba</option></select></td>
      <td><select aria-label={`Barbero de ${m.name}`} value={m.userId ?? ""} onChange={(e) => save({ userId: e.target.value || null })}><option value="">Sin asignar</option>{barbers.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></td>
      <td><select aria-label={`Cómo paga ${m.name}`} value={m.payTiming} onChange={(e) => save({ payTiming: e.target.value })}>{Object.entries(TIMING_SHORT).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></td>
    </>
  );
}

interface Props {
  data: MembersMonth;
  today: string;
  prevMonth: string;
  nextMonth: string;
  barbers: { id: string; name: string }[];
  selectedId: string | null;
  ledger: LedgerView[];
  statement: StatementRow[];
  prices: PriceTable;
}

/** Celda de sesiones: se escribe el número y se guarda al salir del campo. Vacío = volver a contar las asistencias tildadas. */
function SessionsInput({ memberId, month, value, manual, name }: { memberId: string; month: string; value: number; manual: boolean; name: string }) {
  const [text, setText] = useState(value ? String(value) : "");
  const [shown, setShown] = useState(value);
  const { run, toast } = useAction();
  if (shown !== value) {
    setShown(value);
    setText(value ? String(value) : "");
  }
  const commit = () => {
    const t = text.trim();
    const sessions = t === "" ? null : Number(t);
    if (sessions !== null && !Number.isInteger(sessions)) return setText(value ? String(value) : "");
    if ((sessions ?? 0) === value && (sessions !== null) === manual) return;
    if (sessions === null && !manual) return;
    run(() => saveMemberSessions({ memberId, month, sessions }));
  };
  return (
    <>
      <input
        className="cell"
        inputMode="numeric"
        size={1}
        value={text}
        aria-label={`Sesiones de ${name}`}
        title={manual ? "Cargadas a mano. Borrá el número para volver a contar las asistencias." : "Se cuentan de la asistencia tildada. Escribí un número para fijarlas."}
        onChange={(e) => setText(e.target.value.replace(/[^\d]/g, ""))}
        onBlur={commit}
        onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
      />
      {toast}
    </>
  );
}

export default function SociosCuenta({ data, today, prevMonth, nextMonth, barbers, selectedId, ledger, statement, prices }: Props) {
  const t = data.totals;
  const selected = data.members.find((m) => m.id === selectedId) ?? null;
  const debtors = data.members.filter((m) => m.balance > 0).sort((a, b) => b.balance - a.balance);
  const unpaidThisMonth = data.members.filter((m) => m.status === "INPAGO" || m.status === "PARCIAL").length;
  const link = (id: string) => `/socios?mes=${data.month}&socio=${id}`;
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("todos");
  const copy = useAction();
  const del = useAction();
  const chg = useAction();
  const [bulkTiming, setBulkTiming] = useState("ADELANTADO");
  const [selecting, setSelecting] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [reason, setReason] = useState("");
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const pay = useAction(); // el cartel de "Cobro registrado" vive acá para que no se pierda cuando se cierra la hoja de cobro
  const toCollect = data.members.filter((m) => m.status === "PENDIENTE" || m.status === "INPAGO" || m.status === "PARCIAL");
  const noSessions = data.members.filter((m) => m.active && m.visits === 0).length;
  const shown = data.members.filter((m) => (!q.trim() || norm(m.name).includes(norm(q.trim()))) && (filter === "todos" || (filter === "cobrar" && toCollect.includes(m)) || (filter === "deben" && m.balance > 0)));
  const shownGroups = [...new Set(shown.map((m) => m.barberName))];
  // Lo que les corresponde a los barberos por los socios este mes (de lo cobrado: bebida × cortes y 60 % del resto).
  const byBarber = Object.entries(
    data.members.reduce<Record<string, { share: number; sessions: number }>>((acc, m) => {
      const cur = acc[m.barberName] ?? { share: 0, sessions: 0 };
      return { ...acc, [m.barberName]: { share: cur.share + m.barberShare, sessions: cur.sessions + m.visits } };
    }, {}),
  ).sort((a, b) => b[1].share - a[1].share);

  return (
    <>
      <div className="monthnav">
        <Link className="btn" href={`/socios?mes=${prevMonth}`} aria-label="Mes anterior">←</Link>
        <h1 style={{ textTransform: "capitalize" }}>Socios · {monthLabel(data.month)}</h1>
        <Link className="btn" href={`/socios?mes=${nextMonth}`} aria-label="Mes siguiente">→</Link>
      </div>
      <ViewSwitch month={data.month} current="cuenta" />

      <div className="stats">
        <div className="card"><div className="muted">A cobrar del mes</div><div className="num big2">{formatARS(t.charged)}</div></div>
        <div className="card"><div className="muted">Cobrado del mes</div><div className="num big2">{formatARS(t.paid)}</div></div>
        <div className="card"><div className="muted">Deuda total</div><div className={`num big2 ${t.debt > 0 ? "errc" : "okc"}`}>{formatARS(t.debt)}</div></div>
      </div>

      <section className="card" aria-label="A pagar a los barberos" style={{ marginBottom: 8 }}>
        <div className="row spread">
          <h2 style={{ margin: 0 }}>A pagar a los barberos</h2>
          <Link className="btn" href={`/barberos?mes=${data.month}`}>Ver todo lo que les debo →</Link>
        </div>
        <p className="muted" style={{ margin: "4px 0" }}>Por los socios de este mes: de lo cobrado se saca la bebida × los cortes y a lo que queda, 60 % para el barbero.</p>
        <ul className="list">
          {byBarber.map(([name, v]) => <li key={name}><span>{name} <span className="muted">· {v.sessions} cortes</span></span><b className="num">{formatARS(v.share)}</b></li>)}
          {byBarber.length === 0 && <li className="muted">Todavía no hay socios cargados.</li>}
        </ul>
      </section>

      <div className="toolbar">
        <input type="search" className="search" placeholder="Buscar socio…" aria-label="Buscar socio" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="chips" role="group" aria-label="Filtrar socios">
          <button type="button" className={`pill ${filter === "todos" ? "on" : ""}`} aria-pressed={filter === "todos"} onClick={() => setFilter("todos")}>Todos {data.members.length}</button>
          <button type="button" className={`pill ${filter === "cobrar" ? "on" : ""}`} aria-pressed={filter === "cobrar"} onClick={() => setFilter("cobrar")}>Falta cobrar {toCollect.length}</button>
          <button type="button" className={`pill ${filter === "deben" ? "on" : ""}`} aria-pressed={filter === "deben"} onClick={() => setFilter("deben")}>Deben {debtors.length}</button>
        </div>
        <div className="row">
          <button type="button" className="btn" style={{ minHeight: 42 }} aria-pressed={selecting} onClick={() => { setSelecting((v) => !v); setPicked([]); setReason(""); }}>
            {selecting ? "Cancelar selección" : "Seleccionar para eliminar"}
          </button>
          {selecting && <button type="button" className="btn" style={{ minHeight: 42 }} onClick={() => setPicked(shown.map((m) => m.id))}>Elegir los {shown.length} que se ven</button>}
        </div>
        {noSessions > 0 && (
          <button type="button" className="btn" style={{ minHeight: 42 }} disabled={copy.pending} onClick={() => copy.run(() => copyMonthSessions({ month: data.month }))}>
            Cargar sesiones como el mes anterior ({noSessions})
          </button>
        )}
      </div>
      {copy.toast}
      {del.toast}
      {chg.toast}
      {pay.toast}

      <div className="gridwrap" role="region" aria-label="Cuenta mensual de socios" tabIndex={0}>
        <table className="grid cuenta">
          <thead>
            <tr>
              <th className="sticky label">Socio</th>
              {selecting && <th>Elegir</th>}
              <th>Plan</th>
              <th>Tipo</th>
              <th>Barbero</th>
              <th>Paga</th>
              <th>Ses.</th>
              <th>Precio</th>
              <th>Total</th>
              <th>Cobrado</th>
              <th>Saldo</th>
              <th>Cobrar $</th>
              <th>Medio</th>
              <th />
            </tr>
          </thead>
          <tbody>
            <NewMemberRow month={data.month} today={today} barbers={barbers} prices={prices} run={pay.run} pending={pay.pending} selecting={selecting} />
            {shownGroups.map((g) => (
              <GroupRows key={g} title={g} cols={selecting ? 13 : 12}>
                {shown.filter((m) => m.barberName === g).map((m) => (
                  <tr key={m.id} className={m.active ? "" : "inactive"}>
                    <th className="sticky label">
                      <Link href={link(m.id)} scroll={false} style={{ textDecoration: "none" }}><b>{m.name}</b></Link>
                      <span className="sub">{m.status === "SIN_MOVIMIENTO" ? "" : STATUS_LABEL[m.status]}{m.lastPayDate ? ` · pagó ${formatDate(m.lastPayDate).slice(0, 5)}` : ""}{m.active ? "" : " · baja"}</span>
                    </th>
                    {selecting && <td><input type="checkbox" aria-label={`Elegir a ${m.name}`} checked={picked.includes(m.id)} onChange={() => toggle(m.id)} style={{ width: 20, height: 20 }} /></td>}
                    <MemberSelects m={m} barbers={barbers} run={pay.run} />
                    <td style={{ padding: 0 }}><SessionsInput memberId={m.id} month={data.month} value={m.visits} manual={m.manual} name={m.name} /></td>
                    <td>{n(m.price)}</td>
                    <td>{n(m.charged)}</td>
                    <td className={m.status === "PAGO" ? "okc" : m.status === "PARCIAL" ? "warnc" : ""}>{n(m.paid)}</td>
                    <td className={m.balance > 0 ? "errc" : m.balance < 0 ? "okc" : ""}>{m.balance ? m.balance.toLocaleString("es-AR") : "✓"}</td>
                    <CobroCells key={`${m.id}-${m.paid}`} m={m} month={data.month} today={today} run={pay.run} pending={pay.pending} />
                  </tr>
                ))}
              </GroupRows>
            ))}
            {data.members.length > 0 && shown.length === 0 && <tr><td colSpan={13} style={{ textAlign: "left", padding: 12 }} className="muted">Ningún socio coincide con ese filtro.</td></tr>}
            {data.members.length > 0 && (
              <tr className="tone-strong">
                <th className="sticky label">Totales del mes</th>
                {selecting && <td />}
                <td /><td /><td /><td />
                <td>{t.visits}</td>
                <td />
                <td>{n(t.charged)}</td>
                <td>{n(t.paid)}</td>
                <td className={t.debt > 0 ? "errc" : ""}>{n(t.debt)}</td>
                <td /><td /><td />
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <p className="muted" style={{ margin: "6px 0" }}>
        Todo se carga en la planilla: la <b>primera fila</b> da de alta un socio (Enter guarda). En cada socio cambiás plan, tipo, barbero o cómo paga, escribís las <b>sesiones</b> y en <b>Cobrar $</b> ponés lo que pagó y Enter (queda como cobro de este mes). Tocá el nombre para ver su cuenta corriente, corregir un cobro o ajustar.
        {unpaidThisMonth > 0 && ` Este mes quedan ${unpaidThisMonth} socio${unpaidThisMonth === 1 ? "" : "s"} sin pagar o con pago parcial.`}
      </p>

      <h2>Cuenta corriente: quién debe</h2>
      <div className="card" style={{ padding: "4px 14px" }}>
        <ul className="list">
          {debtors.map((m) => (
            <li key={m.id}>
              <span>
                <Link href={link(m.id)} scroll={false}><b>{m.name}</b></Link>{" "}
                <span className="muted">· {m.barberName}{m.oldestUnpaid ? ` · debe desde ${monthLabel(m.oldestUnpaid)}` : ""}</span>
              </span>
              <span className="num errc">{formatARS(m.balance)}</span>
            </li>
          ))}
          {debtors.length === 0 && <li className="muted">Nadie debe nada. ✓</li>}
        </ul>
      </div>

      {selecting && picked.length > 0 && (
        <div className="selbar" role="region" aria-label="Socios elegidos">
          <b>{picked.length} socio{picked.length === 1 ? "" : "s"} elegido{picked.length === 1 ? "" : "s"}</b>
          <div className="row" style={{ flexWrap: "nowrap" }}>
            <select value={bulkTiming} onChange={(e) => setBulkTiming(e.target.value)} aria-label="Modalidad de pago para los elegidos" style={{ flex: 1, minWidth: 0 }}>
              {Object.entries(PAY_TIMING_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
            <button type="button" className="btn" disabled={chg.pending} onClick={() => chg.run(() => changeMembersTiming({ ids: picked, payTiming: bulkTiming }), () => { setPicked([]); setSelecting(false); })}>Cambiar modalidad</button>
          </div>
          <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Motivo (obligatorio): ej. importados de más" aria-label="Motivo de la eliminación" />
          <button
            type="button"
            className="btn danger"
            disabled={del.pending || !reason.trim()}
            onClick={() => { if (confirm(`Se van a eliminar ${picked.length} socio${picked.length === 1 ? "" : "s"} con todo lo que tienen cargado (sesiones y cobros). No se puede deshacer. ¿Seguro?`)) del.run(() => removeMembers({ ids: picked, reason }), () => { setPicked([]); setReason(""); setSelecting(false); }); }}
          >
            Eliminar elegidos
          </button>
        </div>
      )}
      {selected && (
        <MemberDrawer closeHref={`/socios?mes=${data.month}`}>
          <MemberPanel key={selected.id} m={selected} ledger={ledger} statement={statement} barbers={barbers} today={today} />
        </MemberDrawer>
      )}
      <p style={{ marginTop: 12 }}><Link href="/socios/importar">Cargar los socios desde la planilla de Excel →</Link></p>
    </>
  );
}

function GroupRows({ title, children, cols }: { title: string; children: React.ReactNode; cols: number }) {
  return (
    <>
      <tr className="section"><th className="sticky label">{title}</th><td colSpan={cols} /></tr>
      {children}
    </>
  );
}
