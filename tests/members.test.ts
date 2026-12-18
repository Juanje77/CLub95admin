import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { addMemberPrice, adjustMember, copySessionsFromPreviousMonth, createMember, deleteMembers, getMemberLedger, setMembersTiming, setPaymentPeriod, setPlanPrice, planPrices, defaultMemberPrice, editPayment, listMonthPayments, setPaymentsPeriod, getMembersMonth, getMemberStatement, memberAlertData, membershipLaborFor, membershipMonthTotals, registerPayment, registerPaymentAuto, setAttendance, setMemberSessions, updateMember, voidLedgerEntry } from "../src/services/members";
import { getDayFigures } from "../src/services/figures";
import { getMonthGrid } from "../src/services/grid";
import { computeSettlement } from "../src/services/settlement";
import { syncAlerts } from "../src/services/alerts";
import { allocatePayment, dueDate, defaultPeriod, monthStatus, owedMonths, buildStatement } from "../src/domain/members";
import { DomainError, type Actor } from "../src/services/common";
import { freshDb, seed, type Seed } from "./helpers/db";

const NOW = new Date("2026-10-08T15:00:00Z"); // jueves 8/10/2026
const TODAY = "2026-10-08";
let db: PrismaClient;
let ids: Seed;
let lucio: Actor;
let jere: Actor;
let ale: Actor;
let m1: string; // corte y barba, de Jere
let m2: string; // corte, de Lucio

const code = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    if (e instanceof DomainError) return e.code;
    throw e;
  }
  return null;
};
const row = async (id: string, month = "2026-10") => (await getMembersMonth(db, month, NOW)).members.find((m) => m.id === id)!;

beforeEach(async () => {
  db = freshDb();
  ids = await seed(db);
  lucio = { id: ids.lucio, role: "BARBERO" };
  jere = { id: ids.jere, role: "BARBERO" };
  ale = { id: ids.ale, role: "ADMIN" };
  m1 = (await createMember(db, { actor: ale, name: "Matías Arrue", serviceType: "CORTE_BARBA", userId: ids.jere, price: 16500, startDate: "2026-09-01", now: NOW })).id;
  m2 = (await createMember(db, { actor: ale, name: "Gaspar Gallegos", serviceType: "CORTE", userId: ids.lucio, price: 15000, startDate: "2026-09-01", now: NOW })).id;
});
afterEach(async () => {
  await db.$disconnect();
});

describe("alta de socios", () => {
  it("el precio por sesión sale del plan y del tipo: Black 16.250 / 17.500, Gold 20.000 / 23.000", async () => {
    const mk = async (plan: string, serviceType: string) => (await row((await createMember(db, { actor: ale, name: `${plan} ${serviceType}`, plan, serviceType, userId: null, now: NOW })).id)).price;
    expect(await mk("BLACK", "CORTE")).toBe(16250);
    expect(await mk("BLACK", "CORTE_BARBA")).toBe(17500);
    expect(await mk("GOLD", "CORTE")).toBe(20000);
    expect(await mk("GOLD", "CORTE_BARBA")).toBe(23000);
    expect(await code(createMember(db, { actor: ale, name: "X", plan: "PLATINO", serviceType: "CORTE", userId: null, now: NOW }))).toBe("PLAN_INVALIDO");
  });
  it("se puede fijar otro precio y valida los datos", async () => {
    const m = await createMember(db, { actor: ale, name: "Nuevo", serviceType: "CORTE", userId: null, price: 14000, now: NOW });
    expect((await row(m.id)).price).toBe(14000);
    expect(await code(createMember(db, { actor: ale, name: " ", serviceType: "CORTE", userId: null, now: NOW }))).toBe("NOMBRE_OBLIGATORIO");
    expect(await code(createMember(db, { actor: ale, name: "X", serviceType: "BARBA", userId: null, now: NOW }))).toBe("TIPO_INVALIDO");
    expect(await code(createMember(db, { actor: ale, name: "X", serviceType: "CORTE", userId: ids.juan, now: NOW }))).toBe("BARBERO_INVALIDO");
    expect(await code(createMember(db, { actor: lucio, name: "X", serviceType: "CORTE", userId: null, now: NOW }))).toBe("SOLO_ADMIN");
  });
  it("el precio default se puede cambiar en la configuración (formato nuevo y viejo)", async () => {
    await db.setting.create({ data: { key: "memberPrices", value: JSON.stringify({ GOLD: { CORTE: 21000 }, CORTE_BARBA: 18000 }) } });
    const gold = await createMember(db, { actor: ale, name: "Otro", plan: "GOLD", serviceType: "CORTE", userId: null, now: NOW });
    expect((await row(gold.id)).price).toBe(21000);
    const oldFormat = await createMember(db, { actor: ale, name: "Viejo", serviceType: "CORTE_BARBA", userId: null, now: NOW });
    expect((await row(oldFormat.id)).price).toBe(18000); // el formato viejo se toma como Black
    const rest = await createMember(db, { actor: ale, name: "Resto", plan: "GOLD", serviceType: "CORTE_BARBA", userId: null, now: NOW });
    expect((await row(rest.id)).price).toBe(23000); // lo que no se configuró sale del default
  });
  it("tildar dos veces no duplica; destildar y volver a tildar reutiliza la fila", async () => {
    await setAttendance(db, { actor: lucio, memberId: m1, date: TODAY, present: true, now: NOW });
    expect((await setAttendance(db, { actor: lucio, memberId: m1, date: TODAY, present: true, now: NOW })).changed).toBe(false);
    await setAttendance(db, { actor: lucio, memberId: m1, date: TODAY, present: false, now: NOW });
    expect((await row(m1)).visits).toBe(0);
    await setAttendance(db, { actor: lucio, memberId: m1, date: TODAY, present: true, now: NOW });
    expect(await db.attendance.count({ where: { memberId: m1 } })).toBe(1);
    expect((await row(m1)).visits).toBe(1);
  });
});

