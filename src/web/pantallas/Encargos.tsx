import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { fechaHora } from '../../compartido/fechas.ts'
import { NOMBRE_CANAL, type Canal, type ClienteResumen, type Encargo, type EstadoEncargo } from '../../compartido/tipos.ts'
import { pedir, useAccion, useDatos } from '../api.ts'
import { conCliente, empezarVenta, ventaNueva } from '../borrador.ts'
import { Campo, Cantidad, Cargar, Dialogo, EnlaceFicha, Etiqueta, EtiquetaCondicion, Fallo, Mensaje, Opciones, Pantalla, plural, Seccion, useAncho, Vacio, type Tono } from '../componentes/basicos.tsx'
import { BuscarProducto } from '../componentes/BuscarProducto.tsx'
import { ElegirCliente } from '../componentes/ElegirCliente.tsx'
import { useUsuario } from '../sesion.tsx'

const COLUMNAS = [
  { estado: 'nuevo', titulo: 'Por preparar', vacio: 'No hay encargos nuevos.' },
  { estado: 'preparando', titulo: 'En preparación', vacio: 'Nadie está preparando un encargo.' },
  { estado: 'listo', titulo: 'Listos', vacio: 'No hay encargos esperando.' },
] as const
const NOMBRE_ESTADO: Record<EstadoEncargo, [Tono, string]> = {
  nuevo: ['ojo', 'Por preparar'], preparando: ['marca', 'En preparación'], listo: ['bien', 'Listo para retirar'], entregado: ['neutro', 'Entregado'], cancelado: ['malo', 'Cancelado'],
}

/** Cuánto falta para la hora prometida, en palabras cortas. */
export function falta(prometido: string, ahora = Date.now()): { texto: string; tarde: boolean } {
  const min = Math.round((new Date(prometido).getTime() - ahora) / 60_000)
  const m = Math.abs(min)
  const cuanto = m < 60 ? `${m} min` : m < 60 * 24 ? `${Math.round(m / 60)} h` : plural(Math.round(m / 1440), 'día')
  return { texto: min < 0 ? `Atrasado ${cuanto}` : `En ${cuanto}`, tarde: min < 0 }
}

export function Encargos() {
  const [nuevo, setNuevo] = useState(false)
  const [ver, setVer] = useState<(typeof COLUMNAS)[number]['estado']>('nuevo')
  const navegar = useNavigate()
  const encargos = useDatos<Encargo[]>('/encargos')
  const ancho = useAncho()
  const [elegido, setElegido] = useState(0)
  return (
    <Pantalla titulo="Encargos" bajada="El cliente pide antes y retira sin esperar, con un código corto." ancha accion={<button className="principal" onClick={() => setNuevo(true)}>Nuevo encargo</button>}>
      <Cargar consulta={encargos}>{(lista) => {
        const abiertos = lista.filter((e) => COLUMNAS.some((c) => c.estado === e.estado))
        // Al entrar se muestra el que alguien ya está preparando.
        const actual = ancho ? abiertos.find((e) => e.id === elegido) ?? abiertos.find((e) => e.estado === 'preparando') ?? abiertos[0] : undefined
        const tablero = <>
          <div className="soloCelular"><Opciones titulo="Ver encargos" nombre="columna" compacto valor={ver} alCambiar={setVer}
            opciones={COLUMNAS.map((c) => ({ valor: c.estado, texto: `${c.titulo} ${lista.filter((e) => e.estado === c.estado).length}` }))} /></div>
          <div className="columnas" data-ver={ver}>{COLUMNAS.map((c) => {
            const suyos = lista.filter((e) => e.estado === c.estado)
            return (
              <section key={c.estado} data-estado={c.estado} aria-label={c.titulo}>
                <h2>{c.titulo}<span>{suyos.length}</span></h2>
                {suyos.length === 0 ? <Vacio>{c.vacio}</Vacio> : suyos.map((e) => <Tarjeta key={e.id} e={e} elegida={e === actual} alElegir={ancho ? () => setElegido(e.id) : undefined} />)}
              </section>
            )
          })}</div>
          {lista.some((e) => e.estado === 'entregado') && (
            <Seccion titulo="Entregados en las últimas 24 horas">
              <div className="lista">{lista.filter((e) => e.estado === 'entregado').map((e) => <Link className="fila" key={e.id} to={`/encargos/${e.id}`}><b className="codigo">{e.codigo}</b><span><strong>{e.nombre}</strong><small>{resumen(e)}</small></span></Link>)}</div>
            </Seccion>
          )}
        </>
        return actual ? (
          <div className="conPanel"><div className="apilados">{tablero}</div>
            <aside className="panel" aria-label="Encargo elegido" key={actual.id}>
              <div className="encabezado"><h2>Encargo {actual.codigo}</h2><Estado e={actual} /></div>
              <p className="suave">{contar(actual)}</p>
              <Detalle e={actual} />
            </aside>
          </div>
        ) : tablero
      }}</Cargar>
      <Dialogo titulo="Nuevo encargo" abierto={nuevo} cerrar={() => setNuevo(false)}><Nuevo alGuardar={(id) => navegar(`/encargos/${id}`)} /></Dialogo>
    </Pantalla>
  )
}

