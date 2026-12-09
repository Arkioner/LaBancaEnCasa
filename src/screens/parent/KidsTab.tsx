import { useState } from 'react'
import { Avatar } from '../../components/Avatar'
import { AVATARS, COLORS, EmojiPick, Field, Modal } from '../../components/ui'
import { useT } from '../../lib/i18n'
import { useStore } from '../../lib/store'
import { rpc, supabase } from '../../lib/supabase'
import { shrinkPhoto } from '../../lib/util'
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
            <Avatar kid={k} small />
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
  const [photo, setPhoto] = useState(kid?.avatar_path ?? null)
  const [uploading, setUploading] = useState(false)

  const pick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setUploading(true)
    try {
      const path = `${s.fid}/avatars/${crypto.randomUUID()}.jpg`
      const { error } = await supabase.storage.from('lbc-photos').upload(path, await shrinkPhoto(file, 400), { contentType: 'image/jpeg' })
      if (error) throw new Error(error.message)
      setPhoto(path)
    } catch (err) { s.toast('⚠️ ' + (err instanceof Error ? err.message : String(err))) }
    setUploading(false)
  }

  const submit = async () => {
    const ok = await s.act(async () => {
      const id = kid
        ? (await save('lbc_kids', { id: kid.id, family_id: s.fid, name: name.trim(), avatar, color, avatar_path: photo })).id
        : await rpc<string>('lbc_add_kid', { fid: s.fid, p_name: name.trim(), p_avatar: avatar, p_color: color, p_spend: t('acc.spendName'), p_save: t('acc.saveName') })
      if (!kid && photo) await save('lbc_kids', { id, family_id: s.fid, name: name.trim(), avatar_path: photo })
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
        <div className="row center">
          <Avatar kid={{ avatar, color, avatar_path: photo }} />
          <div className="form">
            <label className="btn small">📷 {uploading ? '…' : t('kids.photo')}<input type="file" accept="image/*" hidden disabled={uploading} onChange={pick} /></label>
            {photo && <button className="btn small" onClick={() => setPhoto(null)}>{t('kids.photoRemove')}</button>}
          </div>
        </div>
        <EmojiPick value={avatar} options={AVATARS} onChange={setAvatar} />
        <div className="emoji-pick colors">
          {COLORS.map(c => <button key={c} type="button" aria-pressed={c === color} className={c === color ? 'on' : ''} style={{ background: c }} onClick={() => setColor(c)} aria-label={c} />)}
        </div>
        <Field label={t('kids.pin')} hint={kid?.has_pin ? t('kids.pinSet') : t('kids.pinHint')}>
          <input inputMode="numeric" maxLength={4} value={pin} placeholder="••••" onChange={e => setPin(e.target.value.replace(/\D/g, ''))} />
        </Field>
        {kid?.has_pin && <button className="btn" onClick={() => s.act(() => rpc('lbc_set_kid_pin', { p_kid: kid.id, p_pin: '' }), '✓ ' + t('saved')).then(ok => ok && onClose())}>{t('kids.pinRemove')}</button>}
        <button className="btn primary" disabled={uploading || !name.trim() || (pin.length > 0 && pin.length < 4)} onClick={submit}>{t('save')}</button>
        {kid && <button className="btn danger" onClick={del}>🗑️ {t('delete')}</button>}
      </div>
    </Modal>
  )
}
