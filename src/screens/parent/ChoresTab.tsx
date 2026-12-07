import { useState } from 'react'
import { CHORE_EMOJIS, EmojiPick, Field, Modal, MoneyInput, Seg, Toggle, Weekdays } from '../../components/ui'
import { useT } from '../../lib/i18n'
import { getPrefs } from '../../lib/prefs'
import { useStore } from '../../lib/store'
import { q, supabase } from '../../lib/supabase'
import type { Chore } from '../../lib/types'
import { fmtDate, weekdayName } from '../../lib/util'
import { move, remove, save } from './common'

export function ChoresTab() {
  const t = useT()
  const s = useStore()
  const lang = getPrefs().lang
  const [edit, setEdit] = useState<Chore | 'new' | null>(null)
  const when = (c: Chore) =>
    c.recurrence === 'once' ? (c.due_date ? fmtDate(c.due_date, lang) : '—')
    : c.recurrence === 'weekly' ? c.weekdays.map(d => weekdayName(d, lang, 'short')).join(' ')
    : c.recurrence === 'monthly' ? t('chores.dayN', { n: c.monthday ?? 1 })
    : t('period.daily')
  return (
    <>
      <ul className="list">
        {s.chores.map((c, i) => {
          const kids = s.choreKids.filter(ck => ck.chore_id === c.id).map(ck => s.kids.find(k => k.id === ck.kid_id)?.avatar).join('')
          return (
            <li key={c.id} className={c.active ? '' : 'off'}>
              <span className="li-icon">{c.emoji}</span>
              <span className="grow">{c.title}
                <small>
                  {kids || '—'} · {when(c)} · {t('chores.type.' + c.type)}
                  {c.reward_cents > 0 ? ` · 🪙 ${s.money(c.reward_cents)}` : ''}{c.rotation !== 'none' ? ' · 🔄' : ''}{c.require_photo ? ' · 📷' : ''}{c.reminder_time ? ` · 🔔 ${c.reminder_time.slice(0, 5)}` : ''}
                </small>
              </span>
              <button className="btn small" disabled={i === 0} onClick={() => s.act(() => move('lbc_chores', s.chores, i, -1))}>↑</button>
              <button className="btn small" disabled={i === s.chores.length - 1} onClick={() => s.act(() => move('lbc_chores', s.chores, i, 1))}>↓</button>
              <button className="btn small" onClick={() => setEdit(c)}>✏️</button>
            </li>
          )
        })}
        {!s.chores.length && <li className="muted">{t('chores.none')}</li>}
      </ul>
      <button className="btn primary" disabled={!s.kids.length} onClick={() => setEdit('new')}>＋ {t('chores.add')}</button>
      {edit && <ChoreEditor chore={edit === 'new' ? undefined : edit} onClose={() => setEdit(null)} />}
    </>
  )
}

