import { Link } from 'react-router'
import { pesosRedondos } from '../../compartido/dinero.ts'
import { fechaCorta } from '../../compartido/fechas.ts'
import type { Inicio as Datos, TurnoDetalle } from '../../compartido/tipos.ts'
import { useDatos } from '../api.ts'
import { Cargar, Etiqueta, Indicador, Pantalla, plural, Seccion, Vacio } from '../componentes/basicos.tsx'
import { Icono } from '../componentes/dibujos.tsx'
import { Barras } from '../componentes/Barras.tsx'
import { OfrecerRecorrido } from '../recorrido.tsx'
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
      <OfrecerRecorrido />
      {turno.data === null && (
        <div className="turno">
          <p><strong>Tu caja está cerrada</strong>Abrí un turno para empezar a vender</p>
          <Link className="boton principal" to="/caja">Abrir turno</Link>
        </div>
      )}
      <Cargar consulta={inicio}>{(d) => (
        <>
          <dl className="indicadores">
            <Indicador titulo="Ventas de hoy" valor={pesosRedondos(d.importeHoy)} ahora={d.importeHoy} antes={d.importeAyerMismaHora} contra="que ayer a esta hora" pie={plural(d.ventasHoy, 'venta')} />
            <Indicador titulo="Venta promedio" valor={pesosRedondos(d.ventasHoy ? d.importeHoy / d.ventasHoy : 0)} pie={`${plural(d.ventasHoy, 'venta')} hoy`} />
            <Indicador titulo="Por cobrar a obras sociales" valor={pesosRedondos(d.porCobrarObrasSociales)} pie="Presentado y por presentar" />
            <Indicador titulo="Por cobrar a clientes" valor={pesosRedondos(d.fiado)} pie="En cuenta corriente" />
          </dl>
          <div className="graficos">
            <Seccion titulo="Para hacer hoy"><Pendientes d={d} /></Seccion>
            <Seccion titulo="Ventas de los últimos siete días">
              <div><Barras titulo="En miles de pesos" resaltar={d.porDia.at(-1)!.fecha}
                barras={d.porDia.map((x, i) => ({ clave: x.fecha, etiqueta: i === 6 ? 'Hoy' : DIA.format(new Date(x.fecha)), valor: x.importe, corto: Math.round(x.importe / 100_000).toLocaleString('es-AR'), texto: pesosRedondos(x.importe), detalle: i === 6 ? 'hoy' : `el ${fechaCorta(x.fecha)}` }))} /></div>
            </Seccion>
          </div>
        </>
      )}</Cargar>
    </Pantalla>
  )
}

/** Lo que hay para hacer, de lo más urgente a lo que puede esperar. Cada línea lleva a donde se resuelve. */
function Pendientes({ d }: { d: Datos }) {
  const pendientes: { n: number; a: string; texto: string; apuro?: 'malo' | 'ojo' }[] = [
    { n: d.vencidos, a: '/vencimientos', texto: d.vencidos === 1 ? 'lote vencido' : 'lotes vencidos', apuro: 'malo' as const },
    { n: d.recetasUrgentes, a: '/obras-sociales', texto: d.recetasUrgentes === 1 ? 'receta por presentar' : 'recetas por presentar', apuro: 'malo' as const },
    { n: d.tratamientosPorTerminar, a: '/tratamientos', texto: d.tratamientosPorTerminar === 1 ? 'tratamiento por terminarse' : 'tratamientos por terminarse', apuro: 'ojo' as const },
    { n: d.porReponer, a: '/reponer', texto: d.porReponer === 1 ? 'producto para reponer' : 'productos para reponer', apuro: 'ojo' as const },
    { n: d.porVencer, a: '/vencimientos', texto: d.porVencer === 1 ? 'lote por vencer' : 'lotes por vencer', apuro: 'ojo' as const },
    { n: d.encargosPorPreparar, a: '/encargos', texto: d.encargosPorPreparar === 1 ? 'encargo por preparar' : 'encargos por preparar' },
    { n: d.encargosListos, a: '/encargos', texto: d.encargosListos === 1 ? 'encargo listo' : 'encargos listos' },
    { n: d.citasHoy, a: '/agenda', texto: d.citasHoy === 1 ? 'cita' : 'citas' },
    { n: d.transferencias, a: '/reponer?ver=sucursales', texto: d.transferencias === 1 ? 'envío entre sucursales' : 'envíos entre sucursales' },
  ].filter((p) => p.n > 0)
  if (pendientes.length === 0) return <Vacio>No hay nada pendiente.</Vacio>
  return (
    <div className="lista pendientes">
      {pendientes.map((p) => (
        <Link key={p.texto} className="fila" to={p.a}><b className={p.apuro}>{p.n}</b>{' '}<span>{p.texto}</span>{p.apuro && <Etiqueta tono={p.apuro}>{p.apuro === 'malo' ? 'Urgente' : 'Pronto'}</Etiqueta>}<Icono de="seguir" /></Link>
      ))}
    </div>
  )
}
