import { useState } from 'react'
import { fechaHora } from '../../compartido/fechas.ts'
import type { Asiento } from '../../compartido/tipos.ts'
import { useDatos } from '../api.ts'
import { Cargar, Opciones, Pantalla } from '../componentes/basicos.tsx'

export function Libros() {
  const [libro, setLibro] = useState<'recetario' | 'control'>('recetario')
  return (
    <Pantalla titulo="Libros">
      <Opciones titulo="Ver" nombre="libro" compacto valor={libro} alCambiar={setLibro} opciones={[{ valor: 'recetario', texto: 'Recetario' }, { valor: 'control', texto: 'Venta restringida' }]} />
      <p className="subtitulo">Se completan solos y no se pueden modificar: un error se corrige con un asiento nuevo. No reemplazan a los libros habilitados por la autoridad sanitaria.</p>
      <Cargar consulta={useDatos<Asiento[]>(`/libros/${libro}`)} vacio="Todavía no hay asientos.">{(lista) => (
        <div className="lista">{lista.map((a) => (
          <div className="fila" key={a.id}>
            <span><strong>{a.numero}. {a.producto}</strong><small>{fechaHora(a.creado)}, lote {a.lote}. {a.detalle}{a.cuir && `. Receta ${a.cuir} de ${a.medico}`}. Registró {a.usuario}</small></span>
            <span className="derecha"><b className={a.entra ? 'bien' : ''}>{a.entra ? `+${a.entra}` : `−${a.sale}`}</b><small>quedan {a.saldo}</small></span>
          </div>
        ))}</div>
      )}</Cargar>
    </Pantalla>
  )
}
