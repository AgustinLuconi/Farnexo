import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { pesos } from '../../compartido/dinero.ts'
import { fechaHora } from '../../compartido/fechas.ts'
import type { ProveedorDetalle, ProveedorResumen } from '../../compartido/tipos.ts'
import { pedir, useAccion, useDatos } from '../api.ts'
import { Campo, CampoNumero, CampoPesos, Cargar, Dialogo, Fallo, Pantalla, plural, Seccion } from '../componentes/basicos.tsx'
import { useUsuario } from '../sesion.tsx'

export function Proveedores() {
  const { esTecnico, esTitular } = useUsuario()
  const [nuevo, setNuevo] = useState(false)
  const navegar = useNavigate()
  return (
    <Pantalla titulo="Proveedores" accion={esTitular && <button onClick={() => setNuevo(true)}>Agregar proveedor</button>}>
      <Cargar consulta={useDatos<ProveedorResumen[]>('/proveedores')} vacio="Todavía no hay proveedores.">{(lista) => (
        <div className="lista">{lista.map((p) => {
          const contenido = <><span><strong>{p.nombre}</strong><small>Entrega en {plural(p.diasEntrega, 'día')}</small></span><span className="derecha"><b>{pesos(p.saldo)}</b><small>le debés</small></span></>
          return esTecnico ? <Link className="fila" key={p.id} to={`/proveedores/${p.id}`}>{contenido}</Link> : <div className="fila" key={p.id}>{contenido}</div>
        })}</div>
      )}</Cargar>
      <Dialogo titulo="Agregar proveedor" abierto={nuevo} cerrar={() => setNuevo(false)}><FormProveedor alGuardar={(id) => navegar(`/proveedores/${id}`)} /></Dialogo>
    </Pantalla>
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
          {p.movimientos.length > 0 && <div className="lista">{p.movimientos.map((m) => (
            <div className="fila" key={m.id}><span><strong>{m.detalle}</strong><small>{fechaHora(m.creado)}</small></span><b className={m.importe < 0 ? 'bien' : ''}>{pesos(m.importe)}</b></div>
          ))}</div>}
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
