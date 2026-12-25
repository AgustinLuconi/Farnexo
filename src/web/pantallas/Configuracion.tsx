import { useState, type ReactNode } from 'react'
import type { Configuracion as Datos } from '../../compartido/esquemas.ts'
import { pesos } from '../../compartido/dinero.ts'
import { NOMBRE_ROL, type CajaEstado, type Miembro, type Opcion, type Rol, type Servicio } from '../../compartido/tipos.ts'
import { pedir, useAccion, useDatos } from '../api.ts'
import { Campo, CampoNumero, CampoPesos, Cargar, Dialogo, Etiqueta, Fallo, Opciones, Pantalla, Seccion } from '../componentes/basicos.tsx'
import { useUsuario } from '../sesion.tsx'
import { Elegir } from './Stock.tsx'

export function Configuracion() {
  const { sucursal } = useUsuario()
  const sucursales = useDatos<Opcion[]>('/sucursales')
  const cajas = useDatos<CajaEstado[]>('/cajas')
  const laboratorios = useDatos<Opcion[]>('/laboratorios')
  const servicios = useDatos<Servicio[]>('/servicios')
  return (
    <Pantalla titulo="Configuración">
      <Equipo sucursales={sucursales.data} />
      <Catalogo titulo="Sucursales" agregar="Agregar sucursal" form={(cerrar) => <FormNombre ruta="/sucursales" ayuda="Se crea con una caja lista para usar" alGuardar={cerrar} />}>
        <Cargar consulta={sucursales}>{(l) => <Nombres lista={l} />}</Cargar>
      </Catalogo>
      <Catalogo titulo={`Cajas de ${sucursal}`} agregar="Agregar caja" form={(cerrar) => <FormNombre ruta="/cajas" alGuardar={cerrar} />}>
        <Cargar consulta={cajas}>{(l) => <Nombres lista={l} />}</Cargar>
      </Catalogo>
      <Catalogo titulo="Laboratorios" agregar="Agregar laboratorio" form={(cerrar) => <FormNombre ruta="/laboratorios" alGuardar={cerrar} />}>
        <Cargar consulta={laboratorios} vacio="Todavía no hay laboratorios. Cargá al menos uno para poder agregar productos.">{(l) => <Nombres lista={l} />}</Cargar>
      </Catalogo>
      <Catalogo titulo="Servicios de la agenda" agregar="Agregar servicio" form={(cerrar) => <FormServicio alGuardar={cerrar} />}>
        <Cargar consulta={servicios} vacio="Sin servicios, la agenda no toma reservas. Cargá los que ofrecés, como vacunas o presión.">{(l) => (
          <div className="lista">{l.map((x) => <div className="fila" key={x.id}><span><strong>{x.nombre}</strong><small>{x.minutos} minutos</small></span><b>{pesos(x.precio)}</b></div>)}</div>
        )}</Cargar>
      </Catalogo>
      <Seccion titulo="Reglas de la farmacia"><Cargar consulta={useDatos<Datos>('/configuracion')}>{(c) => <Formulario inicial={c} />}</Cargar></Seccion>
    </Pantalla>
  )
}

const Nombres = ({ lista }: { lista: Opcion[] }) => <ul className="nombres">{lista.map((x) => <li key={x.id}>{x.nombre}</li>)}</ul>

function Catalogo({ titulo, agregar, form, children }: { titulo: string; agregar: string; form: (cerrar: () => void) => ReactNode; children: ReactNode }) {
  const [abierto, setAbierto] = useState(false)
  const cerrar = () => setAbierto(false)
  return (
    <Seccion titulo={titulo} accion={<button type="button" onClick={() => setAbierto(true)}>{agregar}</button>}>
      {children}
      <Dialogo titulo={agregar} abierto={abierto} cerrar={cerrar}>{form(cerrar)}</Dialogo>
    </Seccion>
  )
}

