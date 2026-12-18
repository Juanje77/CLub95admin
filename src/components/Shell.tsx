import Link from "next/link";
import { logout } from "../app/actions";
import { alertsFor } from "../domain/alerts";
import { db } from "../lib/db";
import type { SessionUser } from "../services/auth";
import { isAdmin } from "../services/common";
import { syncAlerts } from "../services/alerts";
import TabNav from "./TabNav";

export async function loadAlerts(user: SessionUser) {
  const all = await syncAlerts(db);
  return alertsFor(all, user.role === "CAJA" ? "BARBERO" : user.role);
}

export default async function Shell({ user, children, alertCount, wide }: { user: SessionUser; children: React.ReactNode; alertCount?: number; wide?: boolean }) {
  const count = alertCount ?? (await loadAlerts(user)).length;
  return (
    <>
      <main className={wide ? "wide" : undefined}>
        <header className="top">
          <div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="logo" src="/logo-club95.png" alt="Club 95" width={44} height={44} />
            <div>
              <div className="brand">
                CLUB <span>95</span>
              </div>
              <div className="muted">
                {user.name} · {user.role === "DUENO" ? "dueño" : user.role === "ADMIN" ? "admin" : user.role === "CAJA" ? "caja" : "barbero"}
              </div>
            </div>
          </div>
          <details className="usermenu">
            <summary aria-label="Mi cuenta" title="Mi cuenta">{user.name.slice(0, 1).toUpperCase()}</summary>
            <div className="menu card">
              <b>{user.name}</b>
              <Link className="btn" href="/cuenta" style={{ textDecoration: "none" }}>Mi PIN</Link>
              <form action={logout}>
                <button className="btn" type="submit" style={{ width: "100%" }}>Salir</button>
              </form>
            </div>
          </details>
        </header>
        {children}
      </main>
      {(isAdmin(user) || user.role === "CAJA") && <Link href="/asistente" className="chatfab" aria-label="Abrir el asistente para cargar escribiendo">💬</Link>}
      <TabNav admin={isAdmin(user)} caja={user.role === "CAJA"} alertCount={count} />
    </>
  );
}
