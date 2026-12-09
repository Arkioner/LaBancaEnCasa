import type { Rule } from './types'

/** Fecha de hoy (AAAA-MM-DD) en la zona horaria de la familia. */
export const todayIn = (tz: string) => new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date())

const toUTC = (iso: string) => new Date(iso + 'T00:00:00Z')
export const addDays = (iso: string, n: number) => new Date(toUTC(iso).getTime() + n * 864e5).toISOString().slice(0, 10)
/** Día ISO: 1 = lunes … 7 = domingo. */
export const isoDow = (iso: string) => toUTC(iso).getUTCDay() || 7
export const mondayOf = (iso: string) => addDays(iso, 1 - isoDow(iso))
export const fmtDate = (iso: string, lang: string, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' }) =>
  new Intl.DateTimeFormat(lang, { ...opts, timeZone: 'UTC' }).format(toUTC(iso.slice(0, 10)))
export const weekdayName = (dow: number, lang: string, width: 'long' | 'short' | 'narrow' = 'long') =>
  new Intl.DateTimeFormat(lang, { weekday: width, timeZone: 'UTC' }).format(toUTC(addDays('2024-01-01', dow - 1)))

export const fmtMoney = (cents: number, currency: string, lang: string) =>
  `${new Intl.NumberFormat(lang, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(cents / 100)} ${currency}`

/** «12,50» o «12.5» → 1250. Devuelve null si no es un importe válido. */
export function parseCents(text: string): number | null {
  const s = text.trim().replace(',', '.')
  if (!/^\d+(\.\d{0,2})?$/.test(s)) return null
  return Math.round(parseFloat(s) * 100)
}

const lastDay = (iso: string) => new Date(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7), 0)).getUTCDate()

/** Próximo día de paga a partir de hoy (incluido). Misma regla que lbc_run_due_internal. */
export function nextPayday(rule: Rule, today: string): string {
  let d = today > rule.start_date ? today : rule.start_date
  for (let i = 0; i < 62; i++, d = addDays(d, 1)) {
    if (rule.period === 'daily') return d
    if (rule.period === 'weekly' && isoDow(d) === rule.weekday) return d
    if (rule.period === 'monthly' && +d.slice(8) === Math.min(rule.monthday, lastDay(d))) return d
  }
  return d
}

/** Reduce una foto a un JPEG de como mucho `max` px de lado antes de subirla. */
export async function shrinkPhoto(file: File, max = 1280): Promise<Blob> {
  const img = await createImageBitmap(file)
  const k = Math.min(1, max / Math.max(img.width, img.height))
  const c = document.createElement('canvas')
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k)
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
  return new Promise((ok, ko) => c.toBlob(b => (b ? ok(b) : ko(new Error('photo'))), 'image/jpeg', 0.8))
}

export function speak(text: string, lang: string) {
  if (!('speechSynthesis' in window)) return
  speechSynthesis.cancel()
  const u = new SpeechSynthesisUtterance(text)
  u.lang = { es: 'es-ES', ca: 'ca-ES', en: 'en-GB' }[lang] ?? lang
  u.rate = 0.95
  speechSynthesis.speak(u)
}

/** Día (AAAA-MM-DD) de una marca de tiempo en la zona horaria de la familia. */
export const dayOf = (ts: string, tz: string) => new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date(ts))
export const TX_ICON: Record<string, string> = { allowance: '💶', interest: '📈', gift: '🎁', spend: '🛍️', transfer: '🔁', chore: '⭐', correction: '✏️' }