function FormNombre({ ruta, ayuda, alGuardar }: { ruta: string; ayuda?: string; alGuardar: () => void }) {
  const [nombre, setNombre] = useState('')
  const guardar = useAccion(() => pedir('POST', ruta, { nombre }), alGuardar, 'Agregado')
  return (
    <form onSubmit={(e) => { e.preventDefault(); guardar.mutate(undefined) }}>
      <Campo etiqueta="Nombre" ayuda={ayuda}><input value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={60} required /></Campo>
      <Fallo error={guardar.error} />
      <button className="principal" disabled={guardar.isPending}>Agregar</button>
    </form>
  )
}

function FormServicio({ alGuardar }: { alGuardar: () => void }) {
  const [d, setD] = useState<{ nombre: string; minutos: number; precio: number | null }>({ nombre: '', minutos: 15, precio: null })
  const guardar = useAccion(() => pedir('POST', '/servicios', d), alGuardar, 'Agregado')
  return (
    <form onSubmit={(e) => { e.preventDefault(); guardar.mutate(undefined) }}>
      <Campo etiqueta="Nombre"><input value={d.nombre} onChange={(e) => setD({ ...d, nombre: e.target.value })} maxLength={60} required /></Campo>
      <div className="dos">
        <CampoNumero etiqueta="Duración, en minutos" valor={d.minutos} minimo={5} maximo={120} alCambiar={(minutos) => setD({ ...d, minutos })} />
        <CampoPesos etiqueta="Precio" valor={d.precio} alCambiar={(precio) => setD({ ...d, precio })} />
      </div>
      <Fallo error={guardar.error} />
      <button className="principal" disabled={guardar.isPending || d.precio === null}>Agregar</button>
    </form>
  )
}

/* ---------- Equipo ---------- */

function Equipo({ sucursales }: { sucursales: Opcion[] | undefined }) {
  const yo = useUsuario()
  const equipo = useDatos<Miembro[]>('/equipo')
  const [abierto, setAbierto] = useState<Miembro | 'nuevo' | null>(null)
  const cerrar = () => setAbierto(null)
  return (
    <Seccion titulo="Equipo" accion={<button type="button" className="principal" onClick={() => setAbierto('nuevo')}>Agregar persona</button>}>
      <Cargar consulta={equipo}>{(lista) => (
        <div className="lista">{lista.map((m) => (
          <button type="button" className="fila" key={m.id} onClick={() => setAbierto(m)}>
            <span><strong>{m.nombre}{m.id === yo.id && ' (vos)'}</strong><small>{m.usuario}, sucursal {m.sucursal}</small></span>
            <Etiqueta tono={m.activo ? 'marca' : 'neutro'}>{m.activo ? NOMBRE_ROL[m.rol] : 'Sin acceso'}</Etiqueta>
          </button>
        ))}</div>
      )}</Cargar>
      <Dialogo titulo={abierto === 'nuevo' ? 'Agregar persona' : abierto?.nombre ?? ''} abierto={abierto !== null} cerrar={cerrar}>
        {abierto && <FormMiembro miembro={abierto === 'nuevo' ? undefined : abierto} sucursales={sucursales} alGuardar={cerrar} />}
      </Dialogo>
    </Seccion>
  )
}

const ROLES: { valor: Rol; texto: string; detalle: string }[] = [
  { valor: 'cajero', texto: NOMBRE_ROL.cajero, detalle: 'Vende y maneja su caja' },
  { valor: 'farmaceutico', texto: NOMBRE_ROL.farmaceutico, detalle: 'Además, stock, recetas y reportes' },
  { valor: 'titular', texto: NOMBRE_ROL.titular, detalle: 'Todo, también precios y equipo' },
]

