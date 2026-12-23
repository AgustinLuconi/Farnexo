import { Link } from 'react-router'
import { pesosRedondos } from '../../compartido/dinero.ts'
import { fechaCorta, fechaHora } from '../../compartido/fechas.ts'
import type { Inicio as Datos, TurnoDetalle } from '../../compartido/tipos.ts'
import { useDatos } from '../api.ts'
import { Cargar, Indicador, Pantalla, plural, Seccion, Vacio } from '../componentes/basicos.tsx'
import { Icono } from '../componentes/dibujos.tsx'
import { Barras } from '../componentes/Barras.tsx'
import { useUsuario } from '../sesion.tsx'

const DIA = new Intl.DateTimeFormat('es-AR', { weekday: 'short', timeZone: 'UTC' })
const HOY = new Intl.DateTimeFormat('es-AR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'America/Argentina/Buenos_Aires' })

export function Inicio() {
  const usuario = useUsuario()
  const inicio = useDatos<Datos>('/inicio')
  const turno = useDatos<TurnoDetalle | null>('/turnos/actual')
  const fecha = HOY.format(new Date())
  return (
    <Pantalla titulo={`${fecha[0]!.toUpperCase()}${fecha.slice(1)}`} bajada={`${usuario.nombre}, sucursal ${usuario.sucursal}`} ancha accion={<Cargar consulta={turno}>{(t) => (
      <div className="turno">
        <p>{t ? <><strong>{t.caja} abierta</strong>Desde el {fechaHora(t.abierto)}</> : <><strong>Tu caja está cerrada</strong>Abrí un turno para empezar a vender</>}</p>
        {t ? <Link className="boton principal" to="/vender">Nueva venta</Link> : <Link className="boton principal" to="/caja">Abrir turno</Link>}
      </div>
    )}</Cargar>}>
      <Cargar consulta={inicio}>{(d) => (
        <>
          <section className="portada" aria-label="Ventas">
            <dl className="portadaCifras">
              <Indicador titulo="Ventas de hoy" valor={pesosRedondos(d.importeHoy)} ahora={d.importeHoy} antes={d.importeAyerMismaHora} contra="que ayer a esta hora" pie={plural(d.ventasHoy, 'venta')} />
              <Indicador titulo="Venta promedio" valor={pesosRedondos(d.ventasHoy ? d.importeHoy / d.ventasHoy : 0)} pie={`${plural(d.ventasHoy, 'venta')} hoy`} />
            </dl>
            <Barras titulo="Últimos siete días" resaltar={d.porDia.at(-1)!.fecha}
              barras={d.porDia.map((x, i) => ({ clave: x.fecha, etiqueta: i === 6 ? 'Hoy' : DIA.format(new Date(x.fecha)), valor: x.importe, texto: pesosRedondos(x.importe), detalle: i === 6 ? 'hoy' : `el ${fechaCorta(x.fecha)}` }))} />
          </section>
          <div className="inicioDos">
            <Seccion titulo="Para hacer hoy"><Pendientes d={d} /></Seccion>
            <Seccion titulo="Por cobrar">
              <dl className="indicadores">
                <Indicador titulo="Obras sociales" valor={pesosRedondos(d.porCobrarObrasSociales)} pie="Presentado y por presentar" />
                <Indicador titulo="Clientes" valor={pesosRedondos(d.fiado)} pie="En cuenta corriente" />
              </dl>
            </Seccion>
          </div>
        </>
      )}</Cargar>
    </Pantalla>
  )
}

/** Primero lo que no puede esperar. */
const URGENCIA = ['malo', 'ojo', 'marca', 'bien'] as const

function Pendientes({ d }: { d: Datos }) {
  const todos: { n: number; a: string; texto: string; tono: typeof URGENCIA[number] }[] = [
    { n: d.encargosPorPreparar, a: '/encargos', texto: d.encargosPorPreparar === 1 ? 'encargo por preparar' : 'encargos por preparar', tono: 'marca' },
    { n: d.encargosListos, a: '/encargos', texto: d.encargosListos === 1 ? 'encargo listo' : 'encargos listos', tono: 'bien' },
    { n: d.vencidos, a: '/vencimientos', texto: d.vencidos === 1 ? 'lote vencido' : 'lotes vencidos', tono: 'malo' },
    { n: d.recetasUrgentes, a: '/obras-sociales', texto: d.recetasUrgentes === 1 ? 'receta por presentar' : 'recetas por presentar', tono: 'malo' },
    { n: d.citasHoy, a: '/agenda', texto: d.citasHoy === 1 ? 'cita' : 'citas', tono: 'marca' },
    { n: d.transferencias, a: '/reponer?ver=sucursales', texto: d.transferencias === 1 ? 'envío entre sucursales' : 'envíos entre sucursales', tono: 'marca' },
    { n: d.tratamientosPorTerminar, a: '/tratamientos', texto: d.tratamientosPorTerminar === 1 ? 'tratamiento por terminarse' : 'tratamientos por terminarse', tono: 'ojo' },
    { n: d.porReponer, a: '/reponer', texto: d.porReponer === 1 ? 'producto para reponer' : 'productos para reponer', tono: 'ojo' },
    { n: d.porVencer, a: '/vencimientos', texto: d.porVencer === 1 ? 'lote por vencer' : 'lotes por vencer', tono: 'ojo' },
  ]
  const pendientes = todos.filter((p) => p.n > 0).sort((a, b) => URGENCIA.indexOf(a.tono) - URGENCIA.indexOf(b.tono))
  if (pendientes.length === 0) return <Vacio>No hay nada pendiente.</Vacio>
  return (
    <div className="pendientes">
      {pendientes.map((p) => <Link key={p.texto} className={`pendiente ${p.tono}`} to={p.a}><b>{p.n}</b>{' '}<span>{p.texto}</span><Icono de="abrir" /></Link>)}
    </div>
  )
}
