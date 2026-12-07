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
- Modo niños con avatar, código secreto opcional por niño y lectura en voz alta.
- Zona de padres con código propio.
- Orden de niños y tareas a vuestro gusto, y elección de qué niños se ven en cada dispositivo.
- Segundo progenitor con código de invitación de 6 cifras.

## Puesta en marcha

Requisitos: Node 24 o superior. Para Android, además JDK 21 y Android Studio.

1. **Base de datos.** En un proyecto de Supabase (puede ser uno que ya uséis: todo lleva el prefijo `lbc_` y no toca
   nada más), ejecutad `supabase/migrations/20261207000000_lbc_schema.sql` en el SQL Editor, o con la CLI:
   `supabase link --project-ref <ref> && supabase db push`.
2. **Claves.** `cp .env.example .env` y poned la URL del proyecto y la clave *publishable*. `.env` no se sube al repo.
3. **Web.** `npm install && npm run dev`. Para publicar: `npm run build` y subid `dist/` a cualquier hosting estático
   (Cloudflare Pages, por ejemplo). Después, en Supabase → Authentication → URL Configuration, poned esa dirección
   como *Site URL* para que el enlace de confirmación del correo vuelva a la app.
4. **Android.** `npm run android:sync && npm run android:open` y ejecutad desde Android Studio.
   También lo compila GitHub Actions: añadid los secretos `VITE_SUPABASE_URL` y `VITE_SUPABASE_KEY` en el repo y
   descargad el APK de depuración desde el artefacto del workflow *CI*.
5. **Primer uso.** Cread la cuenta de padres, abrid el banco familiar, añadid a los peques en Padres → Niños y poned
   un código de padres en Ajustes. En la tablet, iniciad sesión con la misma cuenta y fijad la app
   (Android: «Fijar aplicación»; iPad: Acceso guiado).

## Cómo está hecho

- `src/` — React + Vite + TypeScript. `lib/store.tsx` carga los datos de la familia y se suscribe a los cambios en
  tiempo real; `lib/i18n.ts` tiene los tres idiomas (`npm run check:i18n` comprueba que no falte ninguna clave).
- `supabase/migrations/` — tablas, seguridad por fila y toda la lógica de dinero en funciones SQL.
  - Los saldos se derivan del libro mayor `lbc_transactions`, que solo se escribe desde funciones del servidor.
  - `lbc_run_due_internal` genera pagas e intereses. La llama `pg_cron` cada hora y también la app al abrirse; es
    idempotente (una paga por regla y fecha), así que nunca se duplica ni se pierde aunque el cron no corra.
  - `lbc_chore_due` decide qué tarea toca a quién cada día (repetición, turnos, hogares, pausas).
- `supabase/tests/` — prueba de humo del esquema sobre un Postgres normal:
  `psql -f supabase/tests/stub.sql && psql -d lbc -f supabase/migrations/*.sql && psql -d lbc -f supabase/tests/smoke.sql`
- `android/` — proyecto de Capacitor.

## Seguridad y privacidad

- Cada familia solo ve sus filas (RLS por pertenencia). Los anónimos no tienen acceso a nada.
- Los códigos de niños y padres separan pantallas en un dispositivo compartido; se guardan cifrados y se validan en
  el servidor. No sustituyen al inicio de sesión: quien tiene la sesión de la familia abierta es de confianza.
- Usad apodos en vez de nombres completos. Los avatares son emojis; las fotos de tareas van a un bucket privado.

## Pendiente

- Probar en un dispositivo Android real (cámara y recordatorios).
- Foto propia como avatar, notificaciones push a los padres y funcionamiento sin conexión.
