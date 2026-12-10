# Zaverik Barrio · Agua

Plataforma de pedidos y entregas de garrafones para purificadoras de barrio en México.
Una sola app sirve la web móvil del cliente, el panel del dueño y (en el hito 2) la vista del repartidor.
La identidad del comercio, usuarios, permisos y configuración quedan reutilizables para otros giros.

**Demo pública (Zaverik Purificadora):** https://zaverik-purificadora.vercel.app/c/agua-clara · panel en `/panel`.

**Estado: hito 1 · Primer pedido.** Un cliente abre el QR, consulta precios y reserva una ventana real;
el dueño ve el mismo folio, precio y horario en su calendario.

## Qué funciona (hito 1)

| Área | Funciona |
| --- | --- |
| Cliente (`/c/:slug`) | Portada con precio, próxima entrega por colonia y dos acciones: **Pedir agua** (primera ventana con cupo) y **Programar entrega** (calendario con cupo). Pedido en 5 pasos sin contraseña: domicilio y colonia con cobertura, producto y envases, horario, pago (efectivo o transferencia), resumen con agua, envío, depósito y total. Folio al confirmar, página de estado privada, cancelar dentro del plazo, repetir con datos guardados. |
| Dueño (`/panel`) | Inicio de sesión, indicadores del día (hoy, por asignar, en camino, incidencias, cobros pendientes), calendario por colonia y ventana con cupo usado / máximo, ventana llena marcada, pedidos con folio, cliente, domicilio, total, pago, canal y origen. Se actualiza solo cada 8 s. QR imprimible (`/panel/qr`). |
| Núcleo (`src/core`) | Cotizar, reservar y confirmar en una transacción; cancelar libera cupo. Lo usarán panel, repartidor y WhatsApp. |
| Seguridad | Seguridad por fila en Postgres por comercio (`app.business_id` + rol `barrio_app`), validación en servidor, acceso privado por enlace firmado, bitácora de cambios (`audit_events`). |

### Reglas cubiertas por pruebas

- Dos clientes por el último espacio: uno lo obtiene, el otro recibe alternativas (bloqueo `FOR UPDATE` de la ventana).
- Doble toque en Confirmar: un solo pedido, un folio, una reserva (clave de idempotencia generada en el celular).
- Precio cambiado entre cotización y confirmación: se muestra el nuevo total antes de confirmar.
- Cancelar libera el cupo una sola vez aunque se repita, y registra quién, cuándo y por qué.
- Escribir un teléfono ajeno no da acceso a domicilios ni historial: solo al pedido recién creado.
- El segundo comercio no ve el pedido ni por servicio, ni por consulta SQL directa, ni por enlace.

## Probarlo en local

Requisitos: Node 22+, PostgreSQL 16.

```bash
npm install
cp .env.example .env.local        # ajusta DATABASE_URL y APP_SECRET
createdb zaverik_barrio
npm run db:migrate
npm run db:seed                   # demo ficticia; npm run db:reset la reinicia (solo base local)
npm run dev                       # http://localhost:3000
```

- Cliente: http://localhost:3000/c/agua-clara?src=qr (desde el celular en la misma red: `http://IP-de-tu-compu:3000/...`).
- Panel: http://localhost:3000/panel · `dueno@aguaclara.demo` / `demo1234`.
- Segundo comercio: `dueno@manantial.demo` / `demo1234`.

### Datos de demostración

Purificadora Agua Clara (folios `AC-`): colonias Centro (10 a 12 y 4 a 6, lunes a sábado) y Las Flores
(9 a 11, 12 a 2 y 5 a 7), garrafón de 20 L a $25 (depósito $80 por envase prestado), de 10 L y paquete de botellas;
repartidores Pedro y Luis; la ventana de 9 a 11 de Las Flores del siguiente día hábil está llena; Rosa con historial
(40 L el 1, 9, 16 y 24 de noviembre, el caso de prueba de recompra), Ernesto con casa y negocio, Carlos con un envase
pendiente, clientes sin historial y pedidos de hoy entregado, en camino, asignado, con visita fallida y cancelado.
Manantial del Valle (folios `MV-`) sirve para probar el aislamiento.

## Pruebas

```bash
createdb zaverik_barrio_test
npm test                                       # núcleo contra Postgres real (14 pruebas)
npm run build && npm start &                   # servidor
node tests/e2e/hito1.e2e.mjs /tmp/capturas     # recorrido de María en celular simulado (Playwright)
```

Para el recorrido e2e se usa Chrome instalado (`CHROME_PATH=/ruta/a/chrome`) o `npx playwright install chromium`.

## Arquitectura

```
src/core/         reglas de negocio (sin dependencias de Next): availability, quote, orders, customers, calendar
src/app/c/        web del cliente           src/app/panel/   panel del dueño
src/app/api/c/    API del cliente (la usará también WhatsApp)
db/migrations/    SQL versionado            scripts/         migrate, seed
```

- Fechas y horas se guardan como fecha y hora local del comercio (`timezone`, por defecto America/Mexico_City);
  los instantes (`created_at`, cancelaciones) en UTC.
- El pedido congela precio, envío, depósito y la ventana prometida al confirmar.
- Estado de entrega y estado de pago son campos separados.
- El folio es consecutivo por comercio y se asigna en la misma transacción que reserva el cupo.

## Despliegue (propuesto: Vercel + Supabase)

1. Crear proyecto Postgres (Supabase) y obtener la cadena de conexión directa (migraciones) y la de pooler en modo transacción (app).
2. `DATABASE_ADMIN_URL=<directa> npm run db:migrate` y, solo para la demo, `npm run db:seed`.
3. En Vercel: importar el repositorio y definir `DATABASE_URL` (pooler), `APP_SECRET` (32+ caracteres aleatorios) y `PUBLIC_BASE_URL`. Copia el host del pooler tal cual lo muestra Supabase en **Connect** (puede ser `aws-0`, `aws-1` o `aws-2`); con un host equivocado sale "tenant/user not found".
4. Verificar `/c/agua-clara` y `/panel`, e imprimir el QR desde `/panel/qr`.

La app ejecuta `SET LOCAL ROLE barrio_app` dentro de cada transacción, compatible con el pooler en modo transacción.

### Reversión

- Código: en Vercel, "Promote" del despliegue anterior (instantáneo).
- Base de datos: las migraciones solo agregan; para revertir una migración nueva se publica una migración inversa.
  Antes de cada migración en producción, respaldo (Supabase PITR o `pg_dump`).

## Pendiente para los siguientes hitos

- Hito 2: asignación de repartidor, vista del repartidor con cola sin conexión, cierre con cantidades reales,
  envases, cobro, incidencias, inventario y corte de caja.
- Hito 3: predicción de recompra por domicilio, clientes próximos a pedir, reprogramar, captura de pedidos de mostrador
  o teléfono desde el panel, configuración del negocio desde el panel.
- Fase 2: WhatsApp Business Platform sobre el mismo núcleo.
