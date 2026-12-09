import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { localMode, q, rpc, supabase } from './supabase'
import { t } from './i18n'
import { getPrefs, usePrefs } from './prefs'
import { syncReminders } from './notify'
import { addDays, fmtMoney, todayIn } from './util'
import type { Account, Chore, ChoreKid, DayPart, Family, Home, Kid, Member, Pause, Payment, Rule, Sched, Tx } from './types'

type Data = {
  family: Family; kids: Kid[]; accounts: Account[]; balances: Record<string, number>; tx: Tx[]; rules: Rule[]
  payments: Payment[]; chores: Chore[]; choreKids: ChoreKid[]; homes: Home[]; dayParts: DayPart[]; pauses: Pause[]
  schedule: Sched[]; today: string; members: Member[]
}
type Store = Data & {
  fid: string
  uid: string
  /** 'device' = tablet vinculada con código: sin zona de padres. */
  role: 'parent' | 'device'
  /** Sin conexión: se enseñan los últimos datos guardados en este dispositivo. */
  offline: boolean
  /** Marca una tarea como hecha; sin conexión la guarda en cola y la envía al volver. */
  completeChore: (x: Sched, photo?: string) => Promise<boolean>
  reload: () => Promise<void>
  /** Ejecuta una acción, recarga los datos y enseña el error (traducido) si falla. */
  act: (fn: () => Promise<unknown>, okMsg?: string) => Promise<boolean>
  money: (cents: number) => string
  kidTotal: (kidId: string) => number
  toast: (msg: string) => void
}

const Ctx = createContext<Store>(null!)
export const useStore = () => useContext(Ctx)

const TABLES = ['lbc_members', 'lbc_families', 'lbc_kids', 'lbc_accounts', 'lbc_transactions', 'lbc_allowance_rules', 'lbc_allowance_payments',
  'lbc_chores', 'lbc_chore_kids', 'lbc_completions', 'lbc_pauses', 'lbc_homes', 'lbc_day_parts']

export const errText = (e: unknown) => {
  const code = e instanceof Error ? e.message : String(e)
  const key = 'err.' + code
  const msg = t(key)
  return msg === key ? code : msg
}

async function fetchAll(fid: string): Promise<Data> {
  const family = await q<Family>(supabase.from('lbc_families').select('*').eq('id', fid).single())
  const today = todayIn(family.timezone)
  const of = (table: string) => supabase.from(table).select('*').eq('family_id', fid)
  const [kids, accounts, bal, tx, rules, payments, chores, choreKids, homes, dayParts, pauses, schedule, members] = await Promise.all([
    q<Kid[]>(of('lbc_kids').order('sort')),
    q<Account[]>(of('lbc_accounts').order('sort').order('created_at')),
    q<{ account_id: string; balance_cents: number }[]>(of('lbc_balances')),
    q<Tx[]>(of('lbc_transactions').order('created_at', { ascending: false }).limit(400)),
    q<Rule[]>(of('lbc_allowance_rules')),
    q<Payment[]>(of('lbc_allowance_payments').eq('status', 'pending').order('period_date')),
    q<Chore[]>(of('lbc_chores').order('sort').order('created_at')),
    q<ChoreKid[]>(supabase.from('lbc_chore_kids').select('*, lbc_chores!inner(family_id)').eq('lbc_chores.family_id', fid).order('position')),
    q<Home[]>(of('lbc_homes').order('sort')),
    q<DayPart[]>(of('lbc_day_parts').order('sort')),
    q<Pause[]>(of('lbc_pauses').order('from_date')),
    rpc<Sched[]>('lbc_schedule', { fid, d_from: addDays(today, -14), d_to: today }),
    q<Member[]>(of('lbc_members').order('created_at')),
  ])
  const balances = Object.fromEntries(bal.map(b => [b.account_id, Number(b.balance_cents)]))
  return { family, kids, accounts, balances, tx, rules, payments, chores, choreKids, homes, dayParts, pauses, schedule, today, members }
}

type Queued = { chore_id: string; kid_id: string; for_date: string }
const readJson = <T,>(key: string, fallback: T): T => { try { return JSON.parse(localStorage.getItem(key) || '') as T } catch { return fallback } }
const writeJson = (key: string, value: unknown) => { try { localStorage.setItem(key, JSON.stringify(value)) } catch { /* sin espacio: seguimos sin caché */ } }

