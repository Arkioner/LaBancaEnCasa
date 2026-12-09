export type Family = { id: string; name: string; currency: string; timezone: string; chores_need_approval: boolean; has_pin: boolean }
export type Kid = { id: string; family_id: string; name: string; avatar: string; color: string; has_pin: boolean; sort: number; avatar_path: string | null }
export type Member = { user_id: string; role: 'parent' | 'device'; created_at: string }
export type AccountKind = 'spend' | 'save' | 'goal' | 'extra'
export type Account = {
  id: string; family_id: string; kid_id: string; kind: AccountKind; name: string; emoji: string
  target_cents: number | null; percent: number; interest_pct: number; sort: number; archived: boolean
}
export type TxKind = 'allowance' | 'interest' | 'gift' | 'spend' | 'transfer' | 'chore' | 'correction'
export type Tx = { id: string; kid_id: string; account_id: string; amount_cents: number; kind: TxKind; note: string | null; created_at: string }
export type Period = 'daily' | 'weekly' | 'monthly'
export type Rule = {
  id: string; family_id: string; kid_id: string; amount_cents: number; period: Period; weekday: number; monthday: number
  auto_approve: boolean; mode: 'fixed' | 'required' | 'proportional'; start_date: string; active: boolean
}
export type Payment = { id: string; rule_id: string; kid_id: string; period_date: string; amount_cents: number; full_cents: number; status: string }
export type Chore = {
  id: string; family_id: string; home_id: string | null; day_part_id: string | null; title: string; description: string | null
  emoji: string; type: 'required' | 'reward' | 'grabs'; reward_cents: number; weight: number
  recurrence: 'once' | Period; weekdays: number[]; monthday: number | null; due_date: string | null; start_date: string
  rotation: 'none' | Period; carry_days: number; require_photo: boolean; reminder_time: string | null; active: boolean; sort: number
}
export type ChoreKid = { chore_id: string; kid_id: string; position: number }
export type Sched = {
  for_date: string; kid_id: string; chore_id: string; status: 'todo' | 'done' | 'approved' | 'rejected'
  completion_id: string | null; photo_path: string | null; carry_until: string
}
export type Home = { id: string; family_id: string; name: string; weekdays: number[] | null; sort: number }
export type DayPart = { id: string; family_id: string; name: string; emoji: string; sort: number }
export type Pause = { id: string; family_id: string; kid_id: string | null; home_id: string | null; from_date: string; to_date: string; reason: string | null }
