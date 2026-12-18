import Link from "next/link";
import { TeamSection, type UserView } from "../../components/ConfigForms";
import Shell from "../../components/Shell";
import { pickEffective } from "../../domain/rules";
import { todayBA } from "../../domain/money";
import { requireAdmin } from "../../lib/auth";
import { db } from "../../lib/db";

export const dynamic = "force-dynamic";

export default async function ConfigPage() {
  const me = await requireAdmin();
  const today = todayBA();
  const users = await db.user.findMany({ where: { deletedAt: null }, include: { rules: { where: { deletedAt: null } } }, orderBy: { createdAt: "asc" } });

  const userViews: UserView[] = users.map((u) => {
    const r = pickEffective(u.rules, today);
    return { id: u.id, name: u.name, username: u.username, role: u.role, active: u.active, isBarber: u.isBarber, isMe: u.id === me.id, rule: r ? { commissionBp: r.commissionBp, drinkDeduction: r.drinkDeduction, drinkCost: r.drinkCost, validFrom: r.validFrom } : null };
  });
  return (
    <Shell user={me}>
      <h1>Configuración</h1>
      <h2>Equipo y comisiones</h2>
      <TeamSection users={userViews} />
      <h2>Precios, productos y stock</h2>
      <p className="card" style={{ margin: 0 }}>Los precios de los servicios, de los planes de socios y de los productos (y el stock) están todos juntos en <Link href="/precios">Precios</Link>.</p>
    </Shell>
  );
}
