// Modo local: la misma app sin servidor. Los datos viven en el localStorage de este dispositivo.
// Imita la parte del cliente de Supabase que usa la app (tablas, funciones, fotos y sesión), y repite en
// TypeScript las reglas de supabase/migrations (paga, reparto, intereses, turnos, pausas…).
import { addDays, dayOf, isoDow, todayIn } from './util'

type Row = Record<string, any>
type Db = Record<string, Row[]>

const DB_KEY = 'lbc.local.db'
const PHOTO_KEY = 'lbc.local.photo.'
const USER = 'local'
const TABLES = ['lbc_families', 'lbc_members', 'lbc_secrets', 'lbc_homes', 'lbc_day_parts', 'lbc_kids', 'lbc_accounts', 'lbc_transactions',
  'lbc_allowance_rules', 'lbc_allowance_payments', 'lbc_chores', 'lbc_chore_kids', 'lbc_completions', 'lbc_pauses']

let db: Db = load()
function load(): Db {
  let saved: Db = {}
  try { saved = JSON.parse(localStorage.getItem(DB_KEY) || '{}') } catch { /* datos ilegibles: se empieza de cero */ }
  return Object.fromEntries(TABLES.map(t => [t, saved[t] ?? []]))
}
function persist() {
  try { localStorage.setItem(DB_KEY, JSON.stringify(db)) } catch { throw new Error('storage_full') }
}

const uid = () => crypto.randomUUID()
const now = () => new Date().toISOString()
const fail = (code: string): never => { throw new Error(code) }
const family = (fid: string) => db.lbc_families.find(f => f.id === fid) ?? fail('not_member')
const today = (fid?: string) => todayIn((fid ? family(fid) : db.lbc_families[0])?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone)
const lastDay = (iso: string) => new Date(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7), 0)).getUTCDate()
const monthStart = (iso: string) => iso.slice(0, 8) + '01'
const nextMonth = (iso: string) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCMonth(d.getUTCMonth() + 1); return d.toISOString().slice(0, 10) }
const prevMonth = (iso: string) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCMonth(d.getUTCMonth() - 1); return d.toISOString().slice(0, 10) }
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5)

// Valores por defecto de cada tabla (los mismos que en el esquema SQL).
const DEFAULTS: Record<string, () => Row> = {
  lbc_families: () => ({ currency: '€', timezone: 'Europe/Madrid', chores_need_approval: true, has_pin: false }),
  lbc_homes: () => ({ weekdays: null, sort: 0 }),
  lbc_day_parts: () => ({ emoji: '⭐', sort: 0 }),
  lbc_kids: () => ({ avatar: '🐱', color: '#FFB5A7', has_pin: false, sort: 0, avatar_path: null }),
  lbc_accounts: () => ({ emoji: '💰', target_cents: null, percent: 0, interest_pct: 0, last_interest: monthStart(today()), sort: 0, archived: false }),
  lbc_allowance_rules: () => ({ period: 'weekly', weekday: 6, monthday: 1, auto_approve: true, mode: 'fixed', start_date: today(), last_period: null, active: true }),
  lbc_chores: () => ({ home_id: null, day_part_id: null, description: null, emoji: '🧹', type: 'required', reward_cents: 0, weight: 1, recurrence: 'daily',
    weekdays: [1, 2, 3, 4, 5, 6, 7], monthday: null, due_date: null, start_date: today(), rotation: 'none', carry_days: 0, require_photo: false,
    reminder_time: null, active: true, sort: 0 }),
  lbc_chore_kids: () => ({ position: 0 }),
  lbc_pauses: () => ({ kid_id: null, home_id: null, reason: null }),
}
const withDefaults = (table: string, row: Row): Row => ({ id: uid(), created_at: now(), ...(DEFAULTS[table]?.() ?? {}), ...row })