const resumen = (e: Encargo) => e.items.map((i) => `${i.cantidad} × ${i.nombre}`).join(', ')

function Tarjeta({ e, elegida, alElegir }: { e: Encargo; elegida: boolean; alElegir?: () => void }) {
  const f = falta(e.prometido)
  const noAlcanza = e.estado === 'nuevo' && e.items.some((i) => i.disponible < i.cantidad)
  return (
    <EnlaceFicha className="tarjeta" a={`/encargos/${e.id}`} elegida={elegida} alElegir={alElegir}>
      <span className="arriba"><b className="codigo">{e.codigo}</b>{e.estado !== 'listo' && <Etiqueta tono={f.tarde ? 'malo' : 'neutro'}>{f.texto}</Etiqueta>}</span>
      <strong>{e.nombre}</strong>
      <small>{resumen(e)}</small>
      <span className="abajo"><small>{NOMBRE_CANAL[e.canal]}</small>{noAlcanza && <Etiqueta tono="malo">Falta stock</Etiqueta>}{e.items.some((i) => i.condicion !== 'libre') && <Etiqueta>Con receta</Etiqueta>}</span>
    </EnlaceFicha>
  )
}

const PLAZOS = [{ valor: 30, texto: '30 min' }, { valor: 60, texto: '1 hora' }, { valor: 180, texto: '3 horas' }, { valor: 1440, texto: 'Mañana' }]