describe("cuenta corriente: debe, haber y saldo", () => {
  beforeEach(async () => {
    for (const d of ["2026-09-04", "2026-09-18"]) await setAttendance(db, { actor: ale, memberId: m1, date: d, present: true, now: NOW });
    for (const d of ["2026-10-02", "2026-10-03", "2026-10-07"]) await setAttendance(db, { actor: ale, memberId: m1, date: d, present: true, now: NOW });
  });

  it("cobra visitas × precio y el saldo arrastra los meses anteriores", async () => {
    const r = await row(m1);
    expect(r).toMatchObject({ visits: 3, charged: 49500, paid: 0, balance: 82500, carried: 33000 });
  });
  it("un pago baja el saldo; lo arrastrado se cancela primero con el pago total", async () => {
    await registerPayment(db, { actor: ale, memberId: m1, date: "2026-10-05", amount: 30000, method: "BANCO", now: NOW });
    const r = await row(m1);
    expect(r).toMatchObject({ paid: 0, balance: 52500, carried: 3000 }); // sin indicar mes, el cobro cubre septiembre (el más viejo con deuda)
    expect(await row(m1, "2026-09")).toMatchObject({ paid: 30000, status: "PARCIAL" });
  });
  it("los ajustes manuales llevan motivo: + suma deuda, − la baja", async () => {
    await adjustMember(db, { actor: ale, memberId: m1, date: TODAY, amount: 2000, reason: "Corte extra fuera de plan", now: NOW });
    await adjustMember(db, { actor: ale, memberId: m1, date: TODAY, amount: -1500, reason: "Descuento por demora", now: NOW });
    expect((await row(m1)).balance).toBe(82500 + 2000 - 1500);
    expect(await code(adjustMember(db, { actor: ale, memberId: m1, date: TODAY, amount: 500, reason: " ", now: NOW }))).toBe("MOTIVO_OBLIGATORIO");
    expect(await code(adjustMember(db, { actor: ale, memberId: m1, date: TODAY, amount: 0, reason: "x", now: NOW }))).toBe("MONTO_INVALIDO");
    const led = await getMemberLedger(db, m1);
    expect(led.map((l) => [l.kind, l.debit, l.credit])).toEqual(expect.arrayContaining([["AJUSTE", 2000, 0], ["AJUSTE", 0, 1500]]));
  });
  it("anular un movimiento lo saca del saldo y queda registrado", async () => {
    const p = await registerPayment(db, { actor: ale, memberId: m1, date: TODAY, amount: 10000, method: "EFECTIVO", now: NOW });
    await voidLedgerEntry(db, { actor: ale, id: p.id, reason: "Se cargó dos veces" });
    expect((await row(m1)).paid).toBe(0);
    expect(await code(voidLedgerEntry(db, { actor: ale, id: p.id, reason: "x" }))).toBe("MOVIMIENTO_INEXISTENTE");
    expect(await db.auditLog.count({ where: { entity: "MemberLedger", action: "DELETE" } })).toBe(1);
  });
  it("valida los pagos: monto, medio, fecha y permisos", async () => {
    const base = { actor: ale, memberId: m1, date: TODAY, amount: 1000, method: "BANCO", now: NOW };
    expect(await code(registerPayment(db, { ...base, amount: 0 }))).toBe("MONTO_INVALIDO");
    expect(await code(registerPayment(db, { ...base, method: "CHEQUE" }))).toBe("MEDIO_DE_PAGO_INVALIDO");
    expect(await code(registerPayment(db, { ...base, date: "2026-10-09" }))).toBe("FECHA_FUTURA");
    expect(await code(registerPayment(db, { ...base, actor: lucio }))).toBe("SOLO_ADMIN");
  });
});

