import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { PrismaClient } from "@prisma/client";
import { z } from "zod";
import { formatARS, formatDate } from "../domain/money";
import { parseMessage, type Choice } from "../domain/chatparse";
import { pickEffective } from "../domain/rules";
import { DomainError, isAdmin, isCaja, type Actor } from "./common";
import { listExpenseAccounts } from "./expenses";

/**
 * Asistente de carga: el usuario escribe en lenguaje natural ("pagué la luz 45.000 con Brubank", "cobré a Matías 66 mil
 * por transferencia", "vendí 2 pomadas") y Claude lo convierte en movimientos propuestos. Nada se guarda acá:
 * la pantalla muestra cada propuesta y se carga recién cuando el usuario la confirma, con las mismas acciones de siempre.
 */

const MODEL = "claude-opus-5-5";

const Action = z.object({
  type: z.enum(["GASTO", "COBRO_SOCIO", "VENTA_PRODUCTO"]),
  date: z.string().describe("Fecha AAAA-MM-DD. Si no se dice, hoy."),
  amount: z.number().int().nullable().describe("Monto en pesos, entero. GASTO y COBRO_SOCIO."),
  concept: z.string().nullable().describe("GASTO: concepto en MAYÚSCULAS; usar uno de la lista si corresponde."),
  accountKey: z.string().nullable().describe("GASTO: clave de la cuenta con la que se pagó, de la lista."),
  description: z.string().nullable().describe("GASTO: detalle opcional."),
  memberId: z.string().nullable().describe("COBRO_SOCIO: id del socio de la lista."),
  method: z.enum(["BANCO", "EFECTIVO"]).nullable().describe("COBRO_SOCIO: BANCO = transferencia/Mercado Pago, EFECTIVO."),
  productId: z.string().nullable().describe("VENTA_PRODUCTO: id del producto de la lista."),
  quantity: z.number().int().nullable().describe("VENTA_PRODUCTO: unidades vendidas."),
});
const Output = z.object({
  actions: z.array(Action),
  reply: z.string().describe("Una o dos frases en español rioplatense: qué entendiste, o qué falta saber."),
});
type RawAction = z.infer<typeof Action>;

export type Proposal =
  | { kind: "GASTO"; date: string; concept: string; amount: number; accountKey: string; accountLabel: string; description: string; summary: string }
  | { kind: "COBRO_SOCIO"; date: string; memberId: string; memberName: string; amount: number; method: "BANCO" | "EFECTIVO"; summary: string }
  | { kind: "VENTA_PRODUCTO"; date: string; productId: string; productName: string; quantity: number; summary: string };

const SYSTEM = `Sos el asistente de carga de Club 95, una barbería en Argentina. El dueño te escribe movimientos en lenguaje natural y vos los convertís en una lista de acciones. Podés proponer tres tipos:

- GASTO: un pago del local (luz, alquiler, insumos, sueldos, etc.). Necesita fecha, concepto, monto y con qué se pagó (accountKey). Usá un concepto existente de la lista cuando corresponda (ej. "la luz" -> LUZ); si no hay ninguno parecido, escribí uno nuevo corto en MAYÚSCULAS. Si no dice con qué pagó, usá la cuenta de efectivo.
- COBRO_SOCIO: un socio (cliente fijo) pagó su cuota. Necesita memberId de la lista, monto y medio (BANCO para transferencia o Mercado Pago, EFECTIVO para efectivo; si no se dice, BANCO). El sistema reparte solo el cobro entre los meses que debe: no pidas el mes.
- VENTA_PRODUCTO: se vendieron productos (pomadas/ceras, polvos, aceites, bebidas sueltas). Necesita productId de la lista y cantidad (si no se dice, 1). "Pomada" suele ser una cera.

Reglas:
- Los montos son pesos argentinos enteros: "45 mil" = 45000, "45.000" = 45000, "1,5 palos" = 1500000.
- Las fechas relativas ("ayer", "el lunes") se calculan desde la fecha de hoy que te paso. Nunca uses una fecha futura.
- Un mensaje puede traer varios movimientos: devolvé una acción por cada uno.
- Usá solo ids y claves que estén en las listas. Si el socio o el producto es ambiguo o no está, no inventes: no lo incluyas y decí en "reply" qué falta o cuáles son las opciones.
- Completá con null los campos que no corresponden al tipo de acción.
- Si el mensaje no es un movimiento (una pregunta, un saludo), devolvé "actions" vacío y contestá breve en "reply" qué podés cargar.`;

