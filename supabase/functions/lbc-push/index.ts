// Envía un aviso push a los padres cuando un niño termina una tarea o hay una paga por aprobar.
// La llama la base de datos (trigger lbc_notify_parents) con un secreto compartido; ver README.
import webpush from 'npm:web-push@3.6.7'
import { createClient } from 'npm:@supabase/supabase-js@2'

const TEXT: Record<string, Record<string, (kid: string, chore: string) => string>> = {
  chore: {
    es: (kid, chore) => `${kid} ha terminado: ${chore}`,
    ca: (kid, chore) => `${kid} ha acabat: ${chore}`,
    en: (kid, chore) => `${kid} finished: ${chore}`,
  },
  allowance: {
    es: kid => `La paga de ${kid} espera tu aprobación`,
    ca: kid => `La setmanada de ${kid} espera la teva aprovació`,
    en: kid => `${kid}'s pocket money is waiting for your approval`,
  },
}

Deno.serve(async req => {
  const secret = Deno.env.get('LBC_PUSH_SECRET')
  if (!secret || req.headers.get('x-lbc-secret') !== secret) return new Response('forbidden', { status: 403 })
  const { family_id, kind, kid_id, chore_id } = await req.json()
  if (!family_id || !TEXT[kind]) return new Response('bad request', { status: 400 })

  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
  const [{ data: kid }, { data: chore }, { data: subs }] = await Promise.all([
    db.from('lbc_kids').select('name, avatar').eq('id', kid_id).eq('family_id', family_id).maybeSingle(),
    chore_id ? db.from('lbc_chores').select('title, emoji').eq('id', chore_id).maybeSingle() : Promise.resolve({ data: null }),
    db.from('lbc_push_subs').select('*').eq('family_id', family_id),
  ])
  if (!kid || !subs?.length) return Response.json({ sent: 0 })

  webpush.setVapidDetails(Deno.env.get('VAPID_SUBJECT') ?? 'mailto:admin@example.com',
    Deno.env.get('VAPID_PUBLIC_KEY')!, Deno.env.get('VAPID_PRIVATE_KEY')!)
  let sent = 0
  await Promise.all(subs.map(async s => {
    const body = (TEXT[kind][s.lang] ?? TEXT[kind].es)(`${kid.avatar} ${kid.name}`, chore ? `${chore.emoji} ${chore.title}` : '')
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        JSON.stringify({ title: 'La Banca En Casa', body, tag: kind }))
      sent++
    } catch (e) {
      // 404/410: el navegador ha dado de baja la suscripción
      if ([404, 410].includes((e as { statusCode?: number }).statusCode ?? 0)) await db.from('lbc_push_subs').delete().eq('id', s.id)
    }
  }))
  return Response.json({ sent })
})
