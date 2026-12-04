import Link from "next/link";
import { ProductSection, TariffSection, type ProductView, type TariffView } from "../../components/ConfigForms";
import PreciosPlanes from "../../components/PreciosPlanes";
import Shell from "../../components/Shell";
import { formatARS, todayBA } from "../../domain/money";
import { pickEffective } from "../../domain/rules";
import { SERVICE_TYPES } from "../../domain/types";
import { requireAdmin } from "../../lib/auth";
import { db } from "../../lib/db";
import { planPrices } from "../../services/members";

export const dynamic = "force-dynamic";

/** Todos los precios en un solo lugar: servicios de la planilla, planes de socios, productos y lo que se descuenta por bebida. */
export default async function PreciosPage() {
  const me = await requireAdmin();
  const today = todayBA();
  const [tariffs, products, plans, barbers] = await Promise.all([
    db.tariff.findMany({ where: { deletedAt: null } }),
    db.product.findMany({ where: { deletedAt: null }, include: { prices: true }, orderBy: [{ kind: "asc" }, { name: "asc" }] }),
    planPrices(db),
    db.user.findMany({ where: { deletedAt: null, isBarber: true, active: true }, include: { rules: { where: { deletedAt: null } } }, orderBy: { createdAt: "asc" } }),
  ]);
  const tariffViews: TariffView[] = SERVICE_TYPES.flatMap((t) => {
    const mine = tariffs.filter((x) => x.serviceType === t);
    const cur = pickEffective(mine, today);
    return cur ? [{ serviceType: t, price: cur.price, validFrom: cur.validFrom, upcoming: mine.filter((x) => x.validFrom > today).sort((a, b) => (a.validFrom < b.validFrom ? -1 : 1)).map((x) => ({ price: x.price, validFrom: x.validFrom })) }] : [];
  });
  const productViews: ProductView[] = products.map((p) => {
    const price = pickEffective(p.prices, today);
    return { id: p.id, name: p.name, kind: p.kind, price: price?.price ?? 0, cost: price?.cost ?? 0, stock: p.stock, minStock: p.minStock, active: p.active };
  });
  return (
    <Shell user={me}>
      <h1>Precios</h1>
      <p className="muted" style={{ margin: "4px 0 8px" }}>Todos los precios en un solo lugar. Cada cambio rige desde la fecha que elijas: lo anterior queda con el precio de antes.</p>
      <h2>Servicios (planilla del día)</h2>
      <TariffSection tariffs={tariffViews} />
      <h2>Planes de socios (precio por sesión)</h2>
      <PreciosPlanes prices={plans} today={today} />
      <h2>Productos (bebidas, ceras, polvos, aceites)</h2>
      <ProductSection products={productViews} />
      <h2>Comisión y bebida por barbero</h2>
      <div className="card" style={{ padding: "4px 14px" }}>
        <ul className="list">
          {barbers.map((b) => {
            const r = pickEffective(b.rules, today);
            return <li key={b.id}><span>{b.name}</span><span className="num">{r ? `${r.commissionBp / 100}% · bebida ${formatARS(r.drinkDeduction)}` : "sin regla"}</span></li>;
          })}
        </ul>
        <p className="muted" style={{ margin: "6px 0 10px" }}>Se cambian en <Link href="/config">Configuración → Equipo y comisiones</Link>.</p>
      </div>
    </Shell>
  );
}
