/** Avisos breves que confirman lo que se hizo. Aparecen solos y se van solos. */
import { useEffect, useSyncExternalStore } from 'react'

let actual: { id: number; texto: string } | null = null
const oyentes = new Set<() => void>()
const cambiar = (nuevo: typeof actual) => { actual = nuevo; oyentes.forEach((o) => o()) }

export const avisar = (texto: string) => cambiar({ id: (actual?.id ?? 0) + 1, texto })

export function Avisos() {
  const aviso = useSyncExternalStore((o) => { oyentes.add(o); return () => oyentes.delete(o) }, () => actual)
  useEffect(() => {
    if (!aviso) return
    const t = setTimeout(() => cambiar(null), 3500)
    return () => clearTimeout(t)
  }, [aviso])
  return <div className="avisos" role="status">{aviso && <p key={aviso.id}>{aviso.texto}</p>}</div>
}
