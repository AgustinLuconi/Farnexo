import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { pesos } from '../../compartido/dinero.ts'
import { fechaHora } from '../../compartido/fechas.ts'
import { MEDIOS, NOMBRE_MEDIO, type Medio } from '../../compartido/reglas.ts'
import type { ClienteDetalle, ClienteResumen, ResumenPlan } from '../../compartido/tipos.ts'
import { pedir, useAccion, useDatos } from '../api.ts'
import { Campo, CampoNumero, CampoPesos, Cargar, Dialogo, EnlaceFicha, Etiqueta, Fallo, Opciones, Pantalla, plural, Seccion, useAncho, useDemorado } from '../componentes/basicos.tsx'
import { Icono } from '../componentes/dibujos.tsx'
import { useUsuario } from '../sesion.tsx'
import { Elegir } from './Stock.tsx'
import { ListaTratamientos } from './Tratamientos.tsx'
import { ListaVentas } from './Ventas.tsx'

export function Clientes() {
  const [texto, setTexto] = useState('')
  const [nuevo, setNuevo] = useState(false)
  const navegar = useNavigate()
  const ancho = useAncho()
  const [elegido, setElegido] = useState(0)
  const clientes = useDatos<ClienteResumen[]>(`/clientes?q=${encodeURIComponent(useDemorado(texto))}`)
  return (
    <Pantalla titulo="Clientes" ancha accion={<button className="principal" onClick={() => setNuevo(true)}>Agregar cliente</button>}>
      <div className="buscar"><Icono de="buscar" /><input type="search" aria-label="Buscar cliente" placeholder="Nombre o DNI" value={texto} onChange={(e) => setTexto(e.target.value)} /></div>
      <Cargar consulta={clientes} vacio="No hay clientes con ese dato.">{(lista) => {
        if (!ancho) return <TablaClientes lista={lista} />
        const id = lista.some((c) => c.id === elegido) ? elegido : lista[0]!.id
        return <div className="conPanel"><TablaClientes lista={lista} elegido={id} alElegir={setElegido} /><PanelCliente key={id} id={id} /></div>
      }}</Cargar>
      <Dialogo titulo="Agregar cliente" abierto={nuevo} cerrar={() => setNuevo(false)}><FormCliente alGuardar={(id) => navegar(`/clientes/${id}`)} /></Dialogo>
    </Pantalla>
  )
}

function TablaClientes({ lista, elegido, alElegir }: { lista: ClienteResumen[]; elegido?: number; alElegir?: (id: number) => void }) {
  return (
    <div className="tabla"><table>
      <thead><tr><th scope="col">Cliente</th><th scope="col">DNI</th><th scope="col">Obra social</th><th scope="col">Club</th><th scope="col">Debe</th></tr></thead>
      <tbody>{lista.map((c) => (
        <tr key={c.id} data-elegida={c.id === elegido}>
          <th scope="row"><EnlaceFicha a={`/clientes/${c.id}`} elegida={c.id === elegido} alElegir={alElegir && (() => alElegir(c.id))}>{c.nombre}</EnlaceFicha></th>
          <td className="menor">{c.dni}</td>
          <td>{c.afiliaciones.map((a) => a.plan).join('; ') || <span className="suave">Sin obra social</span>}</td>
          <td>{c.club && <Etiqueta tono="club">Socio</Etiqueta>}</td>
          <td>{c.saldo > 0 && pesos(c.saldo)}</td>
        </tr>
      ))}</tbody>
    </table></div>
  )
}

/** Lo que hace falta para atender a un cliente, al lado de la lista. El resto está en su ficha. */
function PanelCliente({ id }: { id: number }) {
  const [cobrando, setCobrando] = useState(false)
  const cerrar = () => setCobrando(false)
  return (
    <aside className="panel" aria-label="Cliente elegido"><Cargar consulta={useDatos<ClienteDetalle>(`/clientes/${id}`)}>{(c) => <>
      <div className="encabezado"><div><h2>{c.nombre}</h2><p className="suave">DNI {c.dni}{c.telefono && `, ${c.telefono}`}</p></div><Link className="boton" to={`/clientes/${c.id}`}>Ver ficha</Link></div>
      {(c.club || c.afiliaciones.length > 0) && <dl className="pares">
        {c.afiliaciones.map((a) => <div key={a.planId}><dt>{a.plan}</dt><dd>{a.numero}</dd></div>)}
        {c.club && <div><dt>Club de la farmacia</dt><dd>{plural(c.puntos, 'punto')}</dd></div>}
      </dl>}
      {(c.limiteCredito > 0 || c.saldo !== 0) && <div className="saldo">
        <p><small>{c.saldo < 0 ? 'A favor en cuenta corriente' : 'Debe en cuenta corriente'}</small><strong>{pesos(Math.abs(c.saldo))}</strong>{c.limiteCredito > 0 && <small>Límite de {pesos(c.limiteCredito)}</small>}</p>
        {c.saldo > 0 && <button className="principal" onClick={() => setCobrando(true)}>Cobrar</button>}
      </div>}
      {c.tratamientos.length > 0 && <section><h3>Tratamientos</h3><ListaTratamientos lista={c.tratamientos} /></section>}
      <section><h3>Últimas compras</h3>{c.compras.length ? <ListaVentas lista={c.compras.slice(0, 3)} /> : <p className="suave">Todavía no compró nada.</p>}</section>
      <Dialogo titulo={`Cobrar a ${c.nombre}`} abierto={cobrando} cerrar={cerrar}><Cobrar c={c} alGuardar={cerrar} /></Dialogo>
    </>}</Cargar></aside>
  )
}