/** Borra filas y todo lo que cuelga de ellas, como los «on delete cascade» del esquema. */
function removeRows(table: string, match: (r: Row) => boolean) {
  const gone = db[table].filter(match)
  db[table] = db[table].filter(r => !match(r))
  for (const r of gone) {
    if (table === 'lbc_kids') {
      for (const t of ['lbc_accounts', 'lbc_transactions', 'lbc_allowance_rules', 'lbc_allowance_payments', 'lbc_chore_kids', 'lbc_completions', 'lbc_pauses']) {
        db[t] = db[t].filter(x => x.kid_id !== r.id)
      }
      db.lbc_secrets = db.lbc_secrets.filter(x => x.id !== r.id)
    } else if (table === 'lbc_chores') {
      db.lbc_chore_kids = db.lbc_chore_kids.filter(x => x.chore_id !== r.id)
      db.lbc_completions = db.lbc_completions.filter(x => x.chore_id !== r.id)
    } else if (table === 'lbc_homes') {
      db.lbc_chores.forEach(c => { if (c.home_id === r.id) c.home_id = null })
      db.lbc_pauses = db.lbc_pauses.filter(x => x.home_id !== r.id)
    } else if (table === 'lbc_day_parts') {
      db.lbc_chores.forEach(c => { if (c.day_part_id === r.id) c.day_part_id = null })
    }
  }
}

const balanceOf = (acc: string) => db.lbc_transactions.reduce((s, t) => (t.account_id === acc ? s + t.amount_cents : s), 0)
const balances = (): Row[] => db.lbc_accounts.map(a => ({ account_id: a.id, kid_id: a.kid_id, family_id: a.family_id, balance_cents: balanceOf(a.id) }))

// ───────────────────────── Consultas al estilo de supabase.from() ─────────────────────────

class Query implements PromiseLike<{ data: any; error: { message: string } | null }> {
  private filters: [string, unknown][] = []
  private orders: [string, boolean][] = []
  private max?: number
  private span?: [number, number]
  private one = false
  private op: 'select' | 'insert' | 'upsert' | 'update' | 'delete' = 'select'
  private payload: any
  private conflict = 'id'
  constructor(private table: string) {}

  select() { return this }
  eq(col: string, val: unknown) { if (!col.includes('.')) this.filters.push([col, val]); return this }
  order(col: string, opts?: { ascending?: boolean }) { this.orders.push([col, opts?.ascending ?? true]); return this }
  limit(n: number) { this.max = n; return this }
  range(a: number, b: number) { this.span = [a, b]; return this }
  single() { this.one = true; return this }
  maybeSingle() { this.one = true; return this }
  insert(rows: Row | Row[]) { this.op = 'insert'; this.payload = rows; return this }
  upsert(row: Row, opts?: { onConflict?: string }) { this.op = 'upsert'; this.payload = row; this.conflict = opts?.onConflict ?? 'id'; return this }
  update(patch: Row) { this.op = 'update'; this.payload = patch; return this }
  delete() { this.op = 'delete'; return this }

  private match = (r: Row) => this.filters.every(([c, v]) => r[c] === v)

  private run(): any {
    const t = this.table
    if (this.op === 'select') {
      let rows = (t === 'lbc_balances' ? balances() : db[t] ?? []).filter(this.match)
      for (const [col, asc] of [...this.orders].reverse()) {
        rows = [...rows].sort((a, b) => (a[col] < b[col] ? -1 : a[col] > b[col] ? 1 : 0) * (asc ? 1 : -1))
      }
      if (this.span) rows = rows.slice(this.span[0], this.span[1] + 1)
      if (this.max !== undefined) rows = rows.slice(0, this.max)
      return this.one ? rows[0] ?? fail('not_found') : rows
    }
    let out: any = null
    if (this.op === 'insert') {
      const rows = (Array.isArray(this.payload) ? this.payload : [this.payload]).map(r => withDefaults(t, r))
      db[t].push(...rows); out = rows
    } else if (this.op === 'upsert') {
      const key = this.payload[this.conflict]
      const found = key !== undefined && db[t].find(r => r[this.conflict] === key)
      if (found) out = Object.assign(found, this.payload)
      else { out = withDefaults(t, this.payload); db[t].push(out) }
    } else if (this.op === 'update') {
      db[t].filter(this.match).forEach(r => Object.assign(r, this.payload))
    } else {
      removeRows(t, this.match)
    }
    persist()
    return this.one && Array.isArray(out) ? out[0] : out
  }

