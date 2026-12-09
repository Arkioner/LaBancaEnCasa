import { useState } from 'react'
import { Avatar } from '../components/Avatar'
import { BankerSays } from '../components/Banker'
import { PinPad } from '../components/ui'
import { rpc, supabase } from '../lib/supabase'
import { useT } from '../lib/i18n'
import { usePrefs } from '../lib/prefs'
import { useStore } from '../lib/store'

export function Home({ onKid, onParent }: { onKid: (id: string) => void; onParent: () => void }) {
  const t = useT()
  const s = useStore()
  const prefs = usePrefs()
  const [unlinking, setUnlinking] = useState(false)
  const hour = new Date().getHours()
  const asleep = hour >= 21 || hour < 7
  const kids = s.kids.filter(k => !prefs.hiddenKids.includes(k.id))
  const pending = s.payments.length + s.schedule.filter(x => x.status === 'done').length
  const greeting = asleep ? t('home.sleep') : kids.length ? t(hour < 13 ? 'home.morning' : 'home.afternoon') : t('home.noKids')

  return (
    <div className="screen home">
      <header className="top">
        <h1>🏦 {s.family.name}</h1>
        {s.role === 'parent' ? (
          <button className="btn small" onClick={onParent}>
            🔒 {t('parents')}{pending > 0 && <b className="badge">{pending}</b>}
          </button>
        ) : (
          <button className="link" onClick={() => (s.family.has_pin ? setUnlinking(true) : window.confirm(t('link.unlinkConfirm')) && supabase.auth.signOut())}>📲 {t('link.unlink')}</button>
        )}
      </header>
      <BankerSays text={greeting} mood={asleep ? 'sleep' : 'happy'} size={170} />
      <div className="kid-grid">
        {kids.map(k => {
          const todo = s.schedule.filter(x => x.kid_id === k.id && (x.status === 'todo' || x.status === 'rejected') && x.carry_until >= s.today).length
          return (
            <button key={k.id} className="kid-card" style={{ background: k.color }} onClick={() => onKid(k.id)}>
              <Avatar kid={k} plain />
              <strong>{k.name}{k.has_pin && ' 🔑'}</strong>
              <span className="amount">{s.money(s.kidTotal(k.id))}</span>
              {todo > 0 && <span className="chip">📝 {t('home.todo', { n: todo })}</span>}
            </button>
          )
        })}
      </div>
      {unlinking && (
        <PinPad title={t('pin.parent')} onCancel={() => setUnlinking(false)}
          onSubmit={async pin => {
            const ok = await rpc<boolean>('lbc_check_parent_pin', { fid: s.fid, p_pin: pin })
            if (ok) await supabase.auth.signOut()
            return ok
          }} />
      )}
    </div>
  )
}
