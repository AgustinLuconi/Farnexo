import { useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { pesos } from '../../compartido/dinero.ts'
import { fechaHora } from '../../compartido/fechas.ts'
import type { PedidoDetalle, PedidoResumen, Sugerencia, TransferenciaResumen } from '../../compartido/tipos.ts'
import { pedir, useAccion, useDatos } from '../api.ts'
import { Blister, Campo, CampoNumero, CampoPesos, Cantidad, Cargar, Dialogo, Etiqueta, Fallo, Opciones, Pantalla, plural, Seccion, Vacio } from '../componentes/basicos.tsx'
import { useUsuario } from '../sesion.tsx'

const ESTADO = { borrador: ['ojo', 'Borrador'], enviado: ['marca', 'En camino'], recibido: ['bien', 'Recibido'], cancelado: ['neutro', 'Cancelado'] } as const
const Estado = ({ estado }: { estado: PedidoResumen['estado'] }) => <Etiqueta tono={ESTADO[estado][0]}>{ESTADO[estado][1]}</Etiqueta>
type Vista = 'sugeridos' | 'pedidos' | 'sucursales'

export function Reponer() {
  const [params, setParams] = useSearchParams()
  const ver = (params.get('ver') ?? 'sugeridos') as Vista
  return (
    <Pantalla titulo="Reponer">
      <Opciones titulo="Ver" nombre="reponer" compacto valor={ver} alCambiar={(v) => setParams({ ver: v }, { replace: true })}
        opciones={[{ valor: 'sugeridos', texto: 'Qué falta' }, { valor: 'pedidos', texto: 'Pedidos' }, { valor: 'sucursales', texto: 'Entre sucursales' }]} />
      {ver === 'sugeridos' ? <Sugeridos /> : ver === 'pedidos' ? <Pedidos /> : <Transferencias />}
    </Pantalla>
  )
}

function Sugeridos() {
  const { esTecnico } = useUsuario()
  const navegar = useNavigate()
  const armar = useAccion((proveedorId: number) => pedir<{ id: number }>('POST', `/proveedores/${proveedorId}/pedido-sugerido`), ({ id }) => navegar(`/pedidos/${id}`))
  const traer = useAccion((s: Sugerencia) => pedir('POST', '/transferencias', { origenId: s.sobraEn!.sucursalId, items: [{ productoId: s.productoId, cantidad: s.sobraEn!.cantidad }] }), undefined, 'Pedido a la otra sucursal')
  return <>
    <Fallo error={armar.error ?? traer.error} />
    <Cargar consulta={useDatos<Sugerencia[]>('/pedidos/sugerencias')} vacio={<Vacio>No hace falta reponer nada por ahora.</Vacio>}>{(lista) => <>
      {[...Map.groupBy(lista, (s) => s.proveedorId).values()].map((g) => (
        <Seccion key={g[0]!.proveedorId} titulo={g[0]!.proveedor}
          accion={esTecnico && <button className="principal" disabled={armar.isPending} onClick={() => armar.mutate(g[0]!.proveedorId)}>Armar pedido</button>}>
          <div className="lista productos">{g.map((s) => (
            <div className="fila conAcciones" key={s.productoId}>
              <span><Link to={`/stock/${s.productoId}`}><strong>{s.nombre}</strong></Link><small>Se repone al llegar a {s.puntoPedido}</small></span>
              <span className="existencia"><Blister disponible={s.disponible} enCamino={s.enCamino} objetivo={s.objetivo} bajo /><small>{s.disponible} de {s.objetivo}</small></span>
              <b>Faltan {s.sugerido}</b>
              {s.sobraEn && <span className="botones"><button disabled={traer.isPending} onClick={() => traer.mutate(s)}>Traer {s.sobraEn.cantidad} de {s.sobraEn.sucursal}</button></span>}
            </div>
          ))}</div>
        </Seccion>
      ))}
    </>}</Cargar>
  </>
}

function Pedidos() {
  return (
    <Cargar consulta={useDatos<PedidoResumen[]>('/pedidos')} vacio={<Vacio>Todavía no hay pedidos.</Vacio>}>{(lista) => (
      <div className="lista">{lista.map((p) => (
        <Link className="fila" key={p.id} to={`/pedidos/${p.id}`}><span><strong>{p.proveedor}</strong><small>{fechaHora(p.enviado ?? p.creado)}, {plural(p.productos, 'producto')}</small></span><Estado estado={p.estado} /><b>{pesos(p.total)}</b></Link>
      ))}</div>
    )}</Cargar>
  )
}

const ESTADO_ENVIO = { pedida: ['ojo', 'Pedida'], enviada: ['marca', 'En camino'], recibida: ['bien', 'Recibida'], cancelada: ['neutro', 'Cancelada'] } as const

function Transferencias() {
  const { sucursalId, esTecnico } = useUsuario()
  const mover = useAccion(({ id, como }: { id: number; como: 'enviar' | 'recibir' | 'cancelar' }) => pedir('POST', `/transferencias/${id}/${como}`), undefined, 'Envío actualizado')
  return <>
    <Fallo error={mover.error} />
    <Cargar consulta={useDatos<TransferenciaResumen[]>('/transferencias')} vacio={<Vacio>Todavía no hubo envíos. En «Qué falta» ves lo que le sobra a otra sucursal.</Vacio>}>{(lista) => (
      <div className="lista">{lista.map((t) => {
        const sale = t.origenId === sucursalId
        return (
          <div className="fila conAcciones" key={t.id}>
            <span><strong>{sale ? `Para ${t.destino}` : `Desde ${t.origen}`}</strong><small>{t.items.map((i) => `${i.cantidad} × ${i.nombre}`).join(', ')}. {fechaHora(t.creado)}</small></span>
            <Etiqueta tono={ESTADO_ENVIO[t.estado][0]}>{ESTADO_ENVIO[t.estado][1]}</Etiqueta>
            {esTecnico && ['pedida', 'enviada'].includes(t.estado) && <span className="botones">
              {t.estado === 'pedida' && sale && <button className="principal" disabled={mover.isPending} onClick={() => mover.mutate({ id: t.id, como: 'enviar' })}>Despachar</button>}
              {t.estado === 'enviada' && !sale && <button className="principal" disabled={mover.isPending} onClick={() => mover.mutate({ id: t.id, como: 'recibir' })}>Recibir</button>}
              {t.estado === 'enviada' && sale && <small>La recibe {t.destino}</small>}
              {t.estado === 'pedida' && <button className="simple" disabled={mover.isPending} onClick={() => mover.mutate({ id: t.id, como: 'cancelar' })}>Cancelar</button>}
            </span>}
          </div>
        )
      })}</div>
    )}</Cargar>
  </>
}

export function VerPedido() {
  const { id } = useParams()
  const { esTecnico } = useUsuario()
  const [recibiendo, setRecibiendo] = useState(false)
  const cambiar = useAccion((i: { productoId: number; cantidad: number }) => pedir('PUT', `/pedidos/${id}`, { items: [i] }))
  const enviar = useAccion(() => pedir('POST', `/pedidos/${id}/enviar`), undefined, 'Pedido en camino')
  const cerrar = useAccion(() => pedir('POST', `/pedidos/${id}/cerrar`), undefined, 'Pedido cerrado')
  return (
    <Cargar consulta={useDatos<PedidoDetalle>(`/pedidos/${id}`)}>{(p) => (
      <Pantalla titulo={`Pedido a ${p.proveedor}`} volver={{ a: '/reponer?ver=pedidos', texto: 'Reponer' }} accion={<Estado estado={p.estado} />}
        bajada={`${p.enviado ? `Enviado el ${fechaHora(p.enviado)}` : `Empezado el ${fechaHora(p.creado)}`}. Costo estimado: ${pesos(p.total)}.`}>
        {p.items.length === 0 ? <Vacio>El pedido quedó vacío. Armalo de nuevo desde Reponer.</Vacio> : (
          <div className="lista">{p.items.map((i) => (
            <div className="fila" key={i.productoId}>
              <span><strong>{i.nombre}</strong><small>Hay {i.disponible}{p.estado !== 'borrador' && `. Llegaron ${i.recibido} de ${i.cantidad}`}</small></span>
              {p.estado === 'borrador' && esTecnico ? <Cantidad nombre={i.nombre} valor={i.cantidad} bloqueada={cambiar.isPending} alCambiar={(n) => cambiar.mutate({ productoId: i.productoId, cantidad: n })} /> : <b>{i.cantidad}</b>}
            </div>
          ))}</div>
        )}
        <Fallo error={cambiar.error ?? enviar.error ?? cerrar.error} />
        {esTecnico && p.estado === 'borrador' && p.items.length > 0 && <>
          <p className="suave">La aplicación no se comunica con la droguería: hacé el pedido por su canal y marcalo acá.</p>
          <button className="principal" disabled={enviar.isPending} onClick={() => enviar.mutate(undefined)}>Marcar como enviado</button>
        </>}
        {esTecnico && p.estado === 'enviado' && (
          <div className="botones">
            <button className="principal" onClick={() => setRecibiendo(true)}>Recibir mercadería</button>
            <button disabled={cerrar.isPending} onClick={() => cerrar.mutate(undefined)}>No va a llegar más</button>
          </div>
        )}
        <Dialogo titulo="Recibir mercadería" abierto={recibiendo} cerrar={() => setRecibiendo(false)}><Recibir p={p} alGuardar={() => setRecibiendo(false)} /></Dialogo>
      </Pantalla>
    )}</Cargar>
  )
}

function Recibir({ p, alGuardar }: { p: PedidoDetalle; alGuardar: () => void }) {
  const [comprobante, setComprobante] = useState('')
  const [items, setItems] = useState(() => p.items.filter((i) => i.recibido < i.cantidad)
    .map((i) => ({ productoId: i.productoId, nombre: i.nombre, cantidad: i.cantidad - i.recibido, costo: i.costo as number | null, lote: '', vencimiento: '' })))
  const llegaron = items.filter((i) => i.cantidad > 0)
  const recibir = useAccion(() => pedir('POST', `/pedidos/${p.id}/recibir`, { comprobante, items: llegaron.map(({ nombre: _, ...i }) => i) }), alGuardar, 'Mercadería en stock')
  const cambiar = (n: number, cambios: Partial<(typeof items)[number]>) => setItems(items.map((i, j) => j === n ? { ...i, ...cambios } : i))
  return (
    <form onSubmit={(e) => { e.preventDefault(); recibir.mutate(undefined) }}>
      <p>Compará con el remito. Si algo no llegó, poné cantidad cero y queda pendiente.</p>
      <Campo etiqueta="Número de factura o remito"><input value={comprobante} onChange={(e) => setComprobante(e.target.value)} required /></Campo>
      {items.map((i, n) => (
        <fieldset className="recibido" key={i.productoId}><legend>{i.nombre}</legend>
          <div className="dos">
            <CampoNumero etiqueta="Llegaron" valor={i.cantidad} alCambiar={(cantidad) => cambiar(n, { cantidad })} />
            <CampoPesos etiqueta="Costo de cada uno" valor={i.costo} alCambiar={(costo) => cambiar(n, { costo })} requerido={i.cantidad > 0} />
          </div>
          {i.cantidad > 0 && <div className="dos">
            <Campo etiqueta="Lote"><input value={i.lote} onChange={(e) => cambiar(n, { lote: e.target.value })} required /></Campo>
            <Campo etiqueta="Vence"><input type="month" placeholder="2028-05" pattern="\d{4}-\d{2}" value={i.vencimiento} onChange={(e) => cambiar(n, { vencimiento: e.target.value })} required /></Campo>
          </div>}
        </fieldset>
      ))}
      <Fallo error={recibir.error} />
      <button className="principal" disabled={recibir.isPending || llegaron.length === 0}>Ingresar al stock</button>
    </form>
  )
}
