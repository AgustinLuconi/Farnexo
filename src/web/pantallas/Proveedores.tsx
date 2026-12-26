import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { pesos } from '../../compartido/dinero.ts'
import { fechaHora } from '../../compartido/fechas.ts'
import type { ProveedorDetalle, ProveedorResumen } from '../../compartido/tipos.ts'
import { pedir, useAccion, useDatos } from '../api.ts'
import { Campo, CampoNumero, CampoPesos, Cargar, Dialogo, EnlaceFicha, Fallo, Pantalla, plural, Seccion, useAncho } from '../componentes/basicos.tsx'
import { useUsuario } from '../sesion.tsx'

export function Proveedores() {
  const { esTecnico, esTitular } = useUsuario()
  const [nuevo, setNuevo] = useState(false)
  const navegar = useNavigate()
  const conFicha = useAncho() && esTecnico
  const [elegido, setElegido] = useState(0)
  return (
    <Pantalla titulo="Proveedores" ancha accion={esTitular && <button className="principal" onClick={() => setNuevo(true)}>Agregar proveedor</button>}>
      <Cargar consulta={useDatos<ProveedorResumen[]>('/proveedores')} vacio="Todavía no hay proveedores.">{(lista) => {
        if (!conFicha) return <TablaProveedores lista={lista} />
        const id = lista.some((p) => p.id === elegido) ? elegido : lista[0]!.id
        return <div className="conPanel"><TablaProveedores lista={lista} elegido={id} alElegir={setElegido} /><PanelProveedor key={id} id={id} /></div>
      }}</Cargar>
      <Dialogo titulo="Agregar proveedor" abierto={nuevo} cerrar={() => setNuevo(false)}><FormProveedor alGuardar={(id) => navegar(`/proveedores/${id}`)} /></Dialogo>
    </Pantalla>
  )
}

function TablaProveedores({ lista, elegido, alElegir }: { lista: ProveedorResumen[]; elegido?: number; alElegir?: (id: number) => void }) {
  const { esTecnico } = useUsuario()
  return (
    <div className="tabla"><table>
      <thead><tr><th scope="col">Proveedor</th><th scope="col">CUIT</th><th scope="col">Entrega</th><th scope="col">Devoluciones</th><th scope="col">Le debés</th></tr></thead>
      <tbody>{lista.map((p) => (
        <tr key={p.id} data-elegida={p.id === elegido}>
          <th scope="row">{esTecnico ? <EnlaceFicha a={`/proveedores/${p.id}`} elegida={p.id === elegido} alElegir={alElegir && (() => alElegir(p.id))}>{p.nombre}</EnlaceFicha> : p.nombre}</th>
          <td className="menor junto">{p.cuit}</td>
          <td className="junto"><span className="plegada">Entrega en </span>{plural(p.diasEntrega, 'día')}</td>
          <td className="menor junto">Hasta {plural(p.diasDevolucion, 'día')} antes</td>
          <td>{pesos(p.saldo)}</td>
        </tr>
      ))}</tbody>
    </table></div>
  )
}

const Movimientos = ({ lista }: { lista: ProveedorDetalle['movimientos'] }) => (
  <div className="lista">{lista.map((m) => (
    <div className="fila" key={m.id}><span><strong>{m.detalle}</strong><small>{fechaHora(m.creado)}</small></span><b className={m.importe < 0 ? 'bien' : ''}>{pesos(m.importe)}</b></div>
  ))}</div>
)

/** La cuenta del proveedor, al lado de la lista. Editarlo y ver todo está en su ficha. */
function PanelProveedor({ id }: { id: number }) {
  const { esTitular } = useUsuario()
  const [pagando, setPagando] = useState(false)
  const cerrar = () => setPagando(false)
  return (
    <aside className="panel" aria-label="Proveedor elegido"><Cargar consulta={useDatos<ProveedorDetalle>(`/proveedores/${id}`)}>{(p) => <>
      <div className="encabezado"><div><h2>{p.nombre}</h2><p className="suave">CUIT {p.cuit}{p.telefono && `, ${p.telefono}`}</p></div><Link className="boton" to={`/proveedores/${p.id}`}>Ver ficha</Link></div>
      <div className="saldo">
        <p><small>Le debés</small><strong>{pesos(p.saldo)}</strong></p>
        {esTitular && p.saldo > 0 && <button className="principal" onClick={() => setPagando(true)}>Registrar pago</button>}
      </div>
      <section><h3>Últimos movimientos</h3>{p.movimientos.length ? <Movimientos lista={p.movimientos.slice(0, 5)} /> : <p className="suave">Todavía no hay compras ni pagos.</p>}</section>
      <Dialogo titulo={`Pagar a ${p.nombre}`} abierto={pagando} cerrar={cerrar}><Pagar p={p} alGuardar={cerrar} /></Dialogo>
    </>}</Cargar></aside>
  )
}

