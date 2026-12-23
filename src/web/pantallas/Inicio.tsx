import { Link } from 'react-router'
import { pesosRedondos } from '../../compartido/dinero.ts'
import { fechaCorta, fechaHora } from '../../compartido/fechas.ts'
import type { Inicio as Datos, TurnoDetalle } from '../../compartido/tipos.ts'
import { useDatos } from '../api.ts'
import { Cargar, Indicador, Pantalla, plural, Seccion, Vacio } from '../componentes/basicos.tsx'
import { Tarea, type Figura } from '../componentes/dibujos.tsx'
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
    <Pantalla titulo={`${fecha[0]!.toUpperCase()}${fecha.slice(1)}`} bajada={`${usuario.nombre}, sucursal ${usuario.sucursal}`} ancha>
      <Cargar consulta={turno}>{(t) => (
        <div className={t ? 'turno' : 'turno cerrado'}>
          <p>{t ? <><strong>{t.caja} abierta</strong>Desde el {fechaHora(t.abierto)}</> : <><strong>Tu caja está cerrada</strong>Abrí un turno para empezar a vender</>}</p>
          {t ? <Link className="boton principal" to="/vender">Nueva venta</Link> : <Link className="boton principal" to="/caja">Abrir turno</Link>}
        </div>
      )}</Cargar>
      <Cargar consulta={inicio}>{(d) => (
        <>
          <Seccion titulo="Para hacer hoy"><Pendientes d={d} /></Seccion>
          <div className="graficos">
            <Seccion titulo="Cuentas">
              <dl className="indicadores">
                <Indicador titulo="Ventas de hoy" valor={pesosRedondos(d.importeHoy)} ahora={d.importeHoy} antes={d.importeAyerMismaHora} contra="que ayer a esta hora" pie={plural(d.ventasHoy, 'venta')} />
                <Indicador titulo="Venta promedio" valor={pesosRedondos(d.ventasHoy ? d.importeHoy / d.ventasHoy : 0)} pie={`${plural(d.ventasHoy, 'venta')} hoy`} />
                <Indicador titulo="Deben las obras sociales" valor={pesosRedondos(d.porCobrarObrasSociales)} pie="Presentado y por presentar" />
                <Indicador titulo="Deben los clientes" valor={pesosRedondos(d.fiado)} pie="En cuenta corriente" />
              </dl>
            </Seccion>
            <Seccion titulo="Últimos siete días">
              <div><Barras titulo="Tocá un día para ver cuánto se vendió" resaltar={d.porDia.at(-1)!.fecha}
                barras={d.porDia.map((x, i) => ({ clave: x.fecha, etiqueta: i === 6 ? 'Hoy' : DIA.format(new Date(x.fecha)), valor: x.importe, texto: pesosRedondos(x.importe), detalle: i === 6 ? 'hoy' : `el ${fechaCorta(x.fecha)}` }))} /></div>
            </Seccion>
          </div>
        </>
      )}</Cargar>
    </Pantalla>
  )
}

function Pendientes({ d }: { d: Datos }) {
  const todos: { n: number; a: string; texto: string; figura: Figura; tono: string }[] = [
    { n: d.encargosPorPreparar, a: '/encargos', texto: d.encargosPorPreparar === 1 ? 'encargo por preparar' : 'encargos por preparar', figura: 'encargo', tono: 'marca' },
    { n: d.encargosListos, a: '/encargos', texto: d.encargosListos === 1 ? 'encargo listo' : 'encargos listos', figura: 'listo', tono: 'bien' },
    { n: d.vencidos, a: '/vencimientos', texto: d.vencidos === 1 ? 'lote vencido' : 'lotes vencidos', figura: 'vencido', tono: 'malo' },
    { n: d.recetasUrgentes, a: '/obras-sociales', texto: d.recetasUrgentes === 1 ? 'receta por presentar' : 'recetas por presentar', figura: 'receta', tono: 'malo' },
    { n: d.citasHoy, a: '/agenda', texto: d.citasHoy === 1 ? 'cita' : 'citas', figura: 'cita', tono: 'marca' },
    { n: d.transferencias, a: '/reponer?ver=sucursales', texto: d.transferencias === 1 ? 'envío entre sucursales' : 'envíos entre sucursales', figura: 'envio', tono: 'marca' },
    { n: d.tratamientosPorTerminar, a: '/tratamientos', texto: d.tratamientosPorTerminar === 1 ? 'tratamiento por terminarse' : 'tratamientos por terminarse', figura: 'tratamiento', tono: 'ojo' },
    { n: d.porReponer, a: '/reponer', texto: d.porReponer === 1 ? 'producto para reponer' : 'productos para reponer', figura: 'reponer', tono: 'ojo' },
    { n: d.porVencer, a: '/vencimientos', texto: d.porVencer === 1 ? 'lote por vencer' : 'lotes por vencer', figura: 'porVencer', tono: 'ojo' },
  ]
  const pendientes = todos.filter((p) => p.n > 0)
  if (pendientes.length === 0) return <Vacio>No hay nada pendiente.</Vacio>
  return (
    <div className="circulos">
      {pendientes.map((p) => <Link key={p.figura} className={`circulo ${p.tono}`} to={p.a}><span className="aro"><Tarea de={p.figura} /></span><b>{p.n}</b>{' '}<span>{p.texto}</span></Link>)}
    </div>
  )
}
