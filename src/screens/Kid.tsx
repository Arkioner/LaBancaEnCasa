import { useMemo, useRef, useState } from 'react'
import { BankerSays, type Mood } from '../components/Banker'
import { BalanceChart } from '../components/Chart'
import { Field, Modal, MoneyInput, Seg } from '../components/ui'
import { useT } from '../lib/i18n'
import { getPrefs } from '../lib/prefs'
import { useStore } from '../lib/store'
import { rpc, supabase } from '../lib/supabase'
import type { Chore, Kid, Sched } from '../lib/types'
import { TX_ICON, dayOf, fmtDate, isoDow, nextPayday, shrinkPhoto, speak, weekdayName } from '../lib/util'

export function KidScreen({ kid, onExit }: { kid: Kid; onExit: () => void }) {
  const t = useT()
  const s = useStore()
  const lang = getPrefs().lang
  const [tab, setTab] = useState<'money' | 'chores'>('money')
  const [cheer, setCheer] = useState(false)
  const [moving, setMoving] = useState(false)

  const accounts = s.accounts.filter(a => a.kid_id === kid.id && !a.archived)
  const txs = s.tx.filter(x => x.kid_id === kid.id)
  const total = s.kidTotal(kid.id)
  // Tareas de hoy, más las de días anteriores que siguen en la lista (arrastre) si no se han hecho.
  const items = useMemo(() => s.schedule.filter(x => x.kid_id === kid.id &&
    (x.for_date === s.today || (x.carry_until >= s.today && (x.status === 'todo' || x.status === 'rejected')))),
    [s.schedule, s.today, kid.id])
  const todo = items.filter(x => x.status === 'todo' || x.status === 'rejected').length
  const rule = s.rules.find(r => r.kid_id === kid.id && r.active)
  const paidToday = txs.some(x => x.kind === 'allowance' && dayOf(x.created_at, s.family.timezone) === s.today)
  const goalDone = accounts.find(a => a.target_cents && (s.balances[a.id] ?? 0) >= a.target_cents)

  let mood: Mood = 'happy'
  let say: string
  if (cheer) { mood = 'cheer'; say = t('kid.wellDone', { name: kid.name }) }
  else if (paidToday) { mood = 'cheer'; say = t('kid.payday', { name: kid.name }) }
  else if (goalDone) { mood = 'cheer'; say = t('kid.goalDone', { goal: goalDone.name }) }
  else if (todo > 0) say = t('kid.todo', { name: kid.name, n: todo })
  else if (rule) {
    const d = nextPayday(rule, s.today)
    say = t('kid.nextPay', { name: kid.name, day: d === s.today ? t('today') : weekdayName(isoDow(d), lang), amount: s.money(rule.amount_cents) })
  } else say = t('kid.hello', { name: kid.name })

  const celebrate = () => { setCheer(true); window.setTimeout(() => setCheer(false), 4000) }

  return (
    <div className="screen kid" style={{ ['--kid' as string]: kid.color }}>
      <header className="top">
        <button className="btn small" onClick={onExit}>← {t('back')}</button>
        <h1><span className="avatar small">{kid.avatar}</span> {kid.name}</h1>
        <strong className="amount big">{s.money(total)}</strong>
      </header>
      <BankerSays text={say} mood={mood} size={130} />
      {cheer && <div className="confetti" aria-hidden>{[...'🎉⭐💛🪙✨🎊'].map((c, i) => <i key={i} style={{ left: `${8 + i * 16}%`, animationDelay: `${i * 0.12}s` }}>{c}</i>)}</div>}
      <Seg value={tab} onChange={setTab} options={[['money', `💰 ${t('kid.money')}`], ['chores', `📝 ${t('kid.chores')}${todo ? ` (${todo})` : ''}`]]} />

      {tab === 'money' ? (
        <>
          <div className="pots">
            {accounts.map(a => {
              const bal = s.balances[a.id] ?? 0
              const pct = a.target_cents ? Math.min(100, Math.round((bal / a.target_cents) * 100)) : null
              return (
                <div key={a.id} className={`pot pot-${a.kind}`}>
                  <span className="pot-emoji">{a.emoji}</span>
                  <strong>{a.name}</strong>
                  <span className="amount">{s.money(bal)}</span>
                  {pct !== null && (
                    <>
                      <div className="bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><i style={{ width: pct + '%' }} /></div>
                      <small>{pct >= 100 ? t('kid.goalReached') : t('kid.goalLeft', { amount: s.money(a.target_cents! - bal) })}</small>
                    </>
                  )}
                  {a.percent > 0 && <small>🔀 {t('kid.percent', { n: a.percent })}</small>}
                  {a.interest_pct > 0 && <small>📈 {t('kid.interest', { n: a.interest_pct })}</small>}
                </div>
              )
            })}
          </div>
          {accounts.length > 1 && <button className="btn" onClick={() => setMoving(true)}>🔁 {t('kid.move')}</button>}
          <BalanceChart total={total} txs={txs} label={t('chart.balance')} />
          <h2>{t('kid.history')}</h2>
          <ul className="list">
            {txs.slice(0, 25).map(x => (
              <li key={x.id}>
                <span className="li-icon">{TX_ICON[x.kind]}</span>
                <span className="grow">{x.note || t('tx.' + x.kind)}<small>{fmtDate(dayOf(x.created_at, s.family.timezone), lang)} · {s.accounts.find(a => a.id === x.account_id)?.name}</small></span>
                <strong className={x.amount_cents < 0 ? 'neg' : 'pos'}>{x.amount_cents > 0 ? '+' : ''}{s.money(x.amount_cents)}</strong>
              </li>
            ))}
            {!txs.length && <li className="muted">{t('kid.noHistory')}</li>}
          </ul>
        </>
      ) : (
        <ChoreList kid={kid} items={items} onDone={celebrate} />
      )}
      {moving && <MoveMoney kid={kid} onClose={() => setMoving(false)} />}
    </div>
  )
}

