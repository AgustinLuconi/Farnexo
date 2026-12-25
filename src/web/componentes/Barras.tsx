import { useState } from 'react'

export interface Barra { clave: string; etiqueta: string; valor: number; texto: string; detalle: string; /** Valor corto para leer sin tocar la barra. */ corto?: string }

/** Barras verticales de una sola serie. Al tocar o pasar por una, arriba se lee su valor. */
export function Barras({ barras, titulo, resaltar, cadaCuantas = 1 }: { barras: Barra[]; titulo: string; resaltar?: string; cadaCuantas?: number }) {
  const [sobre, setSobre] = useState<string | null>(null)
  const mayor = Math.max(...barras.map((b) => b.valor), 1)
  const actual = barras.find((b) => b.clave === sobre)
  return (
    <figure className="grafico">
      <figcaption>{actual ? <><strong>{actual.texto}</strong> {actual.detalle}</> : titulo}</figcaption>
      <div className={barras.some((b) => b.corto) ? 'barras conValor' : 'barras'} onPointerLeave={() => setSobre(null)}>
        {barras.map((b, i) => (
          <button type="button" key={b.clave} className={b.clave === (sobre ?? resaltar) ? 'activa' : ''} aria-label={`${b.detalle}: ${b.texto}`}
            onPointerEnter={() => setSobre(b.clave)} onFocus={() => setSobre(b.clave)} onBlur={() => setSobre(null)} onClick={() => setSobre(b.clave)}>
            <i style={{ height: `calc((100% - var(--aire)) * ${b.valor === 0 ? 0 : Math.max(b.valor / mayor, 0.03).toFixed(3)})` }}>{b.corto && <em>{b.corto}</em>}</i>
            <span>{i % cadaCuantas === 0 ? b.etiqueta : ''}</span>
          </button>
        ))}
      </div>
    </figure>
  )
}

/** Lista con barra horizontal: para comparar nombres largos. */
export function Ranking({ filas }: { filas: { clave: string | number; nombre: string; valor: number; texto: string; detalle?: string }[] }) {
  const mayor = Math.max(...filas.map((f) => f.valor), 1)
  return (
    <ol className="ranking">{filas.map((f) => (
      <li key={f.clave}><span>{f.nombre}{f.detalle && <small>{f.detalle}</small>}</span><b>{f.texto}</b><i><u style={{ width: `${Math.max((f.valor / mayor) * 100, 1)}%` }} /></i></li>
    ))}</ol>
  )
}