export function VerCliente() {
  const { id } = useParams()
  const [dialogo, setDialogo] = useState<'' | 'editar' | 'cobrar' | 'seguir'>('')
  const cerrar = () => setDialogo('')
  return (
    <Cargar consulta={useDatos<ClienteDetalle>(`/clientes/${id}`)}>{(c) => (
      <Pantalla titulo={c.nombre} volver={{ a: '/clientes', texto: 'Clientes' }} accion={<button onClick={() => setDialogo('editar')}>Editar</button>}>
        <dl className="datos">
          <div><dt>DNI</dt><dd>{c.dni}</dd></div>
          {c.telefono && <div><dt>Teléfono</dt><dd>{c.telefono}</dd></div>}
          {c.afiliaciones.map((a) => <div key={a.planId}><dt>{a.plan}</dt><dd>{a.numero}</dd></div>)}
        </dl>
        {c.club && <Seccion titulo="Club de la farmacia"><p className="cifra">{c.puntos.toLocaleString('es-AR')}<small>{c.puntos === 1 ? 'punto' : 'puntos'}, cada uno vale $ 1 en venta libre</small></p></Seccion>}
        {(c.tratamientos.length > 0 || c.paraSeguir.length > 0) && <Seccion titulo="Tratamientos" accion={c.paraSeguir.length > 0 && <button onClick={() => setDialogo('seguir')}>Seguir otro</button>}>
          {c.tratamientos.length > 0 ? <ListaTratamientos lista={c.tratamientos} /> : <p className="nada">Compra medicación crónica y todavía no la seguís.</p>}
        </Seccion>}
        <Seccion titulo="Cuenta corriente" accion={c.saldo > 0 && <button className="principal" onClick={() => setDialogo('cobrar')}>Cobrar</button>}>
          <p className="cifra">{pesos(Math.abs(c.saldo))}<small>{c.saldo < 0 ? 'a favor del cliente, por una venta anulada que ya había pagado' : c.limiteCredito > 0 ? `debe, con un límite de ${pesos(c.limiteCredito)}` : 'No tiene cuenta habilitada'}</small></p>
          {c.movimientos.length > 0 && <div className="lista">{c.movimientos.map((m) => (
            <div className="fila" key={m.id}><span><strong>{m.detalle}</strong><small>{fechaHora(m.creado)}</small></span><b className={m.importe < 0 ? 'bien' : ''}>{pesos(m.importe)}</b></div>
          ))}</div>}
        </Seccion>
        <Seccion titulo="Compras">{c.compras.length ? <ListaVentas lista={c.compras} /> : <p className="nada">Todavía no compró nada.</p>}</Seccion>
        <Dialogo titulo="Editar cliente" abierto={dialogo === 'editar'} cerrar={cerrar}><FormCliente cliente={c} alGuardar={cerrar} /></Dialogo>
        <Dialogo titulo="Seguir un tratamiento" abierto={dialogo === 'seguir'} cerrar={cerrar}><Seguir c={c} alGuardar={cerrar} /></Dialogo>
        <Dialogo titulo={`Cobrar a ${c.nombre}`} abierto={dialogo === 'cobrar'} cerrar={cerrar}><Cobrar c={c} alGuardar={cerrar} /></Dialogo>
      </Pantalla>
    )}</Cargar>
  )
}

function Seguir({ c, alGuardar }: { c: ClienteDetalle; alGuardar: () => void }) {
  const [productoId, setProductoId] = useState(c.paraSeguir[0]?.id ?? 0)
  const [porDia, setPorDia] = useState(1)
  const guardar = useAccion(() => pedir('POST', '/tratamientos', { clienteId: c.id, productoId, porDia }), alGuardar, 'Tratamiento en seguimiento')
  return (
    <form onSubmit={(e) => { e.preventDefault(); guardar.mutate(undefined) }}>
      <p>Con lo que toma por día se calcula cuándo se queda sin medicación.</p>
      <Campo etiqueta="Medicamento"><Elegir opciones={c.paraSeguir} valor={productoId} alCambiar={setProductoId} /></Campo>
      <CampoNumero etiqueta="Cuántos toma por día" valor={porDia} minimo={0.25} maximo={50} paso={0.25} alCambiar={setPorDia} ayuda="Según la indicación de su médico" />
      <Fallo error={guardar.error} />
      <button className="principal" disabled={guardar.isPending}>Empezar a seguir</button>
    </form>
  )
}