function ChoreEditor({ chore, onClose }: { chore?: Chore; onClose: () => void }) {
  const t = useT()
  const s = useStore()
  const [c, setC] = useState<Partial<Chore>>(chore ?? {
    title: '', description: '', emoji: '🧹', type: 'required', reward_cents: 0, weight: 1, recurrence: 'daily',
    weekdays: [1, 2, 3, 4, 5], monthday: 1, due_date: s.today, rotation: 'none', carry_days: 0, require_photo: false,
    reminder_time: null, active: true, home_id: null, day_part_id: null,
  })
  // El orden en que se marcan los niños es el orden de los turnos.
  const [kidIds, setKidIds] = useState<string[]>(chore ? s.choreKids.filter(ck => ck.chore_id === chore.id).map(ck => ck.kid_id) : s.kids.length === 1 ? [s.kids[0].id] : [])
  const set = (p: Partial<Chore>) => setC(prev => ({ ...prev, ...p }))

  const submit = async () => {
    const ok = await s.act(async () => {
      const { id } = await save('lbc_chores', {
        ...(chore ? { id: chore.id } : { sort: s.chores.length, start_date: s.today }),
        family_id: s.fid, title: c.title!.trim(), description: c.description?.trim() || null, emoji: c.emoji, type: c.type,
        reward_cents: c.type === 'required' ? 0 : c.reward_cents ?? 0, weight: c.weight, recurrence: c.recurrence,
        weekdays: c.weekdays, monthday: c.monthday, due_date: c.recurrence === 'once' ? c.due_date : null,
        rotation: kidIds.length > 1 && c.type !== 'grabs' ? c.rotation : 'none', carry_days: c.carry_days,
        require_photo: c.require_photo, reminder_time: c.reminder_time || null, active: c.active,
        home_id: c.home_id || null, day_part_id: c.day_part_id || null,
      })
      await q(supabase.from('lbc_chore_kids').delete().eq('chore_id', id))
      await q(supabase.from('lbc_chore_kids').insert(kidIds.map((kid_id, position) => ({ chore_id: id, kid_id, position }))))
    }, '✓ ' + t('saved'))
    if (ok) onClose()
  }
  const del = async () => {
    if (window.confirm(t('chores.confirmDelete')) && await s.act(() => remove('lbc_chores', chore!.id))) onClose()
  }
  const period: ['daily' | 'weekly' | 'monthly', string][] = [['daily', t('period.daily')], ['weekly', t('period.weekly')], ['monthly', t('period.monthly')]]
  const valid = c.title?.trim() && kidIds.length > 0 && (c.recurrence !== 'weekly' || c.weekdays!.length > 0) && (c.recurrence !== 'once' || c.due_date)

  return (
    <Modal title={chore ? chore.title : t('chores.add')} onClose={onClose}>
      <div className="form">
        <Field label={t('chores.title')}><input value={c.title} maxLength={40} onChange={e => set({ title: e.target.value })} /></Field>
        <Field label={t('chores.desc')}><input value={c.description ?? ''} maxLength={120} onChange={e => set({ description: e.target.value })} /></Field>
        <EmojiPick value={c.emoji!} options={CHORE_EMOJIS} onChange={emoji => set({ emoji })} />

        <Field label={t('chores.who')} hint={kidIds.length > 1 ? t('chores.whoHint') : undefined}>
          <div className="seg">
            {s.kids.map(k => {
              const pos = kidIds.indexOf(k.id)
              return <button key={k.id} type="button" aria-pressed={pos >= 0} className={pos >= 0 ? 'on' : ''}
                onClick={() => setKidIds(pos >= 0 ? kidIds.filter(x => x !== k.id) : [...kidIds, k.id])}>{k.avatar} {k.name}{pos >= 0 && kidIds.length > 1 ? ` · ${pos + 1}` : ''}</button>
            })}
          </div>
        </Field>

        <Field label={t('chores.typeLabel')} hint={t('chores.typeHint.' + c.type)}>
          <Seg value={c.type!} onChange={type => set({ type })} options={[['required', t('chores.type.required')], ['reward', t('chores.type.reward')], ['grabs', t('chores.type.grabs')]]} />
        </Field>
        {c.type === 'required'
          ? <Field label={t('chores.weight')} hint={t('chores.weightHint')}><Seg value={String(c.weight)} onChange={w => set({ weight: +w })} options={[['1', '★'], ['2', '★★'], ['3', '★★★']]} /></Field>
          : <Field label={t('chores.reward')}><MoneyInput cents={c.reward_cents || null} onChange={v => set({ reward_cents: v ?? 0 })} /></Field>}

        <Field label={t('chores.when')}>
          <Seg value={c.recurrence!} onChange={recurrence => set({ recurrence })} options={[['once', t('chores.once')], ...period]} />
        </Field>
        {c.recurrence === 'once' && <Field label={t('date')}><input type="date" value={c.due_date ?? ''} onChange={e => set({ due_date: e.target.value })} /></Field>}
        {c.recurrence === 'weekly' && <Weekdays value={c.weekdays!} onChange={weekdays => set({ weekdays })} />}
        {c.recurrence === 'monthly' && <Field label={t('allow.monthday')}><input type="number" min={1} max={31} value={c.monthday ?? 1} onChange={e => set({ monthday: Math.min(31, Math.max(1, +e.target.value || 1)) })} /></Field>}

        {kidIds.length > 1 && c.type !== 'grabs' && (
          <Field label={t('chores.rotation')} hint={t('chores.rotationHint')}>
            <Seg value={c.rotation!} onChange={rotation => set({ rotation })} options={[['none', t('chores.rotNone')], ...period]} />
          </Field>
        )}
        <div className="row">
          {s.dayParts.length > 0 && (
            <Field label={t('chores.part')}>
              <select value={c.day_part_id ?? ''} onChange={e => set({ day_part_id: e.target.value || null })}>
                <option value="">—</option>{s.dayParts.map(p => <option key={p.id} value={p.id}>{p.emoji} {p.name}</option>)}
              </select>
            </Field>
          )}
          {s.homes.length > 0 && (
            <Field label={t('chores.home')}>
              <select value={c.home_id ?? ''} onChange={e => set({ home_id: e.target.value || null })}>
                <option value="">{t('chores.anyHome')}</option>{s.homes.map(h => <option key={h.id} value={h.id}>🏠 {h.name}</option>)}
              </select>
            </Field>
          )}
        </div>
        <div className="row">
          <Field label={t('chores.carry')} hint={t('chores.carryHint')}>
            <input type="number" min={0} max={14} value={c.carry_days} onChange={e => set({ carry_days: Math.min(14, Math.max(0, +e.target.value || 0)) })} />
          </Field>
          <Field label={t('chores.reminder')} hint={t('chores.reminderHint')}>
            <input type="time" value={c.reminder_time?.slice(0, 5) ?? ''} onChange={e => set({ reminder_time: e.target.value || null })} />
          </Field>
        </div>
        <Toggle label={`📷 ${t('chores.photo')}`} checked={!!c.require_photo} onChange={require_photo => set({ require_photo })} />
        <Toggle label={t('active')} checked={!!c.active} onChange={active => set({ active })} />
        <button className="btn primary" disabled={!valid} onClick={submit}>{t('save')}</button>
        {chore && <button className="btn danger" onClick={del}>🗑️ {t('delete')}</button>}
      </div>
    </Modal>
  )
}