describe("la planilla de socios: sesiones del mes, cobro imputado y estado", () => {
  it("las sesiones cargadas a mano mandan sobre la asistencia y se cobran al precio vigente", async () => {
    await setAttendance(db, { actor: ale, memberId: m1, date: "2026-10-02", present: true, now: NOW });
    expect(await row(m1)).toMatchObject({ visits: 1, manual: false, charged: 16500 });
    await setMemberSessions(db, { actor: ale, memberId: m1, month: "2026-10", sessions: 4 });
    expect(await row(m1)).toMatchObject({ visits: 4, manual: true, charged: 66000, status: "PENDIENTE" }); // todavía no venció
    await setMemberSessions(db, { actor: ale, memberId: m1, month: "2026-10", sessions: null }); // vuelve a contar la asistencia
    expect(await row(m1)).toMatchObject({ visits: 1, manual: false, charged: 16500 });
    expect(await db.auditLog.count({ where: { entity: "MemberMonth" } })).toBe(2); // alta y borrado
  });
  it("valida mes, cantidad y permisos", async () => {
    expect(await code(setMemberSessions(db, { actor: ale, memberId: m1, month: "2026-13", sessions: 4 }))).toBe("MES_INVALIDO");
    expect(await code(setMemberSessions(db, { actor: ale, memberId: m1, month: "2026-10", sessions: 4.5 }))).toBe("SESIONES_INVALIDAS");
    expect(await code(setMemberSessions(db, { actor: ale, memberId: m1, month: "2026-10", sessions: 32 }))).toBe("SESIONES_INVALIDAS");
    expect(await code(setMemberSessions(db, { actor: lucio, memberId: m1, month: "2026-10", sessions: 4 }))).toBe("SOLO_ADMIN");
  });
  it("estado del mes: INPAGO, PARCIAL y PAGO, con la diferencia como en la planilla", async () => {
    await setMemberSessions(db, { actor: ale, memberId: m1, month: "2026-10", sessions: 4 }); // 66.000
    await registerPayment(db, { actor: ale, memberId: m1, date: "2026-10-02", amount: 15000, method: "BANCO", period: "2026-10", now: NOW });
    expect(await row(m1)).toMatchObject({ paid: 15000, diff: -51000, status: "PARCIAL", lastPayDate: "2026-10-02" });
    await registerPayment(db, { actor: ale, memberId: m1, date: TODAY, amount: 51000, method: "EFECTIVO", period: "2026-10", now: NOW });
    expect(await row(m1)).toMatchObject({ paid: 66000, diff: 0, status: "PAGO", lastPayDate: TODAY, balance: 0 });
  });
  it("un cobro sin mes se imputa al mes más viejo con deuda; si no debe nada, es un pago adelantado", async () => {
    await setMemberSessions(db, { actor: ale, memberId: m1, month: "2026-09", sessions: 4 }); // 66.000
    await setMemberSessions(db, { actor: ale, memberId: m1, month: "2026-10", sessions: 4 }); // 66.000
    await registerPayment(db, { actor: ale, memberId: m1, date: "2026-10-02", amount: 66000, method: "BANCO", now: NOW });
    expect((await row(m1, "2026-09")).status).toBe("PAGO");
    expect((await row(m1, "2026-10")).status).toBe("PENDIENTE");
    await registerPayment(db, { actor: ale, memberId: m1, date: "2026-10-03", amount: 66000, method: "BANCO", now: NOW });
    expect((await row(m1, "2026-10")).status).toBe("PAGO");
    await registerPayment(db, { actor: ale, memberId: m1, date: "2026-10-04", amount: 66000, method: "BANCO", now: NOW }); // ya no debe nada: queda a favor
    expect((await getMemberStatement(db, m1)).map((r) => [r.month, r.status, r.balance])).toEqual([["2026-09", "PAGO", -66000], ["2026-10", "PAGO", -66000]]); // el tercer cobro (principio de mes, sin deuda) cae en septiembre
    expect((await row(m1)).balance).toBe(-66000);
  });
  it("cobro automático: un solo monto se reparte entre los meses que debe y lo que sobra va al mes que paga", async () => {
    await setMemberSessions(db, { actor: ale, memberId: m1, month: "2026-09", sessions: 4 }); // 66.000
    await setMemberSessions(db, { actor: ale, memberId: m1, month: "2026-10", sessions: 4 }); // 66.000
    await registerPayment(db, { actor: ale, memberId: m1, date: "2026-09-20", amount: 16000, method: "BANCO", period: "2026-09", now: NOW }); // septiembre parcial
    expect((await row(m1)).owed).toEqual([{ period: "2026-09", amount: 50000 }, { period: "2026-10", amount: 66000 }]);
    const parts = await registerPaymentAuto(db, { actor: ale, memberId: m1, date: TODAY, amount: 130000, method: "BANCO", now: NOW });
    expect(parts).toEqual([{ period: "2026-09", amount: 50000 }, { period: "2026-10", amount: 80000 }]);
    expect((await row(m1, "2026-09")).status).toBe("PAGO");
    expect((await row(m1)).balance).toBe(-14000); // le quedan 14.000 a favor en octubre
    expect((await getMemberLedger(db, m1)).filter((l) => l.kind === "PAGO" && l.date === TODAY)).toHaveLength(2);
  });
  it("reparto: el saldo a favor de un mes cubre deuda vieja y un adelantado sin deuda va al mes que paga", () => {
    const rows = buildStatement([
      { month: "2026-09", sessions: 4, charge: 60000, adjust: 0, paid: 40000 },
      { month: "2026-10", sessions: 4, charge: 60000, adjust: 0, paid: 70000 },
    ]);
    expect(owedMonths(rows, "2026-10")).toEqual([{ period: "2026-09", amount: 10000 }]);
    expect(allocatePayment([], 70000, "2026-12")).toEqual([{ period: "2026-12", amount: 70000 }]);
    expect(allocatePayment([{ period: "2026-11", amount: 60000 }], 130000, "2026-12")).toEqual([{ period: "2026-11", amount: 60000 }, { period: "2026-12", amount: 70000 }]);
  });
  it("si un socio no paga, la deuda se arrastra mes a mes y no se pierde", async () => {
    await setMemberSessions(db, { actor: ale, memberId: m1, month: "2026-08", sessions: 4 }); // 66.000 sin pagar
    await setMemberSessions(db, { actor: ale, memberId: m1, month: "2026-09", sessions: 5 }); // 82.500
    await registerPayment(db, { actor: ale, memberId: m1, date: "2026-09-10", amount: 30000, method: "BANCO", period: "2026-09", now: NOW });
    await setMemberSessions(db, { actor: ale, memberId: m1, month: "2026-10", sessions: 4 }); // 66.000
    const st = await getMemberStatement(db, m1, NOW);
    expect(st.map((r) => [r.month, r.due, r.paid, r.balance, r.status])).toEqual([
      ["2026-08", 66000, 0, 66000, "INPAGO"], // venció el 10/09
      ["2026-09", 82500, 30000, 118500, "PARCIAL"],
      ["2026-10", 66000, 0, 184500, "PENDIENTE"], // vence el 10/11
    ]);
    expect(await row(m1)).toMatchObject({ balance: 184500, carried: 118500, oldestUnpaid: "2026-08" });
  });
  it("el aporte al barbero y al local sale de lo cobrado por las sesiones cargadas a mano", async () => {
    await setMemberSessions(db, { actor: ale, memberId: m1, month: "2026-10", sessions: 4 });
    expect(await row(m1)).toMatchObject({ barberShare: 0, localShare: 0, drink: 6000 }); // sin cobro no hay base
    await registerPayment(db, { actor: ale, memberId: m1, date: TODAY, amount: 66000, method: "BANCO", period: "2026-10", now: NOW });
    // 66.000 − bebida (4 × 1.500 = 6.000) = 60.000 → Jere 60 % = 36.000, local 40 % = 24.000
    expect(await row(m1)).toMatchObject({ barberShare: 36000, localShare: 24000, drink: 6000 });
    expect(await membershipLaborFor(db, ids.jere, "2026-10")).toBe(36000);
    const t = await membershipMonthTotals(db, "2026-10");
    expect(t).toMatchObject({ visits: 4, income: 66000, drinkCost: 4 * 1500 });
  });
});

