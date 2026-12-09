import { useEffect, useRef, useState } from 'react'
import { Banker } from '../components/Banker'
import { Field } from '../components/ui'
import { useT } from '../lib/i18n'
import { localMode, rpc, supabase } from '../lib/supabase'
import { errText } from '../lib/store'
import { LINK_CODE } from './Auth'

export function Onboarding({ onDone, deviceOnly }: { onDone: (fid: string) => void; deviceOnly?: boolean }) {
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
  const join = (c = code) => run(() => rpc<string>('lbc_join_family', { p_code: c.trim() }))

  // Viene de «Vincular esta tablet»: usa el código que se escribió allí.
  const tried = useRef(false)
  useEffect(() => {
    const pending = sessionStorage.getItem(LINK_CODE)
    if (!pending || tried.current) return
    tried.current = true
    sessionStorage.removeItem(LINK_CODE)
    setCode(pending)
    join(pending)
  })

  return (
    <div className="center-screen">
      <Banker mood="cheer" size={150} />
      <h1>{t('onb.title')}</h1>
      {!deviceOnly && <div className="card form">
        <h2>{t('onb.create')}</h2>
        <Field label={t('onb.familyName')}><input value={name} onChange={e => setName(e.target.value)} placeholder={t('onb.familyPlaceholder')} /></Field>
        <button className="btn primary" disabled={busy || !name.trim()} onClick={create}>{t('onb.createBtn')}</button>
      </div>}
      {localMode && <p className="notice">📱 {t('local.note')}</p>}
      {!localMode && <div className="card form">
        <h2>{deviceOnly ? t('link.title') : t('onb.join')}</h2>
        <Field label={t('onb.code')} hint={deviceOnly ? t('link.hint') : t('onb.codeHint')}>
          <input inputMode="numeric" maxLength={6} value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ''))} placeholder="000000" />
        </Field>
        <button className="btn" disabled={busy || code.length !== 6} onClick={() => join()}>{t('onb.joinBtn')}</button>
      </div>}
      {msg && <p className="notice">{msg}</p>}
      {!localMode && <button className="link" onClick={() => supabase.auth.signOut()}>{t('signOut')}</button>}
    </div>
  )
}
