import { useState } from 'react'
import { useNavigate } from 'react-router'
import type { Busqueda } from '../../compartido/tipos.ts'
import { useDatos } from '../api.ts'
import { Icono } from './dibujos.tsx'
import { Cargar, Dialogo, useDemorado, Vacio } from './basicos.tsx'

const GRUPOS = [
  { clave: 'encargos', titulo: 'Encargos', ruta: '/encargos/' },
  { clave: 'productos', titulo: 'Productos', ruta: '/stock/' },
  { clave: 'clientes', titulo: 'Clientes', ruta: '/clientes/' },
  { clave: 'ventas', titulo: 'Ventas', ruta: '/ventas/' },
] as const

export function BuscadorGeneral({ abierto, cerrar }: { abierto: boolean; cerrar: () => void }) {
  return <Dialogo titulo="Buscar" abierto={abierto} cerrar={cerrar}><Contenido cerrar={cerrar} /></Dialogo>
}

function Contenido({ cerrar }: { cerrar: () => void }) {
  const navegar = useNavigate()
  const [texto, setTexto] = useState('')
  const buscado = useDemorado(texto.trim(), 180)
  const consulta = useDatos<Busqueda>(buscado ? `/buscar?q=${encodeURIComponent(buscado)}` : null)
  const ir = (ruta: string) => { cerrar(); navegar(ruta) }
  const primero = consulta.data && GRUPOS.map((g) => consulta.data![g.clave][0] && g.ruta + consulta.data![g.clave][0]!.id).find(Boolean)
  return (
    <form className="general" onSubmit={(e) => { e.preventDefault(); if (primero && buscado === texto.trim()) ir(primero) }}>
      <div className="buscar"><Icono de="buscar" />
        <input type="search" autoFocus aria-label="Buscar en toda la farmacia" placeholder="Producto, cliente, código de encargo o venta" value={texto} onChange={(e) => setTexto(e.target.value)} autoComplete="off" />
      </div>
      {!buscado ? <p className="suave">Escribí un nombre, un DNI, un código de retiro como A123 o un número de venta.</p> : (
        <Cargar consulta={consulta}>{(r) => GRUPOS.every((g) => r[g.clave].length === 0) ? <Vacio>No hay nada con ese texto.</Vacio> : <>
          {GRUPOS.filter((g) => r[g.clave].length > 0).map((g) => (
            <div key={g.clave} className="grupo"><h3>{g.titulo}</h3>
              <div className="lista">{r[g.clave].map((x) => (
                <button type="button" className="fila" key={x.id} onClick={() => ir(g.ruta + x.id)}><span><strong>{x.nombre}</strong><small>{x.detalle}</small></span></button>
              ))}</div>
            </div>
          ))}
        </>}</Cargar>
      )}
      <p className="suave atajos"><kbd>Ctrl</kbd> <kbd>K</kbd> abre este buscador y <kbd>F2</kbd> una venta, desde cualquier pantalla.</p>
    </form>
  )
}