describe("armar el mes con las sesiones del mes anterior", () => {
  it("completa a los socios sin sesiones con las del mes anterior, sin pisar lo ya cargado", async () => {
    await setMemberSessions(db, { actor: ale, memberId: m1, month: "2026-09", sessions: 4 });
    await setMemberSessions(db, { actor: ale, memberId: m2, month: "2026-09", sessions: 3 });
    await setMemberSessions(db, { actor: ale, memberId: m2, month: "2026-10", sessions: 2 }); // ya cargado: no se pisa
    const dormido = (await createMember(db, { actor: ale, name: "De baja", serviceType: "CORTE", userId: null, price: 16000, startDate: "2026-09-01", now: NOW })).id;
    await setMemberSessions(db, { actor: ale, memberId: dormido, month: "2026-09", sessions: 4 });
    await updateMember(db, { actor: ale, id: dormido, active: false }); // dado de baja: no se completa
    const r = await copySessionsFromPreviousMonth(db, { actor: ale, month: "2026-10" });
    expect(r).toEqual({ copied: 1, from: "2026-09" });
    expect((await row(m1)).visits).toBe(4);
    expect((await row(m2)).visits).toBe(2);
    expect(await db.memberMonth.count({ where: { memberId: dormido, month: "2026-10" } })).toBe(0);
  });
  it("se puede repetir sin cambiar nada, respeta la asistencia del mes y pide permisos", async () => {
    await setMemberSessions(db, { actor: ale, memberId: m1, month: "2026-09", sessions: 4 });
    await setMemberSessions(db, { actor: ale, memberId: m2, month: "2026-09", sessions: 4 });
    await setAttendance(db, { actor: ale, memberId: m2, date: "2026-10-02", present: true, now: NOW }); // ya viene por asistencia
    expect((await copySessionsFromPreviousMonth(db, { actor: ale, month: "2026-10" })).copied).toBe(1);
    expect((await copySessionsFromPreviousMonth(db, { actor: ale, month: "2026-10" })).copied).toBe(0);
    expect((await row(m2)).visits).toBe(1);
    expect(await code(copySessionsFromPreviousMonth(db, { actor: lucio, month: "2026-10" }))).toBe("SOLO_ADMIN");
    expect(await code(copySessionsFromPreviousMonth(db, { actor: ale, month: "2026-13" }))).toBe("MES_INVALIDO");
  });
  it("en enero toma diciembre del año anterior", async () => {
    await setMemberSessions(db, { actor: ale, memberId: m1, month: "2025-12", sessions: 5 });
    expect(await copySessionsFromPreviousMonth(db, { actor: ale, month: "2026-01" })).toEqual({ copied: 1, from: "2025-12" });
  });
});

describe("cuándo paga cada socio: principio o fin de mes", () => {
  it("las fechas de vencimiento y el mes por defecto salen del hábito de pago", () => {
    expect(dueDate("2026-09", "INICIO", 10)).toBe("2026-10-10"); // paga el mes que terminó, los primeros días del siguiente
    expect(dueDate("2026-12", "INICIO", 10)).toBe("2027-01-10");
    expect(dueDate("2026-09", "FIN", 10)).toBe("2026-09-31"); // paga a fin del mismo mes
    expect(defaultPeriod("INICIO", "2026-10-03", null, 10)).toBe("2026-09");
    expect(defaultPeriod("INICIO", "2026-01-03", null, 10)).toBe("2025-12");
    expect(defaultPeriod("INICIO", "2026-10-20", null, 10)).toBe("2026-10");
    expect(defaultPeriod("FIN", "2026-10-03", null, 10)).toBe("2026-10");
    expect(defaultPeriod("FIN", "2026-10-28", "2026-08", 10)).toBe("2026-08"); // si debe, cubre lo más viejo
    expect(monthStatus(1000, 0, true)).toBe("PENDIENTE");
    expect(monthStatus(1000, 0, false)).toBe("INPAGO");
    expect(monthStatus(1000, 400, true)).toBe("PARCIAL");
  });
  it("un mes sin pagar es 'por cobrar' hasta que vence y después 'impago'", async () => {
    await setMemberSessions(db, { actor: ale, memberId: m1, month: "2026-09", sessions: 4 });
    const at = async (d: string) => (await getMembersMonth(db, "2026-09", new Date(`${d}T15:00:00Z`))).members.find((m) => m.id === m1)!.status;
    expect(await at("2026-10-08")).toBe("PENDIENTE"); // paga a principio de mes: vence el 10/10
    expect(await at("2026-10-12")).toBe("INPAGO");
    await updateMember(db, { actor: ale, id: m1, payTiming: "FIN" });
    expect(await at("2026-10-01")).toBe("INPAGO"); // el que paga a fin de mes ya tendría que haber pagado septiembre
  });
  it("el que paga a fin de mes tiene el mes en curso por cobrar; el de principio, el mes que terminó", async () => {
    const fin = (await createMember(db, { actor: ale, name: "Paga a fin", serviceType: "CORTE", userId: null, price: 16500, payTiming: "FIN", now: NOW })).id;
    await setMemberSessions(db, { actor: ale, memberId: fin, month: "2026-10", sessions: 4 });
    expect((await row(fin, "2026-10")).status).toBe("PENDIENTE");
  });
  it("un cobro de los primeros días sin deuda cubre el mes que terminó (principio de mes) o el mismo mes (fin de mes)", async () => {
    const ini = await registerPayment(db, { actor: ale, memberId: m1, date: "2026-10-03", amount: 10000, method: "BANCO", now: NOW });
    expect(ini.period).toBe("2026-09");
    await updateMember(db, { actor: ale, id: m2, payTiming: "FIN" });
    const fin = await registerPayment(db, { actor: ale, memberId: m2, date: "2026-10-03", amount: 10000, method: "BANCO", now: NOW });
    expect(fin.period).toBe("2026-10");
    expect(await code(updateMember(db, { actor: ale, id: m1, payTiming: "NUNCA" }))).toBe("COBRO_INVALIDO");
    expect(await code(createMember(db, { actor: ale, name: "X", serviceType: "CORTE", userId: null, payTiming: "NUNCA", now: NOW }))).toBe("COBRO_INVALIDO");
  });
});

