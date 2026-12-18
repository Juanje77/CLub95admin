import Shell from "../../components/Shell";
import { requireUser } from "../../lib/auth";

export const dynamic = "force-dynamic";

const PASOS: [string, string][] = [
  ["Bienvenida", "Saludalo apenas entra. En invierno, recibile la campera y colgala."],
  ["Turno", "Si reservó, confirmá horario y barbero. Si no, mirá la disponibilidad: si no tenés turnos cercanos, se corta en el momento."],
  ["Espera", "Invitalo a sentarse hasta que el barbero lo llame."],
  ["Consulta", "Antes de empezar, confirmá qué corte o servicio quiere."],
  ["Servicio", "Corte, barba, color u otro."],
  ["Extras", "Siempre se ofrece cejas en el corte."],
  ["Cierre del corte", "Ponele cera y repasen el resultado frente al espejo."],
  ["Caja", "Acompañalo, devolvele la campera, informá el precio y ofrecele la bebida incluida."],
  ["Cobro", "Efectivo, tarjeta, QR o transferencia. Registrá la venta en el momento."],
  ["Despedida", "Explicale cómo se sacan turnos y saludalo."],
];

const INDICE = ["Bienvenida al club", "Atención al cliente paso a paso", "La membresía", "Presentación, higiene y puesto de trabajo", "Horarios, apertura y cierre", "Cobros, caja y comisiones", "Convivencia y normas", "Tu primera semana"];

function Sec({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <section className="card msec" id={`s${n}`} aria-labelledby={`h${n}`}>
      <h2 id={`h${n}`}><span className="mnum">{String(n).padStart(2, "0")}</span> {title}</h2>
      {children}
    </section>
  );
}

