import { Capacitor } from '@capacitor/core'
import { LocalNotifications } from '@capacitor/local-notifications'
import type { Chore } from './types'

export const canNotify = () => Capacitor.isNativePlatform()

/** Reprograma los recordatorios locales (solo en la app Android) a partir de las tareas con hora de aviso. */
export async function syncReminders(chores: Chore[], enabled: boolean, title: string) {
  if (!canNotify()) return
  const pending = await LocalNotifications.getPending()
  if (pending.notifications.length) await LocalNotifications.cancel({ notifications: pending.notifications.map(n => ({ id: n.id })) })
  if (!enabled) return
  const perm = await LocalNotifications.requestPermissions()
  if (perm.display !== 'granted') return
  const notifications = []
  let id = 1
  for (const c of chores) {
    if (!c.active || !c.reminder_time || c.recurrence === 'once') continue
    const [hour, minute] = c.reminder_time.split(':').map(Number)
    const body = `${c.emoji} ${c.title}`
    // Capacitor cuenta los días con 1 = domingo; aquí usamos ISO (1 = lunes).
    const days = c.recurrence === 'weekly' ? c.weekdays.map(d => (d % 7) + 1) : [undefined]
    for (const weekday of days) {
      notifications.push({ id: id++, title, body, schedule: { on: { weekday, hour, minute }, allowWhileIdle: true } })
    }
  }
  if (notifications.length) await LocalNotifications.schedule({ notifications })
}