describe("aporte al barbero y al local", () => {
  it("de lo cobrado se saca la bebida × los cortes y a lo que queda 60 % para el barbero que lo atendió y 40 % para el local", async () => {
    await setAttendance(db, { actor: lucio, memberId: m1, date: TODAY, present: true, now: NOW });
    await setAttendance(db, { actor: jere, memberId: m2, date: TODAY, present: true, now: NOW });
    await registerPayment(db, { actor: ale, memberId: m1, date: TODAY, amount: 16500, method: "BANCO", period: "2026-10", now: NOW });
    await registerPayment(db, { actor: ale, memberId: m2, date: TODAY, amount: 15000, method: "BANCO", period: "2026-10", now: NOW });
    const a = await row(m1); // lo atendió Lucio (bebida $ 3.000): base 13.500 → 60 % = 8.100, local 5.400
    expect(a).toMatchObject({ barberShare: 8100, localShare: 5400, drink: 3000 });
    const b = await row(m2); // lo atendió Jere (bebida $ 1.500): base 13.500 → 8.100, local 5.400
    expect(b).toMatchObject({ barberShare: 8100, localShare: 5400, drink: 1500 });
  });
  it("lo del mes por barbero alimenta la compensación de fin de mes automáticamente", async () => {
    await setAttendance(db, { actor: ale, memberId: m1, date: "2026-10-02", present: true, barberId: ids.lucio, now: NOW });
    await setAttendance(db, { actor: ale, memberId: m2, date: "2026-10-02", present: true, barberId: ids.lucio, now: NOW });
    await registerPayment(db, { actor: ale, memberId: m1, date: "2026-10-02", amount: 16500, method: "BANCO", period: "2026-10", now: NOW });
    await registerPayment(db, { actor: ale, memberId: m2, date: "2026-10-02", amount: 15000, method: "BANCO", period: "2026-10", now: NOW });
    expect(await membershipLaborFor(db, ids.lucio, "2026-10")).toBe(8100 + 7200);
    const s = await computeSettlement(db, { userId: ids.lucio, period: "2026-10" });
    expect(s.settlement.laborMembership).toBe(15300);
    expect(s.result.balance).toBe(15300); // sin servicios ni retiros: el local le debe lo de las membresías
  });
  it("totales del mes para el panel: devengado, mano de obra y costo de bebida", async () => {
    await setAttendance(db, { actor: ale, memberId: m1, date: "2026-10-02", present: true, barberId: ids.lucio, now: NOW });
    await setAttendance(db, { actor: jere, memberId: m2, date: TODAY, present: true, now: NOW });
    await registerPayment(db, { actor: ale, memberId: m1, date: TODAY, amount: 20000, method: "BANCO", now: NOW });
    const t = await membershipMonthTotals(db, "2026-10");
    expect(t).toMatchObject({ visits: 2, income: 31500, paid: 20000, drinkCost: 3000 + 1500 });
    expect(t.laborByBarber[ids.lucio]).toBe(8100);
    expect(t.laborByBarber[ids.jere]).toBe(Math.round((15000 - 1500) * 0.6));
  });
});

describe("los socios se llevan aparte del día a día", () => {
  it("sus cobros no suman a lo que tiene que haber en la caja del día", async () => {
    await registerPayment(db, { actor: ale, memberId: m1, date: TODAY, amount: 15000, method: "EFECTIVO", now: NOW });
    await registerPayment(db, { actor: ale, memberId: m2, date: TODAY, amount: 10000, method: "BANCO", now: NOW });
    const f = await getDayFigures(db, TODAY);
    expect(f).toMatchObject({ expectedIncome: 0, expectedCash: 0, expectedTransfers: 0 });
  });
  it("ni mueven la diferencia de caja de la planilla", async () => {
    await registerPayment(db, { actor: ale, memberId: m1, date: TODAY, amount: 15000, method: "EFECTIVO", now: NOW });
    const grid = await getMonthGrid(db, "2026-10", NOW);
    const d = grid.days.find((x) => x.date === TODAY)!;
    expect(d.difference).toBeNull(); // todavía no se cargó el dinero ingresado
    expect(d.result.income).toBe(0);
  });
});

