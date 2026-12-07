import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_KEY as string | undefined

export const configured = !!(url && key)
export const supabase = createClient(url || 'http://localhost', key || 'missing')

type Res<T> = { data: T | null; error: { message: string } | null }

/** Desenvuelve una respuesta de Supabase o lanza el error. */
export async function q<T>(p: PromiseLike<Res<T>>): Promise<T> {
  const { data, error } = await p
  if (error) throw new Error(error.message)
  return data as T
}

export const rpc = <T = unknown>(fn: string, args: Record<string, unknown> = {}) => q<T>(supabase.rpc(fn, args))
