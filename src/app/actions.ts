"use server";

import { revalidatePath } from "next/cache";
import { redirect, unstable_rethrow } from "next/navigation";
import { endSession, requireUser, startSession } from "../lib/auth";
import { db } from "../lib/db";
import { interpretMessage } from "../services/assistant";
import { formatARS, monthLabel, todayBA } from "../domain/money";
import type { ServiceType } from "../domain/types";
import { getSessionUser, loginWithPin, type SessionUser } from "../services/auth";
import { addWithdrawal, markClosedDay, reopenDay, rendir } from "../services/closing";
import { closeDayFromGrid, quickCharge, quickMemberVisit, setChangeLeft, setDeclared, setMembershipCount, setProductCount, setServiceCount, type QuickTarget } from "../services/grid";
import { DomainError, isAdmin } from "../services/common";
import { addBarberPayment, setBarberOpening, voidBarberPayment } from "../services/barberpay";
import { addFundEntry, voidFundEntry } from "../services/memberfunds";
import { applySociosImport, parseSociosSheet, planSociosImport, readSociosWorkbook, sociosSheets } from "../import/socios";
import { addMemberPrice, adjustMember, copySessionsFromPreviousMonth, createMember, deleteMembers, registerPayment, registerPaymentAuto, setAttendance, editPayment, setMembersTiming, setPaymentsPeriod, setPlanPrice, setPaymentPeriod, setMemberSessions, updateMember, voidLedgerEntry } from "../services/members";
import { saveExpenseRow, addExpense, addExtraIncome, createConcept, createRecurring, deleteExpense, deleteExtraIncome, deleteRecurring, setConceptActive, updateExpense } from "../services/expenses";
import { addBarberRule, addProductPrice, addTariff, adjustStock, changeOwnPin, createBarber, createCajaUser, createProduct, resetPin, setUserActive, updateProductSettings } from "../services/admin";

export type ActionResult = { ok: true; message?: string; data?: unknown } | { ok: false; error: string };

async function run(fn: (user: SessionUser) => Promise<string | { message?: string; data?: unknown } | void>): Promise<ActionResult> {
  try {
    const user = await requireUser();
    const out = await fn(user);
    revalidatePath("/", "layout");
    if (out && typeof out === "object") return { ok: true, message: out.message, data: out.data };
    return { ok: true, message: out ?? undefined };
  } catch (e) {
    unstable_rethrow(e);
    if (e instanceof DomainError) return { ok: false, error: e.message };
    console.error(e);
    return { ok: false, error: "Ocurrió un error. Probá de nuevo." };
  }
}

const int = (v: unknown) => (typeof v === "number" ? v : Number(String(v ?? "").replace(/[^\d-]/g, "")) || 0);

export async function login(_prev: { error?: string } | undefined, form: FormData): Promise<{ error?: string }> {
  try {
    const user = await loginWithPin(db, String(form.get("username") ?? ""), String(form.get("pin") ?? ""));
    await startSession(user);
  } catch (e) {
    if (e instanceof DomainError) return { error: e.message };
    throw e;
  }
  redirect("/");
}

export async function logout() {
  await endSession();
  redirect("/login");
}

// --- Planilla: se carga la cantidad de cada cosa por día ---------------------------------------------------------------

export async function saveServiceCount(p: { date: string; userId: string; serviceType: ServiceType; count: number }) {
  return run(async (actor) => {
    await setServiceCount(db, { actor, ...p });
  });
}

export async function saveMembershipCount(p: { date: string; userId: string; count: number }) {
  return run(async (actor) => {
    await setMembershipCount(db, { actor, ...p });
  });
}

export async function saveProductCount(p: { date: string; productId: string; count: number }) {
  return run(async (actor) => {
    await setProductCount(db, { actor, ...p });
  });
}

export async function saveDeclared(p: { date: string; account: string; amount: number }) {
  return run(async (actor) => {
    await setDeclared(db, { actor, ...p });
  });
}

export async function saveChange(p: { date: string; amount: number }) {
  return run(async (actor) => {
    await setChangeLeft(db, { actor, ...p });
  });
}

export async function closeDayAction(p: { date: string; note: string }) {
  return run(async (actor) => {
    await closeDayFromGrid(db, { actor, ...p });
    return "Caja cerrada.";
  });
}

export async function reopenCaja(p: { date: string; reason: string }) {
  return run(async (actor) => {
    await reopenDay(db, { actor, ...p });
    return "Caja reabierta.";
  });
}