describe("alertas de socios", () => {
  it("deuda de meses anteriores: solo a partir del día de vencimiento", async () => {
    await setAttendance(db, { actor: ale, memberId: m1, date: "2026-09-04", present: true, now: NOW });
    const early = await memberAlertData(db, new Date("2026-10-08T15:00:00Z"), { inactiveDays: 30, debtDay: 10 });
    expect(early.debts).toEqual([]);
    const late = await memberAlertData(db, new Date("2026-10-12T15:00:00Z"), { inactiveDays: 30, debtDay: 10 });
    expect(late.debts).toEqual([{ id: m1, name: "Matías Arrue", amount: 16500 }]);
    await registerPayment(db, { actor: ale, memberId: m1, date: "2026-10-08", amount: 16500, method: "BANCO", now: NOW });
    expect((await memberAlertData(db, new Date("2026-10-12T15:00:00Z"), { inactiveDays: 30, debtDay: 10 })).debts).toEqual([]);
  });
  it("socios que hace más de 30 días que no vienen", async () => {
    await setAttendance(db, { actor: ale, memberId: m1, date: "2026-09-04", present: true, now: NOW }); // hace 34 días
    await setAttendance(db, { actor: ale, memberId: m2, date: "2026-10-02", present: true, now: NOW });
    const r = await memberAlertData(db, NOW, { inactiveDays: 30, debtDay: 10 });
    expect(r.inactive).toEqual([{ id: m1, name: "Matías Arrue", days: 34 }]);
  });
  it("llegan a las alertas del sistema con los textos para el admin", async () => {
    await db.setting.create({ data: { key: "alerts", value: JSON.stringify({ startDate: TODAY }) } });
    await setAttendance(db, { actor: ale, memberId: m1, date: "2026-09-04", present: true, now: NOW });
    const a = await syncAlerts(db, { now: new Date("2026-10-12T15:00:00Z") });
    expect(a.find((x) => x.code === "SOCIO_CON_DEUDA")!.message).toContain("Matías Arrue tiene una deuda vencida de $ 16.500");
    expect(a.find((x) => x.code === "SOCIO_SIN_VENIR")!.message).toContain("no viene hace 38 días");
  });
});

describe("eliminar socios", () => {
  it("el socio y todo lo suyo dejan de contar en las pantallas y en las cuentas", async () => {
    await setMemberSessions(db, { actor: ale, memberId: m1, month: "2026-10", sessions: 4 });
    await setAttendance(db, { actor: ale, memberId: m2, date: TODAY, present: true, now: NOW });
    await registerPayment(db, { actor: ale, memberId: m1, date: TODAY, amount: 66000, method: "BANCO", period: "2026-10", now: NOW });
    await registerPayment(db, { actor: ale, memberId: m1, date: TODAY, amount: 5000, method: "EFECTIVO", period: "2026-10", now: NOW });
    expect((await getMembersMonth(db, "2026-10", NOW)).members).toHaveLength(2);

    const r = await deleteMembers(db, { actor: ale, ids: [m1], reason: "Importado de más" });
    expect(r.deleted).toBe(1);
    const after = await getMembersMonth(db, "2026-10", NOW);
    expect(after.members.map((m) => m.id)).toEqual([m2]);
    expect(after.totals.charged).toBe(15000); // solo queda m2 (1 sesión × 15.000)
    expect(await membershipLaborFor(db, ids.jere, "2026-10")).toBe(0);
    expect((await membershipMonthTotals(db, "2026-10")).paid).toBe(0); // los cobros eliminados no cuentan
    expect(await db.memberLedger.count({ where: { memberId: m1, deletedAt: null } })).toBe(0);
    expect(await db.memberMonth.count({ where: { memberId: m1 } })).toBe(0);
    expect((await db.member.findUnique({ where: { id: m1 } }))?.deletedAt).not.toBeNull();
  });

  it("se pueden eliminar varios a la vez, queda en la auditoría con el motivo y lo que tenía", async () => {
    await registerPayment(db, { actor: ale, memberId: m1, date: TODAY, amount: 10000, method: "BANCO", now: NOW });
    const r = await deleteMembers(db, { actor: ale, ids: [m1, m2, m1], reason: "Prueba" });
    expect(r.deleted).toBe(2);
    expect((await getMembersMonth(db, "2026-10", NOW)).members).toHaveLength(0);
    const logs = await db.auditLog.findMany({ where: { entity: "Member", action: "DELETE" } });
    expect(logs).toHaveLength(2);
    expect(logs.find((l) => l.entityId === m1)?.before).toContain('"payments":1');
    expect(logs[0]!.after).toContain("Prueba");
  });

  it("un socio eliminado se puede volver a crear con el mismo nombre", async () => {
    await deleteMembers(db, { actor: ale, ids: [m1], reason: "Error" });
    const again = await createMember(db, { actor: ale, name: "Matías Arrue", serviceType: "CORTE_BARBA", userId: ids.jere, price: 16500, now: NOW });
    expect(again.id).not.toBe(m1);
    expect((await getMembersMonth(db, "2026-10", NOW)).members.filter((m) => m.name === "Matías Arrue")).toHaveLength(1);
  });

  it("pide motivo, al menos un socio y permisos; ignora los que no existen", async () => {
    expect(await code(deleteMembers(db, { actor: ale, ids: [m1], reason: " " }))).toBe("MOTIVO_OBLIGATORIO");
    expect(await code(deleteMembers(db, { actor: ale, ids: [], reason: "x" }))).toBe("SIN_SOCIOS");
    expect(await code(deleteMembers(db, { actor: lucio, ids: [m1], reason: "x" }))).toBe("SOLO_ADMIN");
    expect(await code(deleteMembers(db, { actor: ale, ids: ["no-existe"], reason: "x" }))).toBe("SOCIO_INEXISTENTE");
    await deleteMembers(db, { actor: ale, ids: [m1], reason: "x" });
    expect(await code(deleteMembers(db, { actor: ale, ids: [m1], reason: "x" }))).toBe("SOCIO_INEXISTENTE"); // ya eliminado
  });
});

