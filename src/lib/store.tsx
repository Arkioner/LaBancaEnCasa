import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { q, rpc, supabase } from './supabase'
import { t } from './i18n'
import { getPrefs, usePrefs } from './prefs'
import { syncReminders } from './notify'
import { addDays, fmtMoney, todayIn } from './util'
import type { Account, Chore, ChoreKid, DayPart, Family, Home, Kid, Pause, Payment, Rule, Sched, Tx } from './types'

type Data = {
  family: Family; kids: Kid[]; accounts: Account[]; balances: Record<string, number>; tx: Tx[]; rules: Rule[]
  payments: Payment[]; chores: Chore[]; choreKids: ChoreKid[]; homes: Home[]; dayParts: DayPart[]; pauses: Pause[]
  schedule: Sched[]; today: string
}
type Store = Data & {
  fid: string
  reload: () => Promise<void>
  /** Ejecuta una acción, recarga los datos y enseña el error (traducido) si falla. */
  act: (fn: () => Promise<unknown>, okMsg?: string) => Promise<boolean>
  money: (cents: number) => string
  kidTotal: (kidId: string) => number
  toast: (msg: string) => void
}

const Ctx = createContext<Store>(null!)
export const useStore = () => useContext(Ctx)

const TABLES = ['lbc_families', 'lbc_kids', 'lbc_accounts', 'lbc_transactions', 'lbc_allowance_rules', 'lbc_allowance_payments',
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
  const [kids, accounts, bal, tx, rules, payments, chores, choreKids, homes, dayParts, pauses, schedule] = await Promise.all([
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
  ])
  const balances = Object.fromEntries(bal.map(b => [b.account_id, Number(b.balance_cents)]))
  return { family, kids, accounts, balances, tx, rules, payments, chores, choreKids, homes, dayParts, pauses, schedule, today }
}

export function StoreProvider({ fid, children }: { fid: string; children: ReactNode }) {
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
    try { setData(await fetchAll(fid)); setError('') } catch (e) { setError(errText(e)) }
  }, [fid])

  // Al abrir: generar pagas pendientes (por si el cron del servidor no ha corrido) y cargar.
  const refresh = useCallback(async () => {
    try { await rpc('lbc_run_due', { fid }) } catch { /* sin conexión: se intentará en la próxima apertura */ }
    await reload()
  }, [fid, reload])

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
    const tick = window.setInterval(refresh, 10 * 60 * 1000) // la tablet no se cierra nunca: refrescar y cambiar de día
    return () => { supabase.removeChannel(ch); document.removeEventListener('visibilitychange', onVisible); window.clearInterval(tick) }
  }, [fid, refresh, reload])

  const chores = data?.chores
  useEffect(() => {
    if (chores) syncReminders(chores, prefs.reminders, t('app.name')).catch(() => {})
  }, [chores, prefs.reminders])

  const store = useMemo<Store | null>(() => {
    if (!data) return null
    return {
      ...data, fid, reload, toast,
      act: async (fn, okMsg) => {
        try { await fn(); await reload(); if (okMsg) toast(okMsg); return true }
        catch (e) { toast('⚠️ ' + errText(e)); return false }
      },
      money: cents => fmtMoney(cents, data.family.currency, getPrefs().lang),
      kidTotal: kidId => data.accounts.filter(a => a.kid_id === kidId).reduce((s, a) => s + (data.balances[a.id] ?? 0), 0),
    }
    // prefs.lang: el formato del dinero depende del idioma
  }, [data, fid, reload, toast, prefs.lang])

  if (!store) {
    return (
      <div className="center-screen">
        {error ? <><p>⚠️ {error}</p><button className="btn" onClick={refresh}>{t('retry')}</button></> : <div className="spinner" />}
      </div>
    )
  }
  return (
    <Ctx.Provider value={store}>
      {children}
      {toastMsg && <div className="toast" role="status">{toastMsg}</div>}
    </Ctx.Provider>
  )
}
