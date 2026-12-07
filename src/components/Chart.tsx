import type { Tx } from '../lib/types'

/** Evolución del saldo: parte del total actual y va deshaciendo movimientos hacia atrás (txs en orden descendente). */
export function BalanceChart({ total, txs, label }: { total: number; txs: Tx[]; label: string }) {
  const pts = [total]
  for (const x of txs) pts.push(pts[pts.length - 1] - x.amount_cents)
  pts.reverse()
  if (pts.length < 3) return null
  const W = 320, H = 110, max = Math.max(...pts, 1), min = Math.min(...pts, 0)
  const x = (i: number) => (i / (pts.length - 1)) * W
  const y = (v: number) => H - 6 - ((v - min) / (max - min || 1)) * (H - 14)
  const line = pts.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={label}>
      <polygon points={`0,${H} ${line} ${W},${H}`} fill="#B8E0D2" opacity=".5" />
      <polyline points={line} fill="none" stroke="#5FAE8B" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  )
}
