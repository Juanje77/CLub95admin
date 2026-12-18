import { splitService } from "./commission";
import type { BarberRule } from "./types";

export const MEMBER_PLANS = ["BLACK", "GOLD"] as const;
export type MemberPlan = (typeof MEMBER_PLANS)[number];

/** Precio por sesión según plan y tipo (los de la planilla de socios de octubre 2026). Se cambian en Setting "memberPrices". */
export const DEFAULT_MEMBER_PRICES = {
  BLACK: { CORTE: 16250, CORTE_BARBA: 17500 },
  GOLD: { CORTE: 20000, CORTE_BARBA: 23000 },
} as const;

export const PAY_TIMINGS = ["ADELANTADO", "INICIO", "FIN"] as const;
/**
 * ADELANTADO: paga el mes por adelantado (a fin del mes anterior o a principio del mes, antes de hacerse los cortes).
 * INICIO: devengado, paga a principio de mes los cortes del mes que terminó.
 * FIN: devengado, paga a fin de mes los cortes (4 o 5) del mismo mes.
 */
export type PayTiming = (typeof PAY_TIMINGS)[number];

const pad = (n: number) => String(n).padStart(2, "0");
const nextMonth = (month: string) => {
  const [y, m] = month.split("-").map(Number) as [number, number];
  return m === 12 ? `${y + 1}-01` : `${y}-${pad(m + 1)}`;
};

/** Último día en que el mes de servicio `month` todavía no se considera vencido, según cuándo suele pagar el socio. */
export function dueDate(month: string, timing: PayTiming, debtDay: number): string {
  if (timing === "ADELANTADO") return `${month}-${pad(debtDay)}`; // lo paga antes de que empiece, con unos días de gracia
  return timing === "FIN" ? `${month}-31` : `${nextMonth(month)}-${pad(debtDay)}`;
}

/** Día del mes desde el que un cobro adelantado se toma como del mes que viene (se paga a fin de mes lo del mes siguiente). */
export const ADVANCE_FROM_DAY = 20;

export const PAY_TIMING_LABEL: Record<PayTiming, string> = {
  ADELANTADO: "Por adelantado (paga el mes antes de los cortes)",
  FIN: "Devengado, a fin de mes (paga los 4 o 5 cortes del mes)",
  INICIO: "Devengado, a principio del mes siguiente",
};

/** Mes de servicio al que corresponde un cobro cuando no se indica: el más viejo con deuda; si no hay, según cuándo paga. */
export function defaultPeriod(timing: PayTiming, payDate: string, oldestUnpaid: string | null, debtDay: number): string {
  if (oldestUnpaid) return oldestUnpaid;
  const month = payDate.slice(0, 7);
  if (timing === "ADELANTADO") return Number(payDate.slice(8, 10)) >= ADVANCE_FROM_DAY ? nextMonth(month) : month;
  if (timing === "INICIO" && Number(payDate.slice(8, 10)) <= debtDay) {
    const [y, m] = month.split("-").map(Number) as [number, number];
    return m === 1 ? `${y - 1}-12` : `${y}-${pad(m - 1)}`;
  }
  return month;
}

export type MonthStatus = "PAGO" | "PARCIAL" | "INPAGO" | "PENDIENTE" | "SIN_MOVIMIENTO";

/** Estado de un mes de un socio: pagó todo, pagó una parte, no pagó nada (todavía no vence: "por cobrar"), o no hubo movimiento. */
export function monthStatus(due: number, paid: number, pending = false): MonthStatus {
  if (due <= 0 && paid <= 0) return "SIN_MOVIMIENTO";
  if (paid >= due) return "PAGO";
  if (paid > 0) return "PARCIAL";
  return pending ? "PENDIENTE" : "INPAGO";
}