  then<A, B>(ok?: ((v: { data: any; error: { message: string } | null }) => A | PromiseLike<A>) | null, ko?: ((e: unknown) => B | PromiseLike<B>) | null) {
    let res: { data: any; error: { message: string } | null }
    try { res = { data: this.run(), error: null } } catch (e) { res = { data: null, error: { message: e instanceof Error ? e.message : String(e) } } }
    return Promise.resolve(res).then(ok, ko)
  }
}

// ───────────────────────── Reglas de tareas (lbc_chore_due / lbc_schedule) ─────────────────────────

function choreDue(c: Row, kid: string, d: string): boolean {
  if (!c.active || d < c.start_date) return false
  const dow = isoDow(d)
  if (c.recurrence === 'once' && c.due_date !== d) return false
  if (c.recurrence === 'weekly' && !c.weekdays.includes(dow)) return false
  if (c.recurrence === 'monthly' && +d.slice(8) !== Math.min(c.monthday ?? 1, lastDay(d))) return false
  if (c.home_id) {
    const hw = db.lbc_homes.find(h => h.id === c.home_id)?.weekdays
    if (hw && !hw.includes(dow)) return false
  }
  if (db.lbc_pauses.some(p => p.family_id === c.family_id && d >= p.from_date && d <= p.to_date
      && (!p.kid_id || p.kid_id === kid) && (!p.home_id || p.home_id === c.home_id))) return false
  const kids = db.lbc_chore_kids.filter(ck => ck.chore_id === c.id).sort((a, b) => a.position - b.position || (a.kid_id < b.kid_id ? -1 : 1))
  if (!kids.some(ck => ck.kid_id === kid)) return false
  if (c.rotation !== 'none') {
    const since = daysBetween('2024-01-01', d)
    const idx = c.rotation === 'daily' ? since : c.rotation === 'weekly' ? Math.floor(since / 7) : +d.slice(0, 4) * 12 + +d.slice(5, 7)
    return kids[((idx % kids.length) + kids.length) % kids.length].kid_id === kid
  }
  return true
}

function schedule(fid: string, from: string, to: string) {
  const out: Row[] = []
  for (let d = from; d <= to; d = addDays(d, 1)) {
    for (const c of db.lbc_chores.filter(c => c.family_id === fid)) {
      for (const ck of db.lbc_chore_kids.filter(ck => ck.chore_id === c.id)) {
        if (!choreDue(c, ck.kid_id, d)) continue
        const m = db.lbc_completions.find(m => m.chore_id === c.id && m.kid_id === ck.kid_id && m.for_date === d)
        if (c.type === 'grabs' && !m && db.lbc_completions.some(o => o.chore_id === c.id && o.for_date === d && o.kid_id !== ck.kid_id && o.status !== 'rejected')) continue
        out.push({ for_date: d, kid_id: ck.kid_id, chore_id: c.id, status: m?.status ?? 'todo', completion_id: m?.id ?? null, photo_path: m?.photo_path ?? null, carry_until: addDays(d, c.carry_days) })
      }
    }
  }
  return out
}

// ───────────────────────── Dinero ─────────────────────────

function post(fid: string, kid: string, acc: string, amount: number, kind: string, note: string | null, key: string | null) {
  if (!amount) return
  if (key && db.lbc_transactions.some(t => t.idempotency_key === key)) return // nunca dos veces lo mismo
  db.lbc_transactions.push({ id: uid(), family_id: fid, kid_id: kid, account_id: acc, amount_cents: amount, kind, note, created_at: now(), idempotency_key: key })
}

/** Reparte un ingreso entre las cuentas con porcentaje; el resto va a «gastar». */
function postSplit(fid: string, kid: string, amount: number, kind: string, note: string | null, key: string) {
  const mine = db.lbc_accounts.filter(a => a.kid_id === kid).sort((a, b) => a.sort - b.sort || (a.created_at < b.created_at ? -1 : 1))
  let remaining = amount
  for (const a of mine.filter(a => !a.archived && a.percent > 0)) {
    const part = Math.min(remaining, Math.round((amount * a.percent) / 100))
    post(fid, kid, a.id, part, kind, note, `${key}:${a.id}`)
    remaining -= part
  }
  if (remaining > 0) {
    const spend = mine.find(a => a.kind === 'spend' && !a.archived) ?? mine.find(a => !a.archived) ?? mine[0]
    post(fid, kid, spend.id, remaining, kind, note, `${key}:${spend.id}`)
  }
}

