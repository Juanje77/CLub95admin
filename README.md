# Club 95 — sistema de gestión

Reemplaza la planilla `CLUB95_GESTION_ALE.xlsx`. Se usa desde el celular (instalable como app) y mantiene **la misma forma de trabajo que la planilla**: los días van en columnas y solo se cargan **cantidades**; el resto se calcula.

| Módulo | Para qué | Quién |
|---|---|---|
| **Planilla** | Cantidad de servicios, socios, bebidas y ceras de cada día; control del día (ingresos, mano de obra, dinero que debe haber, **ganancia del día**); dinero ingresado y cierre de caja | barberos (lo suyo, hoy) · admin/dueño (todo) |
| **Socios** | Planilla mensual de socios (sesiones, total, cobrado, diferencia, estado), cuenta corriente que arrastra la deuda, cobros y ajustes con motivo; asistencia por día | barberos tildan hoy · admin/dueño todo |
| **Gastos** | Alta rápida con foto del comprobante, conceptos, gastos fijos con recordatorio, otros ingresos | admin/dueño |
| **Panel** | Todo el mes en un lugar, ordenado en pestañas: **Resumen** (cifras, lo que hay que mirar y el resultado), **Caja y cuentas** (cuentas bancarias, efectivo, cuentas de socios, descuadres), **Socios** (cobrado, deuda, quién debe), **Gastos** (por categoría y concepto, gastos fijos), **Barberos** y **Tendencia** (6 meses, días fuertes y flojos). Excel y PDF | admin/dueño |
| **Efectivo** | Fila de efectivo acumulado, retiros de barberos, rendición al dueño | barbero (su retiro) · admin/dueño |
| **Alertas** | Todo lo que hay que atender para que la caja cierre todos los días | cada rol ve las suyas |
| **Configuración** | Equipo y comisiones, tarifas, productos y stock, PIN de cada usuario | admin/dueño |
| **Auditoría** | Quién cargó, modificó o borró cada cosa y cuándo | admin/dueño |