export async function markDayAsClosed(p: { date: string; reason: string }) {
  return run(async (actor) => {
    await markClosedDay(db, { actor, ...p });
    return "Día marcado como sin actividad.";
  });
}

export async function withdraw(p: { userId: string; amount: number; note: string }) {
  return run(async (actor) => {
    await addWithdrawal(db, { actor, date: todayBA(), userId: p.userId, amount: int(p.amount), note: p.note });
    return "Retiro registrado.";
  });
}

export async function handOver(p: { amount: number; receivedBy: string; note: string }) {
  return run(async (actor) => {
    await rendir(db, { actor, date: todayBA(), handedOver: int(p.amount), receivedBy: p.receivedBy, note: p.note });
    return "Rendición registrada.";
  });
}

// --- Mi PIN y configuración ---------------------------------------------------------------------------------------------------

export async function changePin(p: { current: string; next: string }) {
  return run(async (user) => {
    await changeOwnPin(db, { userId: user.id, ...p });
    // Cambiar el PIN cierra las demás sesiones; esta se renueva para no sacar a quien lo cambió.
    const fresh = await getSessionUser(db, user.id);
    if (fresh) await startSession(fresh);
    return "PIN actualizado.";
  });
}

export async function adminResetPin(p: { userId: string }) {
  return run(async (actor) => {
    const r = await resetPin(db, { actor, targetId: p.userId });
    return { data: r };
  });
}

export async function adminCreateBarber(p: { name: string; username: string; validFrom: string; commissionBp: number; drinkDeduction: number; drinkCost: number }) {
  return run(async (actor) => {
    const r = await createBarber(db, { actor, ...p, commissionBp: int(p.commissionBp), drinkDeduction: int(p.drinkDeduction), drinkCost: int(p.drinkCost) });
    return { data: { pin: r.pin, name: r.user.name, username: r.user.username } };
  });
}

export async function adminCreateCaja() {
  return run(async (actor) => {
    const r = await createCajaUser(db, { actor });
    return { data: r };
  });
}

export async function adminSetActive(p: { userId: string; active: boolean }) {
  return run(async (actor) => {
    await setUserActive(db, { actor, ...p });
    return p.active ? "Usuario activado." : "Usuario desactivado.";
  });
}

export async function adminAddRule(p: { userId: string; validFrom: string; commissionBp: number; drinkDeduction: number; drinkCost: number }) {
  return run(async (actor) => {
    await addBarberRule(db, { actor, ...p, commissionBp: int(p.commissionBp), drinkDeduction: int(p.drinkDeduction), drinkCost: int(p.drinkCost) });
    return "Comisión guardada.";
  });
}

export async function adminAddTariff(p: { serviceType: ServiceType; validFrom: string; price: number }) {
  return run(async (actor) => {
    await addTariff(db, { actor, ...p, price: int(p.price) });
    return "Tarifa guardada.";
  });
}

export async function adminCreateProduct(p: { name: string; kind: string; price: number; cost: number; stock: number; minStock: number; validFrom: string }) {
  return run(async (actor) => {
    await createProduct(db, { actor, ...p, price: int(p.price), cost: int(p.cost), stock: int(p.stock), minStock: int(p.minStock) });
    return "Producto creado.";
  });
}

export async function adminAddPrice(p: { productId: string; validFrom: string; price: number; cost: number }) {
  return run(async (actor) => {
    await addProductPrice(db, { actor, ...p, price: int(p.price), cost: int(p.cost) });
    return "Precio guardado.";
  });
}

export async function adminAdjustStock(p: { productId: string; mode: "SET" | "ADD"; quantity: number; reason: string }) {
  return run(async (actor) => {
    const r = await adjustStock(db, { actor, ...p, quantity: Number(p.quantity) });
    return `Stock: ${r.before} → ${r.after}`;
  });
}

export async function adminProductSettings(p: { productId: string; minStock?: number; active?: boolean }) {
  return run(async (actor) => {
    await updateProductSettings(db, { actor, ...p });
    return "Guardado.";
  });
}

// --- Gastos ----------------------------------------------------------------------------------------------------------------------

export async function saveExpense(p: { date: string; conceptId: string; amount: number; description: string; receiptData: string | null; accountKey: string | null }) {
  return run(async (actor) => {
    await addExpense(db, { actor, ...p, amount: int(p.amount), trusted: false }); // trusted nunca viene del cliente
    return "Gasto cargado.";
  });
}

export async function saveExpenseRowAction(p: { id?: string; date: string; concept: string; amount: number; accountKey: string | null; description: string }) {
  return run(async (actor) => {
    await saveExpenseRow(db, { actor, ...p, amount: int(p.amount) });
    return p.id ? "Gasto actualizado." : "Gasto cargado.";
  });
}

