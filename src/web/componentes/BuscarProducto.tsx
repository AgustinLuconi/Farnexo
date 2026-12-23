import { useState, type ReactNode } from 'react'
import { pesos } from '../../compartido/dinero.ts'
import type { ProductoResumen } from '../../compartido/tipos.ts'
import { pedir, useDatos } from '../api.ts'
import { Icono } from './dibujos.tsx'
import { Cargar, Envase, EtiquetaCondicion, useDemorado } from './basicos.tsx'

/** Buscador con resultados al escribir. Sirve también con lector de código de barras: escribe el número y manda Enter. */
export function BuscarProducto({ etiqueta, alElegir, sinStock }: { etiqueta: string; alElegir: (p: ProductoResumen) => void; sinStock?: (p: ProductoResumen) => ReactNode }) {
  const [texto, setTexto] = useState('')
  const buscado = useDemorado(texto.trim(), 180)
  const productos = useDatos<ProductoResumen[]>(buscado ? `/productos?q=${encodeURIComponent(buscado)}` : null)
  const elegir = (p: ProductoResumen) => { alElegir(p); setTexto('') }
  const alApretarEnter = async () => {
    const lista = await pedir<ProductoResumen[]>('GET', `/productos?q=${encodeURIComponent(texto.trim())}`).catch(() => [])
    const unico = lista.find((p) => p.codigoBarras === texto.trim()) ?? (lista.length === 1 ? lista[0] : undefined)
    if (unico && (unico.disponible > 0 || !sinStock)) elegir(unico)
  }
  return (
    <div className="buscador">
      <div className="buscar"><Icono de="buscar" />
        <input type="search" aria-label={etiqueta} placeholder="Nombre, droga o código" value={texto} autoComplete="off" onChange={(e) => setTexto(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (texto.trim()) void alApretarEnter() } }} />
      </div>
      {texto && buscado && (
        <Cargar consulta={productos} vacio="No hay productos con ese texto. Probá con la droga.">{(lista) => (
          <div className="lista resultados">
            {lista.slice(0, 12).map((p) => p.disponible > 0 || !sinStock ? (
              <button type="button" className="fila" key={p.id} onClick={() => elegir(p)}>
                <Envase nombre={p.nombre} forma={p.forma} />
                <span><strong>{p.nombre}</strong><small>{p.droga} {p.concentracion}. {p.disponible === 1 ? 'Queda' : 'Quedan'} {p.disponible}</small></span>
                <EtiquetaCondicion condicion={p.condicion} />
                <b>{pesos(p.precio)}</b>
              </button>
            ) : (
              <div className="fila" key={p.id}><Envase nombre={p.nombre} forma={p.forma} /><span><strong className="suave">{p.nombre}</strong><small>Sin stock acá</small></span>{sinStock(p)}</div>
            ))}
          </div>
        )}</Cargar>
      )}
    </div>
  )
}
