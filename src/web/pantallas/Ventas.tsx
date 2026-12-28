import { useState } from 'react'
import { Link, useLocation, useParams } from 'react-router'
import { pesos } from '../../compartido/dinero.ts'
import { fechaCorta, fechaHora } from '../../compartido/fechas.ts'
import { NOMBRE_MEDIO } from '../../compartido/reglas.ts'
import type { VentaDetalle, VentaResumen } from '../../compartido/tipos.ts'
import { pedir, useAccion, useDatos } from '../api.ts'
import { Campo, Cargar, Dialogo, Etiqueta, Fallo, Pantalla, Seccion } from '../componentes/basicos.tsx'
import { ImprimirComprobante } from '../componentes/Comprobante.tsx'
import { useUsuario } from '../sesion.tsx'
import { EtiquetaReceta } from './ObrasSociales.tsx'

export function Ventas() {
  return (
    <Pantalla titulo="Ventas" accion={<Link className="boton principal" to="/vender">Nueva venta</Link>}>
      <Cargar consulta={useDatos<VentaResumen[]>('/ventas')} vacio="Todavía no hay ventas.">{(lista) => <ListaVentas lista={lista} />}</Cargar>
    </Pantalla>
  )
}

export const ListaVentas = ({ lista }: { lista: VentaResumen[] }) => (
  <div className="lista">{lista.map((v) => (
    <Link className="fila" key={v.id} to={`/ventas/${v.id}`}>
      <span><strong>Venta {v.numero}</strong><small>{fechaHora(v.creado)}, {v.cliente ?? 'consumidor final'}{v.plan && `. ${v.plan}`}</small></span>
      {v.estado === 'anulada' && <Etiqueta tono="malo">Anulada</Etiqueta>}
      <b>{pesos(v.total)}</b>
    </Link>
  ))}</div>
)

export function VerVenta() {
  const { id } = useParams()
  const { esTecnico } = useUsuario()
  const recien = (useLocation().state as { nueva?: boolean } | null)?.nueva
  const [anulando, setAnulando] = useState(false)
  const [motivo, setMotivo] = useState('')
  const anular = useAccion(() => pedir('POST', `/ventas/${id}/anular`, { motivo }), () => setAnulando(false), 'Venta anulada')
  return (
    <Cargar consulta={useDatos<VentaDetalle>(`/ventas/${id}`)}>{(v) => (
      <Pantalla titulo={`Venta ${v.numero}`} volver={{ a: '/ventas', texto: 'Ventas' }}
        accion={<><ImprimirComprobante v={v} />{v.estado === 'emitida' && esTecnico && <button onClick={() => setAnulando(true)}>Anular</button>}</>}>
        {recien && v.estado === 'emitida' && <div className="nota bien"><p><strong>Venta registrada.</strong> {v.aCargo > 0 && `Cobraste ${pesos(v.aCargo)}.`}</p><Link className="boton principal" to="/vender">Nueva venta</Link></div>}
        {v.estado === 'anulada' && <p className="nota malo">Anulada. {v.motivoAnulacion}</p>}
        <p className="subtitulo">{fechaHora(v.creado)}, {v.cliente ?? 'consumidor final'}. Atendió {v.vendedor}.</p>
        <div className="lista">{v.items.map((i) => (
          <div className="fila" key={i.productoId}>
            <span><strong>{i.cantidad} × {i.nombre}</strong><small>Lote {i.lotes}{i.coberturaPct > 0 && `. Cubre ${i.coberturaPct} %`}{i.promocion && `. ${i.promocion}: −${pesos(i.descuento)}`}</small></span><b>{pesos(i.precio * i.cantidad - i.descuento)}</b>
          </div>
        ))}</div>
        <dl className="ticket">
          {v.descuento > 0 && <><div><dt>Precio de lista</dt><dd>{pesos(v.total + v.descuento)}</dd></div><div><dt>Promociones</dt><dd>−{pesos(v.descuento)}</dd></div></>}
          <div><dt>Total</dt><dd>{pesos(v.total)}</dd></div>
          {v.cobertura > 0 && <div><dt>Cubre {v.plan}</dt><dd>−{pesos(v.cobertura)}</dd></div>}
          <div className="final"><dt>Pagó el cliente</dt><dd>{pesos(v.aCargo)}</dd></div>
          {v.pagos.map((p) => <div key={p.medio}><dt>{NOMBRE_MEDIO[p.medio]}</dt><dd>{pesos(p.importe)}</dd></div>)}
        </dl>
        {v.receta && (
          <Seccion titulo="Receta" accion={<EtiquetaReceta estado={v.receta.estado} />}>
            <dl className="datos">
              <div><dt>Código (CUIR)</dt><dd>{v.receta.cuir}</dd></div>
              <div><dt>Médico</dt><dd>{v.receta.medico}, matrícula {v.receta.matricula}</dd></div>
              <div><dt>Fecha</dt><dd>{fechaCorta(v.receta.fecha)}</dd></div>
              <div><dt>Retiró</dt><dd>{v.receta.retiraNombre}, DNI {v.receta.retiraDni}</dd></div>
              {v.receta.autorizacion && <div><dt>Autorización simulada</dt><dd>{v.receta.autorizacion}</dd></div>}
            </dl>
          </Seccion>
        )}
        <p className="simulado">Comprobante simulado, sin valor fiscal. CAE de prueba {v.caeSimulado}.</p>
        <Dialogo titulo={`Anular la venta ${v.numero}`} abierto={anulando} cerrar={() => setAnulando(false)}>
          <form onSubmit={(e) => { e.preventDefault(); anular.mutate(undefined) }}>
            <p>Los productos vuelven al stock y el dinero sale de tu caja abierta. Anulá solo si los medicamentos no salieron de la farmacia.</p>
            <Campo etiqueta="Motivo"><input value={motivo} onChange={(e) => setMotivo(e.target.value)} required /></Campo>
            <Fallo error={anular.error} />
            <button className="principal" disabled={anular.isPending}>Anular venta</button>
          </form>
        </Dialogo>
      </Pantalla>
    )}</Cargar>
  )
}
