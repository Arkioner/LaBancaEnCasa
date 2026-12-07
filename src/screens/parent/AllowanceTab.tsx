import { useState } from 'react'
import { Field, MoneyInput, Seg, Toggle } from '../../components/ui'
import { useT } from '../../lib/i18n'
import { getPrefs } from '../../lib/prefs'
import { useStore } from '../../lib/store'
import type { Kid, Rule } from '../../lib/types'
import { fmtDate, nextPayday, weekdayName } from '../../lib/util'
import { save } from './common'

export function AllowanceTab() {
  const t = useT()
  const s = useStore()
  if (!s.kids.length) return <p className="empty">{t('home.noKids')}</p>
  return <>{s.kids.map(k => <RuleCard key={k.id} kid={k} rule={s.rules.find(r => r.kid_id === k.id)} />)}</>
}

function RuleCard({ kid, rule }: { kid: Kid; rule?: Rule }) {
  const t = useT()
  const s = useStore()
  const lang = getPrefs().lang
  const [r, setR] = useState<Partial<Rule>>(rule ?? { amount_cents: 0, period: 'weekly', weekday: 6, monthday: 1, auto_approve: true, mode: 'fixed', active: true })
  const set = (p: Partial<Rule>) => setR(prev => ({ ...prev, ...p }))
  const submit = () => s.act(() => save('lbc_allowance_rules', {
    ...(rule ? { id: rule.id } : { start_date: s.today }),
    family_id: s.fid, kid_id: kid.id, amount_cents: r.amount_cents, period: r.period, weekday: r.weekday,
    monthday: r.monthday, auto_approve: r.auto_approve, mode: r.mode, active: r.active,
  }), '✓ ' + t('saved'))

  return (
    <div className="card form">
      <h2><span className="avatar small" style={{ background: kid.color }}>{kid.avatar}</span> {kid.name}</h2>
      {rule?.active && <p className="muted">{t('allow.next', { date: fmtDate(nextPayday(rule, s.today), lang, { weekday: 'long', day: 'numeric', month: 'long' }) })}</p>}
      <div className="row">
        <Field label={t('amount')}><MoneyInput cents={r.amount_cents || null} onChange={c => set({ amount_cents: c ?? 0 })} /></Field>
        <Field label={t('allow.period')}>
          <Seg value={r.period!} onChange={period => set({ period })} options={[['daily', t('period.daily')], ['weekly', t('period.weekly')], ['monthly', t('period.monthly')]]} />
        </Field>
      </div>
      {r.period === 'weekly' && (
        <Field label={t('allow.weekday')}>
          <select value={r.weekday} onChange={e => set({ weekday: +e.target.value })}>
            {[1, 2, 3, 4, 5, 6, 7].map(d => <option key={d} value={d}>{weekdayName(d, lang)}</option>)}
          </select>
        </Field>
      )}
      {r.period === 'monthly' && (
        <Field label={t('allow.monthday')} hint={t('allow.monthdayHint')}>
          <input type="number" min={1} max={31} value={r.monthday} onChange={e => set({ monthday: Math.min(31, Math.max(1, +e.target.value || 1)) })} />
        </Field>
      )}
      <Field label={t('allow.mode')} hint={t('allow.modeHint.' + r.mode)}>
        <Seg value={r.mode!} onChange={mode => set({ mode })} options={[['fixed', t('allow.fixed')], ['required', t('allow.required')], ['proportional', t('allow.proportional')]]} />
      </Field>
      <Toggle label={t('allow.auto')} checked={!!r.auto_approve} onChange={auto_approve => set({ auto_approve })} />
      <Toggle label={t('active')} checked={!!r.active} onChange={active => set({ active })} />
      <button className="btn primary" disabled={!r.amount_cents} onClick={submit}>{t('save')}</button>
    </div>
  )
}