function FormMiembro({ miembro, sucursales, alGuardar }: { miembro?: Miembro; sucursales: Opcion[] | undefined; alGuardar: () => void }) {
  const yo = useUsuario()
  const soyYo = miembro?.id === yo.id
  const [d, setD] = useState({ nombre: '', usuario: '', rol: 'cajero' as Rol, sucursalId: yo.sucursalId, activo: true, ...miembro })
  const [clave, setClave] = useState('')
  const guardar = useAccion(async (activo: boolean) => {
    if (!miembro) return pedir('POST', '/equipo', { ...d, clave })
    await pedir('PUT', `/equipo/${miembro.id}`, { ...d, activo })
    if (clave) await pedir('POST', `/equipo/${miembro.id}/clave`, { clave })
  }, alGuardar, miembro ? 'Cambios guardados' : 'Persona agregada')
  return (
    <form onSubmit={(e) => { e.preventDefault(); guardar.mutate(d.activo) }}>
      <Campo etiqueta="Nombre"><input value={d.nombre} onChange={(e) => setD({ ...d, nombre: e.target.value })} required /></Campo>
      {!miembro && <Campo etiqueta="Usuario para ingresar" ayuda="Letras sin acento, números, puntos o guiones. Después no se cambia."><input value={d.usuario} onChange={(e) => setD({ ...d, usuario: e.target.value })} autoComplete="off" autoCapitalize="none" required /></Campo>}
      {!soyYo && <Opciones titulo="Qué puede hacer" nombre="rol" valor={d.rol} alCambiar={(rol) => setD({ ...d, rol })} opciones={ROLES} />}
      <Campo etiqueta="Sucursal"><Elegir opciones={sucursales} valor={d.sucursalId} alCambiar={(sucursalId) => setD({ ...d, sucursalId })} /></Campo>
      {!soyYo && <Campo etiqueta={miembro ? 'Clave nueva (opcional)' : 'Clave'} ayuda={miembro ? 'Completala solo si la olvidó. Se cierra donde haya entrado.' : 'Al menos 10 caracteres. Después la puede cambiar en Mi cuenta.'}>
        <input type="password" value={clave} onChange={(e) => setClave(e.target.value)} autoComplete="new-password" minLength={10} required={!miembro} />
      </Campo>}
      <Fallo error={guardar.error} />
      <button className="principal" disabled={guardar.isPending}>{miembro ? 'Guardar cambios' : 'Agregar persona'}</button>
      {miembro && !soyYo && (miembro.activo
        ? <button type="button" className="simple malo" disabled={guardar.isPending} onClick={() => guardar.mutate(false)}>Quitar el acceso</button>
        : <button type="button" className="simple" disabled={guardar.isPending} onClick={() => guardar.mutate(true)}>Devolver el acceso</button>)}
    </form>
  )
}

/* ---------- Reglas ---------- */

function Formulario({ inicial }: { inicial: Datos }) {
  const [d, setD] = useState<Omit<Datos, 'montoIdentificar'> & { montoIdentificar: number | null }>(inicial)
  const guardar = useAccion(() => pedir('PUT', '/configuracion', d), undefined, 'Configuración guardada')
  return (
    <form className="angosto" onSubmit={(e) => { e.preventDefault(); guardar.mutate(undefined) }}>
      <CampoNumero etiqueta="Avisar vencimientos con esta anticipación, en días" valor={d.diasAvisoVencimiento} minimo={1} maximo={720} alCambiar={(diasAvisoVencimiento) => setD({ ...d, diasAvisoVencimiento })} />
      <CampoNumero etiqueta="Calcular la venta promedio con estos días" valor={d.diasPromedio} minimo={7} maximo={180} alCambiar={(diasPromedio) => setD({ ...d, diasPromedio })} ayuda="Se usa para sugerir pedidos" />
      <CampoPesos etiqueta="Identificar a quien compra desde" valor={d.montoIdentificar} alCambiar={(montoIdentificar) => setD({ ...d, montoIdentificar })} ayuda="ARCA pide $ 10.000.000. Actualizalo si cambia la norma." />
      <CampoNumero etiqueta="Puntos del club por cada $ 100 de venta libre" valor={d.puntosPct} maximo={50} alCambiar={(puntosPct) => setD({ ...d, puntosPct })} ayuda="Cada punto vale $ 1 en la próxima compra. En cero, el club no suma." />
      <Fallo error={guardar.error} />
      <button className="principal" disabled={guardar.isPending || d.montoIdentificar === null}>Guardar configuración</button>
    </form>
  )
}
