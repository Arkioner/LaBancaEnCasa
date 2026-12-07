import { useState } from 'react'
import { AVATARS, COLORS, EmojiPick, Field, Modal } from '../../components/ui'
import { useT } from '../../lib/i18n'
import { useStore } from '../../lib/store'
import { rpc } from '../../lib/supabase'
import type { Kid } from '../../lib/types'
import { move, remove, save } from './common'

export function KidsTab() {
  const t = useT()
  const s = useStore()
  const [edit, setEdit] = useState<Kid | 'new' | null>(null)
  return (
    <>
      <ul className="list">
        {s.kids.map((k, i) => (
          <li key={k.id}>
            <span className="avatar small" style={{ background: k.color }}>{k.avatar}</span>
            <span className="grow">{k.name}<small>{s.money(s.kidTotal(k.id))}{k.has_pin ? ' · 🔑' : ''}</small></span>
            <button className="btn small" disabled={i === 0} onClick={() => s.act(() => move('lbc_kids', s.kids, i, -1))}>↑</button>
            <button className="btn small" disabled={i === s.kids.length - 1} onClick={() => s.act(() => move('lbc_kids', s.kids, i, 1))}>↓</button>
            <button className="btn small" onClick={() => setEdit(k)}>✏️</button>
          </li>
        ))}
        {!s.kids.length && <li className="muted">{t('kids.none')}</li>}
      </ul>
      <button className="btn primary" onClick={() => setEdit('new')}>＋ {t('kids.add')}</button>
      {edit && <KidEditor kid={edit === 'new' ? undefined : edit} onClose={() => setEdit(null)} />}
    </>
  )
}

function KidEditor({ kid, onClose }: { kid?: Kid; onClose: () => void }) {
  const t = useT()
  const s = useStore()
  const [name, setName] = useState(kid?.name ?? '')
  const [avatar, setAvatar] = useState(kid?.avatar ?? AVATARS[s.kids.length % AVATARS.length])
  const [color, setColor] = useState(kid?.color ?? COLORS[s.kids.length % COLORS.length])
  const [pin, setPin] = useState('')

  const submit = async () => {
    const ok = await s.act(async () => {
      const id = kid
        ? (await save('lbc_kids', { id: kid.id, family_id: s.fid, name: name.trim(), avatar, color })).id
        : await rpc<string>('lbc_add_kid', { fid: s.fid, p_name: name.trim(), p_avatar: avatar, p_color: color, p_spend: t('acc.spendName'), p_save: t('acc.saveName') })
      if (pin) await rpc('lbc_set_kid_pin', { p_kid: id, p_pin: pin })
    }, '✓ ' + t('saved'))
    if (ok) onClose()
  }
  const del = async () => {
    if (!window.confirm(t('kids.confirmDelete', { name: kid!.name }))) return
    if (await s.act(() => remove('lbc_kids', kid!.id))) onClose()
  }
  return (
    <Modal title={kid ? kid.name : t('kids.add')} onClose={onClose}>
      <div className="form">
        <Field label={t('name')} hint={t('kids.nameHint')}><input value={name} maxLength={20} onChange={e => setName(e.target.value)} /></Field>
        <EmojiPick value={avatar} options={AVATARS} onChange={setAvatar} />
        <div className="emoji-pick colors">
          {COLORS.map(c => <button key={c} type="button" aria-pressed={c === color} className={c === color ? 'on' : ''} style={{ background: c }} onClick={() => setColor(c)} aria-label={c} />)}
        </div>
        <Field label={t('kids.pin')} hint={kid?.has_pin ? t('kids.pinSet') : t('kids.pinHint')}>
          <input inputMode="numeric" maxLength={4} value={pin} placeholder="••••" onChange={e => setPin(e.target.value.replace(/\D/g, ''))} />
        </Field>
        {kid?.has_pin && <button className="btn" onClick={() => s.act(() => rpc('lbc_set_kid_pin', { p_kid: kid.id, p_pin: '' }), '✓ ' + t('saved')).then(ok => ok && onClose())}>{t('kids.pinRemove')}</button>}
        <button className="btn primary" disabled={!name.trim() || (pin.length > 0 && pin.length < 4)} onClick={submit}>{t('save')}</button>
        {kid && <button className="btn danger" onClick={del}>🗑️ {t('delete')}</button>}
      </div>
    </Modal>
  )
}
