import { afterEach, describe, expect, it } from "vitest";
import { interpretMessage, toProposal } from "../src/services/assistant";
import { DomainError } from "../src/services/common";

const ctx = {
  concepts: [],
  accounts: [{ key: "EFECTIVO", name: "Efectivo", cash: true, label: "Efectivo" }, { key: "BRUBANK_JUAN", name: "Brubank", cash: false, label: "Cuenta de Juan · Brubank" }],
  members: [{ id: "m1", name: "Matías Arrue" }],
  products: [{ id: "p1", name: "Cera mate", kind: "CERA", price: 9000 }],
} as unknown as Parameters<typeof toProposal>[1];
const base = { amount: null, concept: null, accountKey: null, description: null, memberId: null, method: null, productId: null, quantity: null };
const TODAY = "2026-12-12";

describe("asistente: validación de lo que propone Claude", () => {
  it("gasto: concepto en mayúsculas y, si no dice con qué pagó, efectivo", () => {
    const p = toProposal({ ...base, type: "GASTO", date: TODAY, concept: "luz", amount: 45000 }, ctx, TODAY);
    expect(p).toMatchObject({ kind: "GASTO", concept: "LUZ", amount: 45000, accountKey: "EFECTIVO" });
  });
  it("gasto con cuenta de la lista y fecha futura → queda hoy", () => {
    const p = toProposal({ ...base, type: "GASTO", date: "2027-01-01", concept: "ALQUILER", amount: 300000, accountKey: "BRUBANK_JUAN" }, ctx, TODAY);
    expect(p).toMatchObject({ accountKey: "BRUBANK_JUAN", date: TODAY });
  });
  it("cobro: solo socios existentes y monto positivo", () => {
    expect(toProposal({ ...base, type: "COBRO_SOCIO", date: TODAY, memberId: "m1", amount: 66000, method: "EFECTIVO" }, ctx, TODAY)).toMatchObject({ kind: "COBRO_SOCIO", memberName: "Matías Arrue", method: "EFECTIVO" });
    expect(toProposal({ ...base, type: "COBRO_SOCIO", date: TODAY, memberId: "inventado", amount: 66000 }, ctx, TODAY)).toBe("No encontré a ese socio.");
    expect(typeof toProposal({ ...base, type: "COBRO_SOCIO", date: TODAY, memberId: "m1", amount: 0 }, ctx, TODAY)).toBe("string");
  });
  it("venta: producto existente, cantidad 1 si no se dice, con el total", () => {
    const p = toProposal({ ...base, type: "VENTA_PRODUCTO", date: "2026-12-11", productId: "p1" }, ctx, TODAY);
    expect(p).toMatchObject({ kind: "VENTA_PRODUCTO", quantity: 1, date: "2026-12-11" });
    expect((p as { summary: string }).summary).toContain("9.000");
  });
});

describe("asistente: configuración", () => {
  const prev = process.env.ANTHROPIC_API_KEY;
  afterEach(() => { if (prev === undefined) delete process.env.ANTHROPIC_API_KEY; else process.env.ANTHROPIC_API_KEY = prev; });
  it("sin clave avisa qué falta, y un barbero no puede usarlo", async () => {
    delete process.env.ANTHROPIC_API_KEY;
    const db = {} as never;
    await expect(interpretMessage(db, { actor: { id: "a", role: "ADMIN" } as never, text: "pagué la luz", today: TODAY })).rejects.toThrow(/ANTHROPIC_API_KEY/);
    await expect(interpretMessage(db, { actor: { id: "b", role: "BARBERO" } as never, text: "x", today: TODAY })).rejects.toBeInstanceOf(DomainError);
  });
});
