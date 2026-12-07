import { useEffect, useState } from 'react'
import { useT } from '../../lib/i18n'
import { getPrefs } from '../../lib/prefs'
import { useStore } from '../../lib/store'
import { rpc } from '../../lib/supabase'
import type { Sched } from '../../lib/types'
import { addDays, fmtDate, isoDow, mondayOf, weekdayName } from '../../lib/util'

const MARK: Record<string, string> = { todo: '⬜', done: '⏳', approved: '✅', rejected: '❌' }

/** Tabla de tareas por semanas: se puede ir hacia atrás y hacia delante sin límite. */
export function ChartTab() {
  const t = useT()
  const s = useStore()
  const lang = getPrefs().lang
  const [start, setStart] = useState(mondayOf(s.today))
  const [rows, setRows] = useState<Sched[]>([])
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i))

  useEffect(() => {
    let live = true
    rpc<Sched[]>('lbc_schedule', { fid: s.fid, d_from: start, d_to: addDays(start, 6) })
      .then(r => { if (live) setRows(r) }).catch(() => {})
    return () => { live = false }
  }, [start, s.fid, s.schedule, s.chores, s.choreKids, s.pauses])

  const click = (x: Sched) => {
    if (x.for_date > s.today) return
    if (x.status === 'todo' || x.status === 'rejected') s.act(() => rpc('lbc_complete_chore', { p_chore: x.chore_id, p_kid: x.kid_id, p_date: x.for_date }))
    else if (x.status === 'done') s.act(() => rpc('lbc_review_completion', { p_id: x.completion_id, p_approve: true }))
  }

  return (
    <>
      <div className="row center">
        <button className="btn small" onClick={() => setStart(addDays(start, -7))}>← {t('chart.prev')}</button>
        <strong>{fmtDate(start, lang)} – {fmtDate(days[6], lang)}</strong>
        <button className="btn small" onClick={() => setStart(addDays(start, 7))}>{t('chart.next')} →</button>
        {start !== mondayOf(s.today) && <button className="btn small" onClick={() => setStart(mondayOf(s.today))}>{t('today')}</button>}
      </div>
      <p className="muted">{t('chart.hint')}</p>
      <div className="table-wrap">
        <table className="chart-table">
          <thead>
            <tr><th />{days.map(d => <th key={d} className={d === s.today ? 'today' : ''}>{weekdayName(isoDow(d), lang, 'short')}<br />{+d.slice(8)}</th>)}</tr>
          </thead>
          <tbody>
            {s.kids.map(k => {
              const mine = rows.filter(r => r.kid_id === k.id)
              const chores = s.chores.filter(c => mine.some(r => r.chore_id === c.id))
              return [
                <tr key={k.id} className="kid-row"><th colSpan={8}><span className="avatar small" style={{ background: k.color }}>{k.avatar}</span> {k.name}</th></tr>,
                ...chores.map(c => (
                  <tr key={k.id + c.id}>
                    <th>{c.emoji} {c.title}</th>
                    {days.map(d => {
                      const x = mine.find(r => r.chore_id === c.id && r.for_date === d)
                      return (
                        <td key={d} className={d === s.today ? 'today' : ''}>
                          {x && <button className="cell" disabled={d > s.today || x.status === 'approved'} onClick={() => click(x)} aria-label={`${c.title} ${d} ${x.status}`}>{d > s.today ? '○' : MARK[x.status]}</button>}
                        </td>
                      )
                    })}
                  </tr>
                )),
                !chores.length && <tr key={k.id + 'none'}><td colSpan={8} className="muted">{t('chart.none')}</td></tr>,
              ]
            })}
          </tbody>
        </table>
      </div>
    </>
  )
}
