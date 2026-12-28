import { MutationCache, QueryCache, QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { NavLink, Route, Routes, useLocation, useNavigate } from 'react-router'
import { NOMBRE_ROL, type Opcion, type TurnoDetalle, type Usuario } from '../compartido/tipos.ts'
import { ErrorApi, pedir, useAccion, useDatos } from './api.ts'
import { Avisos } from './avisos.tsx'
import { olvidarVentas } from './borrador.ts'
import { Cargar, Dialogo, Fallo, Logo, Pantalla } from './componentes/basicos.tsx'
import { Icono, type NombreIcono } from './componentes/dibujos.tsx'
import { BuscadorGeneral } from './componentes/BuscadorGeneral.tsx'
import { Agenda } from './pantallas/Agenda.tsx'
import { Caja, VerTurno } from './pantallas/Caja.tsx'
import { Clientes, VerCliente } from './pantallas/Clientes.tsx'
import { Configuracion } from './pantallas/Configuracion.tsx'
import { Encargos, VerEncargo } from './pantallas/Encargos.tsx'
import { Ingreso } from './pantallas/Ingreso.tsx'
import { Inicio } from './pantallas/Inicio.tsx'
import { Libros } from './pantallas/Libros.tsx'
import { MiCuenta } from './pantallas/MiCuenta.tsx'
import { ObrasSociales, VerPlan, VerPresentacion } from './pantallas/ObrasSociales.tsx'
import { Precios } from './pantallas/Precios.tsx'
import { Promociones } from './pantallas/Promociones.tsx'
import { Proveedores, VerProveedor } from './pantallas/Proveedores.tsx'
import { Reponer, VerPedido } from './pantallas/Reponer.tsx'
import { Reportes } from './pantallas/Reportes.tsx'
import { Stock, VerProducto } from './pantallas/Stock.tsx'
import { Tratamientos } from './pantallas/Tratamientos.tsx'
import { Vencimientos } from './pantallas/Vencimientos.tsx'
import { Vender } from './pantallas/Vender.tsx'
import { Ventas, VerVenta } from './pantallas/Ventas.tsx'
import { cerrarRecorrido, Recorrido } from './recorrido.tsx'
import { Sesion, useUsuario } from './sesion.tsx'

/** Si la sesión venció mientras se trabajaba, se vuelve a preguntar quién es y aparece el ingreso. */
const alFallar = (error: Error, consulta?: { queryKey: readonly unknown[] }) => {
  if (error instanceof ErrorApi && error.codigo === 'sin_sesion' && consulta?.queryKey[0] !== '/yo') void cliente.invalidateQueries({ queryKey: ['/yo'] })
}
/** Sin conexión se prueba dos veces más. Si el servidor está despertando, durante unos cinco minutos. */
const reintentar = (veces: number, error: Error) => error instanceof ErrorApi && (error.codigo === 'despertando' ? veces < 60 : error.estado === 0 && veces < 2)
const cliente: QueryClient = new QueryClient({
  queryCache: new QueryCache({ onError: (error, consulta) => alFallar(error, consulta) }),
  mutationCache: new MutationCache({ onError: (error) => alFallar(error) }),
  defaultOptions: { queries: { staleTime: 5_000, retry: reintentar, retryDelay: (veces) => Math.min(1000 * 2 ** veces, 5000) } },
})

/** Al reiniciar la demo no tiene que quedar nada de lo anterior. */
export const olvidarTodo = () => { olvidarVentas(); cliente.clear() }

export function App({ pie }: { pie?: React.ReactNode }) {
  return <QueryClientProvider client={cliente}><Puerta pie={pie} /><Avisos /></QueryClientProvider>
}

function Puerta({ pie }: { pie?: React.ReactNode }) {
  const yo = useDatos<Usuario>('/yo')
  if (yo.error?.estado === 401) return <>{pie}<Ingreso /></>
  if (yo.isPending) return <Arranque />
  return <Cargar consulta={yo}>{(usuario) => <Sesion value={usuario}>{pie}<Estructura key={usuario.sucursalId} /></Sesion>}</Cargar>
}

/** Casi siempre dura un instante. Si tarda, explica por qué. */
function Arranque() {
  const [tarda, setTarda] = useState(false)
  useEffect(() => {
    const espera = setTimeout(() => setTarda(true), 3000)
    return () => clearTimeout(espera)
  }, [])
  return (
    <main className="carga">
      <Logo />
      <progress aria-label="Conectando con el servidor" />
      <p role="status">{tarda ? 'El servidor estaba en reposo y se está despertando. Puede tardar unos minutos: no hace falta recargar.' : 'Cargando…'}</p>
    </main>
  )
}

type Entrada = { a: string; texto: string; icono: NombreIcono; /** En el celular va en la barra de abajo. Lo demás está en «Más». */ abajo?: boolean; tecnico?: boolean; titular?: boolean }
const GRUPOS: { titulo: string; entradas: Entrada[] }[] = [
  { titulo: 'Mostrador', entradas: [
    { a: '/', texto: 'Inicio', icono: 'inicio', abajo: true },
    { a: '/encargos', texto: 'Encargos', icono: 'encargos', abajo: true },
    { a: '/caja', texto: 'Caja', icono: 'caja' },
    { a: '/ventas', texto: 'Ventas', icono: 'ventas' },
    { a: '/agenda', texto: 'Agenda', icono: 'agenda' },
  ] },
  { titulo: 'Stock', entradas: [
    { a: '/stock', texto: 'Stock', icono: 'stock', abajo: true },
    { a: '/reponer', texto: 'Reponer', icono: 'reponer' },
    { a: '/vencimientos', texto: 'Vencimientos', icono: 'vencimientos' },
    { a: '/proveedores', texto: 'Proveedores', icono: 'proveedores' },
  ] },
  { titulo: 'Clientes', entradas: [
    { a: '/clientes', texto: 'Clientes', icono: 'clientes' },
    { a: '/tratamientos', texto: 'Tratamientos', icono: 'tratamientos' },
    { a: '/obras-sociales', texto: 'Obras sociales', icono: 'obras' },
    { a: '/promociones', texto: 'Promociones', icono: 'promociones' },
  ] },
  { titulo: 'Gestión', entradas: [
    { a: '/reportes', texto: 'Reportes', icono: 'reportes', tecnico: true },
    { a: '/precios', texto: 'Precios', icono: 'precios', titular: true },
    { a: '/libros', texto: 'Libros', icono: 'libros', tecnico: true },
    { a: '/configuracion', texto: 'Configuración', icono: 'configuracion', titular: true },
    { a: '/mi-cuenta', texto: 'Mi cuenta', icono: 'persona' },
  ] },
]

function useGrupos() {
  const { esTecnico, esTitular } = useUsuario()
  return GRUPOS.map((g) => ({ ...g, entradas: g.entradas.filter((s) => (!s.tecnico || esTecnico) && (!s.titular || esTitular)) }))
}

function Estructura() {
  const grupos = useGrupos()
  const { pathname } = useLocation()
  const navegar = useNavigate()
  const [buscando, setBuscando] = useState(false)
  useEffect(() => { window.scrollTo(0, 0) }, [pathname])
  useEffect(() => {
    const alApretar = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setBuscando(true) }
      if (e.key === 'F2') { e.preventDefault(); navegar('/vender') }
    }
    window.addEventListener('keydown', alApretar)
    return () => window.removeEventListener('keydown', alApretar)
  }, [navegar])
  const enlace = (s: Entrada) => <NavLink key={s.a} to={s.a} end={s.a === '/'} className={s.abajo ? 'enBarra' : ''}><Icono de={s.icono} />{s.texto}</NavLink>
  return (
    <div className="estructura">
      <aside className="lateral">
        <Logo />
        <nav className="menu" aria-label="Secciones">
          <NavLink to="/vender" className="enBarra vender"><Icono de="mas" />Nueva venta<kbd aria-hidden="true">F2</kbd></NavLink>
          {grupos.filter((g) => g.entradas.length > 0).map((g) => (
            <div className="grupoMenu" role="group" aria-label={g.titulo} key={g.titulo}><span aria-hidden="true">{g.titulo}</span>{g.entradas.map(enlace)}</div>
          ))}
          <NavLink to="/mas" className="enBarra soloBarra"><Icono de="menu" />Más</NavLink>
        </nav>
      </aside>
      <header className="barra">
        <Logo />
        <button type="button" className="abrirBuscador" aria-label="Producto, cliente o encargo" onClick={() => setBuscando(true)}><Icono de="buscar" /><span>Producto, cliente o encargo</span><kbd>Ctrl K</kbd></button>
        <EstadoCaja />
        <CambiarSucursal />
        <Yo />
      </header>
      <div className="contenido">
        <Recorrido />
        <Routes>
          <Route path="/" element={<Inicio />} />
          <Route path="/vender" element={<Vender />} />
          <Route path="/encargos" element={<Encargos />} />
          <Route path="/encargos/:id" element={<VerEncargo />} />
          <Route path="/agenda" element={<Agenda />} />
          <Route path="/stock" element={<Stock />} />
          <Route path="/stock/:id" element={<VerProducto />} />
          <Route path="/reponer" element={<Reponer />} />
          <Route path="/pedidos/:id" element={<VerPedido />} />
          <Route path="/vencimientos" element={<Vencimientos />} />
          <Route path="/precios" element={<Precios />} />
          <Route path="/caja" element={<Caja />} />
          <Route path="/caja/:id" element={<VerTurno />} />
          <Route path="/ventas" element={<Ventas />} />
          <Route path="/ventas/:id" element={<VerVenta />} />
          <Route path="/obras-sociales" element={<ObrasSociales />} />
          <Route path="/obras-sociales/planes/:id" element={<VerPlan />} />
          <Route path="/obras-sociales/presentaciones/:id" element={<VerPresentacion />} />
          <Route path="/clientes" element={<Clientes />} />
          <Route path="/clientes/:id" element={<VerCliente />} />
          <Route path="/tratamientos" element={<Tratamientos />} />
          <Route path="/promociones" element={<Promociones />} />
          <Route path="/proveedores" element={<Proveedores />} />
          <Route path="/proveedores/:id" element={<VerProveedor />} />
          <Route path="/reportes" element={<Reportes />} />
          <Route path="/libros" element={<Libros />} />
          <Route path="/configuracion" element={<Configuracion />} />
          <Route path="/mi-cuenta" element={<MiCuenta />} />
          <Route path="/mas" element={<Mas />} />
          <Route path="*" element={<Pantalla titulo="Esa página no existe"><NavLink to="/">Ir al inicio</NavLink></Pantalla>} />
        </Routes>
      </div>
      <BuscadorGeneral abierto={buscando} cerrar={() => setBuscando(false)} />
    </div>
  )
}

