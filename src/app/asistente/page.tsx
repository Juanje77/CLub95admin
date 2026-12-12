import AsistenteChat from "../../components/AsistenteChat";
import Shell from "../../components/Shell";
import { requireAdmin } from "../../lib/auth";

export const dynamic = "force-dynamic";

export default async function AsistentePage() {
  const user = await requireAdmin();
  return (
    <Shell user={user}>
      <h1>Asistente</h1>
      <p className="muted" style={{ marginTop: 0 }}>Cargá gastos, cobros de socios y ventas de productos escribiendo. Nada se guarda hasta que tocás <b>Cargar</b>.</p>
      <AsistenteChat />
    </Shell>
  );
}
