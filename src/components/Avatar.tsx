import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import type { Kid } from '../lib/types'

// Las fotos están en un bucket privado: se piden enlaces firmados de una hora y se reutilizan.
const cache = new Map<string, { url: string; exp: number }>()
const cached = (path: string | null) => {
  const hit = path ? cache.get(path) : undefined
  return hit && hit.exp > Date.now() ? hit.url : ''
}

/** Avatar del niño: su foto si la tiene (y hay conexión), y si no su emoji. */
export function Avatar({ kid, small, plain }: { kid: Pick<Kid, 'avatar' | 'avatar_path' | 'color'>; small?: boolean; plain?: boolean }) {
  const path = kid.avatar_path
  const [url, setUrl] = useState(cached(path))
  useEffect(() => {
    setUrl(cached(path))
    if (!path || cached(path)) return
    let live = true
    supabase.storage.from('lbc-photos').createSignedUrl(path, 3600).then(({ data }) => {
      if (!data) return
      cache.set(path, { url: data.signedUrl, exp: Date.now() + 50 * 60 * 1000 })
      if (live) setUrl(data.signedUrl)
    })
    return () => { live = false }
  }, [path])
  return (
    <span className={`avatar${small ? ' small' : ''}`} style={plain ? undefined : { background: kid.color }}>
      {url ? <img src={url} alt="" onError={() => setUrl('')} /> : kid.avatar}
    </span>
  )
}
