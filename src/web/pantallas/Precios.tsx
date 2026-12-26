import { useState } from 'react'
import { pesos } from '../../compartido/dinero.ts'
import type { CambioPrecio, Opcion } from '../../compartido/tipos.ts'
import { pedir, useAccion, useDatos } from '../api.ts'
import { Campo, CampoNumero, Fallo, Pantalla, plural, Seccion, useAncho, Vacio } from '../componentes/basicos.tsx'
import { Elegir } from './Stock.tsx'

export function Precios() {
  const ancho = useAncho()
  const laboratorios = useDatos<Opcion[]>('/laboratorios')
  const [d, setD] = useState({ laboratorioId: 0, porcentaje: 5, redondeo: 10_000 })
  const [cambios, setCambios] = useState<CambioPrecio[] | null>(null)
  const [listo, setListo] = useState('')
  const simular = useAccion(() => pedir<CambioPrecio[]>('POST', '/precios/simular', d), (c) => { setCambios(c); setListo('') })
  const aplicar = useAccion(() => pedir<{ cambios: number }>('POST', '/precios/aplicar', d), (r) => { setCambios(null); setListo(`Listo: cambió el precio de ${plural(r.cambios, 'producto')}.`) })
  const cambiar = (c: Partial<typeof d>) => { setD({ ...d, ...c }); setCambios(null) }
  return (
    <Pantalla titulo="Actualizar precios" bajada="Cambiá juntos los precios de un laboratorio. Primero ves cómo quedan y después decidís." ancha>
      <div className={ancho ? 'conPanel alReves' : 'apilados'}>
        <form className={ancho ? 'panel' : 'angosto'} onSubmit={(e) => { e.preventDefault(); simular.mutate(undefined) }}>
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
        <div className="apilados">
          <Fallo error={simular.error ?? aplicar.error} />
          {listo && <p className="nota bien" role="status">{listo}</p>}
          {cambios && (
            <Seccion titulo={cambios.length ? `Cambian ${plural(cambios.length, 'precio')}` : 'No cambia ningún precio'}>
              {cambios.length > 0 && <div className="tabla"><table>
                <thead><tr><th scope="col">Producto</th><th scope="col">Hoy</th><th scope="col">Diferencia</th><th scope="col">Queda en</th></tr></thead>
                <tbody>{cambios.map((c) => (
                  <tr key={c.productoId}><th scope="row">{c.nombre}</th><td>{pesos(c.anterior)}</td><td>{c.nuevo > c.anterior ? '+' : '−'}{pesos(Math.abs(c.nuevo - c.anterior))}</td><td>{pesos(c.nuevo)}</td></tr>
                ))}</tbody>
              </table></div>}
              {cambios.length > 0 && <button className="principal" disabled={aplicar.isPending} onClick={() => aplicar.mutate(undefined)}>Aplicar precios nuevos</button>}
            </Seccion>
          )}
          {ancho && !cambios && !listo && <Vacio>Elegí un laboratorio y tocá «Ver cómo quedan». Acá aparece cada precio de hoy al lado del nuevo.</Vacio>}
        </div>
      </div>
    </Pantalla>
  )
}