describe("socios que pagan por adelantado vs. devengado", () => {
  it("el adelantado paga el mes antes: vence en los primeros días del mismo mes y un cobro de fin de mes es del mes que viene", () => {
    expect(dueDate("2026-11", "ADELANTADO", 10)).toBe("2026-11-10");
    expect(defaultPeriod("ADELANTADO", "2026-10-28", null, 10)).toBe("2026-11"); // paga a fin de octubre noviembre
    expect(defaultPeriod("ADELANTADO", "2026-12-28", null, 10)).toBe("2027-01");
    expect(defaultPeriod("ADELANTADO", "2026-11-03", null, 10)).toBe("2026-11"); // paga a principio de mes el mes en curso
    expect(defaultPeriod("ADELANTADO", "2026-10-28", "2026-10", 10)).toBe("2026-10"); // si debe, cubre lo más viejo
  });

  it("el adelantado tiene noviembre por cobrar hasta el 10 y después impago; el devengado de octubre ya venció", async () => {
    const adel = (await createMember(db, { actor: ale, name: "Adelantado", serviceType: "CORTE", userId: null, price: 16500, payTiming: "ADELANTADO", now: NOW })).id;
    const dev = (await createMember(db, { actor: ale, name: "Devengado", serviceType: "CORTE", userId: null, price: 16500, payTiming: "FIN", now: NOW })).id;
    for (const [id, month] of [[adel, "2026-11"], [dev, "2026-10"]] as const) await setMemberSessions(db, { actor: ale, memberId: id, month, sessions: 4 });
    const at = async (id: string, month: string, d: string) => (await getMembersMonth(db, month, new Date(`${d}T15:00:00Z`))).members.find((m) => m.id === id)!.status;
    expect(await at(adel, "2026-11", "2026-11-03")).toBe("PENDIENTE");
    expect(await at(adel, "2026-11", "2026-11-12")).toBe("INPAGO");
    expect(await at(dev, "2026-10", "2026-10-25")).toBe("PENDIENTE");
    expect(await at(dev, "2026-10", "2026-11-03")).toBe("INPAGO");
  });

  it("cambia la modalidad de varios socios a la vez, con auditoría, y solo el admin", async () => {
    expect(await code(setMembersTiming(db, { actor: lucio, ids: [m1, m2], payTiming: "ADELANTADO" }))).toBe("SOLO_ADMIN");
    expect(await code(setMembersTiming(db, { actor: ale, ids: [m1], payTiming: "NUNCA" }))).toBe("COBRO_INVALIDO");
    expect(await code(setMembersTiming(db, { actor: ale, ids: [], payTiming: "FIN" }))).toBe("SIN_SOCIOS");
    expect(await setMembersTiming(db, { actor: ale, ids: [m1, m2], payTiming: "ADELANTADO" })).toEqual({ changed: 2, total: 2 });
    expect((await db.member.findUniqueOrThrow({ where: { id: m1 } })).payTiming).toBe("ADELANTADO");
    expect(await setMembersTiming(db, { actor: ale, ids: [m1, m2], payTiming: "ADELANTADO" })).toEqual({ changed: 0, total: 2 }); // ya estaban
    expect(await db.auditLog.count({ where: { entity: "Member", action: "UPDATE" } })).toBeGreaterThanOrEqual(2);
  });

  it("mueve un cobro de mes y la deuda se recalcula", async () => {
    await setMemberSessions(db, { actor: ale, memberId: m1, month: "2026-10", sessions: 4 });
    await setMemberSessions(db, { actor: ale, memberId: m1, month: "2026-11", sessions: 4 });
    const pay = await registerPayment(db, { actor: ale, memberId: m1, date: "2026-10-03", amount: 66000, method: "BANCO", period: "2026-10", now: NOW });
    const paidOf = async (month: string) => (await getMemberStatement(db, m1, NOW)).find((r) => r.month === month)?.paid ?? 0;
    expect(await paidOf("2026-10")).toBe(66000);
    await setPaymentPeriod(db, { actor: ale, id: pay.id, period: "2026-11" });
    expect(await paidOf("2026-10")).toBe(0);
    expect(await paidOf("2026-11")).toBe(66000);
    expect(await code(setPaymentPeriod(db, { actor: lucio, id: pay.id, period: "2026-10" }))).toBe("SOLO_ADMIN");
    expect(await code(setPaymentPeriod(db, { actor: ale, id: pay.id, period: "octubre" }))).toBe("MES_INVALIDO");
    expect((await db.auditLog.findMany({ where: { entityId: pay.id, action: "UPDATE" } })).length).toBe(1);
  });
});

