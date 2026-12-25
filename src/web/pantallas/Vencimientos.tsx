import { Link } from 'react-router'
import { pesos } from '../../compartido/dinero.ts'
import { mesCorto } from '../../compartido/fechas.ts'
import type { LotePorVencer } from '../../compartido/tipos.ts'
import { pedir, useAccion, useDatos } from '../api.ts'
import { Cargar, Etiqueta, Fallo, Pantalla, plural, Seccion } from '../componentes/basicos.tsx'
import { useUsuario } from '../sesion.tsx'

export function Vencimientos() {
  const { esTecnico } = useUsuario()
  const lotes = useDatos<LotePorVencer[]>('/vencimientos')
  const apartar = useAccion((l: LotePorVencer) => pedir('POST', `/lotes/${l.id}/apartar`, { apartado: !l.apartado }))
  const devolver = useAccion((grupo: LotePorVencer[]) => pedir('POST', '/devoluciones', { proveedorId: grupo[0]!.proveedorId, lotes: grupo.map((l) => l.id) }))

  const fila = (l: LotePorVencer) => (
    <div className="fila conAcciones" key={l.id}>
      <span>
        <Link to={`/stock/${l.productoId}`}><strong>{l.producto}</strong></Link>
        <small>{plural(l.cantidad, 'unidad', 'unidades')} del lote {l.numero}, vence {mesCorto(l.vencimiento)}</small>
      </span>
      <span className="botones">
        {l.dias < 0 ? <Etiqueta tono="malo">Vencido</Etiqueta> : <Etiqueta tono={l.dias <= 30 ? 'malo' : 'ojo'}>{plural(l.dias, 'día')}</Etiqueta>}
        {esTecnico && <button disabled={apartar.isPending} onClick={() => apartar.mutate(l)}>{l.apartado ? 'Volver a vender' : 'Apartar'}</button>}
      </span>
    </div>
  )

  return (
    <Pantalla titulo="Vencimientos">
      <p className="subtitulo">Un lote vencido no se puede vender, aunque nadie lo aparte. Apartá los que vayas a devolver para sacarlos de la venta.</p>
      <Fallo error={apartar.error ?? devolver.error} />
      <Cargar consulta={lotes} vacio="No hay lotes por vencer.">{(lista) => {
        const apartados = Map.groupBy(lista.filter((l) => l.apartado), (l) => l.proveedorId)
        const grupos = [['Vencidos en el estante', lista.filter((l) => !l.apartado && l.dias < 0)], ['Por vencer', lista.filter((l) => !l.apartado && l.dias >= 0)]] as const
        return <>
          {grupos.map(([titulo, g]) => g.length > 0 && <Seccion key={titulo} titulo={titulo}><div className="lista">{g.map(fila)}</div></Seccion>)}
          {[...apartados.values()].map((g) => {
            const tarde = g.filter((l) => !l.aceptaDevolucion).length
            return (
              <Seccion key={g[0]!.proveedorId} titulo={`Apartados de ${g[0]!.proveedor}`}
                accion={esTecnico && <button className="principal" disabled={devolver.isPending} onClick={() => devolver.mutate(g)}>Registrar devolución</button>}>
                <div className="lista">{g.map(fila)}</div>
                <p className="suave">Vuelven {pesos(g.reduce((t, l) => t + l.costo * l.cantidad, 0))} a tu cuenta con la droguería.
                  {tarde > 0 && ` ${tarde === 1 ? 'Un lote está' : `${tarde} lotes están`} fuera del plazo de devolución que cargaste, así que confirmalo antes.`}</p>
              </Seccion>
            )
          })}
        </>
      }}</Cargar>
    </Pantalla>
  )
}
