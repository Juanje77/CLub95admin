/**
 * Intérprete del chat de carga SIN inteligencia artificial: reglas fijas sobre el texto.
 * Reconoce el tipo de movimiento por el verbo ("pagué", "compré" → gasto; "cobré" → cobro de socio; "vendí" → venta),
 * el monto ("45.000", "45 mil", "45k", "1,5 millones"), la fecha ("hoy", "ayer", "anteayer", "el lunes", "3/12"),
 * el medio ("efectivo", "transferencia", "mp") y los nombres que ya existen en el sistema (socios, productos, cuentas, conceptos).
 */

export interface ParseCtx {
  concepts: { name: string }[];
  accounts: { key: string; name: string; label: string; cash: boolean }[];
  members: { id: string; name: string }[];
  products: { id: string; name: string; kind: string }[];
}

export interface ParsedAction {
  type: "GASTO" | "COBRO_SOCIO" | "VENTA_PRODUCTO";
  date: string;
  amount: number | null;
  concept: string | null;
  accountKey: string | null;
  description: string | null;
  memberId: string | null;
  method: "BANCO" | "EFECTIVO" | null;
  productId: string | null;
  quantity: number | null;
}

export const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const words = (s: string) => norm(s).split(/[^a-z0-9ñ]+/).filter(Boolean);

const VERB_GASTO = /\b(pague|pago|pagamos|abone|abono|compre|compramos|gaste|gasto|gastamos)\b/;
const VERB_COBRO = /\b(cobre|cobramos|cobrar|me pago|me pagaron|pago el socio|abono el socio|pago la cuota|cuota)\b/;
const VERB_VENTA = /\b(vendi|vendimos|venta|vendio|se vendio|se vendieron)\b/;
const KIND_WORDS: Record<string, string[]> = {
  CERA: ["pomada", "pomadas", "cera", "ceras"],
  POLVO: ["polvo", "polvos"],
  ACEITE: ["aceite", "aceites"],
  BEBIDA: ["bebida", "bebidas", "gaseosa", "gaseosas", "agua", "aguas", "cerveza", "cervezas", "birra", "birras"],
};
const NUM_WORDS: Record<string, number> = { un: 1, una: 1, uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10 };
const DAYS = ["domingo", "lunes", "martes", "miercoles", "jueves", "viernes", "sabado"];
const STOP = new Set(["pague", "pago", "pagamos", "abone", "abono", "compre", "compramos", "gaste", "gasto", "gastamos", "el", "la", "los", "las", "de", "del", "con", "en", "por", "un", "una", "y", "al", "a", "hoy", "ayer", "anteayer", "mil", "k", "pesos", "peso", "cuenta", "efectivo", "transferencia", "transf", "mp", "mercado", "pago", "lunes", "martes", "miercoles", "jueves", "viernes", "sabado", "domingo", "millon", "millones", "palo", "palos", "lucas", "luca"]);

const shiftDay = (iso: string, d: number) => {
  const t = new Date(`${iso}T12:00:00Z`);
  t.setUTCDate(t.getUTCDate() + d);
  return t.toISOString().slice(0, 10);
};

/** Fecha mencionada en el texto; si no hay, hoy. Nunca en el futuro. */
export function parseDate(text: string, today: string): string {
  const t = norm(text);
  if (/\banteayer\b/.test(t)) return shiftDay(today, -2);
  if (/\bayer\b/.test(t)) return shiftDay(today, -1);
  const dm = t.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/);
  if (dm) {
    const y = dm[3] ? (dm[3].length === 2 ? `20${dm[3]}` : dm[3]) : today.slice(0, 4);
    const iso = `${y}-${dm[2]!.padStart(2, "0")}-${dm[1]!.padStart(2, "0")}`;
    if (!Number.isNaN(Date.parse(`${iso}T12:00:00Z`))) return iso > today && !dm[3] ? `${Number(y) - 1}${iso.slice(4)}` : iso <= today ? iso : today;
  }
  const dow = DAYS.findIndex((d) => new RegExp(`\\b${d}\\b`).test(t));
  if (dow >= 0) {
    const cur = new Date(`${today}T12:00:00Z`).getUTCDay();
    const back = (cur - dow + 7) % 7;
    return shiftDay(today, back === 0 ? 0 : -back);
  }
  return today;
}