function Nuevo({ alGuardar }: { alGuardar: (id: number) => void }) {
  const [items, setItems] = useState<{ productoId: number; nombre: string; cantidad: number }[]>([])
  const [cliente, setCliente] = useState<ClienteResumen | null>(null)
  const [d, setD] = useState({ nombre: '', telefono: '', canal: 'whatsapp' as Canal, nota: '', minutos: 60 })
  const guardar = useAccion(() => pedir<{ id: number }>('POST', '/encargos', { ...d, clienteId: cliente?.id ?? null, items: items.map(({ productoId, cantidad }) => ({ productoId, cantidad })) }), ({ id }) => alGuardar(id), 'Encargo anotado')
  return (
    <form onSubmit={(e) => { e.preventDefault(); guardar.mutate(undefined) }}>
      <BuscarProducto etiqueta="Buscar producto para el encargo" alElegir={(p) => setItems(items.some((i) => i.productoId === p.id) ? items.map((i) => i.productoId === p.id ? { ...i, cantidad: i.cantidad + 1 } : i) : [...items, { productoId: p.id, nombre: p.nombre, cantidad: 1 }])} />
      {items.length > 0 && <div className="lista">{items.map((i) => (
        <div className="fila" key={i.productoId}><span><strong>{i.nombre}</strong></span><Cantidad nombre={i.nombre} valor={i.cantidad} alCambiar={(n) => setItems(n < 1 ? items.filter((x) => x !== i) : items.map((x) => x === i ? { ...x, cantidad: n } : x))} /></div>
      ))}</div>}
      {cliente ? (
        <div className="fila elegido"><span><strong>{cliente.nombre}</strong><small>{cliente.telefono || 'Sin teléfono'}</small></span><button type="button" className="simple" onClick={() => setCliente(null)}>Quitar</button></div>
      ) : <ElegirCliente ayuda="Cliente cargado (opcional)" alElegir={(c) => { setCliente(c); setD({ ...d, nombre: c.nombre, telefono: c.telefono }) }} />}
      {!cliente && <div className="dos">
        <Campo etiqueta="A nombre de"><input value={d.nombre} onChange={(e) => setD({ ...d, nombre: e.target.value })} required /></Campo>
        <Campo etiqueta="Teléfono"><input type="tel" value={d.telefono} onChange={(e) => setD({ ...d, telefono: e.target.value })} /></Campo>
      </div>}
      <Opciones titulo="Para cuándo" nombre="plazo" valor={d.minutos} alCambiar={(minutos) => setD({ ...d, minutos })} opciones={PLAZOS} />
      <Opciones titulo="Cómo lo pidió" nombre="canal" valor={d.canal} alCambiar={(canal) => setD({ ...d, canal })} opciones={(['whatsapp', 'telefono', 'mostrador'] as Canal[]).map((c) => ({ valor: c, texto: NOMBRE_CANAL[c] }))} />
      <Campo etiqueta="Nota"><input value={d.nota} onChange={(e) => setD({ ...d, nota: e.target.value })} placeholder="Por ejemplo, retira el hijo" /></Campo>
      <Fallo error={guardar.error} />
      <button className="principal" disabled={guardar.isPending || items.length === 0}>Anotar encargo</button>
    </form>
  )
}

const Estado = ({ e }: { e: Encargo }) => <Etiqueta tono={NOMBRE_ESTADO[e.estado][0]}>{NOMBRE_ESTADO[e.estado][1]}</Etiqueta>
const contar = (e: Encargo) => `${e.nombre}${e.telefono && `, ${e.telefono}`}. Pedido por ${NOMBRE_CANAL[e.canal].toLowerCase()} el ${fechaHora(e.creado)}, prometido para el ${fechaHora(e.prometido)}.`

export function VerEncargo() {
  const { id } = useParams()
  return (
    <Cargar consulta={useDatos<Encargo>(`/encargos/${id}`)}>{(e) => (
      <Pantalla titulo={`Encargo ${e.codigo}`} volver={{ a: '/encargos', texto: 'Encargos' }} accion={<Estado e={e} />} bajada={contar(e)}><Detalle e={e} /></Pantalla>
    )}</Cargar>
  )
}

