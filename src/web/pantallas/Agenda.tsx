import { useState } from 'react'
import { Link } from 'react-router'
import { pesos } from '../../compartido/dinero.ts'
import { fechaArgentina, sumarDias } from '../../compartido/fechas.ts'
import type { Agenda as Datos, Cita, ClienteResumen, Servicio } from '../../compartido/tipos.ts'
import { NOMBRE_MEDIO } from '../../compartido/reglas.ts'
import { pedir, useAccion, useDatos } from '../api.ts'
import { Campo, Cargar, Dialogo, Etiqueta, Fallo, Opciones, Pantalla, plural, useAncho, Vacio } from '../componentes/basicos.tsx'
import { ElegirCliente } from '../componentes/ElegirCliente.tsx'
import { useUsuario } from '../sesion.tsx'

const LARGA = new Intl.DateTimeFormat('es-AR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })
const HORA = new Intl.DateTimeFormat('es-AR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'America/Argentina/Buenos_Aires' })
const hora = (iso: string) => HORA.format(new Date(iso))

/** Horarios cada 15 minutos, de 9 a 20, que no pisan otra cita ni ya pasaron. */
export function horariosLibres(fecha: string, minutos: number, citas: Pick<Cita, 'inicio' | 'fin' | 'estado'>[], ahora = Date.now()): string[] {
  const ocupadas = citas.filter((c) => c.estado === 'reservada' || c.estado === 'atendida').map((c) => [Date.parse(c.inicio), Date.parse(c.fin)] as const)
  const libres: string[] = []
  for (let m = 9 * 60; m + minutos <= 20 * 60; m += 15) {
    const texto = `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
    const desde = Date.parse(`${fecha}T${texto}:00-03:00`)
    const hasta = desde + minutos * 60_000
    if (desde > ahora && ocupadas.every(([i, f]) => hasta <= i || desde >= f)) libres.push(texto)
  }
  return libres
}

export function Agenda() {
  const hoy = fechaArgentina(new Date())
  const [fecha, setFecha] = useState(hoy)
  const ancho = useAncho()
  const [reservando, setReservando] = useState(false)
  const [reservas, setReservas] = useState(0)
  const [cobrando, setCobrando] = useState<Cita | null>(null)
  const agenda = useDatos<Datos>(`/agenda?fecha=${fecha}`)
  const cerrar = useAccion(({ id, como }: { id: number; como: 'ausente' | 'cancelar' }) => pedir('POST', `/citas/${id}/${como}`), undefined, 'Agenda actualizada')
  const titulo = LARGA.format(new Date(fecha))
  return (
    <Pantalla titulo="Agenda" bajada="Vacunas, presión e inyectables, con horario y sin fila." ancha accion={!ancho && <button className="principal" onClick={() => setReservando(true)}>Reservar</button>}>
      <div className="dia">
        <h2>{fecha === hoy ? 'Hoy, ' : ''}{titulo}</h2>
        <div className="unidos">
          <button aria-label="Día anterior" onClick={() => setFecha(sumarDias(fecha, -1))}>Anterior</button>
          <button disabled={fecha === hoy} onClick={() => setFecha(hoy)}>Hoy</button>
          <button aria-label="Día siguiente" onClick={() => setFecha(sumarDias(fecha, 1))}>Siguiente</button>
        </div>
      </div>
      <Fallo error={cerrar.error} />
      <Cargar consulta={agenda}>{(a) => <div className={ancho ? 'conPanel' : 'apilados'}>
        {a.citas.length === 0 ? <Vacio>No hay nada reservado para este día.</Vacio> : (
          <ol className="horario">{a.citas.map((c) => (
            <li key={c.id} className={c.estado}>
              <time>{hora(c.inicio)}<small>{hora(c.fin)}</small></time>
              <div>
                <span><strong>{c.nombre}</strong><small>{c.servicio}, {c.precio ? pesos(c.precio) : 'sin cargo'}{c.telefono && `. ${c.telefono}`}{c.nota && `. ${c.nota}`}</small></span>
                {c.estado === 'reservada' ? (
                  <span className="botones">
                    <button className="principal" onClick={() => setCobrando(c)}>Atender</button>
                    <button className="simple" disabled={cerrar.isPending} onClick={() => cerrar.mutate({ id: c.id, como: 'ausente' })}>No vino</button>
                    <button className="simple" disabled={cerrar.isPending} onClick={() => cerrar.mutate({ id: c.id, como: 'cancelar' })}>Cancelar</button>
                  </span>
                ) : <Etiqueta tono={c.estado === 'atendida' ? 'bien' : 'neutro'}>{c.estado === 'atendida' ? 'Atendida' : 'No vino'}</Etiqueta>}
              </div>
            </li>
          ))}</ol>
        )}
        {/* Después de cada reserva el formulario empieza de nuevo. */}
        {ancho && <section className="panel"><h2>Reservar</h2><Reservar key={`${fecha} ${reservas}`} fecha={fecha} agenda={a} alGuardar={() => setReservas(reservas + 1)} /></section>}
        <Dialogo titulo={`Reservar para el ${titulo}`} abierto={reservando} cerrar={() => setReservando(false)}><Reservar fecha={fecha} agenda={a} alGuardar={() => setReservando(false)} /></Dialogo>
        <Dialogo titulo={`Atender a ${cobrando?.nombre ?? ''}`} abierto={cobrando !== null} cerrar={() => setCobrando(null)}>{cobrando && <Atender c={cobrando} alGuardar={() => setCobrando(null)} />}</Dialogo>
      </div>}</Cargar>
    </Pantalla>
  )
}

function Reservar({ fecha, agenda, alGuardar }: { fecha: string; agenda: Datos; alGuardar: () => void }) {
  const { esTitular } = useUsuario()
  if (agenda.servicios.length === 0) return <p className="nota ojo">Todavía no hay servicios para reservar.{esTitular ? <Link to="/configuracion">Agregar en Configuración</Link> : ' Los agrega el titular.'}</p>
  return <FormReserva fecha={fecha} agenda={agenda} alGuardar={alGuardar} />
}

function FormReserva({ fecha, agenda, alGuardar }: { fecha: string; agenda: Datos; alGuardar: () => void }) {
  const [servicio, setServicio] = useState<Servicio>(agenda.servicios[0]!)
  const [cliente, setCliente] = useState<ClienteResumen | null>(null)
  const [d, setD] = useState({ nombre: '', telefono: '', hora: '', nota: '' })
  const libres = horariosLibres(fecha, servicio.minutos, agenda.citas)
  const guardar = useAccion(() => pedir('POST', '/citas', { ...d, servicioId: servicio.id, clienteId: cliente?.id ?? null, fecha }), alGuardar, 'Horario reservado')
  return (
    <form onSubmit={(e) => { e.preventDefault(); guardar.mutate(undefined) }}>
      <Opciones titulo="Servicio" nombre="servicio" valor={servicio.id} alCambiar={(id) => { setServicio(agenda.servicios.find((s) => s.id === id)!); setD({ ...d, hora: '' }) }}
        opciones={agenda.servicios.map((s) => ({ valor: s.id, texto: s.nombre, detalle: `${plural(s.minutos, 'minuto')}, ${s.precio ? pesos(s.precio) : 'sin cargo'}` }))} />
      {libres.length === 0 ? <p className="nota ojo">No quedan horarios para este servicio. Probá con otro día.</p>
        : <div className="horas"><Opciones titulo="Horario" nombre="hora" valor={d.hora} alCambiar={(h) => setD({ ...d, hora: h })} opciones={libres.map((h) => ({ valor: h, texto: h }))} /></div>}
      {cliente ? (
        <div className="fila elegido"><span><strong>{cliente.nombre}</strong><small>{cliente.telefono || 'Sin teléfono'}</small></span><button type="button" className="simple" onClick={() => setCliente(null)}>Quitar</button></div>
      ) : <>
        <ElegirCliente ayuda="Cliente cargado (opcional)" alElegir={(c) => { setCliente(c); setD({ ...d, nombre: c.nombre, telefono: c.telefono }) }} />
        <div className="dos">
          <Campo etiqueta="A nombre de"><input value={d.nombre} onChange={(e) => setD({ ...d, nombre: e.target.value })} required /></Campo>
          <Campo etiqueta="Teléfono"><input type="tel" value={d.telefono} onChange={(e) => setD({ ...d, telefono: e.target.value })} /></Campo>
        </div>
      </>}
      <Campo etiqueta="Nota"><input value={d.nota} onChange={(e) => setD({ ...d, nota: e.target.value })} /></Campo>
      <Fallo error={guardar.error} />
      <button className="principal" disabled={guardar.isPending || !d.hora}>{d.hora ? `Reservar a las ${d.hora}` : 'Elegí un horario'}</button>
    </form>
  )
}

function Atender({ c, alGuardar }: { c: Cita; alGuardar: () => void }) {
  const [medio, setMedio] = useState<'efectivo' | 'debito' | 'credito' | 'transferencia'>('efectivo')
  const guardar = useAccion(() => pedir('POST', `/citas/${c.id}/atender`, { medio }), alGuardar, 'Atención registrada')
  return (
    <form onSubmit={(e) => { e.preventDefault(); guardar.mutate(undefined) }}>
      <p>{c.servicio}. {c.precio ? `Cobrale ${pesos(c.precio)}: entra en tu caja abierta.` : 'Es sin cargo.'}</p>
      {c.precio > 0 && <Opciones titulo="Cómo paga" nombre="medioCita" valor={medio} alCambiar={setMedio} opciones={(['efectivo', 'debito', 'credito', 'transferencia'] as const).map((m) => ({ valor: m, texto: NOMBRE_MEDIO[m] }))} />}
      <Fallo error={guardar.error} />
      <button className="principal" disabled={guardar.isPending}>{c.precio ? `Cobrar ${pesos(c.precio)}` : 'Marcar como atendida'}</button>
    </form>
  )
}
