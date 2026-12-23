import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { pesos } from '../../compartido/dinero.ts'
import { fechaHora } from '../../compartido/fechas.ts'
import { BILLETES, NOMBRE_MEDIO, sumarBilletes } from '../../compartido/reglas.ts'
import type { CajaEstado, Turno, TurnoDetalle } from '../../compartido/tipos.ts'
import { pedir, useAccion, useDatos } from '../api.ts'
import { Campo, CampoPesos, Cargar, Dialogo, Etiqueta, Fallo, Opciones, Pantalla, Seccion } from '../componentes/basicos.tsx'

const TIPO: Record<string, string> = { venta: 'Venta', anulacion: 'Anulación', retiro: 'Retiro', gasto: 'Gasto', ingreso: 'Ingreso', cobro_cuenta: 'Cobro de cuenta', servicio: 'Servicio' }

export function Caja() {
  const actual = useDatos<TurnoDetalle | null>('/turnos/actual')
  const turnos = useDatos<Turno[]>('/turnos')
  const [dialogo, setDialogo] = useState<'' | 'mover' | 'cerrar'>('')
  const navegar = useNavigate()
  return (
    <Pantalla titulo="Caja">
      <Cargar consulta={actual}>{(t) => t ? <>
        <div className="turno">
          <p><strong>{t.caja} abierta</strong>Desde el {fechaHora(t.abierto)}, con {pesos(t.fondo)} de fondo</p>
          <div className="botones"><button onClick={() => setDialogo('mover')}>Anotar movimiento</button><button className="principal" onClick={() => setDialogo('cerrar')}>Cerrar turno</button></div>
        </div>
        <Seccion titulo="Movimientos del turno"><Movimientos t={t} /></Seccion>
        <Dialogo titulo="Anotar movimiento" abierto={dialogo === 'mover'} cerrar={() => setDialogo('')}><Mover alGuardar={() => setDialogo('')} /></Dialogo>
        <Dialogo titulo={`Cerrar ${t.caja}`} abierto={dialogo === 'cerrar'} cerrar={() => setDialogo('')}><Cerrar alCerrar={(id) => navegar(`/caja/${id}`)} /></Dialogo>
      </> : <AbrirTurno />}</Cargar>
      <Seccion titulo="Turnos">
        <Cargar consulta={turnos} vacio="Todavía no hay turnos.">{(lista) => (
          <div className="lista">{lista.map((t) => (
            <Link className="fila" key={t.id} to={`/caja/${t.id}`}><span><strong>{t.caja}, {t.usuario}</strong><small>{fechaHora(t.abierto)}</small></span><Resultado t={t} /></Link>
          ))}</div>
        )}</Cargar>
      </Seccion>
    </Pantalla>
  )
}

function Resultado({ t }: { t: Turno }) {
  if (t.diferencia === null) return <Etiqueta tono="marca">Abierto</Etiqueta>
  if (t.diferencia === 0) return <Etiqueta tono="bien">Sin diferencia</Etiqueta>
  return <Etiqueta tono="malo">{t.diferencia < 0 ? 'Faltan' : 'Sobran'} {pesos(Math.abs(t.diferencia))}</Etiqueta>
}

export function AbrirTurno() {
  const cajas = useDatos<CajaEstado[]>('/cajas')
  const [cajaId, setCajaId] = useState(0)
  const [fondo, setFondo] = useState<number | null>(null)
  const abrir = useAccion(() => pedir('POST', '/turnos', { cajaId, fondo }), undefined, 'Caja abierta')
  return (
    <form className="angosto" onSubmit={(e) => { e.preventDefault(); abrir.mutate(undefined) }}>
      <h2>Abrir turno</h2>
      <Cargar consulta={cajas}>{(lista) => (
        <Opciones titulo="Caja" nombre="caja" valor={cajaId} alCambiar={setCajaId} opciones={lista.map((c) => ({ valor: c.id, texto: c.nombre, detalle: c.ocupadaPor ? `La usa ${c.ocupadaPor}` : 'Libre', bloqueada: c.ocupadaPor !== null }))} />
      )}</Cargar>
      <CampoPesos etiqueta="Efectivo para empezar" valor={fondo} alCambiar={setFondo} ayuda="Contalo antes de abrir" />
      <Fallo error={abrir.error} />
      <button className="principal" disabled={abrir.isPending || fondo === null}>Abrir turno</button>
    </form>
  )
}

