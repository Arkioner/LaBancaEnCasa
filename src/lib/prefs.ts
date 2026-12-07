import { useSyncExternalStore } from 'react'

export type Lang = 'es' | 'ca' | 'en'
/** Ajustes de este dispositivo (no se sincronizan): idioma, niños visibles y avisos. */
export type Prefs = { lang: Lang; hiddenKids: string[]; reminders: boolean }

const KEY = 'lbc.prefs'
const guess = (): Lang => {
  const l = (navigator.language || 'es').slice(0, 2)
  return l === 'ca' || l === 'en' ? l : 'es'
}
function load(): Prefs {
  const base: Prefs = { lang: guess(), hiddenKids: [], reminders: false }
  try { return { ...base, ...JSON.parse(localStorage.getItem(KEY) || '{}') } } catch { return base }
}

let prefs = load()
const subs = new Set<() => void>()
export const getPrefs = () => prefs
export function setPrefs(p: Partial<Prefs>) {
  prefs = { ...prefs, ...p }
  try { localStorage.setItem(KEY, JSON.stringify(prefs)) } catch { /* modo privado: se queda en memoria */ }
  document.documentElement.lang = prefs.lang
  subs.forEach(f => f())
}
export const usePrefs = () => useSyncExternalStore(cb => { subs.add(cb); return () => subs.delete(cb) }, getPrefs)
document.documentElement.lang = prefs.lang
