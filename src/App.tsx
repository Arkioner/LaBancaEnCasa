import { useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { PinPad } from './components/ui'
import { useT } from './lib/i18n'
import { configured, q, rpc, supabase } from './lib/supabase'
import { StoreProvider, useStore } from './lib/store'
import { Auth } from './screens/Auth'
import { Home } from './screens/Home'
import { KidScreen } from './screens/Kid'
import { Onboarding } from './screens/Onboarding'
import { Parent } from './screens/parent/Parent'

type View = { name: 'home' } | { name: 'kid'; id: string } | { name: 'parent' }

function Main() {
  const t = useT()
  const s = useStore()
  const [view, setView] = useState<View>({ name: 'home' })
  const [gate, setGate] = useState<View | null>(null) // pantalla que espera un código

  const open = (v: View) => {
    const kid = v.name === 'kid' ? s.kids.find(k => k.id === v.id) : null
    if (v.name === 'parent' && s.role !== 'parent') return // una tablet vinculada no tiene zona de padres
    if ((v.name === 'parent' && s.family.has_pin) || kid?.has_pin) setGate(v)
    else setView(v)
  }
  const check = async (pin: string) => {
    const ok = gate!.name === 'kid'
      ? await rpc<boolean>('lbc_check_kid_pin', { p_kid: gate!.id, p_pin: pin })
      : await rpc<boolean>('lbc_check_parent_pin', { fid: s.fid, p_pin: pin })
    if (ok) { setView(gate!); setGate(null) }
    return ok
  }
  const kid = view.name === 'kid' ? s.kids.find(k => k.id === view.id) : null

  return (
    <>
      {view.name === 'parent' ? <Parent onExit={() => setView({ name: 'home' })} />
        : kid ? <KidScreen kid={kid} onExit={() => setView({ name: 'home' })} />
        : <Home onKid={id => open({ name: 'kid', id })} onParent={() => open({ name: 'parent' })} />}
      {gate && (
        <PinPad title={gate.name === 'kid' ? t('pin.kid') : t('pin.parent')} length={gate.name === 'kid' ? 4 : undefined}
          onSubmit={check} onCancel={() => setGate(null)} />
      )}
    </>
  )
}

export default function App() {
  const t = useT()
  const [session, setSession] = useState<Session | null | undefined>(undefined)
  const [fid, setFid] = useState<string | null | undefined>(undefined)
  const uid = session?.user.id

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((_e, sess) => setSession(sess))
    return () => data.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (!uid) { setFid(undefined); return }
    const key = 'lbc.fid.' + uid // recordado para poder abrir sin conexión
    q<{ family_id: string }[]>(supabase.from('lbc_members').select('family_id').eq('user_id', uid).limit(1))
      .then(rows => {
        const id = rows[0]?.family_id ?? null
        try { if (id) localStorage.setItem(key, id); else localStorage.removeItem(key) } catch { /* sin almacenamiento */ }
        setFid(id)
      })
      .catch(() => setFid(localStorage.getItem(key)))
  }, [uid])

  if (!configured) return <div className="center-screen"><h1>{t('app.name')}</h1><p className="notice">{t('setup.missing')}</p></div>
  if (session === undefined || (session && fid === undefined)) return <div className="center-screen"><div className="spinner" /></div>
  if (!session) return <Auth />
  if (!fid) return <Onboarding onDone={setFid} deviceOnly={!!session.user.is_anonymous} />
  return <StoreProvider fid={fid} uid={session.user.id}><Main /></StoreProvider>
}