/** Monto en pesos: "45.000", "45000", "45 mil", "45k", "45 lucas", "1,5 millones", "$ 12.500". El mayor número con pinta de plata. */
export function parseAmount(text: string): number | null {
  const t = norm(text).replace(/\$/g, " ");
  const re = /(\d+(?:[.,]\d+)*)\s*(mil|k|lucas?|millon(?:es)?|palos?|m)?\b/g;
  let best: number | null = null;
  for (const m of t.matchAll(re)) {
    const raw = m[1]!;
    const unit = m[2] ?? "";
    // Fechas tipo 3/12 no son montos.
    const after = t.slice((m.index ?? 0) + m[0].length, (m.index ?? 0) + m[0].length + 1);
    const before = t.slice(Math.max(0, (m.index ?? 0) - 1), m.index ?? 0);
    if (after === "/" || before === "/") continue;
    let n: number;
    if (unit) {
      n = Number(raw.replace(/\./g, "").replace(",", "."));
      n *= /^(millon|palo|m$)/.test(unit) ? 1_000_000 : /^(mil|k|luca)/.test(unit) ? 1000 : 1;
    } else {
      // "45.000" o "45,000" con grupos de 3 = miles; "45,5" = decimal (no aplica a pesos: se redondea).
      n = /^\d{1,3}([.,]\d{3})+$/.test(raw) ? Number(raw.replace(/[.,]/g, "")) : Number(raw.replace(",", "."));
    }
    n = Math.round(n);
    if (Number.isFinite(n) && n > 0 && (best === null || n > best)) best = n;
  }
  return best;
}

/** Cantidad de unidades para una venta: "2 pomadas", "dos ceras". Si no se dice, 1. */
function parseQuantity(text: string): number {
  const t = norm(text);
  const n = t.match(/\b(\d{1,3})\s+[a-z]/);
  if (n) return Number(n[1]);
  for (const w of words(t)) if (NUM_WORDS[w]) return NUM_WORDS[w]!;
  return 1;
}

function parseMethod(text: string): "BANCO" | "EFECTIVO" | null {
  const t = norm(text);
  if (/\befectivo\b|\bcash\b|\ben mano\b/.test(t)) return "EFECTIVO";
  if (/\btransf|\bmp\b|mercado ?pago|\bbanco\b|\bcbu\b|\balias\b|\bbrubank\b/.test(t)) return "BANCO";
  return null;
}

/** Cuenta de la que salió un gasto: por nombre ("brubank"), dueño ("cuenta de juan") o "efectivo". */
function findAccount(text: string, accounts: ParseCtx["accounts"]): string | null {
  const t = norm(text);
  if (/\befectivo\b|\bcaja\b|\bcash\b/.test(t)) return accounts.find((a) => a.cash)?.key ?? null;
  let best: { key: string; score: number } | null = null;
  for (const a of accounts) {
    if (a.cash) continue;
    const ws = new Set(words(`${a.label} ${a.name}`).filter((w) => w.length > 2 && !["cuenta", "de", "del"].includes(w)));
    const score = words(t).filter((w) => ws.has(w)).length;
    if (score > 0 && (!best || score > best.score)) best = { key: a.key, score };
  }
  return best?.key ?? null;
}

/** Socio mencionado: coincidencia por palabras del nombre (alcanza con el nombre si es único). Devuelve los candidatos. */
export function findMembers(text: string, members: ParseCtx["members"]): ParseCtx["members"] {
  const ws = new Set(words(text).filter((w) => w.length > 2));
  const scored = members.map((m) => ({ m, score: words(m.name).filter((w) => w.length > 2 && ws.has(w)).length })).filter((x) => x.score > 0);
  if (!scored.length) return [];
  const top = Math.max(...scored.map((x) => x.score));
  return scored.filter((x) => x.score === top).map((x) => x.m);
}

/** Producto mencionado: por nombre o por tipo ("pomada" → cera). Devuelve los candidatos. */
export function findProducts(text: string, products: ParseCtx["products"]): ParseCtx["products"] {
  const ws = new Set(words(text));
  // El nombre completo escrito tal cual ("cera 1") gana: así "vendí 2 cera 1" no se confunde con "Cera 2".
  const phrase = ` ${words(text).join(" ")} `;
  const exact = products.filter((p) => phrase.includes(` ${words(p.name).join(" ")} `));
  if (exact.length) {
    const longest = Math.max(...exact.map((p) => p.name.length));
    return exact.filter((p) => p.name.length === longest);
  }
  const byName = products.map((p) => ({ p, score: words(p.name).filter((w) => w.length > 2 && (ws.has(w) || ws.has(`${w}s`) || ws.has(w.replace(/s$/, "")))).length })).filter((x) => x.score > 0);
  if (byName.length) {
    const byNameOk = byName;
    const top = Math.max(...byNameOk.map((x) => x.score));
    return byNameOk.filter((x) => x.score === top).map((x) => x.p);
  }
  const kind = Object.entries(KIND_WORDS).find(([, ks]) => ks.some((k) => ws.has(k)))?.[0];
  return kind ? products.filter((p) => p.kind === kind) : [];
}