export async function editExpense(p: { id: string; date: string; conceptId: string; amount: number; description: string; accountKey?: string | null }) {
  return run(async (actor) => {
    await updateExpense(db, { actor, ...p, amount: int(p.amount) });
    return "Gasto actualizado.";
  });
}

export async function removeExpense(p: { id: string }) {
  return run(async (actor) => {
    await deleteExpense(db, { actor, ...p });
    return "Gasto borrado.";
  });
}

export async function saveConcept(p: { name: string; category: string }) {
  return run(async (actor) => {
    await createConcept(db, { actor, ...p, trusted: false }); // trusted nunca viene del cliente
    return "Concepto creado.";
  });
}

export async function toggleConcept(p: { id: string; active: boolean }) {
  return run(async (actor) => {
    await setConceptActive(db, { actor, ...p });
    return p.active ? "Concepto activado." : "Concepto dado de baja.";
  });
}

export async function saveRecurring(p: { conceptId: string; dayOfMonth: number; amount: number | null; description: string }) {
  return run(async (actor) => {
    await createRecurring(db, { actor, ...p, amount: p.amount ? int(p.amount) : null });
    return "Gasto fijo guardado.";
  });
}

export async function removeRecurring(p: { id: string }) {
  return run(async (actor) => {
    await deleteRecurring(db, { actor, ...p });
    return "Gasto fijo borrado.";
  });
}

export async function saveExtraIncome(p: { date: string; concept: string; amount: number; note: string }) {
  return run(async (actor) => {
    await addExtraIncome(db, { actor, ...p, amount: int(p.amount) });
    return "Ingreso cargado.";
  });
}

export async function removeExtraIncome(p: { id: string }) {
  return run(async (actor) => {
    await deleteExtraIncome(db, { actor, ...p });
    return "Ingreso borrado.";
  });
}

// --- Socios (membresías) ------------------------------------------------------------------------------------------------------

export async function toggleAttendance(p: { memberId: string; date: string; present: boolean }) {
  return run(async (actor) => {
    await setAttendance(db, { actor, ...p });
  });
}

export async function saveMember(p: { name: string; plan: string; payTiming: string; serviceType: string; userId: string | null; price: number | null; phone: string; note: string }) {
  return run(async (actor) => {
    await createMember(db, { actor, ...p, price: p.price ? int(p.price) : undefined });
    return "Socio agregado.";
  });
}

/** Alta desde la planilla de socios: crea el socio y, si vienen, carga las sesiones del mes y el cobro (imputado a ese mes). */
export async function saveMemberRow(p: { name: string; plan: string; serviceType: string; userId: string | null; payTiming: string; price: number | null; month: string; sessions: number; amount: number; method: string; date: string }) {
  return run(async (actor) => {
    const m = await createMember(db, { actor, name: p.name, plan: p.plan, serviceType: p.serviceType, userId: p.userId, payTiming: p.payTiming, price: p.price ? int(p.price) : undefined });
    if (int(p.sessions) > 0) await setMemberSessions(db, { actor, memberId: m.id, month: p.month, sessions: int(p.sessions) });
    if (int(p.amount) > 0) await registerPayment(db, { actor, memberId: m.id, date: p.date, amount: int(p.amount), method: p.method, period: p.month });
    return `Socio ${m.name} agregado.`;
  });
}

export async function savePlanPrice(p: { plan: string; serviceType: string; price: number; validFrom: string }) {
  return run(async (actor) => {
    const r = await setPlanPrice(db, { actor, ...p, price: int(p.price) });
    const extra = r.custom.length ? ` ${r.custom.length} con precio propio no cambian: ${r.custom.slice(0, 5).join(", ")}${r.custom.length > 5 ? "…" : ""}.` : "";
    return `Precio actualizado. ${r.updated} socio${r.updated === 1 ? "" : "s"} del plan lo toman desde esa fecha.${extra}`;
  });
}

export async function editMember(p: { id: string; name: string; plan?: string; payTiming?: string; userId: string | null; serviceType: string; phone: string; active: boolean }) {
  return run(async (actor) => {
    await updateMember(db, { actor, ...p });
    return "Socio actualizado.";
  });
}

export async function saveMemberPrice(p: { memberId: string; validFrom: string; price: number }) {
  return run(async (actor) => {
    await addMemberPrice(db, { actor, ...p, price: int(p.price) });
    return "Precio guardado.";
  });
}

