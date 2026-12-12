import { describe, expect, it } from "vitest";
import { parseAmount, parseDate, parseMessage, type ParseCtx } from "../src/domain/chatparse";

const TODAY = "2026-12-12"; // sábado
const ctx: ParseCtx = {
  concepts: [{ name: "LUZ" }, { name: "ALQUILER" }, { name: "INSUMOS" }, { name: "INTERNET" }],
  accounts: [
    { key: "EFECTIVO", name: "Efectivo", label: "Efectivo", cash: true },
    { key: "BRUBANK_JUAN", name: "Brubank", label: "Cuenta de Juan · Brubank", cash: false },
    { key: "MP_JERE", name: "Mercado Pago", label: "Cuenta de Jere · Mercado Pago", cash: false },
  ],
  members: [{ id: "m1", name: "Matías Arrue" }, { id: "m2", name: "Tomás Gold" }, { id: "m3", name: "Matías Pérez" }],
  products: [{ id: "p1", name: "Cera mate", kind: "CERA" }, { id: "p2", name: "Coca", kind: "BEBIDA" }, { id: "p3", name: "Polvo texturizador", kind: "POLVO" }],
};
const one = (t: string) => parseMessage(t, ctx, TODAY);

describe("chat sin IA: montos y fechas", () => {
  it("montos en todas las formas", () => {
    expect(parseAmount("45.000")).toBe(45000);
    expect(parseAmount("45000")).toBe(45000);
    expect(parseAmount("45 mil")).toBe(45000);
    expect(parseAmount("45k")).toBe(45000);
    expect(parseAmount("12 lucas")).toBe(12000);
    expect(parseAmount("1,5 millones")).toBe(1500000);
    expect(parseAmount("$ 12.500")).toBe(12500);
    expect(parseAmount("el 3/12 pagué 8000")).toBe(8000);
  });
  it("fechas relativas, sin futuro", () => {
    expect(parseDate("ayer", TODAY)).toBe("2026-12-11");
    expect(parseDate("anteayer", TODAY)).toBe("2026-12-10");
    expect(parseDate("el lunes", TODAY)).toBe("2026-12-07");
    expect(parseDate("el 3/12", TODAY)).toBe("2026-12-03");
    expect(parseDate("el 20/12", TODAY)).toBe("2025-12-20");
    expect(parseDate("pagué la luz", TODAY)).toBe(TODAY);
  });
});

describe("chat sin IA: movimientos", () => {
  it("gasto con concepto existente y efectivo", () => {
    expect(one("Pagué la luz 45.000 con efectivo").actions).toEqual([expect.objectContaining({ type: "GASTO", concept: "LUZ", amount: 45000, accountKey: "EFECTIVO", date: TODAY })]);
  });
  it("gasto con cuenta por dueño o nombre, y fecha", () => {
    expect(one("ayer compré insumos 12.500 con la cuenta de Juan").actions[0]).toMatchObject({ concept: "INSUMOS", amount: 12500, accountKey: "BRUBANK_JUAN", date: "2026-12-11" });
    expect(one("pagué internet 20 mil por mercado pago").actions[0]).toMatchObject({ concept: "INTERNET", accountKey: "MP_JERE" });
  });
  it("gasto con concepto nuevo", () => {
    expect(one("compré escobas 8000").actions[0]).toMatchObject({ type: "GASTO", concept: "ESCOBAS", amount: 8000 });
  });
  it("cobro de socio con medio", () => {
    expect(one("cobré a Tomás 66 mil por transferencia").actions[0]).toMatchObject({ type: "COBRO_SOCIO", memberId: "m2", amount: 66000, method: "BANCO" });
    expect(one("Tomás me pagó 70000 en efectivo").actions[0]).toMatchObject({ type: "COBRO_SOCIO", memberId: "m2", method: "EFECTIVO" });
    expect(one("Matías Arrue pagó 66.000").actions[0]).toMatchObject({ type: "COBRO_SOCIO", memberId: "m1" });
  });
  it("socio ambiguo: pregunta en vez de adivinar", () => {
    const r = one("cobré a Matías 66 mil");
    expect(r.actions).toEqual([]);
    expect(r.choices.map((c) => c.label)).toContain("Matías Arrue");
  });
  it("ventas: por tipo (pomada = cera) y por nombre, con cantidad", () => {
    expect(one("vendí 2 pomadas").actions[0]).toMatchObject({ type: "VENTA_PRODUCTO", productId: "p1", quantity: 2 });
    expect(one("vendí tres cocas").actions[0]).toMatchObject({ productId: "p2", quantity: 3 });
    expect(one("vendí un polvo").actions[0]).toMatchObject({ productId: "p3", quantity: 1 });
  });
  it("varios movimientos en un mensaje", () => {
    const r = one("pagué el alquiler 300.000 con brubank y vendí 2 pomadas\ncobré a Tomás 66 mil");
    expect(r.actions.map((a) => a.type)).toEqual(["GASTO", "VENTA_PRODUCTO", "COBRO_SOCIO"]);
  });
  it("lo que no entiende lo dice", () => {
    expect(one("hola").notes[0]).toMatch(/No entendí|Falta/);
    expect(one("pagué la luz").notes[0]).toContain("Falta el monto");
  });
});

describe("chat sin IA: nombres repetidos", () => {
  const ceras: ParseCtx = { ...ctx, products: [{ id: "c1", name: "Cera 1", kind: "CERA" }, { id: "c2", name: "Cera 2", kind: "CERA" }, { id: "c3", name: "Cera 3", kind: "CERA" }] };
  it("pomada con varias ceras: ofrece botones y el botón resuelve", () => {
    const r = parseMessage("vendí 2 pomadas", ceras, TODAY);
    expect(r.actions).toEqual([]);
    expect(r.choices.map((c) => c.label)).toEqual(["Cera 1", "Cera 2", "Cera 3"]);
    const again = parseMessage(r.choices[0]!.text, ceras, TODAY);
    expect(again.actions[0]).toMatchObject({ productId: "c1", quantity: 2 });
    expect(parseMessage("vendí 2 cera 3", ceras, TODAY).actions[0]).toMatchObject({ productId: "c3", quantity: 2 });
  });
  it("socio repetido: el botón con el nombre completo resuelve", () => {
    const r = parseMessage("cobré a Matías 66 mil", ctx, TODAY);
    expect(r.choices.map((c) => c.label)).toEqual(["Matías Arrue", "Matías Pérez"]);
    expect(parseMessage(r.choices[1]!.text, ctx, TODAY).actions[0]).toMatchObject({ memberId: "m3", amount: 66000 });
  });
});