/** Concepto del gasto: uno existente que aparezca en el texto; si no, las palabras que quedan después de sacar verbo, monto, fecha y cuenta. */
function findConcept(text: string, ctx: ParseCtx): string | null {
  const t = ` ${words(text).join(" ")} `;
  const existing = [...ctx.concepts].sort((a, b) => b.name.length - a.name.length).find((c) => {
    const cw = words(c.name);
    return cw.length > 0 && cw.every((w) => t.includes(` ${w} `) || t.includes(` ${w}s `));
  });
  if (existing) return existing.name;
  const accWords = new Set(ctx.accounts.flatMap((a) => words(`${a.label} ${a.name}`)));
  const rest = words(text).filter((w) => !STOP.has(w) && !/^\d/.test(w) && !accWords.has(w));
  return rest.length ? rest.slice(0, 3).join(" ").toUpperCase() : null;
}

/** Parte un mensaje con varios movimientos: por renglón, ";" o " y " seguido de otro verbo. */
export function splitMovements(text: string): string[] {
  return text
    .split(/\n|;|\.\s+(?=[A-ZÁÉÍÓÚa-z])|,?\s+y\s+(?=(?:pagu|pag[oó]|compr|gast|cobr|vend|abon))/i)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Respuesta rápida: un botón que vuelve a mandar el mensaje aclarando el socio o el producto. */
export interface Choice { label: string; text: string }
export interface ParseResult { actions: ParsedAction[]; notes: string[]; choices: Choice[] }

/** Interpreta el mensaje completo. Lo que no entiende lo explica en `notes` en vez de adivinar. */
export function parseMessage(text: string, ctx: ParseCtx, today: string): ParseResult {
  const actions: ParsedAction[] = [];
  const notes: string[] = [];
  const choices: Choice[] = [];
  const empty = { amount: null, concept: null, accountKey: null, description: null, memberId: null, method: null, productId: null, quantity: null };
  for (const part of splitMovements(text)) {
    const t = norm(part);
    const date = parseDate(part, today);
    const members = findMembers(part, ctx.members);
    const products = findProducts(part, ctx.products);
    const isVenta = VERB_VENTA.test(t) || (products.length > 0 && !VERB_GASTO.test(t) && !VERB_COBRO.test(t) && members.length === 0);
    const isCobro = !isVenta && (VERB_COBRO.test(t) || (members.length > 0 && !/\b(pague|pagamos|compre|compramos|gaste|gastamos|abone)\b/.test(t)));

    if (isVenta) {
      if (products.length !== 1) {
        notes.push(products.length ? `¿Cuál vendiste? Elegí abajo.` : `No encontré el producto en "${part}".`);
        for (const x of products) choices.push({ label: x.name, text: `${part} ${x.name}` });
        continue;
      }
      actions.push({ ...empty, type: "VENTA_PRODUCTO", date, productId: products[0]!.id, quantity: parseQuantity(part.replace(/\$?\s*\d{4,}/g, "")) });
      continue;
    }
    if (isCobro) {
      if (members.length !== 1) {
        notes.push(members.length ? `¿Qué socio? Elegí abajo.` : `No encontré al socio en "${part}".`);
        for (const x of members) choices.push({ label: x.name, text: `${part} ${x.name}` });
        continue;
      }
      const amount = parseAmount(part);
      if (!amount) { notes.push(`Falta el monto del cobro a ${members[0]!.name}.`); continue; }
      actions.push({ ...empty, type: "COBRO_SOCIO", date, memberId: members[0]!.id, amount, method: parseMethod(part) ?? "BANCO" });
      continue;
    }
    const amount = parseAmount(part);
    const concept = findConcept(part, ctx);
    if (!amount && !concept) { notes.push(`No entendí "${part}". Probá con "pagué la luz 45.000 con efectivo", "cobré a Matías 66 mil" o "vendí 2 pomadas".`); continue; }
    if (!amount) { notes.push(`Falta el monto de "${part}".`); continue; }
    if (!concept) { notes.push(`¿Qué se pagó con ${amount.toLocaleString("es-AR")}? Escribí el concepto (luz, alquiler, insumos…).`); continue; }
    actions.push({ ...empty, type: "GASTO", date, amount, concept, accountKey: findAccount(part, ctx.accounts) });
  }
  return { actions, notes, choices };
}
