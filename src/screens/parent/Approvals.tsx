import { useState } from 'react'
import { Modal, MoneyInput } from '../../components/ui'
import { useT } from '../../lib/i18n'
import { getPrefs } from '../../lib/prefs'
import { useStore } from '../../lib/store'
import { rpc, supabase } from '../../lib/supabase'
import type { Payment } from '../../lib/types'
import { fmtDate } from '../../lib/util'

export function Approvals() {
  const t = useT()
  const s = useStore()
  const lang = getPrefs().lang
  const [photo, setPhoto] = useState('')
  const kid = (id: string) => s.kids.find(k => k.id === id)
  const done = s.schedule.filter(x => x.status === 'done')

  const showPhoto = async (path: string) => {
    const { data, error } = await supabase.storage.from('lbc-photos').createSignedUrl(path, 300)
    if (error) s.toast('⚠️ ' + error.message); else setPhoto(data.signedUrl)
  }

  return (
    <>
      <h2>📅 {t('appr.allowance')}</h2>
      <ul className="list">
        {s.payments.map(p => <PaymentRow key={p.id} p={p} />)}
        {!s.payments.length && <li className="muted">{t('appr.none')}</li>}
      </ul>
      <h2>🧹 {t('appr.chores')}</h2>
      <ul className="list">
        {done.map(x => {
          const c = s.chores.find(c => c.id === x.chore_id)
          return (
            <li key={x.completion_id}>
              <span className="li-icon">{kid(x.kid_id)?.avatar}</span>
              <span className="grow">{c?.emoji} {c?.title}
                <small>{kid(x.kid_id)?.name} · {fmtDate(x.for_date, lang)}{c && c.reward_cents > 0 ? ` · 🪙 ${s.money(c.reward_cents)}` : ''}</small>
              </span>
              {x.photo_path && <button className="btn small" onClick={() => showPhoto(x.photo_path!)}>📷 {t('appr.photo')}</button>}
              <button className="btn small" onClick={() => s.act(() => rpc('lbc_review_completion', { p_id: x.completion_id, p_approve: false }))}>✕</button>
              <button className="btn small primary" onClick={() => s.act(() => rpc('lbc_review_completion', { p_id: x.completion_id, p_approve: true }))}>✓ {t('approve')}</button>
            </li>
          )
        })}
        {!done.length && <li className="muted">{t('appr.none')}</li>}
      </ul>
      {photo && <Modal title={t('appr.photo')} onClose={() => setPhoto('')}><img className="photo" src={photo} alt="" /></Modal>}
    </>
  )
}

function PaymentRow({ p }: { p: Payment }) {
  const t = useT()
  const s = useStore()
  const k = s.kids.find(k => k.id === p.kid_id)
  const [cents, setCents] = useState<number | null>(p.amount_cents)
  const review = (ok: boolean) => s.act(() => rpc('lbc_review_allowance', { p_payment: p.id, p_approve: ok, p_amount: ok ? cents : null }))
  return (
    <li>
      <span className="li-icon">{k?.avatar}</span>
      <span className="grow">{k?.name}
        <small>{fmtDate(p.period_date, getPrefs().lang)}{p.amount_cents !== p.full_cents ? ` · ${t('appr.ofFull', { full: s.money(p.full_cents) })}` : ''}</small>
      </span>
      <span className="narrow"><MoneyInput cents={p.amount_cents} onChange={setCents} /></span>
      <button className="btn small" onClick={() => review(false)}>✕</button>
      <button className="btn small primary" disabled={cents === null} onClick={() => review(true)}>✓ {t('approve')}</button>
    </li>
  )
}
