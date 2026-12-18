import AsistenteChat from "../../components/AsistenteChat";
import Shell from "../../components/Shell";
import { redirect } from "next/navigation";
import { requireUser } from "../../lib/auth";
import { isAdmin } from "../../services/common";

export const dynamic = "force-dynamic";

export default async function AsistentePage() {
  const user = await requireUser();
  const caja = user.role === "CAJA";
  if (!isAdmin(user) && !caja) redirect("/");
  return (
    <Shell user={user}>
      <h1>Asistente</h1>
      {caja ? (
        <p className="muted" style={{ marginTop: 0 }}>Cargá los <b>gastos de hoy</b> escribiendo, por ejemplo &ldquo;compré café 3.500 con efectivo&rdquo;. Nada se guarda hasta que tocás <b>Cargar</b>.</p>
      ) : (
        <p className="muted" style={{ marginTop: 0 }}>Cargá gastos, cobros de socios y ventas de productos escribiendo. Nada se guarda hasta que tocás <b>Cargar</b>.</p>
      )}
      <AsistenteChat onlyExpenses={caja} />
    </Shell>
  );
}
