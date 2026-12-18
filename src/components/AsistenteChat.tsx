"use client";
import { useEffect, useRef, useState } from "react";
import { addProductUnits, askAssistant, saveExpenseRowAction, saveMemberPayment, type ActionResult } from "../app/actions";
import type { Choice } from "../domain/chatparse";
import type { Proposal } from "../services/assistant";
import { useAction } from "./useAction";

type Status = "pendiente" | "cargado" | "descartado" | "error";
interface Item { p: Proposal; status: Status; note?: string }
interface Turn { id: number; text: string; reply?: string; items: Item[]; choices?: Choice[]; failed?: string }

const EXAMPLES = ["Pagué la luz 45.000 con efectivo", "Cobré a Matías 66 mil por transferencia", "Vendí 2 pomadas", "Ayer compré insumos 12.500 con la cuenta de Juan"];
const EXPENSE_EXAMPLES = ["Compré café 3.500 con efectivo", "Pagué artículos de limpieza 8.200", "Compré agua 2.000"];
const HISTORY = "c95.asistente";

/** Lo que dispara cada propuesta al confirmarla: las mismas acciones que usan Gastos, Socios y la Planilla. */
function save(p: Proposal): Promise<ActionResult> {
  if (p.kind === "GASTO") return saveExpenseRowAction({ date: p.date, concept: p.concept, amount: p.amount, accountKey: p.accountKey, description: p.description || "Cargado desde el asistente" });
  if (p.kind === "COBRO_SOCIO") return saveMemberPayment({ memberId: p.memberId, date: p.date, amount: p.amount, method: p.method, note: "Cargado desde el asistente" });
  return addProductUnits({ date: p.date, productId: p.productId, quantity: p.quantity });
}

/**
 * Chat de carga: se escribe lo que pasó, el asistente propone los movimientos y cada uno se carga recién al tocar "Cargar".
 * Así nada entra por error: si entendió mal, se descarta y se escribe de nuevo.
 */
export default function AsistenteChat({ onlyExpenses = false }: { onlyExpenses?: boolean }) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [text, setText] = useState("");
  const ask = useAction();
  const act = useAction();
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(HISTORY);
      if (raw) setTurns(JSON.parse(raw) as Turn[]);
    } catch { /* sin almacenamiento: arranca vacío */ }
  }, []);
  useEffect(() => {
    try { sessionStorage.setItem(HISTORY, JSON.stringify(turns.slice(-20))); } catch { /* ignorar */ }
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [turns]);

  const send = (msg = text) => {
    const t = msg.trim();
    if (!t || ask.pending) return;
    const id = Date.now();
    setTurns((all) => [...all, { id, text: t, items: [] }]);
    setText("");
    ask.run(
      async () => {
        const r = await askAssistant({ text: t });
        // El error se muestra en la burbuja de la conversación, no también en el cartel.
        if (!r.ok) setTurns((all) => all.map((x) => (x.id === id ? { ...x, failed: r.error } : x)));
        return r.ok ? { ...r, message: undefined } : { ok: true as const, data: null };
      },
      (r) => {
        const d = r.data as { reply: string; proposals: Proposal[]; choices?: Choice[] } | null;
        if (!d) return;
        setTurns((all) => all.map((x) => (x.id === id ? { ...x, reply: d.reply, choices: d.choices ?? [], items: d.proposals.map((p) => ({ p, status: "pendiente" as Status })) } : x)));
        inputRef.current?.focus();
      },
    );
  };

  const setItem = (turnId: number, idx: number, patch: Partial<Item>) =>
    setTurns((all) => all.map((t) => (t.id === turnId ? { ...t, items: t.items.map((it, i) => (i === idx ? { ...it, ...patch } : it)) } : t)));

  const confirm = (turnId: number, idx: number, p: Proposal) =>
    act.run(
      async () => {
        const r = await save(p);
        setItem(turnId, idx, r.ok ? { status: "cargado", note: r.message } : { status: "error", note: r.error });
        return r;
      },
    );

  const confirmAll = (t: Turn) => {
    t.items.forEach((it, i) => { if (it.status === "pendiente" || it.status === "error") confirm(t.id, i, it.p); });
  };

  return (
    <div className="chat">
      <div className="chatlog" aria-live="polite">
        {turns.length === 0 && (
          <div className="card chathelp">
            <p style={{ marginTop: 0 }}>Escribí lo que pasó, como se lo dirías a alguien. Te muestro qué voy a cargar y lo guardo cuando toques <b>Cargar</b>.</p>
            <div className="chips">
              {(onlyExpenses ? EXPENSE_EXAMPLES : EXAMPLES).map((e) => <button key={e} type="button" className="pill" onClick={() => send(e)}>{e}</button>)}
            </div>
          </div>
        )}
        {turns.map((t) => {
          const pend = t.items.filter((it) => it.status === "pendiente" || it.status === "error").length;
          return (
            <div key={t.id} className="turn">
              <div className="bubble me">{t.text}</div>
              {t.failed ? (
                <div className="bubble bot err">{t.failed}</div>
              ) : t.reply === undefined ? (
                <div className="bubble bot muted">Pensando…</div>
              ) : (
                <div className="bubble bot">
                  {t.reply && <p>{t.reply}</p>}
                  {t.items.map((it, i) => (
                    <div key={i} className={`proposal ${it.status}`}>
                      <span className="ptxt">{it.p.summary}{it.note ? <small>{it.note}</small> : null}</span>
                      {it.status === "pendiente" || it.status === "error" ? (
                        <span className="row" style={{ flexWrap: "nowrap" }}>
                          <button type="button" className="btn primary" disabled={act.pending} onClick={() => confirm(t.id, i, it.p)}>{it.status === "error" ? "Reintentar" : "Cargar"}</button>
                          <button type="button" className="btn" aria-label="Descartar" onClick={() => setItem(t.id, i, { status: "descartado" })}>✕</button>
                        </span>
                      ) : (
                        <span className={`chip ${it.status === "cargado" ? "ok" : ""}`}>{it.status === "cargado" ? "Cargado ✓" : "Descartado"}</span>
                      )}
                    </div>
                  ))}
                  {t.choices && t.choices.length > 0 && (
                    <div className="chips" role="group" aria-label="Opciones">
                      {t.choices.map((c) => <button key={c.label} type="button" className="pill" disabled={ask.pending} onClick={() => send(c.text)}>{c.label}</button>)}
                    </div>
                  )}
                  {pend > 1 && <button type="button" className="btn primary" disabled={act.pending} onClick={() => confirmAll(t)}>Cargar los {pend}</button>}
                </div>
              )}
            </div>
          );
        })}
        <div ref={endRef} />
      </div>
      <form className="chatbar" onSubmit={(e) => { e.preventDefault(); send(); }}>
        <textarea
          ref={inputRef}
          rows={1}
          aria-label="Mensaje para el asistente"
          placeholder={onlyExpenses ? "Ej.: compré café 3.500" : "Ej.: pagué el alquiler 300.000"}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }}
        />
        <button className="btn primary" type="submit" disabled={ask.pending || !text.trim()}>{ask.pending ? "…" : "Enviar"}</button>
      </form>
      {turns.length > 0 && <button type="button" className="btn" style={{ marginTop: 8 }} onClick={() => setTurns([])}>Limpiar conversación</button>}
      {ask.toast}
      {act.toast}
    </div>
  );
}
