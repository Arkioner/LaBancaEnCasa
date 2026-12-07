import { useState } from 'react'
import { Banker } from '../components/Banker'
import { Field } from '../components/ui'
import { useT } from '../lib/i18n'
import { rpc, supabase } from '../lib/supabase'
import { errText } from '../lib/store'

export function Onboarding({ onDone }: { onDone: (fid: string) => void }) {
  const t = useT()
  const [name, setName] = useState('')
  const [code, setCode] = useState('')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)

  const run = async (fn: () => Promise<string>) => {
    setBusy(true); setMsg('')
    try { onDone(await fn()) } catch (e) { setMsg('⚠️ ' + errText(e)) }
    setBusy(false)
  }
  const create = () => run(() => rpc<string>('lbc_create_family', {
    p_name: name.trim(),
    p_tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
    p_parts: [t('part.morning'), t('part.afternoon'), t('part.night')],
  }))
  const join = () => run(() => rpc<string>('lbc_join_family', { p_code: code.trim() }))

  return (
    <div className="center-screen">
      <Banker mood="cheer" size={150} />
      <h1>{t('onb.title')}</h1>
      <div className="card form">
        <h2>{t('onb.create')}</h2>
        <Field label={t('onb.familyName')}><input value={name} onChange={e => setName(e.target.value)} placeholder={t('onb.familyPlaceholder')} /></Field>
        <button className="btn primary" disabled={busy || !name.trim()} onClick={create}>{t('onb.createBtn')}</button>
      </div>
      <div className="card form">
        <h2>{t('onb.join')}</h2>
        <Field label={t('onb.code')} hint={t('onb.codeHint')}>
          <input inputMode="numeric" maxLength={6} value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ''))} placeholder="000000" />
        </Field>
        <button className="btn" disabled={busy || code.length !== 6} onClick={join}>{t('onb.joinBtn')}</button>
      </div>
      {msg && <p className="notice">{msg}</p>}
      <button className="link" onClick={() => supabase.auth.signOut()}>{t('signOut')}</button>
    </div>
  )
}