Estado: **completo** según el pedido original (caja diaria, gastos, membresías, panel del dueño, auditoría, importación de la planilla, carga sin señal, deploy en Vercel). Lo que no está hecho se lista en [Límites conocidos](#límites-conocidos).

---

## Cómo se usa (día a día)

1. **Entrar** con usuario y PIN. Cada uno puede cambiar su PIN en *Mi PIN*.
2. **Planilla:** en la columna de hoy, escribir la cantidad (cortes, corte y barba, barba y cejas, socios, bebidas, ceras) y tocar afuera o Enter. Se guarda solo.
   Si no hay señal, el número queda marcado como pendiente y se envía cuando vuelve la conexión.
3. **Al cerrar el día:** cargar el dinero ingresado (efectivo, Brubank, Brubank Juan, Mercado Pago) y el cambio dejado; tocar el número del día y **Cerrar el día**. Si hay diferencia, la nota es obligatoria.
4. **Socios:** tildar a los socios que vinieron hoy.
5. **El fin de semana (admin/dueño):** en *Más → Efectivo*, rendir el efectivo acumulado.
6. **A fin de mes (admin/dueño):** revisar el *Panel*, confirmar las compensaciones y exportar a Excel/PDF si hace falta.

Reglas de permisos: un barbero carga **lo suyo y solo hoy**; cargar un día pasado, o a nombre de otro, requiere admin/dueño. Un día cerrado no se edita: solo admin/dueño lo reabren, con motivo, y queda registrado.

---

### En el celular

- **Carga rápida del día:** arriba de la planilla, botones grandes **− / +** para cada servicio y socios de cada barbero, bebidas y ceras. Con ← → se cambia de día. Cada toque se ve al instante y se guarda solo (también sin señal). El barbero ve primero su bloque y solo puede cargar lo suyo del día de hoy. La planilla completa del mes queda debajo (se puede plegar).
- **Cobro en el momento:** al tocar **+** en un servicio, bebida o cera aparece "¿Cómo pagó?" con un botón por cuenta (Efectivo, Brubank, Mercado Pago…) y "Sin cobro". Al elegir, suma el servicio y su precio vigente en esa cuenta de "Dinero ingresado", así la caja se va completando sola. El **−** descuenta el último y, si se había cobrado desde ese celular, también la plata de la misma cuenta. Los socios (membresía) no se cobran acá.
- **Socio que vino:** al tocar **+** en "Socios (membresía)" aparece la lista de socios (primero los de ese barbero, con buscador) para elegir quién vino: queda su **asistencia** con el barbero que lo atendió y la planilla suma uno. Los que vinieron se ven debajo con ✕ para sacarlos (el − saca el último). Un socio no se puede marcar dos veces el mismo día. "Sumar sin elegir socio" queda para un apuro.
- **Cerrar la caja:** en la misma tarjeta, debajo de los servicios: cuánto entró en cada cuenta (efectivo, Brubank, Mercado Pago…) y el cambio dejado, con teclado numérico. Cada monto se guarda solo y completa las filas de "Dinero ingresado" de la planilla. Muestra al momento las ventas del día, lo ingresado y la diferencia ("✓ cierra" o "faltan / sobran $ X"); si no cierra pide la nota, y el botón **Cerrar el día** cierra la caja.
- **Avisos:** en la planilla se muestra uno solo, en dos renglones, con "ver los N avisos →".
- **Mi PIN y Salir** están en el círculo con la inicial, arriba a la derecha.
- **Gastos:** en el celular cada gasto es una tarjeta (fecha, concepto, monto, pagado con y detalle) en vez de una tabla ancha.

### En la tablet

La app funciona en tablet y se instala como app (en Chrome: menú ⋮ → "Instalar app" o "Agregar a la pantalla principal"; en iPad con Safari: Compartir → "Agregar a inicio"). En cualquier pantalla táctil se muestra la **carga rápida** con botones grandes: en vertical, como en el celular; acostada, en dos columnas (servicios a la izquierda y cierre de caja a la derecha), con la planilla del mes debajo. Con mouse (computadora) se ve la planilla como siempre.

### Usuario Caja (tablet del local)

En **Más → Configuración** el dueño o el admin tocan **Crear usuario Caja**: se crea el usuario `caja` y su PIN se muestra **una sola vez** (si se pierde, "Resetear PIN"). Con ese usuario la tablet:

- ve solo **Planilla, Gastos (chat), Alertas y Manual**;
- en **Gastos** usa el chat para cargar **gastos de hoy** escribiendo ("compré café 3.500 con efectivo"); si el concepto no existe se crea como gasto variable. No corrige ni borra gastos (eso lo hace el admin en Gastos) y el chat no carga cobros ni ventas desde la caja;
- carga servicios, socios (eligiendo quién vino), bebidas y ceras de **cualquier barbero**, con "¿Cómo pagó?", y **cierra la caja**, siempre **solo el día de hoy**;
- no ve gastos, panel, socios, efectivo, precios ni configuración, y no registra retiros de los barberos (cada uno desde su usuario).

### Manual del barbero

Sección **Manual** (en la barra de abajo de los barberos y en **Más** para el dueño/admin): el manual para barberos nuevos completo para leer en el celular, con índice, los 10 pasos de atención, membresía, higiene, horarios, cobros, normas y la primera semana. El botón **Bajar PDF** descarga el original (`public/manual-club95.pdf`, solo con sesión iniciada). Para actualizarlo, reemplazá el PDF y el texto de `src/app/manual/page.tsx`.

## Reglas de negocio vigentes (septiembre 2026)

| | |
|---|---|
| Tarifas (iguales para todos) | Corte $ 20.000 · Corte y barba $ 22.000 · Barba y cejas $ 15.000 |
| Bebida incluida (se descuenta antes de la comisión) | Jere $ 1.500 · Ale y Lucio $ 3.000 |
| Comisión | Jere 60% · Lucio 60% (mismas condiciones que Beni, a confirmar) · Ale 100% (administración): $ 17.000 / $ 19.000 por corte / corte y barba |
| Membresía | Black $ 16.250 / $ 17.500 · Gold $ 20.000 / $ 23.000 (corte / corte y barba) **por sesión**; el barbero cobra el **60 % de lo que paga el socio menos la bebida × los cortes del mes** |

Nada de esto está fijo en el código: vive en tablas con **vigencia por fecha** (`Tariff`, `BarberRule`, `ProductPrice`, `MemberPrice`) y se cambia desde *Configuración*. Un cambio rige desde su fecha; el pasado no se reescribe (solo el dueño puede corregir hacia atrás).
Moneda ARS sin decimales (`$ 12.500`), fechas `dd/mm/aaaa`, zona horaria `America/Argentina/Buenos_Aires`.

### Cómo se calcula el día (como la hoja mensual)

- **Total ingresos** = servicios + bebidas sueltas + ceras/polvo/aceite.
- **Mano de obra** de cada barbero = (precio − bebida) × su comisión, por servicio.
- **Dinero que debe haber** = ingresos − mano de obra.
- **Ganancia del día** = parte del local en los servicios + margen de la bebida incluida + margen de las bebidas sueltas + margen de ceras/polvo/aceite. Las membresías se liquidan aparte.
- **Diferencia de caja** = dinero ingresado − ingresos del día. El cambio dejado **no** es ingreso. **Los socios se llevan aparte del día a día:** sus cobros no suman a la caja del día (ver [Efectivo y cuentas de socios](#efectivo-y-cuentas-de-socios)).

### El Panel por pestañas

La pestaña **Resumen** abre con las cuatro cifras del mes y la lista **A mirar**, que junta lo que requiere atención (descuadres de caja, gastos fijos sin cargar, socios con deuda, efectivo a rendir, pérdida del mes) con un enlace directo al detalle. Cada pestaña muestra un número rojo cuando hay algo pendiente. Se puede abrir una pestaña directo con `/panel#socios`. Al imprimir o guardar como PDF salen todas las secciones juntas.

### Cómo se calcula el mes (Panel)

Mismas filas que la hoja `TOTALES`: cantidades · ingresos (cortes, membresías por visita, bebidas, ceras, publicidad, alquiler de yerba) · mano de obra por barbero · **libre** (ingresos − mano de obra) · costos · **margen bruto** · gastos variables, de estructura e inversiones · **resultado final**.
Las compras de mercadería (`REPOSICION`) no restan del resultado: su costo ya está en "costos" por lo consumido.

---

## Cierre de caja, efectivo y compensación

- **Un cierre por día** para todo el local. Quien cierra declara el dinero ingresado; si no cuadra, nota obligatoria. Cerrado, no se edita.
- **Fila de efectivo acumulado:** cada cierre suma el efectivo del día; los retiros de barberos y las rendiciones al dueño restan. Al rendir se compara lo entregado con el saldo (nota obligatoria si no coincide).
- **Retiros en efectivo: el banco primero.** Los pagos son casi todos por transferencia y los barberos cobran de lo recaudado en el banco. Solo si el banco no cubrió lo que les corresponde ese día pueden completar con efectivo: el faltante es *mano de obra total − transferencias ingresadas* y se reparte en proporción. Un retiro por encima de eso exige un motivo y avisa al admin (`RETIRO_EFECTIVO_EXCEDE`).
- **Compensación de fin de mes:** compara lo que le corresponde a cada barbero (servicios + membresías que atendió + ajustes) contra lo que ya cobró (retiros en efectivo + transferencias a su cuenta propia). Positivo: el local le debe; negativo: cobró de más. Queda en borrador hasta que el admin la confirma. La parte de membresías sale sola de la asistencia.

## Asistente (chat de carga)

En **Más → Asistente** o con el botón 💬 (abajo a la derecha, solo dueño y admin) se escribe lo que pasó, como en un chat: "pagué la luz 45.000 con efectivo", "cobré a Matías 66 mil por transferencia", "vendí 2 pomadas", "ayer compré insumos 12.500 con la cuenta de Juan". Un mensaje puede traer varios movimientos.

- **Funciona sin inteligencia artificial**: un intérprete por reglas (`src/domain/chatparse.ts`) reconoce el verbo ("pagué/compré" → gasto, "cobré/me pagó" → cobro de socio, "vendí" → venta), el monto ("45.000", "45 mil", "45k", "12 lucas", "1,5 millones"), la fecha ("ayer", "anteayer", "el lunes", "3/12"), el medio ("efectivo", "transferencia", "mp") y los nombres que ya existen (conceptos, cuentas por nombre o dueño, socios, productos; "pomada" = cera). Si un nombre se repite (varias ceras, dos Matías), muestra botones para elegir.
- Si se configura `ANTHROPIC_API_KEY` en Vercel, en vez de las reglas usa Claude (`claude-opus-5-5`, esfuerzo bajo, respaldo automático si rechaza), que entiende frases más libres. Es opcional.
- **Nada se guarda hasta tocar "Cargar"** en cada propuesta (o "Cargar los N"). Si entendió mal, ✕ la descarta. Se usan las mismas acciones que Gastos, Socios y la Planilla, con su auditoría. Las fechas nunca quedan en el futuro.

## Membresías

Funciona como la hoja de socios (`OCTUBRE 2026` de `Club95_v3.xlsx`): **una fila por socio y por mes**.

- Cada socio tiene **plan** (Black / Gold), **tipo** (corte / corte y barba), barbero asignado y precio por sesión con vigencia. Precios por defecto: Black $ 16.250 / $ 17.500, Gold $ 20.000 / $ 23.000 (se cambian en `Setting` `memberPrices`; un socio puede tener un precio propio, como el de $ 13.750 de la planilla).
- **Sesiones del mes:** se escribe el número en la tabla (como la columna SESIONES). Si no se escribe, se cuentan las asistencias tildadas en la vista *Asistencia por día*. Vaciar el campo vuelve a contar la asistencia.
- Por fila: **total** (sesiones × precio), **cobrado**, **diferencia** (cobrado − total), **estado** (Pagó / Parcial / **Por cobrar** / Impago), fecha del último pago y saldo.
- **Planilla de socios (Cuenta mensual):** una fila por socio con 6 columnas: socio (plan · tipo · cómo paga), **sesiones**, total y cobrado del mes, **debe** (el saldo total, con el detalle por mes: "nov 66.000 + dic 70.000") y **cobrar**. Para cobrar se escribe el monto, se toca Transf./Efectivo y Enter, **sin cambiar de mes**: el cobro completa primero lo que debe, del mes más viejo al más nuevo, y lo que sobra va al mes que el socio paga normalmente (los adelantados, desde el día 20, al mes siguiente). Antes de guardar se ve a qué meses va ("va a: nov 66.000 + dic 4.000") y queda un movimiento por mes. En el celular se esconden total y cobrado para que entre la columna de cobro. El alta va en **+ Agregar socio**; plan, tipo, barbero y cómo paga se cambian en la ficha (tocando el nombre), donde también se puede cobrar para un mes puntual, corregir un cobro, ajustar o dar de baja.
- **Modalidad de pago de cada socio** (se elige en su ficha, al crearlo, o **en bloque**: *Seleccionar* → elegir socios → *Cambiar modalidad*):
  - **Por adelantado:** paga el mes antes de los cortes (por ejemplo, a fin de octubre paga noviembre). Un cobro del día 20 en adelante sin mes indicado es del mes que viene; antes del 20, del mes en curso. Su mes figura *Por cobrar* hasta el día 10 de ese mismo mes y después *Impago*.
  - **Devengado, a fin de mes:** paga los 4 o 5 cortes que ya hizo en el mes, a fin de mes. Vence el último día del mes.
  - **Devengado, a principio del mes siguiente:** paga los cortes del mes que terminó en los primeros días del siguiente. Vence el día 10.
  Un cobro sin mes indicado cubre el mes más viejo que debe.
- **Corregir cobros ya cargados:**
  - En la ficha de cada cobro, **Corregir** cambia monto, fecha, medio de pago, mes al que corresponde y nota sin anularlo; el selector de mes lo mueve al toque. Queda auditado con el valor anterior.
  - **Socios → Cobros** lista todos los cobros del mes (los cargados ese mes y los que le corresponden). Marca con ⚠ los cobrados *antes* del mes al que quedaron asignados (suele ser un mes mal cargado, por ejemplo cobros de octubre que quedaron en noviembre). Se eligen varios y **Mover a ese mes** los pasa de una vez; la deuda de cada socio se recalcula sola.
- **Cuenta corriente** (si un socio no paga): lo que no se paga **se arrastra de un mes al siguiente** y queda a la vista en "quién debe" (con desde qué mes) y, por socio, en una tabla mes a mes con saldo acumulado.
- **Cobros:** llevan medio (efectivo / banco) y **no entran a la caja del día**: van al panel *Efectivo y cuentas* de Socios. El campo **Corresponde a** (la columna MES QUE CORRESPONDE) indica el mes de servicio que cubre: mes anterior, actual o siguiente; si se deja en automático, cubre el mes **más viejo que debe** (y si no debe nada, queda como pago adelantado).
- Los ajustes llevan motivo obligatorio y los movimientos se anulan (no se borran).
- **Reparto de lo que paga el socio** (como la planilla de socios): a lo **cobrado** se le saca la **bebida × los cortes del mes** (Lucio y Ale $ 3.000, Jere $ 1.500 por corte) y a lo que queda se le aplica **60 % para el barbero y 40 % para el local** (Ale cobra el 100 % de lo que queda). Un socio que **no pagó** no genera nada para el barbero ni para el local todavía (la bebida se junta igual, por los cortes); cuando paga, el reparto se calcula. Si el socio paga una parte, se reparte esa parte. Lo mismo vale para las cuentas de bebida, efectivo a rendir y ganancia de Lucio. El **Panel** sigue contando las membresías por visita (devengado) para el resultado del mes.
- Si la asistencia tildada no coincide con los "socios" cargados en la planilla del día, aparece una nota de diferencias (no se corrige sola).

## A pagar a los barberos

**Más → A pagar a los barberos** (solo admin/dueño; también un resumen en el Panel y en Socios). Muestra, por barbero y por mes, **cuánto hay que pagarle**:

- **Le corresponde:** el 60 % (su porcentaje) de los **cortes de la planilla** (precio − bebida) más lo de los **socios** (de lo que pagaron, menos la bebida × los cortes del mes).
- **Ya cobró:** el efectivo que retiró de la caja, lo que se ingresó en su cuenta propia (Mercado Pago de Jere) y los **pagos registrados** desde la pantalla ("Registrar un pago": transferencia o efectivo, con anulación y motivo).
- **Falta pagarle** = le corresponde − ya cobró, **más lo que quedó de meses anteriores**. Si cobró de más, figura como "Cobró de más: te debe".
- **Cuenta corriente / mayor** (en cada barbero que no se paga solo, en esta pantalla y en **Panel → Barberos**): una tabla con una fila por día y estas columnas: **cobró en su cuenta** (Mercado Pago de Jere), **debería cobrar** (su 60 % de precio − bebida), **debería enviar** (lo cobrado − lo que le corresponde = el 40 % + la bebida), **recibió** (efectivo que retiró, adelantos y el pago de fin de mes), **envió al local** (transferencias a tu cuenta, con "Me devolvió") y **saldo acumulado** (positivo: el barbero le debe al local; negativo: el local le debe). Los socios entran en una fila "Socios (fin de mes)". Parte del saldo anterior y pasa solo al mes siguiente; abajo tiene el total del mes.
- **Saldo de arranque editable:** arriba del mayor, "Editar el saldo de arranque de {mes}" fija el saldo con el que empieza ese mes (por ejemplo, **Jere arranca octubre en 0**). Positivo: el barbero le debe al local; negativo: el local le debe. Desde ese mes no se arrastra lo anterior y los meses siguientes parten de ahí; "Quitar" vuelve a arrastrar todo el historial. Queda en la auditoría.
- Ale se paga solo (retira su parte de la cuenta donde entran los cortes), por eso no suma al total a pagar.

## Cuentas bancarias

**Más → Cuentas bancarias** (solo admin/dueño). Muestra por dónde entra la plata, mes a mes. Por defecto, como se trabaja hoy:

| Cuenta | Qué entra |
|---|---|
| **Cuenta de Juan** (`BRUBANK_JUAN`) | socios que pagan por transferencia, venta de bebidas y de ceras, polvos y aceites |
| **Cuenta de Jere** (`MP_JERE`) | los cortes diarios de Jere que no le pagaron en efectivo |
| **Cuenta de Ale** (`BRUBANK`) | los cortes diarios de **Lucio y de Ale** que no les pagaron en efectivo; **de esta cuenta se le paga a Lucio su 60 %** y **Ale retira su parte** |

Para cada cuenta se ve lo que **debería entrar** (si nada se hubiera pagado en efectivo), lo que **ingresó** (el "dinero ingresado" de cada día en la planilla) y la **diferencia**, que es lo que se pagó en efectivo o todavía no se cargó. En la cuenta de Ale también se ve lo que sale (el pago a Lucio y el retiro de Ale) y lo que queda. El recorrido se puede cambiar en `Setting` `accountRouting` (lista de `{ key, who, owner, barbers, memberTransfers, drinks, products, pays }`).

### Gestión diaria de socios (lo más rápido)

- **Cobrar en dos toques:** el botón **Cobrar** de cada fila abre una hoja con el monto ya propuesto (lo que debe) y el medio (transferencia o efectivo); la fecha es hoy y el mes se imputa solo. Para otra fecha, otro mes o una nota, el enlace de abajo abre la ficha del socio, donde el formulario de cobro está arriba de todo.
- **Armar el mes:** **Cargar sesiones como el mes anterior** completa a los socios activos que todavía no tienen sesiones; después se corrigen las que cambien. No pisa lo ya cargado ni toca a los dados de baja.
- **Buscar y filtrar:** buscador por nombre y filtros **Todos / Falta cobrar / Deben**.
- **Eliminar socios:** desde la ficha ("Eliminar este socio") o, para varios a la vez (por ejemplo, los importados de más), con **Seleccionar para eliminar** en la lista: se eligen, se escribe el motivo y se eliminan. Se borra el socio con todo lo que tiene cargado (sesiones, cobros y asistencia) y deja de contar en todas las pantallas y cuentas; no se puede deshacer, pero queda en la auditoría con el motivo y lo que tenía. Si solo dejó de venir, conviene **darlo de baja**. Se puede volver a crear con el mismo nombre.
- La pestaña **Asistencia por día** queda como tercera opción: no hace falta para el trabajo mensual.

### Efectivo y cuentas de socios

**Socios → Efectivo y cuentas** (solo admin/dueño). Tres cuentas que se acumulan desde el primer dato y se llevan aparte de la caja diaria:

| Cuenta | Cómo se calcula |
|---|---|
| **Efectivo a rendir** | efectivo cobrado a socios − **cortes de Ale** (la parte que Ale se queda por sus sesiones, que cobra el 100 % de lo que queda tras la bebida) − rendiciones registradas |
| **Cuenta de bebida** | bebida descontada en cada sesión de socio: **Lucio y Ale $ 3.000, Jere $ 1.500** (según la regla de cada barbero) − compras de bebida registradas |
| **Ganancia de Lucio** | el 40 % que queda para el local de lo que pagaron los socios de Lucio, sin la bebida (con un socio que pagó $ 20.000 por un corte: $ 6.800) − retiros registrados |

- Las cuentas se calculan solas de las sesiones y los cobros; lo que se carga a mano son los movimientos: **rendición**, **compra de bebida**, **retiro de ganancia** y **ajuste** (con motivo; sirve para el saldo inicial). Los movimientos se anulan con motivo, no se borran.
- Se cuentan las sesiones de socios (no los cortes sueltos de la planilla diaria) y se devengan por mes de servicio; el efectivo, por fecha de cobro. Los cobros importados desde el Excel se registran como transferencia, así que no suman al efectivo: si alguno fue en efectivo, corregilo desde la ficha del socio.
- La cuenta de ganancia es de Lucio por defecto; se puede cambiar el barbero con `Setting` `memberFunds` (`{"profitBarbers":["Lucio"]}`).

### Cargar los socios desde el Excel

**Socios → "Cargar los socios desde la planilla de Excel"** (solo admin/dueño). Se sube `Club95_v3.xlsx`, se elige la hoja del mes y se ve una **vista previa antes de guardar**:

- Se crean los socios que faltan (plan, tipo, barbero, precio propio si la fila lo trae distinto del plan y su modalidad de pago: "mes siguiente" = por adelantado; "mes anterior" = devengado a principio de mes; sin indicar, un cobro del 20 al fin de mes = devengado a fin de mes y uno de principio de mes = por adelantado).
- Las **sesiones** y el **cobro** de cada fila van al mes que dice *MES QUE CORRESPONDE* (mes anterior / actual / siguiente de la hoja). Quien no pagó queda debiendo en la cuenta corriente.
- Los cobros se registran como transferencia/banco (la planilla no dice el medio). Si el cobro no tiene fecha, se usa el primer día del mes de la hoja. Si el día de un cobro ya está cerrado en la caja, **ese cobro no se carga** (para no mover un cierre): se avisa.
- Se avisa y **no se carga** lo que no se puede: filas sin plan o sin tipo, filas con datos pero sin nombre, nombres repetidos. Si el barbero de la planilla no está cargado en el equipo (por ejemplo Beni o Betún), el socio queda **sin asignar**.
- Se puede repetir sin duplicar socios ni cobros. Solo se lee la hoja elegida: lo que se debía de meses anteriores no se carga si no está en ella.

## Gastos

- **Resumen de gastos (sección propia, en el menú: *Resumen*):** armado como un **estado de resultados de gastos**: cada categoría (estructura, variables, inversiones, reposición) con sus conceptos, el subtotal de la categoría y el **TOTAL GASTOS**. Se ve el **mes** (contra el mes anterior, con la variación) o los **últimos 12 meses** (una columna por mes, total y promedio, y un gráfico por mes).
- **Carga en tabla, como la planilla:** cada gasto es una fila con **fecha, concepto, monto, de dónde se pagó** (efectivo o una cuenta) y un detalle opcional. La primera fila es para cargar: se escribe y **Enter** lo guarda; la fila queda lista para el siguiente con la misma fecha y cuenta. El concepto se escribe (sugiere los existentes) y, si no existe, se crea como gasto variable. Las filas ya cargadas se corrigen en la misma celda (se guarda al salir) y se borran con ✕. Abajo, el total del mes.
- Para cargar un gasto **con foto del comprobante** sigue el formulario de antes, en "Cargar un gasto con foto del comprobante".

- **Lista cerrada de conceptos** administrable (reemplaza al control "MAL CARGADO EL CONCEPTO"), con categoría: variable, estructura, inversión o reposición.
- Alta rápida con fecha, concepto, monto, descripción y **foto del comprobante** (se reduce en el celular antes de subirla; solo la ve admin/dueño).
- **¿Con qué se pagó?**: al cargar (y al editar) un gasto se elige efectivo o una de las cuentas (recuerda la última usada). Se ve en el listado, en el dashboard de Gastos y del Panel, y en **Cuentas bancarias** cada gasto figura como "Gastos pagados desde esta cuenta" (resta de lo que queda); los de efectivo se descuentan del **efectivo acumulado en la caja** (pantalla Efectivo, aparecen como "Gasto pagado en efectivo") y se muestran aparte en Cuentas. Los gastos viejos quedan "sin indicar".
- **Gastos fijos recurrentes** (alquiler, luz, internet…): avisan si no se cargaron pasado su día.
- Filtros por mes y concepto, totales por categoría. Los gastos se borran con baja lógica y quedan en la auditoría.
- **Otros ingresos** (publicidad, alquiler de yerba) por mes.

---

## Alertas

Se recalculan al abrir cada pantalla y se guardan en la tabla `Alert` (sin duplicar; se resuelven solas cuando la situación se arregla). `npm run alerts` las imprime.

| Código | Cuándo | Gravedad | Quién |
|---|---|---|---|
| `CIERRE_PENDIENTE_HOY` | Hay ventas hoy y pasó la hora de aviso sin cerrar | aviso | barbero, admin |
| `CIERRE_ATRASADO` | Un día anterior con ventas quedó sin cerrar (a los 2 días suma al dueño) | error | barbero, admin (+dueño) |
| `DIA_SIN_MOVIMIENTO` | Martes a sábado sin ventas ni cierre ni marca de "no abrió" | aviso | admin (+dueño) |
| `VENTAS_SIN_MEDIO_DE_PAGO` | Ventas cargadas una por una sin medio de pago: no se puede cerrar | aviso | barbero, admin |
| `CIERRE_REABIERTO` | Se reabrió una caja y no se volvió a cerrar | aviso | todos |
| `CIERRE_CON_DESCUADRE` | La caja cerró con faltante o sobrante (error desde el umbral) | aviso / error | admin, dueño |
| `DESCUADRE_SIN_NOTA` | Hay diferencia sin nota explicativa | error | admin, dueño |
| `CIERRE_TARDIO` | Se cerró otro día distinto al de las ventas | info | admin, dueño |
| `CAMBIO_INSUFICIENTE` | Quedó menos cambio que el mínimo en el último cierre | aviso | barbero, admin |
| `EFECTIVO_ALTO` | Más de la mitad de lo cobrado fue efectivo (casi todo debería ser transferencia) | info | admin |
| `CAJA_EFECTIVO_NEGATIVA` | El efectivo acumulado dio negativo | error | admin, dueño |
| `EFECTIVO_ACUMULADO_ALTO` | El acumulado supera el límite: hay que rendir | aviso | admin, dueño |
| `RENDICION_ATRASADA` | 7 días o más sin rendir con saldo positivo | aviso | admin, dueño |
| `RENDICION_CON_DIFERENCIA` | Lo entregado no coincide con el saldo | error | admin, dueño |
| `RETIRO_EFECTIVO_EXCEDE` | Un barbero retiró efectivo estando cubierto por el banco (o más que el faltante) | aviso | admin, dueño |
| `STOCK_BAJO` | Un producto activo llegó al stock mínimo | aviso | admin, dueño |
| `GASTO_FIJO_PENDIENTE` | Un gasto fijo del mes venció y no está cargado | aviso | admin, dueño |
| `SOCIO_CON_DEUDA` | Un socio sigue debiendo de meses anteriores pasado el día de vencimiento | aviso | admin, dueño |
| `SOCIO_SIN_VENIR` | Un socio activo no viene hace 30 días o más | info | admin, dueño |
| `LIQUIDACION_PENDIENTE` | El mes anterior sin compensación confirmada (error desde el día 10) | aviso / error | admin, dueño |

Configuración en la tabla `Setting` (clave `alerts`, JSON). Valores por defecto:

```json
{ "closeReminderTime": "20:30", "requiredDays": [2,3,4,5,6], "descuadreErrorThreshold": 5000, "minChange": 5000,
  "boxMaxBalance": 200000, "boxMaxDays": 7, "cashShareWarn": 0.5, "cashShareMinTotal": 50000,
  "settlementErrorDay": 10, "startDate": null, "memberInactiveDays": 30, "memberDebtDay": 10 }
```

`startDate` es la fecha de arranque: los días anteriores no generan alertas. El primer deploy la fija en el día de arranque. Los feriados o días sin atender se marcan desde la pantalla de alertas ("No abrimos ese día").

---

## Cómo correrlo

```bash
npm install
cp .env.example .env        # DATABASE_URL (SQLite en desarrollo); SESSION_SECRET es opcional
npx prisma db push          # crea la base
npm run seed                # usuarios de ejemplo, tarifas, cuentas, productos y conceptos de gasto
npm run dev                 # http://localhost:3000  (en el celular: la IP de tu PC, misma red wifi)
npm test                    # tests (lógica, servicios, importación, cola sin señal)
npm run typecheck
npm run e2e                 # prueba en navegador móvil, arma su propia base (necesita CHROME=/ruta/a/chrome)
```

### Usuarios de ejemplo (solo desarrollo)

| usuario | PIN | rol |
|---|---|---|
| juan | 9999 | dueño |
| ale | 2222 | admin (y barbero) |
| jere | 1111 | barbero |
| lucio | 4444 | barbero |
| beni | 3333 | inactivo: figura solo en el histórico de septiembre |

En septiembre 2026 Beni y Lucio compartían el puesto y la planilla no los separa (columna "BENI / LUCIO"): esas ventas quedan a nombre de Beni (inactivo). **En producción los PIN se generan al azar** (ver deploy).

### Importar un mes de la planilla

Dejá el xlsx en `data/planilla.xlsx` (la carpeta `data/` no se versiona) y:

```bash
npm run import:planilla -- --month 2026-09 --dry-run   # solo verifica y escribe el reporte
npm run import:planilla -- --month 2026-09             # verifica y carga en la base
```

El reporte queda en `data/reports/import-AAAA-MM.md`. Importar de nuevo un mes da de baja lógica lo importado antes. El script **informa** las diferencias que encuentra en la planilla (códigos `WARN`/`ERROR`) y no las corrige en silencio: recalcula cada día con las fórmulas de la planilla y exige que coincida, y contrasta los totales del mes contra `TOTALES`.
Septiembre 2026 está verificado (30 días, 10 de 10 totales coinciden). Soporta las hojas con la estructura de ABR a OCT; **antes de septiembre no hay tarifas cargadas** en el sistema, así que no se pueden importar meses anteriores sin cargarlas primero.

---

## Deploy en Vercel

SQLite no sirve en Vercel (el disco es efímero), así que producción usa **Postgres (Neon)**. El modelo es el mismo: `scripts/prisma-pg.mjs` deriva `prisma/schema.postgres.prisma` del esquema de desarrollo cambiando solo el proveedor. Desarrollo y tests siguen con SQLite. Probado de punta a punta contra Postgres 16.

1. **Base de datos:** en Vercel, *Storage → Create → Neon (Postgres)*, región **São Paulo**, conectada al proyecto con los entornos **Production y Preview**. La integración crea sola las variables (`DATABASE_URL`, `DATABASE_URL_UNPOOLED`, `POSTGRES_URL`…); el build las reconoce aunque tengan prefijo (`src/lib/db-env.ts`).
2. **Proyecto:** importar el repositorio. En *Settings → Git → Production Branch* poné la rama con la app. El build sale de `vercel.json` (`npm run vercel-build`).
3. **Primer deploy:** crea las tablas, los datos base (tarifas, productos, conceptos, cuentas) y, **solo si la base está vacía**, los usuarios con **PIN al azar**, que imprime **una sola vez** en el log del build (*Deployments → el deploy → Build Logs*, "Usuarios creados con PIN al azar"). Anotalos y cambialos enseguida desde *Mi PIN*.
4. Abrir la URL en el celular y "Agregar a la pantalla de inicio".

| Variable | Obligatoria | Qué es |
|---|---|---|
| `DATABASE_URL` (o `POSTGRES_URL`…) | sí | La crea la integración de Neon. |
| `DATABASE_URL_UNPOOLED` (o `DIRECT_URL`) | recomendada | Conexión sin pooler para crear las tablas. La crea Neon. |
| `SESSION_SECRET` | no | Clave para firmar la sesión; si falta se deriva de la conexión a la base. Definir una propia permite rotarla sin tocar la base. |

El seed corre en cada deploy y **es seguro**: solo crea lo que falta, nunca pisa tarifas, comisiones, precios, stock ni PIN que ya existan. `prisma db push` también corre en cada build: si un cambio del esquema fuera destructivo, el build **falla** en vez de borrar datos.

### Copias de seguridad

Los datos están en Neon, que guarda el historial para **restaurar a un momento anterior** (*Neon → Branches → Restore*). Antes de cualquier operación riesgosa conviene crear una rama de la base. Además, el Panel exporta a Excel el resumen del mes y la planilla del mes.

### Importar septiembre a producción (opcional)

```bash
DATABASE_URL="<la de producción>" npm run import:planilla -- --month 2026-09
```

(necesita el cliente de Postgres: antes `node scripts/prisma-pg.mjs && npx prisma generate --schema prisma/schema.postgres.prisma`, y después `npx prisma generate` para volver al de desarrollo).

---

## Seguridad

- Login por usuario y PIN con hash `scrypt`; 5 intentos fallidos bloquean la cuenta 10 minutos; el mensaje y el tiempo de respuesta no revelan si el usuario existe.
- Sesión en cookie firmada (`HMAC-SHA256`), `httpOnly`, 12 horas.
- Todos los permisos se validan **en el servidor** (`src/services/*`), no en la pantalla; las exportaciones y los comprobantes exigen sesión de admin/dueño.
- Auditoría de cada alta, cambio y baja con usuario y hora (`AuditLog`); nunca guarda PIN. Nada se borra de verdad (baja lógica).
- Los PIN se pueden resetear (el admin resetea barberos; solo el dueño resetea admin/dueño) y el nuevo se muestra una sola vez.

## Estructura del código

- `prisma/schema.prisma` — modelo (dinero en enteros ARS, fechas `YYYY-MM-DD`, baja lógica, auditoría).
- `src/domain/` — lógica pura y testeada: tarifas con vigencia, comisión, caja del día, grilla, cobertura de retiros, socios, alertas.
- `src/services/` — operaciones con base de datos y sus reglas de permisos: planilla (grid), cierre, efectivo, compensación, gastos, socios, administración, reportes, exportación, auditoría.
- `src/import/` — lectura, verificación y carga de la planilla de Excel.
- `src/app/`, `src/components/` — pantallas (Next.js App Router, mobile-first).
- `src/lib/offline-queue.ts` — cola de cambios sin señal.
- `tests/` — Vitest (más de 200 casos) y `tests/e2e/run.mjs` (navegador móvil).

## Límites conocidos

- **Carga sin señal:** cubre la planilla y la asistencia de socios (los cambios son valores absolutos). La app necesita haberse abierto con conexión: sin señal no se puede iniciar sesión ni abrir pantallas nuevas.
- **Meses anteriores a septiembre 2026** no se pueden importar (no hay tarifas cargadas para esas fechas).
- **Un cierre por día para todo el local** (no por barbero), igual que la planilla.
- El **PDF** se genera con "Imprimir / guardar PDF" del navegador (hay estilos de impresión), no con un generador propio.
- Las **alertas** se muestran dentro de la app; no se envían notificaciones push ni mensajes.
- `prisma db push` en el build es cómodo mientras no haya datos reales delicados; más adelante conviene pasar a migraciones (`prisma migrate`).

## Auditoría de calidad

Ver [`AUDITORIA.md`](AUDITORIA.md): hallazgos corregidos, lo verificado y lo que necesita una decisión.
Para repetir el recorrido de pantallas (celular y escritorio, claro y oscuro; desborde, botones chicos, campos sin etiqueta, errores de consola y permisos de un barbero):

```bash
CHROME=/ruta/a/chrome bash scripts/audit-ui.sh   # capturas en /tmp/club95-audit
```

Cambiar o resetear un PIN cierra las demás sesiones abiertas de ese usuario.

## Precios (todos en un lugar)

**Panel → Precios** (también en **Más → Precios**). Una sola pantalla con:

- **Servicios de la planilla** (corte, corte y barba, barba y cejas).
- **Planes de socios** (Black / Gold × corte / corte y barba): precio actual, precio nuevo y desde cuándo rige. El precio nuevo lo toman los socios nuevos y los socios de ese plan que pagaban el precio del plan; los que tienen precio propio no cambian (se informan y se cambian en su ficha).
- **Productos** (bebidas, ceras, polvos, aceites): precio, costo y stock.
- **Comisión y bebida por barbero** (para consultar; se cambian en Configuración → Equipo y comisiones).

Todo cambio rige desde una fecha: lo anterior queda con el precio de antes. Configuración quedó solo para el equipo, las comisiones y los PIN.

## Cobros atrasados de socios

Un cobro tiene dos fechas: **cuándo se cobró** (lo percibido: entra en la caja y las cuentas de ese día) y **a qué mes corresponde** (lo devengado: salda la deuda de ese mes del socio). Si un socio paga en diciembre lo de noviembre, se carga en la planilla de **noviembre** (navegar a noviembre y usar *Cobrar $*): la fecha del cobro queda la de hoy y el mes, noviembre.
