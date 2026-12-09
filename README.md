# La Banca En Casa 🐹🏦

Un banco familiar para la tablet de casa: los peques ven su dinero, sus metas de ahorro y sus tareas, y los padres
definen la paga, que se ingresa sola cuando toca. Web (PWA) y Android (Capacitor), en castellano, catalán e inglés,
con Monchi el hámster banquero.

Los datos viven en Supabase, así que la tablet es solo una pantalla más: desde los móviles se puede consultar,
apuntar gastos o aprobar tareas, dentro y fuera de casa, y la tablet se actualiza al momento.

## Qué hace

**Dinero**
- Paga diaria, semanal o mensual, automática o con aprobación de los padres.
- Paga fija, condicionada a hacer todas las tareas obligatorias, o proporcional a las hechas (según dificultad).
- Cuentas «Gastar» y «Ahorrar» por niño, más metas con objetivo y cuentas extra.
- Reparto automático por porcentajes de cada ingreso (paga y recompensas).
- Intereses mensuales que pagan los padres, por cuenta.
- Libro de cuentas con historial completo y gráfico de saldo. Los movimientos no se editan: se corrigen con otro movimiento.
- Traspasos entre cuentas del mismo niño.

**Tareas**
- Únicas o repetidas (cada día, días de la semana, día del mes).
- Obligatorias, con recompensa, o «libres» (varios la ven, solo la hace y la cobra el primero).
- Turnos rotativos entre hermanos (diarios, semanales o mensuales).
- Momentos del día (Mañana, Después del cole…), hogares con sus días, y pausas por vacaciones o enfermedad.
- Foto obligatoria al terminar, tareas que siguen en la lista varios días, revisión de los padres.
- Tabla semanal navegable hacia atrás y hacia delante.
- Recordatorios a una hora fija (solo en la app Android).

**Casa**
- Modo niños con avatar (emoji o foto), código secreto opcional por niño y lectura en voz alta.
- Tablet de los peques vinculada con un código de 6 cifras: sin cuenta y sin permisos de padres.
- Avisos push a los padres cuando hay una tarea o una paga por aprobar (web o PWA instalada).
- Sin conexión se ven los últimos datos y se pueden marcar tareas; se envían al volver la red.
- Zona de padres con código propio.
- Orden de niños y tareas a vuestro gusto, y elección de qué niños se ven en cada dispositivo.
- Segundo progenitor con código de invitación de 6 cifras.

## Probarla sin montar nada: modo local

Si se compila sin `.env`, la app funciona en **modo local**: sin cuenta, sin servidor y con todo guardado en el
propio dispositivo (`localStorage`). Sirve para probarla unos días en una tablet o un móvil.

- El APK que genera la CI sin secretos ya es la versión local: bajad el artefacto `LaBancaEnCasa-debug-apk`.
- Funciona todo lo que no necesita otro dispositivo: paga automática (se calcula al abrir la app), metas, reparto,
  intereses, tareas, tabla, códigos y fotos.
- No hay sincronización con otros dispositivos, segundo progenitor, tablets vinculadas ni avisos push.
- Los datos se pierden si se desinstala la app o se borran sus datos. En Padres → Ajustes → «Modo local» se puede
  copiar una copia de seguridad en texto y restaurarla. Las fotos no entran en la copia y ocupan del espacio
  limitado del navegador (unos 5 MB), así que conviene usarlas poco.
- Pasar después los datos locales a Supabase no está hecho.

## Puesta en marcha

Requisitos: Node 24 o superior. Para Android, además JDK 21 y Android Studio.

1. **Base de datos.** En un proyecto de Supabase (puede ser uno que ya uséis: todo lleva el prefijo `lbc_` y no toca
   nada más), ejecutad los archivos de `supabase/migrations/` por orden en el SQL Editor, o con la CLI:
   `supabase link --project-ref <ref> && supabase db push`.
2. **Claves.** `cp .env.example .env` y poned la URL del proyecto y la clave *publishable*. `.env` no se sube al repo.
3. **Web.** `npm install && npm run dev`. Para publicar: `npm run build` y subid `dist/` a cualquier hosting estático
   (Cloudflare Pages, por ejemplo). Después, en Supabase → Authentication → URL Configuration, poned esa dirección
   como *Site URL* para que el enlace de confirmación del correo vuelva a la app.
4. **Android.** `npm run android:sync && npm run android:open` y ejecutad desde Android Studio.
   También lo compila GitHub Actions: añadid los secretos `VITE_SUPABASE_URL` y `VITE_SUPABASE_KEY` en el repo y
   descargad el APK de depuración desde el artefacto del workflow *CI*.
