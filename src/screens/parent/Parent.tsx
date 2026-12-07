import { useState } from 'react'
import { useT } from '../../lib/i18n'
import { useStore } from '../../lib/store'
import { Approvals } from './Approvals'
import { MoneyTab } from './MoneyTab'
import { AllowanceTab } from './AllowanceTab'
import { AccountsTab } from './AccountsTab'
import { ChoresTab } from './ChoresTab'
import { ChartTab } from './ChartTab'
import { KidsTab } from './KidsTab'
import { SettingsTab } from './SettingsTab'

const TABS = [
  ['approvals', '✅', Approvals], ['money', '💶', MoneyTab], ['allowance', '📅', AllowanceTab], ['accounts', '🎯', AccountsTab],
  ['chores', '🧹', ChoresTab], ['chart', '📊', ChartTab], ['kids', '🧒', KidsTab], ['settings', '⚙️', SettingsTab],
] as const

export function Parent({ onExit }: { onExit: () => void }) {
  const t = useT()
  const s = useStore()
  const [tab, setTab] = useState<string>(s.kids.length ? 'approvals' : 'kids')
  const pending = s.payments.length + s.schedule.filter(x => x.status === 'done').length
  const Section = TABS.find(x => x[0] === tab)![2]
  return (
    <div className="screen parent">
      <header className="top">
        <button className="btn small" onClick={onExit}>← {t('parent.exit')}</button>
        <h1>🔓 {t('parents')}</h1>
      </header>
      <nav className="tabs">
        {TABS.map(([id, icon]) => (
          <button key={id} className={id === tab ? 'on' : ''} onClick={() => setTab(id)}>
            {icon} {t('tab.' + id)}{id === 'approvals' && pending > 0 && <b className="badge">{pending}</b>}
          </button>
        ))}
      </nav>
      <Section />
    </div>
  )
}