async function context(db: PrismaClient, today: string) {
  const [concepts, accounts, members, products] = await Promise.all([
    db.expenseConcept.findMany({ where: { deletedAt: null }, orderBy: { name: "asc" } }),
    listExpenseAccounts(db),
    db.member.findMany({ where: { deletedAt: null, active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.product.findMany({ where: { deletedAt: null, active: true }, include: { prices: true }, orderBy: { name: "asc" } }),
  ]);
  return { concepts, accounts, members, products: products.map((p) => ({ id: p.id, name: p.name, kind: p.kind, price: pickEffective(p.prices, today)?.price ?? null })) };
}

const WEEKDAY = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];

/** Interpreta el mensaje y devuelve las propuestas validadas contra la base (nada se guarda). */
async function interpretAll(db: PrismaClient, p: { actor: Actor; text: string; today: string }): Promise<{ reply: string; proposals: Proposal[]; choices: Choice[] }> {
  if (!isAdmin(p.actor) && !isCaja(p.actor)) throw new DomainError("SOLO_ADMIN", "El asistente es solo para el dueño, el admin o la caja.");
  const text = p.text.trim().slice(0, 2000);
  if (!text) throw new DomainError("MENSAJE_VACIO", "Escribí qué querés cargar.");
  const ctx = await context(db, p.today);
  // Sin clave de Claude se usa el intérprete por reglas (sin IA): reconoce verbos, montos, fechas y nombres existentes.
  if (!process.env.ANTHROPIC_API_KEY) {
    const local = parseMessage(text, ctx, p.today);
    return { ...finish(local.actions, local.notes.join(" "), ctx, p.today), choices: local.choices };
  }

  const weekday = WEEKDAY[new Date(`${p.today}T12:00:00Z`).getUTCDay()];
  const lists = [
    `Hoy es ${weekday} ${p.today}.`,
    `Conceptos de gasto: ${ctx.concepts.map((c) => c.name).join(", ") || "(ninguno)"}`,
    `Cuentas (accountKey = nombre): ${ctx.accounts.map((a) => `${a.key} = ${a.label}`).join("; ")}`,
    `Socios (id = nombre): ${ctx.members.map((m) => `${m.id} = ${m.name}`).join("; ") || "(ninguno)"}`,
    `Productos (id = nombre, tipo, precio): ${ctx.products.map((x) => `${x.id} = ${x.name}, ${x.kind}${x.price ? `, $${x.price}` : ""}`).join("; ") || "(ninguno)"}`,
  ].join("\n");

  const client = new Anthropic();
  let response;
  try {
    response = await client.beta.messages.parse({
      model: MODEL,
      max_tokens: 8000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low", format: betaZodOutputFormat(Output) },
      system: [{ type: "text", text: SYSTEM, cache_control: { type: "ephemeral" } }, { type: "text", text: lists }],
      messages: [{ role: "user", content: text }],
    });
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) throw new DomainError("ASISTENTE_CLAVE_INVALIDA", "La clave de Claude configurada no es válida.");
    if (e instanceof Anthropic.RateLimitError) throw new DomainError("ASISTENTE_OCUPADO", "El asistente está ocupado. Probá de nuevo en un minuto.");
    if (e instanceof Anthropic.APIError) throw new DomainError("ASISTENTE_ERROR", "El asistente no respondió. Probá de nuevo.");
    throw e;
  }
  if (response.stop_reason === "refusal") return { reply: "No puedo cargar ese mensaje. Probá escribirlo de otra forma.", proposals: [], choices: [] };
  const out = response.parsed_output;
  if (!out) return { reply: "No entendí el mensaje. Probá con algo como: \"pagué la luz 45.000 con efectivo\".", proposals: [], choices: [] };

  return { ...finish(out.actions, out.reply, ctx, p.today), choices: [] };
}

function finish(actions: RawAction[], reply: string, ctx: Ctx, today: string): { reply: string; proposals: Proposal[] } {
  const proposals: Proposal[] = [];
  const problems: string[] = [];
  for (const a of actions) {
    const r = toProposal(a, ctx, today);
    if (typeof r === "string") problems.push(r);
    else proposals.push(r);
  }
  const text = [reply, ...problems].filter(Boolean).join(" ");
  return { reply: text || (proposals.length ? "Esto es lo que entendí. Tocá Cargar para guardarlo." : ""), proposals };
}

type Ctx = Awaited<ReturnType<typeof context>>;

/** Valida una acción de Claude contra la base: ids existentes, montos positivos, fecha no futura. */
export function toProposal(a: RawAction, ctx: Ctx, today: string): Proposal | string {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(a.date) && a.date <= today ? a.date : today;
  const when = date === today ? "hoy" : formatDate(date);
  if (a.type === "GASTO") {
    const acc = ctx.accounts.find((x) => x.key === a.accountKey) ?? ctx.accounts.find((x) => x.cash);
    if (!a.concept?.trim() || !a.amount || a.amount <= 0) return "Un gasto quedó sin concepto o sin monto.";
    if (!acc) return "No hay cuentas para registrar el gasto.";
    const concept = a.concept.trim().toUpperCase();
    return { kind: "GASTO", date, concept, amount: a.amount, accountKey: acc.key, accountLabel: acc.label, description: a.description?.trim() ?? "", summary: `Gasto ${concept} ${formatARS(a.amount)} · ${acc.label} · ${when}` };
  }
  if (a.type === "COBRO_SOCIO") {
    const m = ctx.members.find((x) => x.id === a.memberId);
    if (!m) return "No encontré a ese socio.";
    if (!a.amount || a.amount <= 0) return `Falta el monto del cobro a ${m.name}.`;
    const method = a.method === "EFECTIVO" ? "EFECTIVO" : "BANCO";
    return { kind: "COBRO_SOCIO", date, memberId: m.id, memberName: m.name, amount: a.amount, method, summary: `Cobro a ${m.name} ${formatARS(a.amount)} · ${method === "EFECTIVO" ? "efectivo" : "transferencia"} · ${when}` };
  }
  const prod = ctx.products.find((x) => x.id === a.productId);
  if (!prod) return "No encontré ese producto.";
  const quantity = a.quantity && a.quantity > 0 ? a.quantity : 1;
  return { kind: "VENTA_PRODUCTO", date, productId: prod.id, productName: prod.name, quantity, summary: `Venta de ${quantity} ${prod.name}${prod.price ? ` (${formatARS(prod.price * quantity)})` : ""} · ${when}` };
}

/**
 * Interpreta el mensaje. La Caja (tablet) solo carga gastos del día de hoy: lo demás se descarta con una explicación
 * (los cobros y las ventas se cargan en la planilla con − / +).
 */
export async function interpretMessage(db: PrismaClient, p: { actor: Actor; text: string; today: string }): Promise<{ reply: string; proposals: Proposal[]; choices: Choice[] }> {
  const r = await interpretAll(db, p);
  if (!isCaja(p.actor)) return r;
  const notes: string[] = [];
  const proposals = r.proposals.filter((x) => {
    if (x.kind !== "GASTO") { notes.push("Desde la caja el chat es solo para gastos: los cobros y las ventas se cargan en la planilla con − / +."); return false; }
    if (x.date !== p.today) { notes.push("Desde la caja solo se cargan gastos de hoy."); return false; }
    return true;
  });
  const reply = [proposals.length ? r.reply : "", ...new Set(notes)].filter(Boolean).join(" ");
  return { reply: reply || r.reply, proposals, choices: r.choices.filter(() => false) };
}