5. **Primer uso.** Cread la cuenta de padres, abrid el banco familiar, añadid a los peques en Padres → Niños y poned
   un código de padres en Ajustes.
6. **La tablet de los peques.** En Supabase → Authentication → Sign In / Providers activad *Anonymous sign-ins*.
   En vuestro móvil: Padres → Ajustes → «Tablets de los peques» → generar código. En la tablet: «Vincular esta
   tablet» y escribid el código. Después fijad la app (Android: «Fijar aplicación»; iPad: Acceso guiado).
   Si preferís tener también la zona de padres en la tablet, iniciad sesión en ella con vuestra cuenta.

### Avisos push a los padres (opcional)

Funcionan en la web y en la PWA instalada desde el navegador (Chrome en Android, Safari en iOS 16.4 o superior),
no dentro de la app Android de Capacitor.

1. Generad las claves: `npx web-push generate-vapid-keys`.
2. Poned la pública en `.env` como `VITE_VAPID_PUBLIC_KEY` y volved a compilar.
3. Desplegad la función y sus secretos (inventad un secreto largo para `LBC_PUSH_SECRET`):
   ```
   supabase functions deploy lbc-push --no-verify-jwt
   supabase secrets set VAPID_PUBLIC_KEY=... VAPID_PRIVATE_KEY=... VAPID_SUBJECT=mailto:vosotros@ejemplo.com LBC_PUSH_SECRET=...
   ```
4. Decidle a la base de datos dónde está, en el SQL Editor:
   ```sql
   insert into lbc_config values ('push_url', 'https://<ref>.supabase.co/functions/v1/lbc-push'), ('push_secret', '<el mismo secreto>')
     on conflict (key) do update set value = excluded.value;
   ```
5. En cada móvil de padres: Padres → Ajustes → «Avisarme aquí cuando haya algo que aprobar».

## Cómo está hecho

- `src/` — React + Vite + TypeScript. `lib/store.tsx` carga los datos de la familia y se suscribe a los cambios en
  tiempo real; `lib/i18n.ts` tiene los tres idiomas (`npm run check:i18n` comprueba que no falte ninguna clave).
- `src/lib/local.ts` — el modo local: imita el cliente de Supabase sobre `localStorage` y repite en TypeScript las
  reglas de las funciones SQL. Si cambiáis una regla, cambiadla en los dos sitios.
- `supabase/migrations/` — tablas, seguridad por fila y toda la lógica de dinero en funciones SQL.
  - Los saldos se derivan del libro mayor `lbc_transactions`, que solo se escribe desde funciones del servidor.
  - `lbc_run_due_internal` genera pagas e intereses. La llama `pg_cron` cada hora y también la app al abrirse; es
    idempotente (una paga por regla y fecha), así que nunca se duplica ni se pierde aunque el cron no corra.
  - `lbc_chore_due` decide qué tarea toca a quién cada día (repetición, turnos, hogares, pausas).
- `supabase/tests/` — prueba de humo del esquema sobre un Postgres normal:
  `psql -f supabase/tests/stub.sql`, después cada migración con `psql -d lbc -f …` y por último `psql -d lbc -f supabase/tests/smoke.sql`.
- `supabase/functions/lbc-push/` — función que envía los avisos push.
- `android/` — proyecto de Capacitor.

## Seguridad y privacidad

- Cada familia solo ve sus filas (RLS por pertenencia). Sin sesión no hay acceso a nada.
- Una tablet vinculada con código tiene el rol «dispositivo»: puede leer, marcar tareas y mover dinero entre las
  cuentas de un mismo niño. Ingresar, aprobar, configurar y cambiar códigos lo rechaza el servidor.
- Los códigos de niños y padres separan pantallas en un dispositivo compartido; se guardan cifrados y se validan en
  el servidor. En un dispositivo con sesión de padres, el código de padres es una barrera de pantalla, no de servidor:
  para una tablet que usan los niños solos, vinculadla con código.
- Usad apodos en vez de nombres completos. Las fotos (avatares y tareas) van a un bucket privado.
- La caché sin conexión guarda los datos de la familia en el almacenamiento local del dispositivo.

## Pendiente

- Probar en un dispositivo Android real (cámara y recordatorios) y los avisos push contra un Supabase real.
- Avisos push dentro de la app Android (haría falta Firebase Cloud Messaging).
- Sin conexión solo se pueden marcar tareas sin foto; el resto de cambios necesita red.