/** Pagas e intereses pendientes hasta hoy. Idempotente: una paga por regla y fecha. */
function runDue(fid: string) {
  const tz = family(fid).timezone, td = today(fid)
  for (const r of db.lbc_allowance_rules.filter(r => r.family_id === fid && r.active)) {
    let d = r.last_period ?? addDays(r.start_date, -1)
    for (let n = 0; d < td && n < 400; n++) {
      d = addDays(d, 1)
      const payday = r.period === 'daily' || (r.period === 'weekly' ? isoDow(d) === r.weekday : +d.slice(8) === Math.min(r.monthday, lastDay(d)))
      if (!payday) continue
      let amount = r.amount_cents
      if (r.mode !== 'fixed') {
        const prev = r.period === 'daily' ? addDays(d, -1) : r.period === 'weekly' ? addDays(d, -7) : prevMonth(d)
        let total = 0, done = 0
        for (const s of schedule(fid, prev > r.start_date ? prev : r.start_date, addDays(d, -1))) {
          const c = db.lbc_chores.find(c => c.id === s.chore_id)!
          if (s.kid_id !== r.kid_id || c.type !== 'required') continue
          total += c.weight
          if (s.status === 'done' || s.status === 'approved') done += c.weight
        }
        if (total > 0) amount = r.mode === 'required' ? (done >= total ? r.amount_cents : 0) : Math.round((r.amount_cents * done) / total)
      }
      if (db.lbc_allowance_payments.some(p => p.rule_id === r.id && p.period_date === d)) continue
      db.lbc_allowance_payments.push({ id: uid(), family_id: fid, rule_id: r.id, kid_id: r.kid_id, period_date: d, amount_cents: amount,
        full_cents: r.amount_cents, status: r.auto_approve ? 'approved' : 'pending', created_at: now() })
      if (r.auto_approve && amount > 0) postSplit(fid, r.kid_id, amount, 'allowance', null, `allowance:${r.id}:${d}`)
    }
    if (d > (r.last_period ?? '')) r.last_period = d
  }
  // Intereses: el día 1 de cada mes, sobre el saldo que había al empezar el mes.
  for (const a of db.lbc_accounts.filter(a => a.family_id === fid && !a.archived && a.interest_pct > 0)) {
    for (let ms = nextMonth(monthStart(a.last_interest)), n = 0; ms <= td && n < 36; ms = nextMonth(ms), n++) {
      const bal = db.lbc_transactions.reduce((s, t) => (t.account_id === a.id && dayOf(t.created_at, tz) < ms ? s + t.amount_cents : s), 0)
      if (bal > 0) post(fid, a.kid_id, a.id, Math.round((bal * a.interest_pct) / 100), 'interest', null, `interest:${a.id}:${ms}`)
      a.last_interest = ms
    }
  }
}

function approveCompletion(m: Row) {
  const c = db.lbc_chores.find(c => c.id === m.chore_id)!
  m.status = 'approved'
  if (c.reward_cents > 0) postSplit(m.family_id, m.kid_id, c.reward_cents, 'chore', c.title, `chore:${m.id}`)
}

// En local los códigos solo separan pantallas en un dispositivo que ya está en vuestras manos: se guardan tal cual.
const secret = (id: string) => db.lbc_secrets.find(s => s.id === id)?.pin ?? null
function setSecret(id: string, pin: string, pattern: RegExp) {
  if (pin && !pattern.test(pin)) fail('bad_pin')
  db.lbc_secrets = db.lbc_secrets.filter(s => s.id !== id)
  if (pin) db.lbc_secrets.push({ id, pin })
}

// ───────────────────────── Funciones (las lbc_* del servidor) ─────────────────────────