export function VerProveedor() {
  const { id } = useParams()
  const { esTitular } = useUsuario()
  const [dialogo, setDialogo] = useState<'' | 'editar' | 'pagar'>('')
  const cerrar = () => setDialogo('')
  return (
    <Cargar consulta={useDatos<ProveedorDetalle>(`/proveedores/${id}`)}>{(p) => (
      <Pantalla titulo={p.nombre} volver={{ a: '/proveedores', texto: 'Proveedores' }} accion={esTitular && <button onClick={() => setDialogo('editar')}>Editar</button>}>
        <dl className="datos">
          <div><dt>CUIT</dt><dd>{p.cuit}</dd></div>
          {p.telefono && <div><dt>Teléfono</dt><dd>{p.telefono}</dd></div>}
          <div><dt>Tarda en entregar</dt><dd>{plural(p.diasEntrega, 'día')}</dd></div>
          <div><dt>Acepta devoluciones</dt><dd>Hasta {plural(p.diasDevolucion, 'día')} antes de vencer</dd></div>
        </dl>
        <Seccion titulo="Cuenta" accion={esTitular && p.saldo > 0 && <button className="principal" onClick={() => setDialogo('pagar')}>Registrar pago</button>}>
          <p className="cifra">{pesos(p.saldo)}<small>le debés</small></p>
          {p.movimientos.length > 0 && <Movimientos lista={p.movimientos} />}
        </Seccion>
        <Dialogo titulo="Editar proveedor" abierto={dialogo === 'editar'} cerrar={cerrar}><FormProveedor proveedor={p} alGuardar={cerrar} /></Dialogo>
        <Dialogo titulo={`Pagar a ${p.nombre}`} abierto={dialogo === 'pagar'} cerrar={cerrar}><Pagar p={p} alGuardar={cerrar} /></Dialogo>
      </Pantalla>
    )}</Cargar>
  )
}

function Pagar({ p, alGuardar }: { p: ProveedorDetalle; alGuardar: () => void }) {
  const [importe, setImporte] = useState<number | null>(p.saldo)
  const [detalle, setDetalle] = useState('Transferencia')
  const pagar = useAccion(() => pedir('POST', `/proveedores/${p.id}/pagos`, { importe, detalle }), alGuardar)
  return (
    <form onSubmit={(e) => { e.preventDefault(); pagar.mutate(undefined) }}>
      <p>Anota un pago que ya hiciste. No mueve plata ni descuenta de la caja.</p>
      <CampoPesos etiqueta="Importe" valor={importe} alCambiar={setImporte} />
      <Campo etiqueta="Detalle"><input value={detalle} onChange={(e) => setDetalle(e.target.value)} required /></Campo>
      <Fallo error={pagar.error} />
      <button className="principal" disabled={pagar.isPending || !importe}>Registrar pago</button>
    </form>
  )
}

function FormProveedor({ proveedor, alGuardar }: { proveedor?: ProveedorResumen; alGuardar: (id: number) => void }) {
  const [d, setD] = useState(() => ({ nombre: '', cuit: '', telefono: '', diasEntrega: 1, diasDevolucion: 60, ...proveedor }))
  const guardar = useAccion(() => pedir<{ id: number }>(proveedor ? 'PUT' : 'POST', proveedor ? `/proveedores/${proveedor.id}` : '/proveedores', d), ({ id }) => alGuardar(id))
  return (
    <form onSubmit={(e) => { e.preventDefault(); guardar.mutate(undefined) }}>
      <Campo etiqueta="Nombre"><input value={d.nombre} onChange={(e) => setD({ ...d, nombre: e.target.value })} required /></Campo>
      <div className="dos">
        <Campo etiqueta="CUIT"><input value={d.cuit} inputMode="numeric" onChange={(e) => setD({ ...d, cuit: e.target.value })} required /></Campo>
        <Campo etiqueta="Teléfono"><input value={d.telefono} type="tel" onChange={(e) => setD({ ...d, telefono: e.target.value })} /></Campo>
      </div>
      <div className="dos">
        <CampoNumero etiqueta="Días que tarda" valor={d.diasEntrega} maximo={60} alCambiar={(diasEntrega) => setD({ ...d, diasEntrega })} ayuda="Se usa para calcular cuándo pedir" />
        <CampoNumero etiqueta="Días para devolver" valor={d.diasDevolucion} maximo={365} alCambiar={(diasDevolucion) => setD({ ...d, diasDevolucion })} ayuda="Cuánto antes del vencimiento" />
      </div>
      <Fallo error={guardar.error} />
      <button className="principal" disabled={guardar.isPending}>Guardar proveedor</button>
    </form>
  )
}
