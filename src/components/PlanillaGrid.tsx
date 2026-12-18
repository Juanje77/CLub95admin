"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { formatARS } from "../domain/money";
import { SERVICE_LABEL, SERVICE_TYPES } from "../domain/types";
import type { GridDayCol, MonthGrid } from "../services/grid";
import DayPanel from "./DayPanel";
import { closeDayAction, quickChargeAction, quickMemberVisitAction } from "../app/actions";
import type { QuickTarget } from "../services/grid";
import { useAction } from "./useAction";
import type { QueueItem } from "../lib/offline-queue";
import { useOfflineSave } from "./useOfflineSave";

const WD = ["D", "L", "M", "M", "J", "V", "S"];
const wd = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay();
const dayNum = (date: string) => Number(date.slice(8, 10));
const fmt = (n: number) => (n === 0 ? "" : n.toLocaleString("es-AR"));

interface Viewer {
  id: string;
  isAdmin: boolean;
  /** Usuario de la tablet: carga lo de cualquier barbero, solo hoy. */
  isCaja?: boolean;
}

export interface SociosData {
  members: { id: string; name: string; userId: string | null }[];
  /** Asistencias por día: qué socio vino y con qué barbero. */
  visits: Record<string, { memberId: string; userId: string | null }[]>;
}
const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

type RowDef =
  | { kind: "section"; key: string; label: string; hint?: string }
  | { kind: "input"; key: string; testId: string; label: string; get: (d: GridDayCol) => number; editable: (d: GridDayCol) => boolean; item: (d: GridDayCol, n: number) => Omit<QueueItem, "at">; money?: boolean; charge?: { target: QuickTarget; price: (d: GridDayCol) => number | undefined }; memberOf?: string }
  | { kind: "calc"; key: string; label: string; get: (d: GridDayCol) => number | null; tone?: "strong" | "profit" | "diff"; sum?: boolean };

function NumberCell({ value, editable, onSave, money, cell, pending }: { value: number; editable: boolean; onSave: (n: number) => void; money?: boolean; cell: string; pending?: boolean }) {
  const [text, setText] = useState(value ? String(value) : "");
  useEffect(() => setText(value ? String(value) : ""), [value]);
  if (!editable) return <span className="cellro">{fmt(value)}</span>;
  return (
    <input
      className={`cell ${money ? "money" : ""} ${pending ? "pending" : ""}`}
      inputMode="numeric"
      size={1}
      data-cell={cell}
      aria-label="Cantidad"
      value={text}
      onChange={(e) => setText(e.target.value.replace(/[^\d]/g, ""))}
      onFocus={(e) => e.currentTarget.select()}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
      }}
      onBlur={() => {
        const n = text === "" ? 0 : Number(text);
        if (n !== value) onSave(n);
      }}
    />
  );
}


/** Monto en pesos con teclado numérico: se guarda al salir del campo (o Enter), como la celda de la planilla. */
function MoneyField({ label, value, disabled, onSave, testId }: { label: string; value: number; disabled: boolean; onSave: (n: number) => void; testId: string }) {
  const [text, setText] = useState(value ? value.toLocaleString("es-AR") : "");
  useEffect(() => setText(value ? value.toLocaleString("es-AR") : ""), [value]);
  const commit = () => { const n = Number(text.replace(/[^\d]/g, "")) || 0; if (n !== value) onSave(n); setText(n ? n.toLocaleString("es-AR") : ""); };
  return (
    <label className="qmoney">
      <span>{label}</span>
      <input inputMode="numeric" placeholder="$ 0" aria-label={`Dinero ingresado en ${label}`} data-quickmoney={testId} disabled={disabled} value={text}
        onChange={(e) => setText(e.target.value.replace(/[^\d.]/g, ""))} onFocus={(e) => e.currentTarget.select()}
        onBlur={commit} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} />
    </label>
  );
}

