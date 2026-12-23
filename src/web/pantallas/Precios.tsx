import { useState } from 'react'
import { pesos } from '../../compartido/dinero.ts'
import type { CambioPrecio, Opcion } from '../../compartido/tipos.ts'
import { pedir, useAccion, useDatos } from '../api.ts'
import { Campo, CampoNumero, Fallo, Pantalla, plural, Seccion } from '../componentes/basicos.tsx'
import { Elegir } from './Stock.tsx'

export function Precios() {
  const laboratorios = useDatos<Opcion[]>('/laboratorios')
  const [d, setD] = useState({ laboratorioId: 0, porcentaje: 5, redondeo: 10_000 })
  const [cambios, setCambios] = useState<CambioPrecio[] | null>(null)
  const [listo, setListo] = useState('')
  const simular = useAccion(() => pedir<CambioPrecio[]>('POST', '/precios/simular', d), (c) => { setCambios(c); setListo('') })
  const aplicar = useAccion(() => pedir<{ cambios: number }>('POST', '/precios/aplicar', d), (r) => { setCambios(null); setListo(`Listo: cambió el precio de ${plural(r.cambios, 'producto')}.`) })
  const cambiar = (c: Partial<typeof d>) => { setD({ ...d, ...c }); setCambios(null) }
  return (
    <Pantalla titulo="Actualizar precios">
      <p className="subtitulo">Cambiá juntos los precios de un laboratorio. Primero ves cómo quedan y después decidís.</p>
      <form className="angosto" onSubmit={(e) => { e.preventDefault(); simular.mutate(undefined) }}>
        <Campo etiqueta="Laboratorio"><Elegir opciones={laboratorios.data} valor={d.laboratorioId} alCambiar={(laboratorioId) => cambiar({ laboratorioId })} /></Campo>
        <div className="dos">
          <CampoNumero etiqueta="Aumento (%)" valor={d.porcentaje} minimo={-90} maximo={500} alCambiar={(porcentaje) => cambiar({ porcentaje })} />
          <Campo etiqueta="Redondear a">
            <select value={d.redondeo} onChange={(e) => cambiar({ redondeo: Number(e.target.value) })}>
              <option value={1}>Sin redondeo</option><option value={1000}>$ 10</option><option value={10000}>$ 100</option>
            </select>
          </Campo>
        </div>
        <button className={cambios ? '' : 'principal'} disabled={simular.isPending}>Ver cómo quedan</button>
      </form>
      <Fallo error={simular.error ?? aplicar.error} />
      {listo && <p className="nota bien" role="status">{listo}</p>}
      {cambios && (
        <Seccion titulo={cambios.length ? `Cambian ${plural(cambios.length, 'precio')}` : 'No cambia ningún precio'}>
          <div className="lista">{cambios.map((c) => (
            <div className="fila" key={c.productoId}><span><strong>{c.nombre}</strong><small>Hoy {pesos(c.anterior)}</small></span><b>{pesos(c.nuevo)}</b></div>
          ))}</div>
          {cambios.length > 0 && <button className="principal" disabled={aplicar.isPending} onClick={() => aplicar.mutate(undefined)}>Aplicar precios nuevos</button>}
        </Seccion>
      )}
    </Pantalla>
  )
}
