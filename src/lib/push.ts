import { Capacitor } from '@capacitor/core'
import { localMode, q, supabase } from './supabase'

const VAPID = import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined

/** Avisos push web: navegador o PWA instalada. El WebView de la app Android no los admite. */
export const pushSupported = () =>
  !localMode && !!VAPID && !Capacitor.isNativePlatform() && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

const toBytes = (b64: string) => {
  const raw = atob((b64 + '='.repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(raw, c => c.charCodeAt(0))
}

const current = async () => (await navigator.serviceWorker.ready).pushManager.getSubscription()

export const pushEnabled = async () => pushSupported() && Notification.permission === 'granted' && !!(await current())

export async function enablePush(fid: string, lang: string) {
  if ((await Notification.requestPermission()) !== 'granted') throw new Error('push_denied')
  const reg = await navigator.serviceWorker.ready
  const sub = (await reg.pushManager.getSubscription())
    ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toBytes(VAPID!) }))
  const json = sub.toJSON()
  await q(supabase.from('lbc_push_subs').upsert(
    { family_id: fid, endpoint: sub.endpoint, p256dh: json.keys!.p256dh, auth: json.keys!.auth, lang },
    { onConflict: 'endpoint' }))
}

export async function disablePush() {
  const sub = await current()
  if (!sub) return
  await q(supabase.from('lbc_push_subs').delete().eq('endpoint', sub.endpoint))
  await sub.unsubscribe()
}