const RPC: Record<string, (a: any) => unknown> = {
  lbc_create_family: a => {
    const f = withDefaults('lbc_families', { name: a.p_name, timezone: a.p_tz ?? 'Europe/Madrid', currency: a.p_currency ?? '€' })
    db.lbc_families.push(f)
    db.lbc_members.push({ family_id: f.id, user_id: USER, role: 'parent', created_at: now() })
    const emojis = ['🌅', '🎒', '🌙']
    ;(a.p_parts ?? []).forEach((name: string, i: number) => db.lbc_day_parts.push(withDefaults('lbc_day_parts', { family_id: f.id, name, emoji: emojis[i] ?? '⭐', sort: i + 1 })))
    return f.id
  },
  lbc_join_family: () => fail('local_only'),
  lbc_create_invite: () => fail('local_only'),
  lbc_remove_device: () => null,
  lbc_add_kid: a => {
    const sort = Math.max(0, ...db.lbc_kids.filter(k => k.family_id === a.fid).map(k => k.sort)) + 1
    const k = withDefaults('lbc_kids', { family_id: a.fid, name: a.p_name, avatar: a.p_avatar, color: a.p_color, sort })
    db.lbc_kids.push(k)
    db.lbc_accounts.push(
      withDefaults('lbc_accounts', { family_id: a.fid, kid_id: k.id, kind: 'spend', name: a.p_spend ?? 'Gastar', emoji: '👛', sort: 1 }),
      withDefaults('lbc_accounts', { family_id: a.fid, kid_id: k.id, kind: 'save', name: a.p_save ?? 'Ahorrar', emoji: '🐷', sort: 2 }))
    return k.id
  },
  lbc_schedule: a => schedule(a.fid, a.d_from, a.d_to),
  lbc_run_due: a => { family(a.fid); runDue(a.fid) },
  lbc_add_money: a => {
    const acc = db.lbc_accounts.find(x => x.id === a.p_account) ?? fail('not_member')
    if (!['gift', 'spend', 'correction'].includes(a.p_kind)) fail('bad_kind')
    const amount = a.p_kind === 'spend' && a.p_amount > 0 ? -a.p_amount : a.p_amount
    post(acc.family_id, acc.kid_id, acc.id, amount, a.p_kind, a.p_note ?? null, null)
  },
  lbc_transfer: a => {
    const from = db.lbc_accounts.find(x => x.id === a.p_from), to = db.lbc_accounts.find(x => x.id === a.p_to)
    if (!from || !to || from.kid_id !== to.kid_id || from.id === to.id || !(a.p_amount > 0)) fail('bad_transfer')
    if (balanceOf(from!.id) < a.p_amount) fail('insufficient_funds')
    post(from!.family_id, from!.kid_id, from!.id, -a.p_amount, 'transfer', a.p_note ?? null, null)
    post(from!.family_id, from!.kid_id, to!.id, a.p_amount, 'transfer', a.p_note ?? null, null)
  },
  lbc_review_allowance: a => {
    const p = db.lbc_allowance_payments.find(x => x.id === a.p_payment) ?? fail('not_member')
    if (p.status !== 'pending') fail('already_reviewed')
    p.amount_cents = Math.max(a.p_amount ?? p.amount_cents, 0)
    p.status = a.p_approve ? 'approved' : 'rejected'
    if (a.p_approve && p.amount_cents > 0) postSplit(p.family_id, p.kid_id, p.amount_cents, 'allowance', null, `allowance:${p.rule_id}:${p.period_date}`)
  },
  lbc_complete_chore: a => {
    const c = db.lbc_chores.find(x => x.id === a.p_chore) ?? fail('not_member')
    if (!choreDue(c, a.p_kid, a.p_date)) fail('not_due')
    if (c.require_photo && !a.p_photo) fail('photo_required')
    const same = (m: Row) => m.chore_id === c.id && m.for_date === a.p_date
    if (c.type === 'grabs' && db.lbc_completions.some(m => same(m) && m.kid_id !== a.p_kid && m.status !== 'rejected')) fail('already_taken')
    let m = db.lbc_completions.find(m => same(m) && m.kid_id === a.p_kid)
    if (m && m.status !== 'rejected') return m.id
    if (m) Object.assign(m, { status: 'done', photo_path: a.p_photo ?? m.photo_path, completed_at: now() })
    else {
      m = { id: uid(), family_id: c.family_id, chore_id: c.id, kid_id: a.p_kid, for_date: a.p_date, status: 'done', photo_path: a.p_photo ?? null, completed_at: now() }
      db.lbc_completions.push(m)
    }
    if (!family(c.family_id).chores_need_approval) approveCompletion(m)
    return m.id
  },
  lbc_review_completion: a => {
    const m = db.lbc_completions.find(x => x.id === a.p_id) ?? fail('not_member')
    if (m.status === 'approved') fail('already_approved')
    if (a.p_approve) approveCompletion(m); else m.status = 'rejected'
  },
  lbc_undo_completion: a => {
    const m = db.lbc_completions.find(x => x.id === a.p_id) ?? fail('not_member')
    if (m.status === 'approved') fail('already_approved')
    db.lbc_completions = db.lbc_completions.filter(x => x.id !== m.id)
  },
  lbc_set_parent_pin: a => { setSecret(a.fid, a.p_pin ?? '', /^\d{4,8}$/); family(a.fid).has_pin = !!a.p_pin },
  lbc_check_parent_pin: a => { const pin = secret(a.fid); return pin === null || pin === a.p_pin },
  lbc_set_kid_pin: a => {
    setSecret(a.p_kid, a.p_pin ?? '', /^\d{4}$/)
    const k = db.lbc_kids.find(k => k.id === a.p_kid); if (k) k.has_pin = !!a.p_pin
  },
  lbc_check_kid_pin: a => { const pin = secret(a.p_kid); return pin === null || pin === a.p_pin },
}

