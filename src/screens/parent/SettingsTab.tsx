import { useEffect, useState } from 'react'
import { Field, Seg, Toggle, Weekdays } from '../../components/ui'
import { useT } from '../../lib/i18n'
import { canNotify } from '../../lib/notify'
import { setPrefs, usePrefs } from '../../lib/prefs'
import { disablePush, enablePush, pushEnabled, pushSupported } from '../../lib/push'
import { useStore } from '../../lib/store'
import { exportLocal, importLocal, wipeLocal } from '../../lib/local'
import { localMode, q, rpc, supabase } from '../../lib/supabase'
import { fmtDate } from '../../lib/util'
import { LANGS } from '../Auth'
import { move, remove, save } from './common'

const ZONES: string[] = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.('timeZone') ?? ['Europe/Madrid']

export function SettingsTab() {
  const t = useT()
  const s = useStore()
  const prefs = usePrefs()
  const ok = '✓ ' + t('saved')
  const [fam, setFam] = useState({ name: s.family.name, currency: s.family.currency, timezone: s.family.timezone, chores_need_approval: s.family.chores_need_approval })
  const [pin, setPin] = useState('')
  const [code, setCode] = useState('')
  const [deviceCode, setDeviceCode] = useState('')
  const [push, setPush] = useState(false)
  useEffect(() => { pushEnabled().then(setPush).catch(() => {}) }, [])
  const togglePush = (on: boolean) => (on ? enablePush(s.fid, prefs.lang) : disablePush())
    .then(() => setPush(on)).catch(e => s.toast('⚠️ ' + (e.message === 'push_denied' ? t('push.denied') : e.message)))
  const devices = s.members.filter(m => m.role === 'device')
  const [backup, setBackup] = useState('')
  const copyBackup = async () => {
    const text = exportLocal()
    setBackup(text)
    try { await navigator.clipboard.writeText(text); s.toast('📋 ' + t('local.copied')) } catch { /* sin portapapeles: queda en el cuadro para copiarlo a mano */ }
  }
  const restore = () => {
    if (!window.confirm(t('local.restoreConfirm'))) return
    try { importLocal(backup); window.location.reload() } catch { s.toast('⚠️ ' + t('local.badBackup')) }
  }
  const wipe = () => { if (window.confirm(t('local.wipeConfirm'))) { wipeLocal(); window.location.reload() } }
  const [part, setPart] = useState({ emoji: '⭐', name: '' })
  const [home, setHome] = useState('')
  const [pause, setPause] = useState({ from_date: s.today, to_date: s.today, kid_id: '', home_id: '', reason: '' })

  return (
    <>
      <div className="card form">
        <h2>🏠 {t('set.family')}</h2>
        <div className="row">
          <Field label={t('name')}><input value={fam.name} maxLength={40} onChange={e => setFam({ ...fam, name: e.target.value })} /></Field>
          <Field label={t('set.currency')} hint={t('set.currencyHint')}><input value={fam.currency} maxLength={4} onChange={e => setFam({ ...fam, currency: e.target.value })} /></Field>
        </div>
        <Field label={t('set.timezone')} hint={t('set.timezoneHint')}>
          <select value={fam.timezone} onChange={e => setFam({ ...fam, timezone: e.target.value })}>
            {(ZONES.includes(fam.timezone) ? ZONES : [fam.timezone, ...ZONES]).map(z => <option key={z}>{z}</option>)}
          </select>
        </Field>
        <Toggle label={t('set.approval')} checked={fam.chores_need_approval} onChange={v => setFam({ ...fam, chores_need_approval: v })} />
        <button className="btn primary" disabled={!fam.name.trim() || !fam.currency.trim()}
          onClick={() => s.act(() => q(supabase.from('lbc_families').update({ ...fam, name: fam.name.trim(), currency: fam.currency.trim() }).eq('id', s.fid)), ok)}>{t('save')}</button>
      </div>

      <div className="card form">
        <h2>🔒 {t('set.pin')}</h2>
        <p className="muted">{s.family.has_pin ? t('set.pinOn') : t('set.pinOff')}</p>
        <Field label={t('set.pinNew')} hint={t('set.pinHint')}>
          <input inputMode="numeric" maxLength={8} value={pin} placeholder="••••" onChange={e => setPin(e.target.value.replace(/\D/g, ''))} />
        </Field>
        <div className="row">
          <button className="btn primary" disabled={pin.length < 4} onClick={() => s.act(() => rpc('lbc_set_parent_pin', { fid: s.fid, p_pin: pin }), ok).then(() => setPin(''))}>{t('save')}</button>
          {s.family.has_pin && <button className="btn" onClick={() => s.act(() => rpc('lbc_set_parent_pin', { fid: s.fid, p_pin: '' }), ok)}>{t('set.pinRemove')}</button>}
        </div>
      </div>

      <div className="card form">
        <h2>📱 {t('set.device')}</h2>
        <Seg value={prefs.lang} options={LANGS} onChange={lang => setPrefs({ lang })} />
        <p className="muted">{t('set.visibleKids')}</p>
        {s.kids.map(k => (
          <Toggle key={k.id} label={`${k.avatar} ${k.name}`} checked={!prefs.hiddenKids.includes(k.id)}
            onChange={v => setPrefs({ hiddenKids: v ? prefs.hiddenKids.filter(x => x !== k.id) : [...prefs.hiddenKids, k.id] })} />
        ))}
        {canNotify()
          ? <Toggle label={`🔔 ${t('set.reminders')}`} checked={prefs.reminders} onChange={reminders => setPrefs({ reminders })} />
          : <p className="muted">🔔 {t('set.remindersWeb')}</p>}
        {localMode ? null : pushSupported()
          ? <Toggle label={`📣 ${t('push.toggle')}`} checked={push} onChange={togglePush} />
          : <p className="muted">📣 {t('push.unsupported')}</p>}
      </div>

      {!localMode && <div className="card form">
        <h2>📲 {t('link.settings')}</h2>
        <p className="muted">{t('link.settingsHint')}</p>
        {deviceCode && <p className="code" aria-live="polite">{deviceCode}</p>}
        <button className="btn" onClick={() => rpc<string>('lbc_create_invite', { fid: s.fid, p_role: 'device' }).then(setDeviceCode).catch(e => s.toast('⚠️ ' + e.message))}>{t('set.inviteBtn')}</button>
        <ul className="list">
          {devices.map((d, i) => (
            <li key={d.user_id}>
              <span className="li-icon">📱</span>
              <span className="grow">{t('link.device', { n: i + 1 })}<small>{fmtDate(d.created_at.slice(0, 10), prefs.lang, { day: 'numeric', month: 'long', year: 'numeric' })}</small></span>
              <button className="btn small" onClick={() => s.act(() => rpc('lbc_remove_device', { fid: s.fid, p_user: d.user_id }))}>🗑️</button>
            </li>
          ))}
        </ul>
      </div>}

      <div className="card form">
        <h2>🌅 {t('set.parts')}</h2>
        <ul className="list">
          {s.dayParts.map((p, i) => (
            <li key={p.id}>
              <span className="li-icon">{p.emoji}</span><span className="grow">{p.name}</span>
              <button className="btn small" disabled={i === 0} onClick={() => s.act(() => move('lbc_day_parts', s.dayParts, i, -1))}>↑</button>
              <button className="btn small" disabled={i === s.dayParts.length - 1} onClick={() => s.act(() => move('lbc_day_parts', s.dayParts, i, 1))}>↓</button>
              <button className="btn small" onClick={() => s.act(() => remove('lbc_day_parts', p.id))}>🗑️</button>
            </li>
          ))}
        </ul>
        <div className="row">
          <span className="narrow"><input value={part.emoji} maxLength={4} aria-label="emoji" onChange={e => setPart({ ...part, emoji: e.target.value })} /></span>
          <input value={part.name} maxLength={24} placeholder={t('set.partPlaceholder')} onChange={e => setPart({ ...part, name: e.target.value })} />
          <button className="btn" disabled={!part.name.trim()}
            onClick={() => s.act(() => save('lbc_day_parts', { family_id: s.fid, name: part.name.trim(), emoji: part.emoji || '⭐', sort: s.dayParts.length })).then(() => setPart({ emoji: '⭐', name: '' }))}>＋</button>
        </div>
      </div>

      <div className="card form">
        <h2>🏡 {t('set.homes')}</h2>
        <p className="muted">{t('set.homesHint')}</p>
        {s.homes.map(h => (
          <div key={h.id} className="sub">
            <div className="row"><strong className="grow">🏠 {h.name}</strong><button className="btn small" onClick={() => s.act(() => remove('lbc_homes', h.id))}>🗑️</button></div>
            <Weekdays value={h.weekdays ?? [1, 2, 3, 4, 5, 6, 7]}
              onChange={w => s.act(() => q(supabase.from('lbc_homes').update({ weekdays: w.length === 7 ? null : w }).eq('id', h.id)))} />
          </div>
        ))}
        <div className="row">
          <input value={home} maxLength={24} placeholder={t('set.homePlaceholder')} onChange={e => setHome(e.target.value)} />
          <button className="btn" disabled={!home.trim()} onClick={() => s.act(() => save('lbc_homes', { family_id: s.fid, name: home.trim(), sort: s.homes.length })).then(() => setHome(''))}>＋</button>
        </div>
      </div>

      <div className="card form">
        <h2>🏖️ {t('set.pauses')}</h2>
        <p className="muted">{t('set.pausesHint')}</p>
        <ul className="list">
          {s.pauses.map(p => (
            <li key={p.id}>
              <span className="grow">{fmtDate(p.from_date, prefs.lang)} – {fmtDate(p.to_date, prefs.lang)}
                <small>{p.kid_id ? s.kids.find(k => k.id === p.kid_id)?.name : t('set.everyone')}{p.home_id ? ` · 🏠 ${s.homes.find(h => h.id === p.home_id)?.name}` : ''}{p.reason ? ` · ${p.reason}` : ''}</small>
              </span>
              <button className="btn small" onClick={() => s.act(() => remove('lbc_pauses', p.id))}>🗑️</button>
            </li>
          ))}
        </ul>
        <div className="row">
          <Field label={t('from')}><input type="date" value={pause.from_date} onChange={e => setPause({ ...pause, from_date: e.target.value, to_date: e.target.value > pause.to_date ? e.target.value : pause.to_date })} /></Field>
          <Field label={t('to')}><input type="date" value={pause.to_date} min={pause.from_date} onChange={e => setPause({ ...pause, to_date: e.target.value })} /></Field>
        </div>
        <div className="row">
          <Field label={t('set.pauseWho')}>
            <select value={pause.kid_id} onChange={e => setPause({ ...pause, kid_id: e.target.value })}>
              <option value="">{t('set.everyone')}</option>{s.kids.map(k => <option key={k.id} value={k.id}>{k.avatar} {k.name}</option>)}
            </select>
          </Field>
          {s.homes.length > 0 && (
            <Field label={t('chores.home')}>
              <select value={pause.home_id} onChange={e => setPause({ ...pause, home_id: e.target.value })}>
                <option value="">{t('chores.anyHome')}</option>{s.homes.map(h => <option key={h.id} value={h.id}>🏠 {h.name}</option>)}
              </select>
            </Field>
          )}
        </div>
        <Field label={t('set.pauseReason')}><input value={pause.reason} maxLength={40} placeholder={t('set.pauseReasonPlaceholder')} onChange={e => setPause({ ...pause, reason: e.target.value })} /></Field>
        <button className="btn" disabled={!pause.from_date || pause.to_date < pause.from_date}
          onClick={() => s.act(() => save('lbc_pauses', { family_id: s.fid, from_date: pause.from_date, to_date: pause.to_date, kid_id: pause.kid_id || null, home_id: pause.home_id || null, reason: pause.reason.trim() || null }), ok)}>＋ {t('set.pauseAdd')}</button>
      </div>

      {!localMode && <div className="card form">
        <h2>👪 {t('set.invite')}</h2>
        <p className="muted">{t('set.inviteHint')}</p>
        {code && <p className="code" aria-live="polite">{code}</p>}
        <button className="btn" onClick={() => rpc<string>('lbc_create_invite', { fid: s.fid, p_role: 'parent' }).then(setCode).catch(e => s.toast('⚠️ ' + e.message))}>{t('set.inviteBtn')}</button>
      </div>}

      {localMode ? (
        <div className="card form">
          <h2>📱 {t('local.title')}</h2>
          <p className="muted">{t('local.note')}</p>
          <button className="btn" onClick={copyBackup}>📋 {t('local.copy')}</button>
          <Field label={t('local.backup')} hint={t('local.backupHint')}>
            <textarea rows={3} value={backup} onChange={e => setBackup(e.target.value)} />
          </Field>
          <button className="btn" disabled={!backup.trim()} onClick={restore}>♻️ {t('local.restore')}</button>
          <button className="btn danger" onClick={wipe}>🗑️ {t('local.wipe')}</button>
        </div>
      ) : <button className="btn danger" onClick={() => supabase.auth.signOut()}>{t('signOut')}</button>}
    </>
  )
}
