import { BankerSays } from '../components/Banker'
import { useT } from '../lib/i18n'
import { usePrefs } from '../lib/prefs'
import { useStore } from '../lib/store'

export function Home({ onKid, onParent }: { onKid: (id: string) => void; onParent: () => void }) {
  const t = useT()
  const s = useStore()
  const prefs = usePrefs()
  const hour = new Date().getHours()
  const asleep = hour >= 21 || hour < 7
  const kids = s.kids.filter(k => !prefs.hiddenKids.includes(k.id))
  const pending = s.payments.length + s.schedule.filter(x => x.status === 'done').length
  const greeting = asleep ? t('home.sleep') : kids.length ? t(hour < 13 ? 'home.morning' : 'home.afternoon') : t('home.noKids')

  return (
    <div className="screen home">
      <header className="top">
        <h1>🏦 {s.family.name}</h1>
        <button className="btn small" onClick={onParent}>
          🔒 {t('parents')}{pending > 0 && <b className="badge">{pending}</b>}
        </button>
      </header>
      <BankerSays text={greeting} mood={asleep ? 'sleep' : 'happy'} size={170} />
      <div className="kid-grid">
        {kids.map(k => {
          const todo = s.schedule.filter(x => x.kid_id === k.id && (x.status === 'todo' || x.status === 'rejected') && x.carry_until >= s.today).length
          return (
            <button key={k.id} className="kid-card" style={{ background: k.color }} onClick={() => onKid(k.id)}>
              <span className="avatar">{k.avatar}</span>
              <strong>{k.name}{k.has_pin && ' 🔑'}</strong>
              <span className="amount">{s.money(s.kidTotal(k.id))}</span>
              {todo > 0 && <span className="chip">📝 {t('home.todo', { n: todo })}</span>}
            </button>
          )
        })}
      </div>
    </div>
  )
}
