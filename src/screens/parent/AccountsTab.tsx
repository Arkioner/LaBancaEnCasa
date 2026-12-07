import { useState } from 'react'
import { EmojiPick, Field, GOAL_EMOJIS, Modal, MoneyInput, Seg } from '../../components/ui'
import { useT } from '../../lib/i18n'
import { useStore } from '../../lib/store'
import type { Account, AccountKind, Kid } from '../../lib/types'
import { save } from './common'

export function AccountsTab() {
  const t = useT()
  const s = useStore()
  const [edit, setEdit] = useState<{ kid: Kid; acc?: Account } | null>(null)
  if (!s.kids.length) return <p className="empty">{t('home.noKids')}</p>
  return (
    <>
      <p className="muted">{t('acc.intro')}</p>
      {s.kids.map(k => {
        const list = s.accounts.filter(a => a.kid_id === k.id && !a.archived)
        const pct = list.reduce((n, a) => n + a.percent, 0)
        return (
          <div className="card" key={k.id}>
            <h2><span className="avatar small" style={{ background: k.color }}>{k.avatar}</span> {k.name}</h2>
            <ul className="list">
              {list.map(a => (
                <li key={a.id}>
                  <span className="li-icon">{a.emoji}</span>
                  <span className="grow">{a.name}
                    <small>
                      {t('acc.kind.' + a.kind)} · {s.money(s.balances[a.id] ?? 0)}
                      {a.target_cents ? ` · 🎯 ${s.money(a.target_cents)}` : ''}{a.percent ? ` · 🔀 ${a.percent}%` : ''}{a.interest_pct > 0 ? ` · 📈 ${a.interest_pct}%` : ''}
                    </small>
                  </span>
                  <button className="btn small" onClick={() => setEdit({ kid: k, acc: a })}>✏️</button>
                </li>
              ))}
            </ul>
            <p className={pct > 100 ? 'error' : 'muted'}>{pct > 100 ? t('acc.over') : t('acc.rest', { n: 100 - pct })}</p>
            <button className="btn" onClick={() => setEdit({ kid: k })}>＋ {t('acc.add')}</button>
          </div>
        )
      })}
      {edit && <AccountEditor kid={edit.kid} acc={edit.acc} onClose={() => setEdit(null)} />}
    </>
  )
}

function AccountEditor({ kid, acc, onClose }: { kid: Kid; acc?: Account; onClose: () => void }) {
  const t = useT()
  const s = useStore()
  const [a, setA] = useState<Partial<Account>>(acc ?? { kind: 'goal', name: '', emoji: '🎯', target_cents: null, percent: 0, interest_pct: 0 })
  const set = (p: Partial<Account>) => setA(prev => ({ ...prev, ...p }))
  const base = acc?.kind === 'spend' || acc?.kind === 'save' // las dos cuentas de serie no cambian de tipo ni se archivan
  const submit = async (archived = false) => {
    const ok = await s.act(() => save('lbc_accounts', {
      ...(acc ? { id: acc.id } : { sort: 10 + s.accounts.length }),
      family_id: s.fid, kid_id: kid.id, kind: a.kind, name: a.name!.trim(), emoji: a.emoji,
      target_cents: a.kind === 'goal' ? a.target_cents : null, percent: a.percent, interest_pct: a.interest_pct, archived,
    }), '✓ ' + t('saved'))
    if (ok) onClose()
  }
  const empty = acc ? (s.balances[acc.id] ?? 0) === 0 : true
  return (
    <Modal title={`${kid.avatar} ${acc ? acc.name : t('acc.add')}`} onClose={onClose}>
      <div className="form">
        {!base && <Seg value={a.kind as AccountKind} onChange={kind => set({ kind })} options={[['goal', `🎯 ${t('acc.kind.goal')}`], ['extra', `💰 ${t('acc.kind.extra')}`]]} />}
        <Field label={t('name')}><input value={a.name} maxLength={30} onChange={e => set({ name: e.target.value })} /></Field>
        <EmojiPick value={a.emoji!} options={GOAL_EMOJIS} onChange={emoji => set({ emoji })} />
        {a.kind === 'goal' && <Field label={t('acc.target')}><MoneyInput cents={a.target_cents ?? null} onChange={target_cents => set({ target_cents })} /></Field>}
        <div className="row">
          <Field label={t('acc.percent')} hint={t('acc.percentHint')}>
            <input type="number" min={0} max={100} value={a.percent} onChange={e => set({ percent: Math.min(100, Math.max(0, +e.target.value || 0)) })} />
          </Field>
          <Field label={t('acc.interest')} hint={t('acc.interestHint')}>
            <input type="number" min={0} max={100} step={0.5} value={a.interest_pct} onChange={e => set({ interest_pct: Math.min(100, Math.max(0, +e.target.value || 0)) })} />
          </Field>
        </div>
        <button className="btn primary" disabled={!a.name?.trim() || (a.kind === 'goal' && !a.target_cents)} onClick={() => submit()}>{t('save')}</button>
        {acc && !base && <button className="btn danger" disabled={!empty} title={empty ? '' : t('acc.archiveHint')} onClick={() => submit(true)}>🗄️ {t('acc.archive')}</button>}
        {acc && !base && !empty && <small className="muted">{t('acc.archiveHint')}</small>}
      </div>
    </Modal>
  )
}