/** Qué lleva el encargo y lo que se puede hacer con él. Se usa en su ficha y al lado del tablero. */
function Detalle({ e }: { e: Encargo }) {
  const { sucursal } = useUsuario()
  const navegar = useNavigate()
  const [avisando, setAvisando] = useState(false)
  const preparar = useAccion(() => pedir('POST', `/encargos/${e.id}/preparar`), undefined, 'Productos reservados')
  const cancelar = useAccion(() => pedir('POST', `/encargos/${e.id}/cancelar`), undefined, 'Encargo cancelado')
  const entregar = useAccion(async () => {
    const nueva = ventaNueva()
    const base = e.clienteId ? conCliente(nueva, await pedir<ClienteResumen>('GET', `/clientes/${e.clienteId}`)) : nueva
    empezarVenta({ ...base, encargo: { id: e.id, codigo: e.codigo }, items: e.items.map(({ productoId, nombre, forma, condicion, cantidad }) => ({ productoId, nombre, forma, condicion, cantidad })) })
  }, () => navegar('/vender'))
  return (
    <>
      {e.nota && <p className="nota ojo">{e.nota}</p>}
      {e.estado === 'preparando' && <Controlar e={e} />}
      <div className="lista">{e.items.map((i) => (
        <div className="fila" key={i.productoId}>
          <span><strong>{i.cantidad} × {i.nombre}</strong><small>{e.estado === 'nuevo' ? `Hay ${i.disponible} para vender` : i.codigoBarras}</small></span>
          <EtiquetaCondicion condicion={i.condicion} />
          {e.estado === 'preparando' && <Etiqueta tono={i.controlado === i.cantidad ? 'bien' : 'neutro'}>{i.controlado} de {i.cantidad}</Etiqueta>}
        </div>
      ))}</div>
      <Fallo error={preparar.error ?? cancelar.error ?? entregar.error} />
      {e.controlo && <p className="suave">Controló {e.controlo}{e.listo && `, el ${fechaHora(e.listo)}`}.</p>}
      <div className="botones">
        {e.estado === 'nuevo' && <button className="principal" disabled={preparar.isPending} onClick={() => preparar.mutate(undefined)}>Empezar a preparar</button>}
        {e.estado === 'listo' && <>
          <button className="principal" disabled={entregar.isPending} onClick={() => entregar.mutate(undefined)}>Entregar y cobrar</button>
          <button onClick={() => setAvisando(true)}>Avisar que está listo</button>
        </>}
        {e.ventaId && <Link className="boton" to={`/ventas/${e.ventaId}`}>Ver la venta</Link>}
        {['nuevo', 'preparando', 'listo'].includes(e.estado) && <button className="simple malo" disabled={cancelar.isPending} onClick={() => cancelar.mutate(undefined)}>Cancelar encargo</button>}
      </div>
      <Dialogo titulo="Avisar que está listo" abierto={avisando} cerrar={() => setAvisando(false)}>
        <p>La aplicación no manda mensajes. Copialo y mandalo desde el WhatsApp de la farmacia.</p>
        <Mensaje texto={`Hola ${e.nombre.split(' ')[0]}, tu encargo ${e.codigo} ya está listo en la sucursal ${sucursal}. Mostrá ese código en el mostrador y lo retirás sin hacer fila.`} />
      </Dialogo>
    </>
  )
}

/** Doble control: cada envase que entra en la bolsa se escanea, y uno que no corresponde se rechaza. */
function Controlar({ e }: { e: Encargo }) {
  const [codigo, setCodigo] = useState('')
  const caja = useRef<HTMLInputElement>(null)
  const prueba = useDatos<{ accesos: unknown[] }>('/salud').data?.accesos.length
  const leer = useAccion((c: string) => pedir<{ listo: boolean }>('POST', `/encargos/${e.id}/controlar`, { codigo: c }), () => setCodigo(''))
  useEffect(() => { caja.current?.focus() }, [])
  const total = e.items.reduce((t, i) => t + i.cantidad, 0)
  const van = e.items.reduce((t, i) => t + i.controlado, 0)
  const siguiente = e.items.find((i) => i.controlado < i.cantidad)
  return (
    <form className="control" onSubmit={(ev) => { ev.preventDefault(); if (codigo.trim()) leer.mutate(codigo.trim()) }}>
      <h2>Escaneá cada envase antes de cerrar la bolsa</h2>
      <progress value={van} max={total} aria-label={`${van} de ${total} envases controlados`} />
      <div className="enLinea">
        <div className="buscar"><input ref={caja} aria-label="Código de barras del envase" inputMode="numeric" autoComplete="off" placeholder="Código de barras" value={codigo} onChange={(ev) => setCodigo(ev.target.value)} /></div>
        <button className="principal" disabled={leer.isPending}>Controlar</button>
      </div>
      <Fallo error={leer.error} />
      {prueba && siguiente && <button type="button" className="simple" disabled={leer.isPending} onClick={() => leer.mutate(siguiente.codigoBarras)}>Simular la lectura de {siguiente.nombre}</button>}
    </form>
  )
}