async function rpc(fn: string, args: Record<string, unknown> = {}) {
  try {
    const data = (RPC[fn] ?? (() => fail('unknown_function: ' + fn)))(args) ?? null
    persist()
    return { data, error: null }
  } catch (e) {
    db = load() // deshace los cambios a medias de una función que ha fallado
    return { data: null, error: { message: e instanceof Error ? e.message : String(e) } }
  }
}

// ───────────────────────── Fotos, sesión y tiempo real ─────────────────────────

const toDataUrl = (blob: Blob) => new Promise<string>((ok, ko) => {
  const r = new FileReader()
  r.onload = () => ok(r.result as string); r.onerror = () => ko(r.error)
  r.readAsDataURL(blob)
})

const storage = {
  from: () => ({
    upload: async (path: string, blob: Blob) => {
      try { localStorage.setItem(PHOTO_KEY + path, await toDataUrl(blob)); return { data: { path }, error: null } }
      catch { return { data: null, error: { message: 'storage_full' } } }
    },
    createSignedUrl: async (path: string) => {
      const url = localStorage.getItem(PHOTO_KEY + path)
      return url ? { data: { signedUrl: url }, error: null } : { data: null, error: { message: 'not_found' } }
    },
  }),
}

const session = { user: { id: USER, is_anonymous: false } }
const channel = { on() { return channel }, subscribe() { return channel } }

export const localClient = {
  from: (table: string) => new Query(table),
  rpc,
  storage,
  auth: {
    getSession: async () => ({ data: { session }, error: null }),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
    signOut: async () => ({ error: null }),
  },
  channel: () => channel,
  removeChannel: () => {},
}

// ───────────────────────── Copia de seguridad ─────────────────────────

/** Todos los datos (sin las fotos) como texto, para guardarlos fuera del dispositivo. */
export const exportLocal = () => JSON.stringify({ app: 'LaBancaEnCasa', version: 1, exported_at: now(), db })

export function importLocal(text: string) {
  const parsed = JSON.parse(text)
  if (parsed?.app !== 'LaBancaEnCasa' || typeof parsed.db !== 'object' || !Array.isArray(parsed.db.lbc_families)) fail('bad_backup')
  localStorage.setItem(DB_KEY, JSON.stringify(parsed.db))
  db = load()
}

export function wipeLocal() {
  Object.keys(localStorage).filter(k => k.startsWith('lbc.')).forEach(k => localStorage.removeItem(k))
  db = load()
}