export async function saveMemberPayment(p: { memberId: string; date: string; amount: number; method: string; period?: string; note: string }) {
  return run(async (actor) => {
    if (p.period) {
      await registerPayment(db, { actor, ...p, period: p.period, amount: int(p.amount) });
      return `Cobro registrado en ${monthLabel(p.period)}.`;
    }
    const parts = await registerPaymentAuto(db, { actor, ...p, amount: int(p.amount) });
    return `Cobro registrado: ${parts.map((x) => `${monthLabel(x.period)} ${formatARS(x.amount)}`).join(" + ")}.`;
  });
}

export async function saveMemberSessions(p: { memberId: string; month: string; sessions: number | null }) {
  return run(async (actor) => {
    await setMemberSessions(db, { actor, ...p });
    return "Sesiones guardadas.";
  });
}

export async function removeMembers(p: { ids: string[]; reason: string }) {
  return run(async (actor) => {
    const r = await deleteMembers(db, { actor, ...p });
    return r.deleted === 1 ? "Socio eliminado." : `${r.deleted} socios eliminados.`;
  });
}

export async function copyMonthSessions(p: { month: string }) {
  return run(async (actor) => {
    const r = await copySessionsFromPreviousMonth(db, { actor, month: p.month });
    return r.copied === 0
      ? "No había socios para completar: todos ya tienen sesiones este mes o no vinieron el mes anterior."
      : `Se cargaron las sesiones de ${r.copied} socio${r.copied === 1 ? "" : "s"} como el mes anterior. Corregí las que cambien.`;
  });
}

export async function saveMemberAdjustment(p: { memberId: string; date: string; amount: number; reason: string }) {
  return run(async (actor) => {
    await adjustMember(db, { actor, ...p, amount: Number(p.amount) });
    return "Ajuste registrado.";
  });
}

export async function changeMembersTiming(p: { ids: string[]; payTiming: string }) {
  return run(async (actor) => {
    const r = await setMembersTiming(db, { actor, ...p });
    return `Modalidad cambiada en ${r.changed} de ${r.total} socio${r.total === 1 ? "" : "s"}.`;
  });
}

export async function editMemberPayment(p: { id: string; amount: number; date: string; method: string; period: string; note: string }) {
  return run(async (actor) => {
    await editPayment(db, { actor, ...p, amount: int(p.amount) });
    return "Cobro corregido.";
  });
}

export async function movePaymentsPeriod(p: { ids: string[]; period: string }) {
  return run(async (actor) => {
    const r = await setPaymentsPeriod(db, { actor, ...p });
    return `${r.moved} cobro${r.moved === 1 ? "" : "s"} movido${r.moved === 1 ? "" : "s"} de mes.`;
  });
}

export async function changePaymentPeriod(p: { id: string; period: string }) {
  return run(async (actor) => {
    await setPaymentPeriod(db, { actor, ...p });
    return "Cobro movido de mes.";
  });
}

export async function voidMemberEntry(p: { id: string; reason: string }) {
  return run(async (actor) => {
    await voidLedgerEntry(db, { actor, ...p });
    return "Movimiento anulado.";
  });
}

// --- Importar los socios desde la planilla de Excel ----------------------------------------------------------------------------

async function readSociosForm(form: FormData) {
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) throw new DomainError("ARCHIVO_FALTANTE", "Elegí el archivo de Excel (.xlsx) de la planilla.");
  if (file.size > 5_000_000) throw new DomainError("ARCHIVO_GRANDE", "El archivo es demasiado grande (máximo 5 MB).");
  let wb;
  try {
    wb = await readSociosWorkbook(Buffer.from(await file.arrayBuffer()));
  } catch {
    throw new DomainError("ARCHIVO_INVALIDO", "No se pudo leer el archivo. Tiene que ser un Excel (.xlsx).");
  }
  const sheets = sociosSheets(wb);
  if (sheets.length === 0) throw new DomainError("SIN_HOJAS", "No encontré hojas de socios (con las columnas NOMBRE y SESIONES) en ese archivo.");
  const wanted = String(form.get("sheet") ?? "");
  const pick = sheets.find((x) => x.name === wanted) ?? sheets[sheets.length - 1]!;
  const parsed = parseSociosSheet(wb.getWorksheet(pick.name)!, pick.month);
  return { sheets, parsed };
}

/** Vista previa: no guarda nada. */
export async function previewSocios(form: FormData) {
  return run(async (actor) => {
    if (!isAdmin(actor)) throw new DomainError("SOLO_ADMIN", "Solo el admin o el dueño pueden importar socios.");
    const { sheets, parsed } = await readSociosForm(form);
    return { data: { sheets, plan: await planSociosImport(db, parsed) } };
  });
}