function Cobrar({ c, alGuardar }: { c: ClienteDetalle; alGuardar: () => void }) {
  const [importe, setImporte] = useState<number | null>(c.saldo)
  const [medio, setMedio] = useState<Medio>('efectivo')
  const cobrar = useAccion(() => pedir('POST', `/clientes/${c.id}/pagos`, { importe, medio }), alGuardar, 'Pago registrado')
  return (
    <form onSubmit={(e) => { e.preventDefault(); cobrar.mutate(undefined) }}>
      <CampoPesos etiqueta="Importe" valor={importe} alCambiar={setImporte} ayuda={`Debe ${pesos(c.saldo)}`} />
      <Opciones titulo="Cómo paga" nombre="cobro" valor={medio} alCambiar={setMedio} opciones={MEDIOS.filter((m) => m !== 'cuenta' && m !== 'puntos').map((m) => ({ valor: m, texto: NOMBRE_MEDIO[m] }))} />
      <Fallo error={cobrar.error} />
      <button className="principal" disabled={cobrar.isPending || !importe}>Cobrar</button>
    </form>
  )
}

export function FormCliente({ cliente, alGuardar }: { cliente?: ClienteResumen; alGuardar: (id: number) => void }) {
  const { esTitular } = useUsuario()
  const planes = useDatos<ResumenPlan[]>('/planes')
  const [d, setD] = useState(() => ({
    nombre: cliente?.nombre ?? '', dni: cliente?.dni ?? '', telefono: cliente?.telefono ?? '', limiteCredito: (cliente?.limiteCredito ?? 0) as number | null,
    club: cliente?.club ?? false, aceptaAvisos: cliente?.aceptaAvisos ?? false,
    afiliaciones: cliente?.afiliaciones.map(({ planId, numero }) => ({ planId, numero })) ?? [],
  }))
  const guardar = useAccion(() => pedir<{ id: number }>(cliente ? 'PUT' : 'POST', cliente ? `/clientes/${cliente.id}` : '/clientes', d), ({ id }) => alGuardar(id), 'Cliente guardado')
  const afiliacion = (i: number, cambios: Partial<{ planId: number; numero: string }>) => setD({ ...d, afiliaciones: d.afiliaciones.map((a, j) => j === i ? { ...a, ...cambios } : a) })
  return (
    <form onSubmit={(e) => { e.preventDefault(); guardar.mutate(undefined) }}>
      <Campo etiqueta="Nombre y apellido"><input value={d.nombre} onChange={(e) => setD({ ...d, nombre: e.target.value })} required /></Campo>
      <div className="dos">
        <Campo etiqueta="DNI"><input value={d.dni} inputMode="numeric" onChange={(e) => setD({ ...d, dni: e.target.value })} required /></Campo>
        <Campo etiqueta="Teléfono"><input value={d.telefono} type="tel" onChange={(e) => setD({ ...d, telefono: e.target.value })} /></Campo>
      </div>
      <label className="tilde"><input type="checkbox" checked={d.club} onChange={(e) => setD({ ...d, club: e.target.checked })} />Es socio del club y suma puntos</label>
      <label className="tilde"><input type="checkbox" checked={d.aceptaAvisos} onChange={(e) => setD({ ...d, aceptaAvisos: e.target.checked })} />Aceptó recibir avisos de la farmacia</label>
      {d.afiliaciones.map((a, i) => (
        <div className="afiliacion" key={i}>
          <Campo etiqueta="Obra social"><Elegir opciones={planes.data?.map((p) => ({ id: p.id, nombre: `${p.obraSocial}, ${p.nombre}` }))} valor={a.planId} alCambiar={(planId) => afiliacion(i, { planId })} /></Campo>
          <Campo etiqueta="Número de afiliado"><input value={a.numero} onChange={(e) => afiliacion(i, { numero: e.target.value })} required /></Campo>
          <button type="button" className="simple" onClick={() => setD({ ...d, afiliaciones: d.afiliaciones.filter((_, j) => j !== i) })}>Quitar</button>
        </div>
      ))}
      {d.afiliaciones.length < 5 && <button type="button" onClick={() => setD({ ...d, afiliaciones: [...d.afiliaciones, { planId: 0, numero: '' }] })}>Agregar obra social</button>}
      {esTitular && <CampoPesos etiqueta="Límite de la cuenta corriente" valor={d.limiteCredito} alCambiar={(limiteCredito) => setD({ ...d, limiteCredito })} ayuda="En cero no puede comprar en cuenta" />}
      <Fallo error={guardar.error} />
      <button className="principal" disabled={guardar.isPending || d.limiteCredito === null}>Guardar cliente</button>
    </form>
  )
}