export function StoreProvider({ fid, uid, children }: { fid: string; uid: string; children: ReactNode }) {
  const cacheKey = 'lbc.cache.' + fid, queueKey = 'lbc.queue.' + fid
  const [offline, setOffline] = useState(false)
  const [data, setData] = useState<Data | null>(null)
  const [error, setError] = useState('')
  const [toastMsg, setToast] = useState('')
  const prefs = usePrefs()
  const timer = useRef(0)

  const toast = useCallback((msg: string) => {
    setToast(msg)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setToast(''), 3500)
  }, [])

  const reload = useCallback(async () => {
    try {
      const fresh = await fetchAll(fid)
      setData(fresh); setOffline(false); setError('')
      writeJson(cacheKey, fresh)
    } catch (e) {
      // Sin red: enseñamos lo último que se vio en este dispositivo (solo lectura, salvo marcar tareas).
      const cached = readJson<Data | null>(cacheKey, null)
      if (cached) { setData(d => d ?? { ...cached, today: todayIn(cached.family.timezone) }); setOffline(true) }
      else setError(errText(e))
    }
  }, [fid, cacheKey])

  // Al abrir: generar pagas pendientes (por si el cron del servidor no ha corrido) y cargar.
  const refresh = useCallback(async () => {
    // Primero, las tareas que se marcaron sin conexión. Si una ya no vale (otra persona la hizo), se descarta.
    const queue = readJson<Queued[]>(queueKey, [])
    const left: Queued[] = []
    for (const item of queue) {
      try { await rpc('lbc_complete_chore', { p_chore: item.chore_id, p_kid: item.kid_id, p_date: item.for_date }) }
      catch (e) { if (e instanceof TypeError || /fetch|network/i.test(String(e))) left.push(item) }
    }
    if (queue.length) writeJson(queueKey, left)
    try { await rpc('lbc_run_due', { fid }) } catch { /* sin conexión: se intentará en la próxima apertura */ }
    await reload()
  }, [fid, reload, queueKey])

  useEffect(() => {
    refresh()
    let debounce = 0
    const ch = supabase.channel('lbc-' + fid)
    for (const table of TABLES) {
      ch.on('postgres_changes', { event: '*', schema: 'public', table }, () => {
        window.clearTimeout(debounce)
        debounce = window.setTimeout(reload, 400)
      })
    }
    ch.subscribe()
    const onVisible = () => { if (document.visibilityState === 'visible') refresh() }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', refresh)
    const tick = window.setInterval(refresh, 10 * 60 * 1000) // la tablet no se cierra nunca: refrescar y cambiar de día
    return () => { supabase.removeChannel(ch); document.removeEventListener('visibilitychange', onVisible); window.removeEventListener('online', refresh); window.clearInterval(tick) }
  }, [fid, refresh, reload])

  const chores = data?.chores
  useEffect(() => {
    if (chores) syncReminders(chores, prefs.reminders, t('app.name')).catch(() => {})
  }, [chores, prefs.reminders])

  const store = useMemo<Store | null>(() => {
    if (!data) return null
    return {
      ...data, fid, uid, reload, toast, offline,
      role: data.members.find(m => m.user_id === uid)?.role ?? 'device',
      completeChore: async (x, photo) => {
        if (localMode || (!offline && navigator.onLine)) {
          try {
            await rpc('lbc_complete_chore', { p_chore: x.chore_id, p_kid: x.kid_id, p_date: x.for_date, p_photo: photo ?? null })
            await reload()
            return true
          } catch (e) { toast('⚠️ ' + errText(e)); return false }
        }
        if (data.chores.find(c => c.id === x.chore_id)?.require_photo) { toast('⚠️ ' + t('offline.photo')); return false }
        writeJson(queueKey, [...readJson<Queued[]>(queueKey, []), { chore_id: x.chore_id, kid_id: x.kid_id, for_date: x.for_date }])
        setData(d => d && { ...d, schedule: d.schedule.map(r => (r.chore_id === x.chore_id && r.kid_id === x.kid_id && r.for_date === x.for_date ? { ...r, status: 'done' as const } : r)) })
        toast('📡 ' + t('offline.queued'))
        return true
      },
      act: async (fn, okMsg) => {
        if (offline) { toast('📡 ' + t('offline.readonly')); return false }
        try { await fn(); await reload(); if (okMsg) toast(okMsg); return true }
        catch (e) { toast('⚠️ ' + errText(e)); return false }
      },
      money: cents => fmtMoney(cents, data.family.currency, getPrefs().lang),
      kidTotal: kidId => data.accounts.filter(a => a.kid_id === kidId).reduce((s, a) => s + (data.balances[a.id] ?? 0), 0),
    }
    // prefs.lang: el formato del dinero depende del idioma
  }, [data, fid, uid, reload, toast, prefs.lang, offline, queueKey])

  if (!store) {
    return (
      <div className="center-screen">
        {error ? <><p>⚠️ {error}</p><button className="btn" onClick={refresh}>{t('retry')}</button></> : <div className="spinner" />}
      </div>
    )
  }
  return (
    <Ctx.Provider value={store}>
      {offline && <div className="offline" role="status">📡 {t('offline.banner')}</div>}
      {children}
      {toastMsg && <div className="toast" role="status">{toastMsg}</div>}
    </Ctx.Provider>
  )
}
