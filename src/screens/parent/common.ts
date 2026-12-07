import { q, supabase } from '../../lib/supabase'

export const save = (table: string, row: Record<string, unknown>) => q(supabase.from(table).upsert(row).select('id').single()) as Promise<{ id: string }>
export const remove = (table: string, id: string) => q(supabase.from(table).delete().eq('id', id))

/** Sube o baja un elemento y renumera el orden de toda la lista. */
export async function move(table: string, items: { id: string }[], index: number, dir: -1 | 1) {
  const j = index + dir
  if (j < 0 || j >= items.length) return
  const arr = [...items]
  ;[arr[index], arr[j]] = [arr[j], arr[index]]
  await Promise.all(arr.map((it, i) => q(supabase.from(table).update({ sort: i }).eq('id', it.id))))
}