describe("corregir cobros ya cargados", () => {
  it("edita monto, fecha, medio, mes y nota de un cobro, con auditoría, sin anularlo", async () => {
    const pay = await registerPayment(db, { actor: ale, memberId: m1, date: "2026-10-03", amount: 10000, method: "BANCO", period: "2026-10", now: NOW });
    await editPayment(db, { actor: ale, id: pay.id, amount: 12000, date: "2026-10-02", method: "EFECTIVO", period: "2026-09", note: "corregido", now: NOW });
    const row = await db.memberLedger.findUniqueOrThrow({ where: { id: pay.id } });
    expect(row).toMatchObject({ credit: 12000, date: "2026-10-02", method: "EFECTIVO", period: "2026-09", note: "corregido", deletedAt: null });
    const log = await db.auditLog.findMany({ where: { entityId: pay.id, action: "UPDATE" } });
    expect(log.length).toBe(1);
    expect(JSON.parse(log[0]!.before!)).toMatchObject({ amount: 10000, period: "2026-10" });
    await editPayment(db, { actor: ale, id: pay.id, amount: 12000, now: NOW }); // sin cambios: no audita de nuevo
    expect((await db.auditLog.findMany({ where: { entityId: pay.id, action: "UPDATE" } })).length).toBe(1);
  });
  it("valida y solo el admin", async () => {
    const pay = await registerPayment(db, { actor: ale, memberId: m1, date: "2026-10-03", amount: 10000, method: "BANCO", now: NOW });
    expect(await code(editPayment(db, { actor: lucio, id: pay.id, amount: 1 }))).toBe("SOLO_ADMIN");
    expect(await code(editPayment(db, { actor: ale, id: pay.id, amount: 0 }))).toBe("MONTO_INVALIDO");
    expect(await code(editPayment(db, { actor: ale, id: pay.id, date: "2027-01-01", now: NOW }))).toBe("FECHA_FUTURA");
    expect(await code(editPayment(db, { actor: ale, id: pay.id, method: "TRUEQUE" }))).toBe("MEDIO_DE_PAGO_INVALIDO");
    expect(await code(editPayment(db, { actor: ale, id: pay.id, period: "x" }))).toBe("MES_INVALIDO");
    expect(await code(editPayment(db, { actor: ale, id: "inventado", amount: 5 }))).toBe("MOVIMIENTO_INEXISTENTE");
  });
  it("lista los cobros del mes y mueve varios de mes de una vez", async () => {
    const a = await registerPayment(db, { actor: ale, memberId: m1, date: "2026-10-05", amount: 10000, method: "BANCO", period: "2026-11", now: NOW });
    const b = await registerPayment(db, { actor: ale, memberId: m2, date: "2026-10-06", amount: 8000, method: "EFECTIVO", period: "2026-11", now: NOW });
    const oct = await listMonthPayments(db, "2026-10");
    expect(oct.map((r) => r.id).sort()).toEqual([a.id, b.id].sort()); // cargados en octubre
    const nov = await listMonthPayments(db, "2026-11");
    expect(nov.length).toBe(2); // asignados a noviembre
    expect(await setPaymentsPeriod(db, { actor: ale, ids: [a.id, b.id], period: "2026-10" })).toEqual({ moved: 2, total: 2 });
    expect((await listMonthPayments(db, "2026-11")).length).toBe(0);
    expect(await setPaymentsPeriod(db, { actor: ale, ids: [a.id, b.id], period: "2026-10" })).toEqual({ moved: 0, total: 2 });
    expect(await code(setPaymentsPeriod(db, { actor: ale, ids: [], period: "2026-10" }))).toBe("SIN_COBROS");
    expect(await code(setPaymentsPeriod(db, { actor: lucio, ids: [a.id], period: "2026-10" }))).toBe("SOLO_ADMIN");
  });
});

describe("precios de los planes de socios", () => {
  it("cambiar el precio de un plan lo toman los socios nuevos y los que pagaban el precio del plan; los de precio propio no cambian", async () => {
    const plan = (await createMember(db, { actor: ale, name: "Del plan", serviceType: "CORTE", userId: null, plan: "BLACK", startDate: "2026-10-01", now: NOW })).id;
    const propio = (await createMember(db, { actor: ale, name: "Precio propio", serviceType: "CORTE", userId: null, plan: "BLACK", price: 15000, startDate: "2026-10-01", now: NOW })).id;
    const r = await setPlanPrice(db, { actor: ale, plan: "BLACK", serviceType: "CORTE", price: 18000, validFrom: "2026-11-01", now: NOW });
    expect(r).toMatchObject({ old: 16250, updated: 1 });
    expect(r.custom).toContain("Precio propio"); // también los socios de prueba con precio propio
    expect(await defaultMemberPrice(db, "CORTE", "BLACK")).toBe(18000);
    expect((await planPrices(db)).GOLD.CORTE_BARBA).toBe(23000);
    const priceIn = async (id: string, month: string) => { await setMemberSessions(db, { actor: ale, memberId: id, month, sessions: 1 }); return (await row(id, month)).price; };
    expect(await priceIn(plan, "2026-10")).toBe(16250); // lo anterior queda con el precio de antes
    expect(await priceIn(plan, "2026-11")).toBe(18000);
    expect(await priceIn(propio, "2026-11")).toBe(15000);
    expect(await code(setPlanPrice(db, { actor: lucio, plan: "BLACK", serviceType: "CORTE", price: 1, validFrom: "2026-11-01", now: NOW }))).toBe("SOLO_ADMIN");
    expect(await code(setPlanPrice(db, { actor: ale, plan: "PLATINO", serviceType: "CORTE", price: 1, validFrom: "2026-11-01", now: NOW }))).toBe("PLAN_INVALIDO");
    expect(await code(setPlanPrice(db, { actor: ale, plan: "BLACK", serviceType: "CORTE", price: 1, validFrom: "2026-10-01", now: NOW }))).toBe("VIGENCIA_PASADA");
  });
});
