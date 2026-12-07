import { useCallback, useEffect, useState } from 'react'
import { BalanceChart } from '../../components/Chart'
import { Field, MoneyInput, Seg, Toggle } from '../../components/ui'
import { useT } from '../../lib/i18n'
import { getPrefs } from '../../lib/prefs'
import { useStore } from '../../lib/store'
import { q, rpc, supabase } from '../../lib/supabase'
import type { Tx } from '../../lib/types'
import { TX_ICON, dayOf, fmtDate } from '../../lib/util'

const PAGE = 200

export function MoneyTab() {
  const t = useT()
  const s = useStore()
  const [kidId, setKidId] = useState(s.kids[0]?.id ?? '')
  const accounts = s.accounts.filter(a => a.kid_id === kidId && !a.archived)
  const [accId, setAccId] = useState('')
  const [kind, setKind] = useState<'gift' | 'spend' | 'correction'>('gift')
  const [minus, setMinus] = useState(false)
  const [cents, setCents] = useState<number | null>(null)
  const [note, setNote] = useState('')
  const [formKey, setFormKey] = useState(0)
  const [rows, setRows] = useState<Tx[]>([])
  const [more, setMore] = useState(false)
  const account = accounts.find(a => a.id === accId) ?? accounts[0]

  // Historial completo, por páginas: no depende de los últimos movimientos que guarda el almacén.
  const load = useCallback(async (offset: number) => {
    if (!kidId) return
    const page = await q<Tx[]>(supabase.from('lbc_transactions').select('*').eq('kid_id', kidId)
      .order('created_at', { ascending: false }).range(offset, offset + PAGE - 1))
    setRows(prev => (offset ? [...prev, ...page] : page))
    setMore(page.length === PAGE)
  }, [kidId])
  useEffect(() => { load(0).catch(() => {}) }, [load, s.tx])

  const add = async () => {
    const amount = kind === 'correction' && minus ? -cents! : cents!
    const ok = await s.act(() => rpc('lbc_add_money', { p_account: account.id, p_amount: amount, p_kind: kind, p_note: note.trim() || null }), '✓ ' + t('saved'))
    if (ok) { setCents(null); setNote(''); setFormKey(k => k + 1) }
  }

  if (!s.kids.length) return <p className="empty">{t('home.noKids')}</p>
  return (
    <>
      <Seg value={kidId} options={s.kids.map(k => [k.id, `${k.avatar} ${k.name}`])} onChange={setKidId} />
      <div className="pots compact">
        {accounts.map(a => <div key={a.id} className="pot"><span>{a.emoji} {a.name}</span><strong>{s.money(s.balances[a.id] ?? 0)}</strong></div>)}
      </div>
      <div className="card form" key={formKey}>
        <h2>{t('money.add')}</h2>
        <Seg value={kind} onChange={setKind} options={[['gift', `🎁 ${t('money.income')}`], ['spend', `🛍️ ${t('money.spend')}`], ['correction', `✏️ ${t('tx.correction')}`]]} />
        <div className="row">
          <Field label={t('account')}>
            <select value={account?.id} onChange={e => setAccId(e.target.value)}>{accounts.map(a => <option key={a.id} value={a.id}>{a.emoji} {a.name}</option>)}</select>
          </Field>
          <Field label={t('amount')}><MoneyInput cents={null} onChange={setCents} /></Field>
        </div>
        {kind === 'correction' && <Toggle label={t('money.subtract')} checked={minus} onChange={setMinus} />}
        <Field label={t('note')}><input value={note} onChange={e => setNote(e.target.value)} maxLength={80} /></Field>
        <button className="btn primary" disabled={!cents || !account} onClick={add}>{t('save')}</button>
      </div>
      <h2>{t('money.ledger')}</h2>
      <BalanceChart total={s.kidTotal(kidId)} txs={rows} label={t('chart.balance')} />
      <ul className="list">
        {rows.map(x => (
          <li key={x.id}>
            <span className="li-icon">{TX_ICON[x.kind]}</span>
            <span className="grow">{x.note || t('tx.' + x.kind)}
              <small>{fmtDate(dayOf(x.created_at, s.family.timezone), getPrefs().lang, { day: 'numeric', month: 'short', year: 'numeric' })} · {t('tx.' + x.kind)} · {s.accounts.find(a => a.id === x.account_id)?.name}</small>
            </span>
            <strong className={x.amount_cents < 0 ? 'neg' : 'pos'}>{x.amount_cents > 0 ? '+' : ''}{s.money(x.amount_cents)}</strong>
          </li>
        ))}
        {!rows.length && <li className="muted">{t('kid.noHistory')}</li>}
      </ul>
      {more && <button className="btn" onClick={() => load(rows.length)}>{t('money.more')}</button>}
    </>
  )
}
