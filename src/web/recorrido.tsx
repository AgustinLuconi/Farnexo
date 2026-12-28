/** El recorrido de la demo: muestra lo principal en pocos pasos. No bloquea nada, la aplicación se puede usar mientras tanto. */
import { useEffect, useState, useSyncExternalStore } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { fechaArgentina } from '../compartido/fechas.ts'
import type { ClienteResumen, ProductoResumen, Salud } from '../compartido/tipos.ts'
import { pedir, useDatos } from './api.ts'
import { avisar } from './avisos.tsx'
import { conCliente, empezarVenta, ventaNueva } from './borrador.ts'
import { Icono } from './componentes/dibujos.tsx'
import { useUsuario } from './sesion.tsx'

const PASOS: { a: string; titulo: string; texto: string; tecnico?: boolean }[] = [
  { a: '/vender', titulo: 'Una venta con receta y obra social', texto: 'Esta venta ya está cargada, con datos inventados. La aplicación calcula qué cubre la obra social y cuánto paga el cliente. Seguí hasta «Cobrar» para registrarla.' },
  { a: '/vencimientos', titulo: 'Lo que está por vencer', texto: 'Cada lote tiene su fecha. Acá aparece lo vencido y lo próximo a vencer, a tiempo para apartarlo y devolverlo.' },
  { a: '/caja', titulo: 'El cierre de caja es a ciegas', texto: 'Quien cierra cuenta los billetes sin ver cuánto debería haber. Si no coincide, la aplicación avisa y pide el motivo.' },
  { a: '/reportes', titulo: 'Cómo viene la farmacia', texto: 'Ventas, margen, horas pico y plata parada en el estante, por sucursal o de toda la cadena.', tecnico: true },
]
const VENTA_LISTA = { titulo: 'La venta quedó registrada', texto: 'Bajó el stock del lote que vence primero y el pago quedó anotado. Desde acá podés imprimir el comprobante.' }

let paso: number | null = null
const oyentes = new Set<() => void>()
const irAlPaso = (nuevo: number | null) => { paso = nuevo; oyentes.forEach((o) => o()) }
const usePaso = () => useSyncExternalStore((o) => { oyentes.add(o); return () => oyentes.delete(o) }, () => paso)
export const cerrarRecorrido = () => irAlPaso(null)

/** Deja lista la venta del primer paso. Los mismos productos y clientes que traen los datos de ejemplo. */
async function prepararVenta() {
  const [productos, clientes] = await Promise.all([pedir<ProductoResumen[]>('GET', '/productos?q=enalapril'), pedir<ClienteResumen[]>('GET', '/clientes?q=20000003')])
  const producto = productos.find((p) => p.disponible >= 2), cliente = clientes[0]
  if (!producto || !cliente) throw new Error('Faltan los datos de ejemplo')
  const venta = conCliente(ventaNueva(), cliente)
  empezarVenta({
    ...venta,
    items: [{ productoId: producto.id, nombre: producto.nombre, forma: producto.forma, condicion: producto.condicion, cantidad: 2 }],
    receta: { ...venta.receta, cuir: `DEMO-${venta.clave.slice(0, 8).toUpperCase()}`, fecha: fechaArgentina(new Date()), medico: 'Dra. Inventada', matricula: '1234', token: '123456' },
  })
}

const LUGAR = 'farnexo.recorrido'
const yaLoVio = () => { try { return localStorage.getItem(LUGAR) !== null } catch { return false } }
const recordar = () => { try { localStorage.setItem(LUGAR, 'visto') } catch { /* Se vuelve a ofrecer la próxima vez. */ } }

/** La invitación, en el inicio de la demo. Quien ya lo vio o no lo quiso tiene solo un enlace. */
export function OfrecerRecorrido() {
  const salud = useDatos<Salud>('/salud')
  const enCurso = usePaso() !== null
  const navegar = useNavigate()
  const [visto, setVisto] = useState(yaLoVio)
  const [preparando, setPreparando] = useState(false)
  if (!salud.data?.ejemplo || enCurso) return null
  const empezar = async () => {
    setPreparando(true)
    await prepararVenta().catch(() => avisar('No se pudo preparar la venta de ejemplo. Podés armarla a mano.'))
    recordar()
    irAlPaso(0)
    navegar(PASOS[0]!.a)
  }
  if (visto) return <button type="button" className="simple verRecorrido" disabled={preparando} onClick={empezar}>Ver el recorrido</button>
  return (
    <div className="turno">
      <p><strong>¿Primera vez acá?</strong>Conocé lo principal en un par de minutos</p>
      <div className="botones">
        <button type="button" className="simple" onClick={() => { recordar(); setVisto(true) }}>Ahora no</button>
        <button type="button" className="principal" disabled={preparando} onClick={empezar}>Empezar el recorrido</button>
      </div>
    </div>
  )
}

/** El paso actual, arriba de la pantalla. */
export function Recorrido() {
  const n = usePaso()
  const { esTecnico } = useUsuario()
  const { pathname } = useLocation()
  const navegar = useNavigate()
  useEffect(() => cerrarRecorrido, [])
  if (n === null) return null
  const pasos = PASOS.filter((p) => !p.tecnico || esTecnico)
  const actual = pasos[n]!
  const vendio = n === 0 && /^\/ventas\/\d+$/.test(pathname)
  const { titulo, texto } = vendio ? VENTA_LISTA : actual
  const ir = (a: number) => { irAlPaso(a); navegar(pasos[a]!.a) }
  const ultimo = n === pasos.length - 1
  return (
    <aside className="recorrido" aria-label="Recorrido">
      <div role="status">
        <small>Paso {n + 1} de {pasos.length}</small>
        <h2>{titulo}</h2>
        <p>{texto}</p>
      </div>
      <div className="botones">
        {!vendio && pathname !== actual.a && <button type="button" className="simple" onClick={() => navegar(actual.a)}>Volver a este paso</button>}
        {n > 0 && <button type="button" onClick={() => ir(n - 1)}>Anterior</button>}
        <button type="button" className="principal" onClick={() => { if (ultimo) { cerrarRecorrido(); navegar('/') } else ir(n + 1) }}>{ultimo ? 'Terminar' : 'Siguiente'}</button>
      </div>
      <button type="button" className="cerrar" aria-label="Cerrar el recorrido" onClick={cerrarRecorrido}><Icono de="cerrar" /></button>
    </aside>
  )
}