/**
 * Cierre de caja en el celular: lo ingresado en cada cuenta y el cambio (completan la planilla), contra lo que debe haber,
 * con la diferencia al momento, la nota si no cierra y el botón para cerrar el día.
 */
function QuickClose({ day, rows, grid, viewer, offline }: { day: GridDayCol; rows: RowDef[]; grid: MonthGrid; viewer: Viewer; offline: ReturnType<typeof useOfflineSave> }) {
  const [local, setLocal] = useState<Record<string, number>>({});
  const [note, setNote] = useState("");
  const { pending, run, toast } = useAction();
  useEffect(() => setLocal({}), [grid, day.date]);
  const money = rows.filter((r): r is Extract<RowDef, { kind: "input" }> => r.kind === "input" && !!r.money);
  const accounts = money.filter((r) => r.key.startsWith("a-") && r.key !== "a-cambio");
  const change = money.find((r) => r.key === "a-cambio");
  const val = (r: Extract<RowDef, { kind: "input" }>) => { const k = r.item(day, 0).key; return local[k] ?? offline.pendingValue(k) ?? r.get(day) ?? 0; };
  const save = (r: Extract<RowDef, { kind: "input" }>, n: number) => { setLocal((c) => ({ ...c, [r.item(day, 0).key]: n })); void offline.save(r.item(day, n)); };

  const isFuture = day.date > grid.today;
  const canEdit = !day.closed && !isFuture && (viewer.isAdmin || day.date === grid.today);
  const income = day.result.income;
  const declared = accounts.reduce((a, r) => a + val(r), 0);
  const anyMoney = declared > 0 || (change ? val(change) > 0 : false);
  const diff = anyMoney ? declared - income : null;
  const needsNote = diff !== null && diff !== 0;
  const busy = offline.saving > 0 || offline.pending > 0;

  if (day.closed) return <div className="qclose"><span className="chip ok">Caja cerrada ✓</span>{day.note ? <span className="muted"> · {day.note}</span> : null}</div>;
  if (!canEdit) return null;
  return (
    <section className="qgroup qclose" id="cerrar-caja" aria-label="Cerrar la caja">
      <h3 className="qtitle">Cerrar la caja<span className="muted"> · ventas del día {formatARS(income)}</span></h3>
      <div className="qmoneygrid">
        {accounts.map((r) => <MoneyField key={r.key} label={r.label} value={val(r)} disabled={!canEdit} testId={`${r.testId}|${day.date}`} onSave={(n) => save(r, n)} />)}
        {change && <MoneyField label="Cambio dejado" value={val(change)} disabled={!canEdit} testId={`${change.testId}|${day.date}`} onSave={(n) => save(change, n)} />}
      </div>
      <div className="kv" style={{ marginTop: 8 }}>
        <span>Total ingresos del día</span><b className="num">{formatARS(income)}</b>
        <span>Ingresado</span><b className="num">{formatARS(declared)}</b>
        <span>Diferencia</span><b className={`num ${diff === null ? "" : diff === 0 ? "okc" : "errc"}`} data-quickdiff>{diff === null ? "sin cargar" : diff === 0 ? "✓ cierra" : `${diff < 0 ? "faltan" : "sobran"} ${formatARS(Math.abs(diff))}`}</b>
      </div>
      {needsNote && (
        <label className="field" style={{ marginTop: 8 }}>
          <span>Nota obligatoria: ¿por qué {diff! < 0 ? "faltan" : "sobran"}?</span>
          <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ej.: un cliente transfiere mañana" />
        </label>
      )}
      {!anyMoney && income > 0 && <p className="muted" style={{ margin: "6px 0" }}>Cargá cuánto entró en cada cuenta para poder cerrar.</p>}
      <button type="button" className="big gold" style={{ marginTop: 10 }} disabled={pending || busy || (needsNote && !note.trim()) || (!anyMoney && income > 0)}
        onClick={() => run(() => closeDayAction({ date: day.date, note }), () => setNote(""))}>
        {busy ? "Guardando…" : "Cerrar el día"}
        <small>Después de cerrar no se puede editar</small>
      </button>
      {toast}
    </section>
  );
}

