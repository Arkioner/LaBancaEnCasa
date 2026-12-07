import { useState } from 'react'
import { Banker } from '../components/Banker'
import { Field, Seg } from '../components/ui'
import { useT } from '../lib/i18n'
import { setPrefs, usePrefs, type Lang } from '../lib/prefs'
import { supabase } from '../lib/supabase'

export const LANGS: [Lang, string][] = [['es', 'Castellano'], ['ca', 'Català'], ['en', 'English']]

export function Auth() {
  const t = useT()
  const prefs = usePrefs()
  const [mode, setMode] = useState<'in' | 'up'>('in')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true); setMsg('')
    const { data, error } = mode === 'in'
      ? await supabase.auth.signInWithPassword({ email, password })
      : await supabase.auth.signUp({ email, password })
    setBusy(false)
    if (error) setMsg('⚠️ ' + error.message)
    else if (!data.session) setMsg(t('auth.checkEmail'))
  }

  return (
    <div className="center-screen">
      <Banker mood="happy" size={170} />
      <h1>{t('app.name')}</h1>
      <p className="muted">{t('auth.intro')}</p>
      <form className="card form" onSubmit={submit}>
        <Seg value={mode} options={[['in', t('auth.signIn')], ['up', t('auth.signUp')]]} onChange={setMode} />
        <Field label={t('auth.email')}><input type="email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)} /></Field>
        <Field label={t('auth.password')} hint={mode === 'up' ? t('auth.passwordHint') : undefined}>
          <input type="password" autoComplete={mode === 'in' ? 'current-password' : 'new-password'} required minLength={8} value={password} onChange={e => setPassword(e.target.value)} />
        </Field>
        {msg && <p className="notice">{msg}</p>}
        <button className="btn primary" disabled={busy}>{mode === 'in' ? t('auth.signIn') : t('auth.signUp')}</button>
      </form>
      <Seg value={prefs.lang} options={LANGS} onChange={lang => setPrefs({ lang })} />
    </div>
  )
}