function Mover({ alGuardar }: { alGuardar: () => void }) {
  const [tipo, setTipo] = useState<'retiro' | 'gasto' | 'ingreso'>('retiro')
  const [importe, setImporte] = useState<number | null>(null)
  const [detalle, setDetalle] = useState('')
  const guardar = useAccion(() => pedir('POST', '/turnos/movimientos', { tipo, importe, detalle }), alGuardar, 'Movimiento anotado')
  return (
    <form onSubmit={(e) => { e.preventDefault(); guardar.mutate(undefined) }}>
      <Opciones titulo="Tipo" nombre="tipo" valor={tipo} alCambiar={setTipo} opciones={(['retiro', 'gasto', 'ingreso'] as const).map((t) => ({ valor: t, texto: TIPO[t]! }))} />
      <CampoPesos etiqueta="Importe en efectivo" valor={importe} alCambiar={setImporte} />
      <Campo etiqueta="Detalle"><input value={detalle} onChange={(e) => setDetalle(e.target.value)} required placeholder={tipo === 'gasto' ? 'Qué se pagó' : tipo === 'retiro' ? 'Quién se lo lleva' : 'De dónde viene'} /></Campo>
      <Fallo error={guardar.error} />
      <button className="principal" disabled={guardar.isPending || !importe}>Anotar</button>
    </form>
  )
}

function Cerrar({ alCerrar }: { alCerrar: (id: number) => void }) {
  const [billetes, setBilletes] = useState<Record<string, number>>({})
  const [monedas, setMonedas] = useState<number | null>(0)
  const [motivo, setMotivo] = useState('')
  const cerrar = useAccion(() => pedir<{ id: number }>('POST', '/turnos/cerrar', { billetes, monedas, motivo }), ({ id }) => alCerrar(id))
  const noCoincide = cerrar.error?.codigo === 'falta_motivo' || motivo !== ''
  return (
    <form onSubmit={(e) => { e.preventDefault(); cerrar.mutate(undefined) }}>
      <p>Contá todo el efectivo, también el fondo. El sistema te dice cuánto esperaba recién después de cerrar.</p>
      <div className="billetes">
        {BILLETES.map((b) => (
          <label key={b}><span>$ {b.toLocaleString('es-AR')}</span>
            <input type="number" inputMode="numeric" min={0} value={billetes[b] ?? ''} placeholder="0" onChange={(e) => setBilletes({ ...billetes, [b]: e.target.valueAsNumber || 0 })} /></label>
        ))}
      </div>
      <CampoPesos etiqueta="Monedas y otros" valor={0} alCambiar={setMonedas} requerido={false} />
      <p className="cifra">{pesos(sumarBilletes(billetes, monedas ?? 0))}<small>contaste</small></p>
      <Fallo error={cerrar.error} />
      {noCoincide && <Campo etiqueta="Motivo de la diferencia"><input value={motivo} onChange={(e) => setMotivo(e.target.value)} /></Campo>}
      <button className="principal" disabled={cerrar.isPending || monedas === null}>Cerrar turno</button>
    </form>
  )
}

const Movimientos = ({ t }: { t: TurnoDetalle }) => t.movimientos.length === 0 ? <p className="nada">Todavía no hay movimientos.</p> : (
  <div className="lista">{t.movimientos.map((m) => {
    const contenido = <><span><strong>{TIPO[m.tipo]}</strong><small>{fechaHora(m.creado)}, {NOMBRE_MEDIO[m.medio].toLowerCase()}. {m.detalle}</small></span><b>{pesos(m.importe)}</b></>
    return m.ventaId ? <Link className="fila" key={m.id} to={`/ventas/${m.ventaId}`}>{contenido}</Link> : <div className="fila" key={m.id}>{contenido}</div>
  })}</div>
)

export function VerTurno() {
  const { id } = useParams()
  return (
    <Cargar consulta={useDatos<TurnoDetalle>(`/turnos/${id}`)}>{(t) => (
      <Pantalla titulo={`${t.caja}, ${t.usuario}`} volver={{ a: '/caja', texto: 'Caja' }} accion={<Resultado t={t} />}>
        <p className="subtitulo">Abrió el {fechaHora(t.abierto)}{t.cerrado ? ` y cerró el ${fechaHora(t.cerrado)}` : ''}.</p>
        {t.cerrado && <>
          <dl className="datos">
            <div><dt>Fondo</dt><dd>{pesos(t.fondo)}</dd></div>
            <div><dt>Efectivo esperado</dt><dd>{pesos(t.esperado!)}</dd></div>
            <div><dt>Efectivo contado</dt><dd>{pesos(t.contado!)}</dd></div>
          </dl>
          {t.motivo && <p className="nota ojo">{t.motivo}</p>}
          <Seccion titulo="Por medio de pago">
            <dl className="datos">{t.totales!.map((x) => <div key={x.medio}><dt>{NOMBRE_MEDIO[x.medio]}</dt><dd>{pesos(x.importe)}</dd></div>)}</dl>
          </Seccion>
        </>}
        <Seccion titulo="Movimientos"><Movimientos t={t} /></Seccion>
      </Pantalla>
    )}</Cargar>
  )
}