const DAY_NAME = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];

/**
 * Carga rápida para el celular: el día elegido con botones grandes − / + por servicio, socios y productos.
 * Cada toque se ve al instante y se guarda medio segundo después del último (con el mismo guardado sin señal de la planilla).
 */
function QuickDay({ day, rows, grid, viewer, offline, onDay, canPrev, canNext, socios }: {
  day: GridDayCol; rows: RowDef[]; grid: MonthGrid; viewer: Viewer; offline: ReturnType<typeof useOfflineSave>; socios?: SociosData;
  onDay: (delta: number) => void; canPrev: boolean; canNext: boolean;
}) {
  // Qué secciones están abiertas: lo elige quien usa la pantalla y se recuerda (no se cierran solas al guardar).
  const OPEN_KEY = "c95.quickOpen";
  const [openMap, setOpenMap] = useState<Record<string, boolean>>({});
  useEffect(() => { try { setOpenMap(JSON.parse(localStorage.getItem(OPEN_KEY) ?? "{}")); } catch { /* sin almacenamiento */ } }, []);
  const isOpen = (title: string, dflt: boolean) => openMap[title] ?? dflt;
  const setOpenState = (title: string, open: boolean) => setOpenMap((cur) => {
    if (cur[title] === open) return cur;
    const next = { ...cur, [title]: open };
    try { localStorage.setItem(OPEN_KEY, JSON.stringify(next)); } catch { /* ignorar */ }
    return next;
  });
  const [local, setLocal] = useState<Record<string, number>>({});
  const timers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  // Cuando llega el valor del servidor igual al que se tocó, se suelta el valor local.
  useEffect(() => {
    setLocal((cur) => {
      const next = { ...cur };
      for (const r of rows) if (r.kind === "input") { const k = r.item(day, 0).key; if (next[k] !== undefined && next[k] === r.get(day)) delete next[k]; }
      return next;
    });
  }, [grid, day, rows]);
  useEffect(() => () => { for (const t of Object.values(timers.current)) clearTimeout(t); }, []);

  const groups: { title: string; items: Extract<RowDef, { kind: "input" }>[] }[] = [];
  for (const r of rows) {
    if (r.kind === "section") groups.push({ title: r.label, items: [] });
    else if (r.kind === "input" && !r.money && groups.length) groups[groups.length - 1]!.items.push(r);
  }
  const visible = groups.filter((g) => g.items.length && g.items.some((r) => r.editable(day)));
  // El barbero ve primero su bloque.
  const me = grid.barbers.find((b) => b.id === viewer.id)?.name;
  visible.sort((a, b) => Number(b.title.startsWith(me ?? "\u0000")) - Number(a.title.startsWith(me ?? "\u0000")));

  const value = (r: Extract<RowDef, { kind: "input" }>) => { const k = r.item(day, 0).key; return local[k] ?? offline.pendingValue(k) ?? r.get(day) ?? 0; };
  // Cobro en el momento: al tocar + en algo que se cobra, se elige con qué pagó y su precio suma a esa cuenta del cierre.
  const [choosing, setChoosing] = useState<string | null>(null);
  const charge = useAction();
  const logKey = `c95.cobros.${day.date}`;
  const readLog = (): { row: string; account: string | null }[] => { try { return JSON.parse(localStorage.getItem(logKey) ?? "[]"); } catch { return []; } };
  const writeLog = (l: { row: string; account: string | null }[]) => { try { localStorage.setItem(logKey, JSON.stringify(l)); } catch { /* sin almacenamiento */ } };
  // Todo lo que se cobra se suma y se resta en el servidor de a uno (sin pisar valores), en orden.
  const pay = (r: Extract<RowDef, { kind: "input" }>, account: string | null) => {
    const k = r.item(day, 0).key;
    setChoosing(null);
    setLocal((cur) => ({ ...cur, [k]: value(r) + 1 }));
    charge.run(() => quickChargeAction({ date: day.date, target: r.charge!.target, account, delta: 1 }), () => writeLog([...readLog(), { row: r.key, account }]));
  };
  const minus = (r: Extract<RowDef, { kind: "input" }>) => {
    if (r.memberOf) {
      const last = cameToday(r.memberOf).at(-1);
      return last ? visit(r, last.memberId, false) : bumpNow(r, -1);
    }
    if (!r.charge) return bump(r, -1);
    // Se descuenta de la cuenta con la que se cobró el último en este celular; si no hay registro, solo la cantidad.
    const log = readLog();
    const i = log.map((x) => x.row).lastIndexOf(r.key);
    const account = i >= 0 ? log[i]!.account : null;
    const k = r.item(day, 0).key;
    setLocal((cur) => ({ ...cur, [k]: Math.max(0, value(r) - 1) }));
    charge.run(() => quickChargeAction({ date: day.date, target: r.charge!.target, account, delta: -1 }), () => { if (i >= 0) writeLog(log.filter((_, j) => j !== i)); });
  };
  // Socios: al sumar se elige quién vino (queda la asistencia); los que vinieron se ven abajo y se sacan con ✕.
  const [q, setQ] = useState("");
  const nameOf = (id: string) => socios?.members.find((m) => m.id === id)?.name ?? "Socio";
  const cameToday = (barberId: string) => (socios?.visits[day.date] ?? []).filter((v) => v.userId === barberId);
  const visit = (r: Extract<RowDef, { kind: "input" }>, memberId: string, present: boolean) => {
    const k = r.item(day, 0).key;
    setChoosing(null);
    setQ("");
    setLocal((cur) => ({ ...cur, [k]: Math.max(0, value(r) + (present ? 1 : -1)) }));
    charge.run(() => quickMemberVisitAction({ date: day.date, userId: r.memberOf!, memberId, present }));
  };
  // Sin socio elegido: se guarda enseguida (sin esperar), para no cruzarse con las asistencias que van al servidor.
  const bumpNow = (r: Extract<RowDef, { kind: "input" }>, delta: number) => {
    const k = r.item(day, 0).key;
    const n = Math.max(0, value(r) + delta);
    setLocal((cur) => ({ ...cur, [k]: n }));
    void offline.save(r.item(day, n));
  };
  const plus = (r: Extract<RowDef, { kind: "input" }>) =>
    r.memberOf && socios ? setChoosing(choosing === r.key ? null : r.key) : (r.charge && grid.accounts.length ? setChoosing(choosing === r.key ? null : r.key) : bump(r, 1));
  const bump = (r: Extract<RowDef, { kind: "input" }>, delta: number) => {
    const k = r.item(day, 0).key;
    const n = Math.max(0, value(r) + delta);
    setLocal((cur) => ({ ...cur, [k]: n }));
    clearTimeout(timers.current[k]);
    timers.current[k] = setTimeout(() => void offline.save(r.item(day, n)), 500);
  };
  const label = `${DAY_NAME[wd(day.date)]} ${day.date.slice(8, 10)}/${day.date.slice(5, 7)}`;

  return (
    <section className="card quickday" aria-label="Carga rápida del día">
      <div className="qhead">
        <button type="button" className="btn" disabled={!canPrev} onClick={() => onDay(-1)} aria-label="Día anterior">←</button>
        <div style={{ textAlign: "center" }}><b>{day.date === grid.today ? "Hoy" : "Día"}</b> · {label}{day.closed ? " 🔒" : ""}
          {!day.closed && visible.length > 0 && <div><a href="#cerrar-caja" className="qjump">Ir a Cerrar la caja ↓</a></div>}
        </div>
        <button type="button" className="btn" disabled={!canNext} onClick={() => onDay(1)} aria-label="Día siguiente">→</button>
      </div>
      {visible.length === 0 ? (
        <p className="muted" style={{ margin: "8px 0 0" }}>{day.closed ? "Este día está cerrado: no se puede cambiar." : day.date > grid.today ? "Todavía no llegó este día." : "Este día solo lo puede cambiar el admin."}</p>
      ) : (
        visible.map((g) => (
          <details key={g.title} className="qgroup" open={isOpen(g.title, !me || g.title.startsWith(me) || visible.length <= 2)}
            onToggle={(e) => setOpenState(g.title, (e.currentTarget as HTMLDetailsElement).open)}>
            <summary>{g.title}<span className="muted"> · {g.items.reduce((s, r) => s + value(r), 0)}</span></summary>
            {g.items.map((r) => {
              const v = value(r);
              const can = r.editable(day);
              return (
                <div key={r.key}>
                  <div className="qrow">
                    <span>{r.label}{r.charge?.price(day) ? <small className="muted"> {formatARS(r.charge.price(day)!)}</small> : null}</span>
                    <div className="stepper">
                      <button type="button" className="btn" disabled={!can || v === 0 || charge.pending} onClick={() => minus(r)} aria-label={`Restar ${r.label} de ${g.title}`}>−</button>
                      <b className="num" data-quick={`${r.testId}|${day.date}`}>{v}</b>
                      <button type="button" className="btn primary" disabled={!can || charge.pending} aria-expanded={r.charge ? choosing === r.key : undefined} onClick={() => plus(r)} aria-label={`Sumar ${r.label} de ${g.title}`}>+</button>
                    </div>
                  </div>
                  {r.memberOf && socios && cameToday(r.memberOf).length > 0 && (
                    <div className="came" aria-label={`Socios que vinieron con ${g.title}`}>
                      {cameToday(r.memberOf).map((v) => (
                        <span key={v.memberId} className="chip">{nameOf(v.memberId)}
                          <button type="button" className="x" disabled={!can || charge.pending} onClick={() => visit(r, v.memberId, false)} aria-label={`Sacar la asistencia de ${nameOf(v.memberId)}`}>✕</button>
                        </span>
                      ))}
                    </div>
                  )}
                  {choosing === r.key && r.memberOf && socios && (() => {
                    const already = new Set((socios.visits[day.date] ?? []).map((v) => v.memberId));
                    const list = socios.members
                      .filter((m) => !already.has(m.id) && (!q.trim() || norm(m.name).includes(norm(q.trim()))))
                      .sort((a, b) => Number(b.userId === r.memberOf) - Number(a.userId === r.memberOf) || a.name.localeCompare(b.name));
                    return (
                      <div className="paychoose" role="group" aria-label={`Qué socio vino con ${g.title}`}>
                        <input type="search" placeholder="Buscar socio…" aria-label="Buscar socio" value={q} onChange={(e) => setQ(e.target.value)} />
                        <div className="memberlist">
                          {list.slice(0, 40).map((m) => (
                            <button key={m.id} type="button" className={`btn ${m.userId === r.memberOf ? "" : "ghost"}`} disabled={charge.pending} onClick={() => visit(r, m.id, true)}>{m.name}</button>
                          ))}
                          {list.length === 0 && <span className="muted">No hay socios con ese nombre (o ya vinieron hoy).</span>}
                        </div>
                        <button type="button" className="btn ghost" disabled={charge.pending} onClick={() => { setChoosing(null); bumpNow(r, 1); }}>Sumar sin elegir socio</button>
                      </div>
                    );
                  })()}
                  {choosing === r.key && r.charge && (
                    <div className="paychoose" role="group" aria-label={`Cómo pagó ${r.label}`}>
                      <span className="muted">¿Cómo pagó?</span>
                      <div className="paybtns">
                        {grid.accounts.map((a) => <button key={a.key} type="button" className="btn" disabled={charge.pending} onClick={() => pay(r, a.key)}>{a.name}</button>)}
                        <button type="button" className="btn ghost" disabled={charge.pending} onClick={() => pay(r, null)}>Sin cobro</button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </details>
        ))
      )}
      {charge.toast}
      <QuickClose day={day} rows={rows} grid={grid} viewer={viewer} offline={offline} />
      <p className="muted" style={{ margin: "8px 0 0", fontSize: ".8rem" }}>Al tocar + elegís cómo pagó: suma el servicio y su precio en esa cuenta del cierre. Todo completa la planilla.</p>
    </section>
  );
}

export default function PlanillaGrid({ grid, viewer, prevMonth, nextMonth, monthLabel, socios }: { grid: MonthGrid; viewer: Viewer; prevMonth: string; nextMonth: string; monthLabel: string; socios?: SociosData }) {
  const offline = useOfflineSave();
  const [selected, setSelected] = useState<string>(() => (grid.days.some((d) => d.date === grid.today) ? grid.today : (grid.days[0]?.date ?? grid.today)));
  const todayRef = useRef<HTMLTableCellElement | null>(null);

  useEffect(() => {
    todayRef.current?.scrollIntoView({ inline: "center", block: "nearest" });
  }, [grid.month]);

  const dayEditable = (d: GridDayCol) => !d.closed && d.date <= grid.today && (viewer.isAdmin || d.date === grid.today);
  const barberName = (id: string) => grid.barbers.find((b) => b.id === id)?.name ?? "";

  const rows = useMemo<RowDef[]>(() => {
    const out: RowDef[] = [];
    for (const b of grid.barbers) {
      const mine = (d: GridDayCol) => dayEditable(d) && (viewer.isAdmin || viewer.isCaja || b.id === viewer.id);
      out.push({ kind: "section", key: `s-${b.id}`, label: b.name + (b.active ? "" : " (ya no está)") });
      for (const t of SERVICE_TYPES) {
        out.push({
          kind: "input",
          key: `${b.id}-${t}`,
          testId: `${b.name}|${t}`,
          label: SERVICE_LABEL[t],
          get: (d) => d.services[b.id]?.[t] ?? 0,
          editable: mine,
          item: (d, n) => ({ key: `cell:${b.id}-${t}:${d.date}`, action: "saveServiceCount", payload: { date: d.date, userId: b.id, serviceType: t, count: n }, value: n }),
          charge: { target: { kind: "SERVICE", userId: b.id, serviceType: t }, price: (d) => d.prices.services[t] },
        });
      }
      out.push({ kind: "input", key: `${b.id}-socio`, testId: `${b.name}|SOCIO`, label: "Socios (membresía)", get: (d) => d.memberships[b.id] ?? 0, editable: mine, item: (d, n) => ({ key: `cell:${b.id}-socio:${d.date}`, action: "saveMembershipCount", payload: { date: d.date, userId: b.id, count: n }, value: n }), memberOf: b.id });
      out.push({ kind: "calc", key: `${b.id}-gen`, label: "Generado", get: (d) => d.result.barbers.find((x) => x.userId === b.id)?.gross ?? 0, sum: true });
      out.push({ kind: "calc", key: `${b.id}-mo`, label: "Mano de obra", get: (d) => d.result.barbers.find((x) => x.userId === b.id)?.labor ?? 0, sum: true });
    }
    const drinks = grid.products.filter((p) => p.kind === "BEBIDA");
    const others = grid.products.filter((p) => p.kind !== "BEBIDA");
    const prodRow = (p: MonthGrid["products"][number]): RowDef => ({
      kind: "input", key: `p-${p.id}`, testId: `P|${p.name}`, label: p.name, get: (d) => d.products[p.id] ?? 0, editable: dayEditable, item: (d, n) => ({ key: `cell:p-${p.id}:${d.date}`, action: "saveProductCount", payload: { date: d.date, productId: p.id, count: n }, value: n }),
      charge: { target: { kind: "PRODUCT", productId: p.id }, price: (d) => d.prices.products[p.id] },
    });
    if (drinks.length) out.push({ kind: "section", key: "s-bebidas", label: "Bebidas (sin corte)", hint: "cantidad vendida" }, ...drinks.map(prodRow));
    if (others.length) out.push({ kind: "section", key: "s-prod", label: "Ceras, polvo y aceite", hint: "cantidad vendida" }, ...others.map(prodRow));

    out.push({ kind: "section", key: "s-control", label: "Control del día" });
    out.push({ kind: "calc", key: "c-serv", label: "Ingresos por servicios", get: (d) => d.result.servicesGross, sum: true });
    out.push({ kind: "calc", key: "c-extra", label: "Bebidas, ceras y otros", get: (d) => d.result.drinksRevenue + d.result.productsRevenue, sum: true });
    out.push({ kind: "calc", key: "c-ing", label: "TOTAL INGRESOS", get: (d) => d.result.income, tone: "strong", sum: true });
    out.push({ kind: "calc", key: "c-mo", label: "Mano de obra", get: (d) => d.result.labor, sum: true });
    out.push({ kind: "calc", key: "c-debe", label: "Dinero que debe haber", get: (d) => d.result.expectedNet, tone: "strong", sum: true });
    out.push({ kind: "calc", key: "c-costos", label: "Costos (bebidas, ceras)", get: (d) => d.result.costs.total, sum: true });
    out.push({ kind: "calc", key: "c-ganancia", label: "GANANCIA DEL DÍA", get: (d) => d.result.profit.total, tone: "profit", sum: true });

    out.push({ kind: "section", key: "s-caja", label: "Dinero ingresado", hint: "en pesos" });
    for (const a of grid.accounts) {
      out.push({ kind: "input", key: `a-${a.key}`, testId: `A|${a.name}`, label: a.name, money: true, get: (d) => d.declared[a.key] ?? 0, editable: dayEditable, item: (d, n) => ({ key: `cell:a-${a.key}:${d.date}`, action: "saveDeclared", payload: { date: d.date, account: a.key, amount: n }, value: n }) });
    }
    out.push({ kind: "calc", key: "a-total", label: "Total ingresado", get: (d) => d.totalDeclared, sum: true });
    out.push({ kind: "input", key: "a-cambio", testId: "A|CAMBIO", label: "Cambio dejado", money: true, get: (d) => d.changeLeft, editable: dayEditable, item: (d, n) => ({ key: `cell:a-cambio:${d.date}`, action: "saveChange", payload: { date: d.date, amount: n }, value: n }) });
    out.push({ kind: "calc", key: "a-dif", label: "Diferencia de caja", get: (d) => d.difference, tone: "diff", sum: true });
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [grid, viewer.id, viewer.isAdmin]);

  const totals = useMemo(() => {
    const t = { income: 0, labor: 0, profit: 0, gaps: 0 };
    for (const d of grid.days) {
      t.income += d.result.income;
      t.labor += d.result.labor;
      t.profit += d.result.profit.total;
      if (d.difference !== null && d.difference !== 0) t.gaps++;
    }
    return t;
  }, [grid.days]);

  const selectedDay = grid.days.find((d) => d.date === selected);

  return (
    <>
      <div className="monthnav">
        <Link className="btn" href={`/?mes=${prevMonth}`} aria-label="Mes anterior">←</Link>
        <h1 style={{ textTransform: "capitalize" }}>{monthLabel}</h1>
        <Link className="btn" href={`/?mes=${nextMonth}`} aria-label="Mes siguiente">→</Link>
      </div>

      <div className="stats">
        <div className="card"><div className="muted">Ingresos del mes</div><div className="num big2">{formatARS(totals.income)}</div></div>
        <div className="card"><div className="muted">Mano de obra</div><div className="num big2">{formatARS(totals.labor)}</div></div>
        <div className="card"><div className="muted">Ganancia del mes</div><div className="num big2 okc">{formatARS(totals.profit)}</div></div>
      </div>
      {offline.banner}
      {totals.gaps > 0 && <div className="alert WARN">Hay {totals.gaps} día{totals.gaps === 1 ? "" : "s"} con diferencia de caja este mes.</div>}

      {selectedDay && (
        <QuickDay
          day={selectedDay}
          rows={rows}
          grid={grid}
          viewer={viewer}
          offline={offline}
          socios={socios}
          canPrev={grid.days[0]?.date !== selected}
          canNext={grid.days.at(-1)?.date !== selected}
          onDay={(delta) => { const i = grid.days.findIndex((d) => d.date === selected); const d = grid.days[i + delta]; if (d) setSelected(d.date); }}
        />
      )}
      <details className="gridtoggle" open>
        <summary>Planilla del mes (todos los días)</summary>
      <p className="muted" style={{ margin: "6px 0" }}>
        Escribí la <b>cantidad</b> y tocá afuera (o Enter) para guardar. Tocá el número del día para cerrarlo.{offline.saving > 0 ? " Guardando…" : ""}
      </p>
      <div className="gridwrap" role="region" aria-label="Planilla del mes" tabIndex={0}>
        <table className="grid">
          <thead>
            <tr>
              <th className="sticky label">Día</th>
              {grid.days.map((d) => (
                <th
                  key={d.date}
                  ref={d.date === grid.today ? todayRef : undefined}
                  className={`day ${d.date === grid.today ? "today" : ""} ${d.date === selected ? "sel" : ""} ${d.date > grid.today ? "future" : ""}`}
                >
                  <button type="button" onClick={() => setSelected(d.date)} aria-label={`Día ${dayNum(d.date)}`}>
                    <span className="dn">{dayNum(d.date)}</span>
                    <span className="wd">{WD[wd(d.date)]}{d.closed ? " 🔒" : ""}</span>
                  </button>
                </th>
              ))}
              <th className="total">Mes</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              if (r.kind === "section") {
                return (
                  <tr key={r.key} className="section">
                    <th className="sticky label" colSpan={1}>{r.label}{r.hint ? <span className="hint"> · {r.hint}</span> : null}</th>
                    <td colSpan={grid.days.length + 1} />
                  </tr>
                );
              }
              let sum = 0;
              const cells = grid.days.map((d) => {
                const v = r.get(d);
                if (v !== null) sum += v;
                const cls = `${d.date === grid.today ? "today" : ""} ${d.date === selected ? "sel" : ""} ${d.closed ? "closed" : ""}`;
                if (r.kind === "input") {
                  const queued = offline.pendingValue(r.item(d, 0).key);
                  return (
                    <td key={d.date} className={cls}>
                      <NumberCell cell={`${r.testId}|${d.date}`} value={queued ?? v ?? 0} pending={queued !== undefined} editable={r.editable(d)} money={r.money} onSave={(n) => void offline.save(r.item(d, n))} />
                    </td>
                  );
                }
                const tone = r.tone === "diff" ? (v === null ? "" : v === 0 ? "okc" : "errc") : "";
                return (
                  <td key={d.date} data-calc={`${r.key}|${d.date}`} className={`calc ${cls} ${tone}`}>
                    {v === null ? "" : r.tone === "diff" && v === 0 ? "✓" : fmt(v)}
                  </td>
                );
              });
              const isCalc = r.kind === "calc";
              return (
                <tr key={r.key} className={`${isCalc ? "calcrow" : ""} ${isCalc && r.tone ? `tone-${r.tone}` : ""}`}>
                  <th className="sticky label">{r.label}</th>
                  {cells}
                  <td className="total">{r.kind === "input" || (r.kind === "calc" && r.sum) ? fmt(sum) : ""}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      </details>

      {selectedDay && <DayPanel day={selectedDay} grid={grid} viewer={viewer} barberName={barberName} />}
    </>
  );
}