export async function importSocios(form: FormData) {
  return run(async (actor) => {
    if (!isAdmin(actor)) throw new DomainError("SOLO_ADMIN", "Solo el admin o el dueño pueden importar socios.");
    const { parsed } = await readSociosForm(form);
    const plan = await planSociosImport(db, parsed);
    const r = await applySociosImport(db, actor, plan);
    return { message: `Listo: ${r.created} socio${r.created === 1 ? "" : "s"} nuevo${r.created === 1 ? "" : "s"}, ${r.sessionsSet} mes${r.sessionsSet === 1 ? "" : "es"} con sesiones y ${r.payments} cobro${r.payments === 1 ? "" : "s"} cargado${r.payments === 1 ? "" : "s"}.`, data: { result: r, month: plan.month } };
  });
}

// --- Cuentas de socios: efectivo a rendir, bebida y ganancia -------------------------------------------------------------------

export async function saveFundEntry(p: { fund: string; kind: string; amount: number; date: string; note: string }) {
  return run(async (actor) => {
    await addFundEntry(db, { actor, ...p, amount: Number(p.amount) });
    return "Movimiento registrado.";
  });
}

export async function voidFundEntryAction(p: { id: string; reason: string }) {
  return run(async (actor) => {
    await voidFundEntry(db, { actor, ...p });
    return "Movimiento anulado.";
  });
}

// --- Pagos a los barberos -------------------------------------------------------------------------------------------------------

export async function saveBarberPayment(p: { userId: string; date: string; amount: number; method: string; note: string; direction?: "A_BARBERO" | "DEL_BARBERO" }) {
  return run(async (actor) => {
    await addBarberPayment(db, { actor, ...p, amount: int(p.amount) });
    return p.direction === "DEL_BARBERO" ? "Devolución registrada." : "Pago registrado.";
  });
}

export async function saveBarberOpening(p: { userId: string; month: string; debt: number | null; note?: string }) {
  return run(async (actor) => {
    await setBarberOpening(db, { actor, ...p, debt: p.debt === null ? null : int(p.debt) });
    return p.debt === null ? "Saldo inicial quitado: vuelve a arrastrar el historial." : "Saldo inicial guardado.";
  });
}

export async function voidBarberPaymentAction(p: { id: string; reason: string }) {
  return run(async (actor) => {
    await voidBarberPayment(db, { actor, ...p });
    return "Pago anulado.";
  });
}

// --- Asistente: escribir lo que pasó y la app propone qué cargar (se confirma antes de guardar) ---------------------------

export async function askAssistant(p: { text: string }) {
  return run(async (actor) => {
    const r = await interpretMessage(db, { actor, text: p.text, today: todayBA() });
    return { message: r.reply, data: r };
  });
}

/** Suma unidades vendidas de un producto al día (lo mismo que subir la celda de la planilla). */
export async function addProductUnits(p: { date: string; productId: string; quantity: number }) {
  return run(async (actor) => {
    const quantity = int(p.quantity);
    if (quantity <= 0) throw new DomainError("CANTIDAD_INVALIDA", "La cantidad debe ser mayor a 0.");
    const rows = await db.sale.findMany({ where: { date: p.date, userId: null, kind: "PRODUCT", productId: p.productId, deletedAt: null } });
    const before = rows.reduce((a, r) => a + r.quantity, 0);
    await setProductCount(db, { actor, date: p.date, productId: p.productId, count: before + quantity });
    return `Venta cargada: ${before + quantity} en el día.`;
  });
}

/** Cobro en el momento desde el celular: un servicio o producto más (o menos) y su precio en la cuenta con que se pagó. */
export async function quickChargeAction(p: { date: string; target: QuickTarget; account: string | null; delta: 1 | -1 }) {
  return run(async (actor) => {
    const r = await quickCharge(db, { actor, ...p });
    return { message: p.account ? `${p.delta > 0 ? "Cobrado" : "Descontado"} ${formatARS(r.price)}.` : undefined, data: r };
  });
}

/** Socio que vino (desde el celular): asistencia + suma en la planilla del barbero. */
export async function quickMemberVisitAction(p: { date: string; userId: string; memberId: string; present: boolean }) {
  return run(async (actor) => {
    await quickMemberVisit(db, { actor, ...p });
    return p.present ? "Asistencia del socio registrada." : "Asistencia sacada.";
  });
}