/** Si la caja está abierta, para no tener que ir a mirar. */
function EstadoCaja() {
  const turno = useDatos<TurnoDetalle | null>('/turnos/actual').data
  return turno === undefined ? null : <span className="estadoCaja" data-abierta={turno !== null}>{turno ? `${turno.caja} abierta` : 'Caja cerrada'}</span>
}

function CambiarSucursal() {
  const { sucursal, sucursalId, esTecnico } = useUsuario()
  const [abierto, setAbierto] = useState(false)
  const sucursales = useDatos<Opcion[]>(abierto ? '/sucursales' : null)
  const navegar = useNavigate()
  const cambiar = useAccion((id: number) => pedir('POST', '/sucursal', { sucursalId: id }), () => { setAbierto(false); olvidarVentas(); navegar('/') })
  if (!esTecnico) return <span className="sucursal">Sucursal {sucursal}</span>
  return <>
    <button type="button" className="sucursal" aria-label={`Sucursal ${sucursal}`} onClick={() => setAbierto(true)}><span>Sucursal {sucursal}</span><Icono de="abrir" /></button>
    <Dialogo titulo="Cambiar de sucursal" abierto={abierto} cerrar={() => { setAbierto(false); cambiar.reset() }}>
      <Cargar consulta={sucursales}>{(lista) => (
        <div className="lista">{lista.map((s) => (
          <button type="button" className="fila" key={s.id} disabled={s.id === sucursalId || cambiar.isPending} onClick={() => cambiar.mutate(s.id)}>
            <span><strong>{s.nombre}</strong><small>{s.id === sucursalId ? 'Estás acá' : 'Ver su stock, caja y encargos'}</small></span>
          </button>
        ))}</div>
      )}</Cargar>
      <Fallo error={cambiar.error} />
    </Dialogo>
  </>
}

function Yo() {
  const usuario = useUsuario()
  const cache = useQueryClient()
  const navegar = useNavigate()
  const salir = useAccion(() => pedir('POST', '/salir'), () => {
    // Nada de lo que vio esta persona tiene que quedar para la que entre después.
    olvidarVentas()
    cerrarRecorrido()
    navegar('/')
    cache.removeQueries({ predicate: (q) => q.queryKey[0] !== '/yo' })
  })
  return (
    <div className="yo">
      <span className="quien">{usuario.nombre}<small>{NOMBRE_ROL[usuario.rol]}</small></span>
      <button type="button" className="simple" onClick={() => salir.mutate(undefined)}>Salir</button>
    </div>
  )
}

function Mas() {
  return (
    <Pantalla titulo="Más">
      {useGrupos().map((g) => {
        const entradas = g.entradas.filter((s) => !s.abajo)
        return entradas.length > 0 && (
          <section className="seccion" key={g.titulo}><h2>{g.titulo}</h2>
            <div className="lista destinos">{entradas.map((s) => <NavLink key={s.a} className="fila" to={s.a}><Icono de={s.icono} />{s.texto}</NavLink>)}</div>
          </section>
        )
      })}
      <Yo />
    </Pantalla>
  )
}