export interface MonthEntry {
  month: string;
  sessions: number;
  charge: number;
  adjust: number;
  paid: number;
  /** El mes todavía no venció según cuándo suele pagar el socio. */
  pending?: boolean;
}
export interface StatementRow extends MonthEntry {
  /** Lo que se debía ese mes: sesiones × precio + ajustes. */
  due: number;
  /** Cobrado − debido del mes (como la columna DIFERENCIA de la planilla). */
  diff: number;
  /** Saldo acumulado hasta ese mes (positivo = el socio debe). */
  balance: number;
  status: MonthStatus;
}

/** Cuenta corriente mes a mes: arrastra el saldo de un mes al siguiente. */
export function buildStatement(entries: MonthEntry[]): StatementRow[] {
  let balance = 0;
  return [...entries]
    .sort((a, b) => (a.month < b.month ? -1 : 1))
    .map((e) => {
      const due = e.charge + e.adjust;
      balance += due - e.paid;
      return { ...e, due, diff: e.paid - due, balance, status: monthStatus(due, e.paid, e.pending) };
    });
}

/** Saldo al cierre del último mes anterior a `month` (lo que se arrastra). Nunca negativo. */
export function carriedInto(rows: StatementRow[], month: string): number {
  const last = rows.filter((r) => r.month < month).at(-1);
  return Math.max(0, last?.balance ?? 0);
}

/** Mes más antiguo que todavía deja saldo positivo: a ese mes se imputa un cobro cuando no se indica otro. */
export function oldestUnpaidMonth(rows: StatementRow[]): string | null {
  return rows.find((r) => r.balance > 0)?.month ?? null;
}

/** Saldo de la cuenta corriente de un socio. Positivo = el socio debe; negativo = tiene saldo a favor. */
export function memberBalance(i: { charges: number; adjustments: number; payments: number }): number {
  return i.charges + i.adjustments - i.payments;
}

/**
 * Cuánto aporta una asistencia al barbero y al local. Como un servicio: el barbero cobra
 * (precio − bebida) × su comisión y el resto queda para el local (la bebida se compensa por su costo).
 */
export function memberContribution(price: number, rule: BarberRule): { price: number; barber: number; local: number; drink: number } {
  const s = splitService(price, rule);
  return { price, barber: s.labor, local: price - s.labor, drink: s.drink };
}

/** Días corridos entre dos fechas YYYY-MM-DD (b − a). */
export function daysSince(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000);
}

export interface Allocation { period: string; amount: number }

/** Lo que falta pagar de cada mes hasta `upTo` (el más viejo primero), sin pasar del saldo total que se debe a esa fecha. */
export function owedMonths(rows: StatementRow[], upTo: string): Allocation[] {
  const upto = rows.filter((r) => r.month <= upTo);
  let debt = Math.max(0, upto.at(-1)?.balance ?? 0);
  const short = upto.map((r) => ({ period: r.month, amount: Math.max(0, r.due - r.paid) })).filter((x) => x.amount > 0);
  // Si pagó de más algún mes, ese saldo a favor cubre las deudas más viejas: se recorta desde el final hacia atrás.
  const out: Allocation[] = [];
  for (const x of [...short].reverse()) {
    if (debt <= 0) break;
    const a = Math.min(x.amount, debt);
    out.unshift({ period: x.period, amount: a });
    debt -= a;
  }
  return out;
}

/**
 * Reparte un cobro entre los meses: primero completa lo que falta de cada mes (el más viejo primero);
 * lo que sobra va al mes que el socio paga normalmente (`fallback`: el actual, o el siguiente si es adelantado), o al último mes que completó si es posterior.
 */
export function allocatePayment(owed: Allocation[], amount: number, fallback: string): Allocation[] {
  let left = amount;
  const out: Allocation[] = [];
  for (const o of owed) {
    if (left <= 0) break;
    const a = Math.min(o.amount, left);
    out.push({ period: o.period, amount: a });
    left -= a;
  }
  if (left > 0) {
    // Lo que sobra nunca va a un mes anterior al último que completó: queda a favor hacia adelante.
    const last = out.at(-1)?.period;
    const target = last && last > fallback ? last : fallback;
    const same = out.find((o) => o.period === target);
    if (same) same.amount += left;
    else out.push({ period: target, amount: left });
  }
  return out;
}