function ChoreList({ kid, items, onDone }: { kid: Kid; items: Sched[]; onDone: () => void }) {
  const t = useT()
  const s = useStore()
  const fileRef = useRef<HTMLInputElement>(null)
  const photoFor = useRef<Sched | null>(null)
  const [busy, setBusy] = useState('')
  const chore = (x: Sched) => s.chores.find(c => c.id === x.chore_id)!
  const key = (x: Sched) => x.chore_id + x.for_date

  const complete = async (x: Sched, photo?: string) => {
    setBusy(key(x))
    const ok = await s.act(() => rpc('lbc_complete_chore', { p_chore: x.chore_id, p_kid: kid.id, p_date: x.for_date, p_photo: photo ?? null }))
    setBusy('')
    if (ok) onDone()
  }
  const onPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    const x = photoFor.current
    e.target.value = ''
    if (!file || !x) return
    setBusy(key(x))
    try {
      const path = `${s.fid}/${x.chore_id}/${x.for_date}-${kid.id}-${Date.now()}.jpg`
      const { error } = await supabase.storage.from('lbc-photos').upload(path, await shrinkPhoto(file), { contentType: 'image/jpeg' })
      if (error) throw new Error(error.message)
      await complete(x, path)
    } catch (err) { s.toast('⚠️ ' + (err instanceof Error ? err.message : String(err))); setBusy('') }
  }
  const tap = (x: Sched, c: Chore) => {
    if (c.require_photo) { photoFor.current = x; fileRef.current?.click() } else complete(x)
  }

  const parts = [...s.dayParts.map(p => ({ id: p.id as string | null, label: `${p.emoji} ${p.name}` })), { id: null, label: `⭐ ${t('chore.anytime')}` }]
  if (!items.length) return <p className="empty">🌈 {t('kid.noChores')}</p>
  return (
    <>
      <input ref={fileRef} type="file" accept="image/*" capture="environment" hidden onChange={onPhoto} />
      {parts.map(p => {
        const group = items.filter(x => (chore(x)?.day_part_id ?? null) === p.id).sort((a, b) => chore(a).sort - chore(b).sort)
        if (!group.length) return null
        return (
          <section key={p.id ?? 'none'}>
            {(p.id || s.dayParts.length > 0) && <h2>{p.label}</h2>}
            <ul className="list chores">
              {group.map(x => {
                const c = chore(x)
                const open = x.status === 'todo' || x.status === 'rejected'
                return (
                  <li key={key(x)} className={`chore st-${x.status}`}>
                    <span className="li-icon big">{c.emoji}</span>
                    <span className="grow">
                      <strong>{c.title}</strong>
                      {c.description && <small>{c.description}</small>}
                      <span className="chips">
                        {c.reward_cents > 0 && <i className="chip gold">🪙 {s.money(c.reward_cents)}</i>}
                        {c.type === 'grabs' && <i className="chip">🙋 {t('chore.grabs')}</i>}
                        {x.for_date < s.today && <i className="chip warn">⏰ {t('chore.carried')}</i>}
                        {x.status === 'rejected' && <i className="chip warn">🔁 {t('chore.redo')}</i>}
                      </span>
                    </span>
                    <button className="icon-btn" aria-label={t('readAloud')} onClick={() => speak(`${c.title}. ${c.description ?? ''}`, getPrefs().lang)}>🔊</button>
                    {open ? (
                      <button className="btn primary done-btn" disabled={busy === key(x)} onClick={() => tap(x, c)}>{c.require_photo ? '📷' : '✓'} {t('chore.done')}</button>
                    ) : x.status === 'done' ? (
                      <button className="btn small" disabled={busy === key(x)} title={t('chore.undo')}
                        onClick={() => s.act(() => rpc('lbc_undo_completion', { p_id: x.completion_id }))}>⏳ {t('chore.waiting')}</button>
                    ) : <span className="check" aria-label={t('chore.approved')}>✅</span>}
                  </li>
                )
              })}
            </ul>
          </section>
        )
      })}
    </>
  )
}

function MoveMoney({ kid, onClose }: { kid: Kid; onClose: () => void }) {
  const t = useT()
  const s = useStore()
  const accounts = s.accounts.filter(a => a.kid_id === kid.id && !a.archived)
  const [from, setFrom] = useState(accounts[0].id)
  const [to, setTo] = useState(accounts[1].id)
  const [cents, setCents] = useState<number | null>(null)
  const go = async () => {
    if (await s.act(() => rpc('lbc_transfer', { p_from: from, p_to: to, p_amount: cents }), '🔁 ' + t('kid.moved'))) onClose()
  }
  const opts = accounts.map(a => <option key={a.id} value={a.id}>{a.emoji} {a.name} ({s.money(s.balances[a.id] ?? 0)})</option>)
  return (
    <Modal title={t('kid.move')} onClose={onClose}>
      <div className="form">
        <Field label={t('from')}><select value={from} onChange={e => setFrom(e.target.value)}>{opts}</select></Field>
        <Field label={t('to')}><select value={to} onChange={e => setTo(e.target.value)}>{opts}</select></Field>
        <Field label={t('amount')}><MoneyInput cents={cents} onChange={setCents} /></Field>
        <button className="btn primary" disabled={!cents || from === to} onClick={go}>{t('kid.move')}</button>
      </div>
    </Modal>
  )
}