/** Manual para barberos nuevos (el mismo contenido del PDF del club, para leer en el celular). */
export default async function ManualPage() {
  const user = await requireUser();
  return (
    <Shell user={user}>
      <div className="mhero">
        <div>
          <div className="muted">Santa Rosa, La Pampa · diciembre 2026</div>
          <h1 style={{ margin: "2px 0 0" }}>Manual para barberos nuevos</h1>
        </div>
        <a className="btn" href="/manual-club95.pdf" download style={{ textDecoration: "none" }}>Bajar PDF</a>
      </div>

      <nav className="card mindex" aria-label="Índice del manual">
        {INDICE.map((t, i) => <a key={t} href={`#s${i + 1}`}><span className="mnum">{String(i + 1).padStart(2, "0")}</span> {t}</a>)}
      </nav>

      <Sec n={1} title="Bienvenida al club">
        <p>Club 95 es una barbería en Bartolomé Mitre 100, Santa Rosa. Los clientes ya le dicen &ldquo;el club&rdquo;, y la idea es que se sientan parte.</p>
        <p className="mquote">Tu trabajo es un buen corte y también un buen rato: que el cliente quiera volver.</p>
      </Sec>

      <Sec n={2} title="Atención al cliente paso a paso">
        <p className="muted">Todo cliente pasa por el mismo recorrido, lo atienda quien lo atienda.</p>
        <ol className="msteps">
          {PASOS.map(([t, d]) => <li key={t}><b>{t}</b><span>{d}</span></li>)}
        </ol>
        <h3>¿Cómo paga?</h3>
        <div className="mcols">
          <div className="mbox"><b>Efectivo</b><span>Cobrar en efectivo.</span></div>
          <div className="mbox"><b>Digital</b><span>Tarjeta, QR o transferencia.</span></div>
        </div>
        <p className="muted" style={{ marginBottom: 0 }}>En los dos casos: <b>registrar la venta en el momento</b> (en la Planilla, tocá + y elegí cómo pagó).</p>
      </Sec>

      <Sec n={3} title="La membresía">
        <p>La membresía es el corazón del club: tenés que saber explicarla en menos de un minuto.</p>
        <div className="mcols">
          <div className="mbox hot"><b className="mbig">4</b><span>cortes por mes, uno por semana</span></div>
          <div className="mbox dark"><b className="mbig">20%</b><span>de descuento en todos los servicios: &ldquo;casi un corte gratis&rdquo;</span></div>
        </div>
        <ul className="mlist">
          <li>La condición es venir todas las semanas. Si falta una, puede completar los cortes dentro del mes.</li>
          <li>Se renueva a fin de mes.</li>
        </ul>
        <p>Ofrecela al cliente que viene seguido, idealmente en el momento de la caja.</p>
        <div className="mcols">
          <div className="mbox"><small>Corte</small><b className="mbig hotc">$70.000</b></div>
          <div className="mbox"><small>Corte y barba</small><b className="mbig hotc">$78.000</b></div>
        </div>
        <p className="muted" style={{ marginBottom: 0 }}>Precio mensual a diciembre de 2026.</p>
      </Sec>

      <Sec n={4} title="Presentación, higiene y puesto de trabajo">
        <p>El cliente tiene que ver todo limpio antes de sentarse.</p>
        <ul className="mlist">
          <li>Llegá aseado, con ropa limpia. Vestimenta: remera del club.</li>
          <li>Capa y cuello de papel limpios para cada cliente.</li>
          <li>Desinfectá peines, tijeras y máquinas entre un cliente y otro.</li>
          <li>Hoja de navaja nueva para cada persona, y descartala en un recipiente para cortopunzantes.</li>
          <li>Barré el pelo y ordená tu puesto después de cada servicio.</li>
          <li>Si te cortás o lastimás a un cliente, frená, limpiá la herida y buscá el botiquín.</li>
        </ul>
      </Sec>

      <Sec n={5} title="Horarios, apertura y cierre">
        <p>Llegá antes de tu primer turno, con el puesto listo para atender. <b>Lunes a sábado</b> (los lunes son opcionales).</p>
        <div className="mcols">
          <div className="mbox dark"><small>Mañana</small><b className="mbig hotc">9:20 – 13:20</b><span>Primer corte 9:20 · último 12:40</span></div>
          <div className="mbox dark"><small>Tarde</small><b className="mbig hotc">16:00 – 20:40</b><span>Primer corte 16:00 · último 20:40</span></div>
        </div>
        <p className="mnote"><b>Tolerancia y aviso de ausencias:</b> avisale a Juan con 24 horas de anticipación.</p>
        <div className="mcols">
          <div className="mbox"><b>Al abrir</b>
            <ul className="mcheck"><li>Encender luces, climatización y pantalla de la vidriera.</li><li>Revisar la agenda del día.</li><li>Controlar insumos y bebidas.</li></ul>
          </div>
          <div className="mbox"><b>Al cerrar</b>
            <ul className="mcheck"><li>Verificar que todos los cortes estén registrados.</li><li>Limpiar y desinfectar herramientas y puestos.</li></ul>
          </div>
        </div>
      </Sec>

      <Sec n={6} title="Cobros, caja y comisiones">
        <p>Servicio que se cobra, servicio que se registra, sin excepciones.</p>
        <div className="msplit"><span className="a"><b>60%</b> para vos</span><span className="b"><b>40%</b> para el club</span></div>
        <ul className="mlist">
          <li>Anotá cada venta apenas cobrás, con servicio y medio de pago.</li>
          <li>No fíes ni hagas descuentos por tu cuenta. Excepciones: solo las autoriza Juan.</li>
          <li><b>Liquidación:</b> semanal (membresías, cuando se cobren).</li>
        </ul>
      </Sec>

      <Sec n={7} title="Convivencia y normas">
        <p>El buen clima del equipo se nota del otro lado del sillón.</p>
        <ul className="mlist">
          <li>Respetá los turnos y los clientes de cada compañero.</li>
          <li>Celular guardado mientras atendés.</li>
          <li>Las diferencias se hablan en privado, nunca delante de un cliente.</li>
          <li>Ante un reclamo, escuchá sin discutir, ofrecé una solución y avisá a Juan.</li>
          <li>Antes de sacar o publicar fotos de un cliente, pedile permiso.</li>
        </ul>
      </Sec>

      <Sec n={8} title="Tu primera semana">
        <p>Al terminar la semana tenés que poder atender un cliente completo por tu cuenta.</p>
        <ul className="mcheck">
          <li>Leer este manual y despejar dudas.</li>
          <li>Observar la atención de un compañero.</li>
          <li>Atender con acompañamiento siguiendo los 10 pasos.</li>
          <li>Explicar la membresía en menos de un minuto.</li>
          <li>Registrar un cobro en efectivo y uno digital.</li>
          <li>Hacer una apertura y un cierre.</li>
        </ul>
      </Sec>
      <p className="muted" style={{ textAlign: "center" }}>Bartolomé Mitre 100 · Santa Rosa</p>
    </Shell>
  );
}
