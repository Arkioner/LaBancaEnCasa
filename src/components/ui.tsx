import { useEffect, useState, type ReactNode } from 'react'
import { useT } from '../lib/i18n'
import { getPrefs } from '../lib/prefs'
import { parseCents, weekdayName } from '../lib/util'

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [onClose])
  return (
    <div className="modal-back" onClick={onClose}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title} onClick={e => e.stopPropagation()}>
        <header><h2>{title}</h2><button className="icon-btn" onClick={onClose} aria-label="✕">✕</button></header>
        {children}
      </div>
    </div>
  )
}

export const Field = ({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) => (
  <label className="field"><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>
)

/** Importe en euros con coma o punto; avisa hacia fuera en céntimos (null si no es válido). */
export function MoneyInput({ cents, onChange, placeholder }: { cents: number | null; onChange: (c: number | null) => void; placeholder?: string }) {
  const [text, setText] = useState(cents ? (cents / 100).toFixed(2).replace('.', ',') : '')
  return (
    <input inputMode="decimal" value={text} placeholder={placeholder ?? '0,00'}
      onChange={e => { setText(e.target.value); onChange(parseCents(e.target.value)) }} />
  )
}

export function Seg<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="seg" role="radiogroup">
      {options.map(([v, label]) => (
        <button key={v} type="button" role="radio" aria-checked={v === value} className={v === value ? 'on' : ''} onClick={() => onChange(v)}>{label}</button>
      ))}
    </div>
  )
}

export function Weekdays({ value, onChange }: { value: number[]; onChange: (v: number[]) => void }) {
  const lang = getPrefs().lang
  return (
    <div className="seg weekdays">
      {[1, 2, 3, 4, 5, 6, 7].map(d => (
        <button key={d} type="button" aria-pressed={value.includes(d)} className={value.includes(d) ? 'on' : ''}
          onClick={() => onChange(value.includes(d) ? value.filter(x => x !== d) : [...value, d].sort())}>
          {weekdayName(d, lang, 'short')}
        </button>
      ))}
    </div>
  )
}

export function EmojiPick({ value, options, onChange }: { value: string; options: string[]; onChange: (v: string) => void }) {
  return (
    <div className="emoji-pick">
      {options.map(e => <button key={e} type="button" aria-pressed={e === value} className={e === value ? 'on' : ''} onClick={() => onChange(e)}>{e}</button>)}
    </div>
  )
}

export const Toggle = ({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) => (
  <label className="toggle"><input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} /><span>{label}</span></label>
)

/** Teclado numérico para los códigos. Con `length` fijo envía solo al completar; si no, con el botón OK. */
export function PinPad({ title, length, onSubmit, onCancel }: { title: string; length?: number; onSubmit: (pin: string) => Promise<boolean>; onCancel: () => void }) {
  const t = useT()
  const [pin, setPin] = useState('')
  const [bad, setBad] = useState(false)
  const [busy, setBusy] = useState(false)
  const send = async (p: string) => {
    setBusy(true)
    const ok = await onSubmit(p).catch(() => false)
    setBusy(false)
    if (!ok) { setBad(true); setPin(''); setTimeout(() => setBad(false), 500) }
  }
  const press = (d: string) => {
    if (busy || pin.length >= (length ?? 8)) return
    const p = pin + d
    setPin(p)
    if (length && p.length === length) send(p)
  }
  return (
    <Modal title={title} onClose={onCancel}>
      <div className={`pin-dots ${bad ? 'shake' : ''}`} aria-live="polite">
        {Array.from({ length: length ?? Math.max(4, pin.length) }, (_, i) => <i key={i} className={i < pin.length ? 'on' : ''} />)}
      </div>
      {bad && <p className="error">{t('pin.wrong')}</p>}
      <div className="pin-pad">
        {'123456789'.split('').map(d => <button key={d} onClick={() => press(d)}>{d}</button>)}
        <button onClick={() => setPin(pin.slice(0, -1))} aria-label={t('delete')}>⌫</button>
        <button onClick={() => press('0')}>0</button>
        {length ? <span /> : <button className="ok" disabled={pin.length < 4 || busy} onClick={() => send(pin)}>OK</button>}
      </div>
    </Modal>
  )
}

export const AVATARS = ['🐱', '🐶', '🦊', '🐼', '🐰', '🐸', '🦄', '🐯', '🐵', '🐧', '🐨', '🦁', '🐙', '🦖', '🐝', '🦋']
export const COLORS = ['#FFB5A7', '#B8E0D2', '#FFE29A', '#CDB4DB', '#A9DEF9', '#FFC8DD', '#C1E1A6', '#FFD6A5']
export const CHORE_EMOJIS = ['🧹', '🛏️', '🍽️', '🗑️', '🦷', '📚', '🎒', '🐕', '🪴', '🧺', '🧸', '🚿', '👕', '🥣', '🎹', '🧽']
export const GOAL_EMOJIS = ['🎯', '🚲', '🧸', '🎮', '📱', '⚽', '🎸', '🎁', '🏖️', '🛹', '📚', '💝', '🐷', '👛', '💰', '🦄']
