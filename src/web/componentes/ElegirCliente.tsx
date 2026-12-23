import { useState } from 'react'
import type { ClienteResumen } from '../../compartido/tipos.ts'
import { useDatos } from '../api.ts'
import { Cargar, Dialogo, useDemorado } from './basicos.tsx'
import { FormCliente } from '../pantallas/Clientes.tsx'
import { pedir } from '../api.ts'

/** Buscar un cliente sin salir de lo que se está haciendo, y darlo de alta ahí mismo si no existe. */
export function ElegirCliente({ alElegir, ayuda }: { alElegir: (c: ClienteResumen) => void; ayuda: string }) {
  const [texto, setTexto] = useState('')
  const [nuevo, setNuevo] = useState(false)
  const buscado = useDemorado(texto.trim(), 180)
  const clientes = useDatos<ClienteResumen[]>(buscado ? `/clientes?q=${encodeURIComponent(buscado)}` : null)
  const elegir = (c: ClienteResumen) => { setTexto(''); alElegir(c) }
  return (
    <div className="buscador">
      <div className="enLinea">
        <input type="search" aria-label="Buscar cliente" placeholder={ayuda} value={texto} autoComplete="off" onChange={(e) => setTexto(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault() }} />
        <button type="button" aria-label="Agregar un cliente nuevo" onClick={() => setNuevo(true)}>Agregar</button>
      </div>
      {texto && buscado && <Cargar consulta={clientes} vacio="No hay clientes con ese dato. Agregalo con el botón de al lado.">{(lista) => (
        <div className="lista resultados">{lista.slice(0, 6).map((c) => (
          <button type="button" className="fila" key={c.id} onClick={() => elegir(c)}><span><strong>{c.nombre}</strong><small>{c.afiliaciones[0]?.plan ?? 'Sin obra social'}{c.club && ', socio del club'}</small></span></button>
        ))}</div>
      )}</Cargar>}
      <Dialogo titulo="Agregar cliente" abierto={nuevo} cerrar={() => setNuevo(false)}>
        <FormCliente alGuardar={async (id) => { setNuevo(false); elegir(await pedir<ClienteResumen>('GET', `/clientes/${id}`)) }} />
      </Dialogo>
    </div>
  )
}
