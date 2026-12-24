import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { pesos } from '../../compartido/dinero.ts'
import type { Producto } from '../../compartido/esquemas.ts'
import { fechaArgentina, fechaCorta, fechaHora, mesCorto } from '../../compartido/fechas.ts'
import { NOMBRE_CONDICION, type Condicion } from '../../compartido/reglas.ts'
import type { Opcion, ProductoDetalle, ProductoResumen, ProveedorResumen } from '../../compartido/tipos.ts'
import { pedir, useAccion, useDatos } from '../api.ts'
import { agregarALaVenta } from '../borrador.ts'
import {
  Campo, CampoNumero, CampoPesos, Cargar, Dialogo, EnlaceFicha, Etiqueta, EtiquetaCondicion, Fallo, Nivel, Opciones, Pantalla, Seccion, useAncho, useDemorado, Vacio,
} from '../componentes/basicos.tsx'
import { Icono } from '../componentes/dibujos.tsx'
import { useUsuario } from '../sesion.tsx'

export const TIPO_MOVIMIENTO: Record<string, string> = { compra: 'Compra', venta: 'Venta', anulacion: 'Anulación', ajuste: 'Ajuste', devolucion: 'Devolución', transferencia: 'Envío entre sucursales' }

const FILTROS = {
  todos: { texto: 'Todos', sirve: () => true },
  poco: { texto: 'Queda poco', sirve: (p: ProductoResumen) => p.disponible > 0 && p.disponible <= p.reserva },
  nada: { texto: 'Sin stock', sirve: (p: ProductoResumen) => p.disponible <= 0 },
  libre: { texto: 'Venta libre', sirve: (p: ProductoResumen) => p.condicion === 'libre' },
  receta: { texto: 'Con receta', sirve: (p: ProductoResumen) => p.condicion !== 'libre' },
}

export function Stock() {
  const { esTitular } = useUsuario()
  const navegar = useNavigate()
  const [texto, setTexto] = useState('')
  const [nuevo, setNuevo] = useState(false)
  const [filtro, setFiltro] = useState<keyof typeof FILTROS>('todos')
  const ancho = useAncho()
  const [elegido, setElegido] = useState(0)
  const productos = useDatos<ProductoResumen[]>(`/productos?q=${encodeURIComponent(useDemorado(texto))}`)
  return (
    <Pantalla titulo="Stock" ancha accion={esTitular && <button className="principal" onClick={() => setNuevo(true)}>Agregar producto</button>}>
      <div className="filtros">
        <div className="buscar"><Icono de="buscar" /><input type="search" aria-label="Buscar producto" placeholder="Nombre, droga, laboratorio o código" value={texto} onChange={(e) => setTexto(e.target.value)} /></div>
        <Opciones titulo="Filtrar" nombre="filtro" compacto valor={filtro} alCambiar={setFiltro} opciones={Object.entries(FILTROS).map(([v, f]) => ({ valor: v as keyof typeof FILTROS, texto: f.texto }))} />
      </div>
      <Cargar consulta={productos} vacio="No hay productos con ese texto. Probá con la droga o con menos palabras.">{(todos) => {
        const lista = todos.filter(FILTROS[filtro].sirve)
        if (lista.length === 0) return <Vacio>Ningún producto cumple ese filtro.</Vacio>
        if (!ancho) return <TablaProductos lista={lista} />
        const id = lista.some((p) => p.id === elegido) ? elegido : lista[0]!.id
        return <div className="conPanel"><TablaProductos lista={lista} elegido={id} alElegir={setElegido} /><PanelProducto key={id} id={id} alElegir={setElegido} /></div>
      }}</Cargar>
      <Dialogo titulo="Agregar producto" abierto={nuevo} cerrar={() => setNuevo(false)}>
        <FormProducto alGuardar={(id) => navegar(`/stock/${id}`)} />
      </Dialogo>
    </Pantalla>
  )
}

function TablaProductos({ lista, elegido, alElegir }: { lista: ProductoResumen[]; elegido?: number; alElegir?: (id: number) => void }) {
  return (
    <div className="tabla"><table>
      <thead><tr><th scope="col">Producto</th><th scope="col">Condición</th><th scope="col">Existencia</th><th scope="col">Vence</th><th scope="col">Precio</th></tr></thead>
      <tbody>{lista.map((p) => (
        <tr key={p.id} data-elegida={p.id === elegido}>
          <th scope="row"><EnlaceFicha a={`/stock/${p.id}`} elegida={p.id === elegido} alElegir={alElegir && (() => alElegir(p.id))}>{p.nombre}</EnlaceFicha><small>{`${p.droga} ${p.concentracion}`.trim()}. {p.laboratorio}</small></th>
          <td className="menor">{NOMBRE_CONDICION[p.condicion]}</td>
          <td className="existencia"><span><b>{p.disponible}</b> de {p.objetivo}{p.disponible <= 0 ? <Etiqueta tono="malo">Sin stock</Etiqueta> : p.disponible <= p.reserva && <Etiqueta tono="ojo">Queda poco</Etiqueta>}</span><Nivel disponible={p.disponible} objetivo={p.objetivo} bajo={p.disponible <= p.reserva} /></td>
          <td className="menor">{p.proximoVencimiento ? mesCorto(p.proximoVencimiento) : 'Sin lotes'}</td>
          <td>{pesos(p.precio)}</td>
        </tr>
      ))}</tbody>
    </table></div>
  )
}

/** Lo que más se consulta de un producto, al lado de la lista. El resto está en su ficha. */
function PanelProducto({ id, alElegir }: { id: number; alElegir: (id: number) => void }) {
  const { sucursal, esTecnico } = useUsuario()
  const navegar = useNavigate()
  const [contando, setContando] = useState(false)
  return (
    <aside className="panel" aria-label="Producto elegido"><Cargar consulta={useDatos<ProductoDetalle>(`/productos/${id}`)}>{(p) => <>
      <div><h2>{p.nombre}</h2><p className="suave">{`${p.droga} ${p.concentracion}`.trim()}, {p.forma.toLowerCase()} por {p.unidades}</p></div>
      <div className="etiquetas"><EtiquetaCondicion condicion={p.condicion} />{p.cronico && <Etiqueta tono="marca">Tratamiento crónico</Etiqueta>}</div>
      <dl className="pares">
        <div><dt>Precio de venta</dt><dd>{pesos(p.precio)}</dd></div>
        <div><dt>Se repone al llegar a</dt><dd>{p.puntoPedido}</dd></div>
        <div><dt>En {sucursal}</dt><dd>{p.disponible}</dd></div>
        {p.otrasSucursales.map((s) => <div key={s.sucursalId}><dt>En {s.sucursal}</dt><dd>{s.disponible}</dd></div>)}
      </dl>
      <section><h3>Lotes</h3>
        {p.lotes.length === 0 ? <p className="suave">No queda ningún lote.</p> : <ul className="renglones">{p.lotes.map((l) => (
          <li key={l.id}><span><b>{l.numero}</b> vence {mesCorto(l.vencimiento)}</span>{l.vencimiento < fechaArgentina(new Date()) ? <Etiqueta tono="malo">Vencido</Etiqueta> : l.apartado && <Etiqueta tono="ojo">Apartado</Etiqueta>}<span>{l.cantidad}</span></li>
        ))}</ul>}
      </section>
      {p.equivalentes.length > 0 && <section><h3>Misma droga, concentración y forma</h3>
        <ul className="renglones">{p.equivalentes.slice(0, 3).map((e) => <li key={e.id}><span><EnlaceFicha a={`/stock/${e.id}`} alElegir={() => alElegir(e.id)}>{e.nombre}</EnlaceFicha> <small>{e.disponible > 0 ? `Hay ${e.disponible}` : 'Sin stock'}</small></span><b>{pesos(e.precio)}</b></li>)}</ul>
      </section>}
      <div className="botones">
        <button className="principal" disabled={p.disponible <= 0} onClick={() => { agregarALaVenta(p); navegar('/vender') }}>Vender</button>
        {esTecnico && p.lotes.length > 0 && <button onClick={() => setContando(true)}>Contar</button>}
        <Link className="boton" to={`/stock/${p.id}`}>Ver ficha</Link>
      </div>
      <Dialogo titulo={`Contar ${p.nombre}`} abierto={contando} cerrar={() => setContando(false)}><Contar p={p} alGuardar={() => setContando(false)} /></Dialogo>
    </>}</Cargar></aside>
  )
}

export function VerProducto() {
  const { id } = useParams()
  const { esTecnico, esTitular } = useUsuario()
  const consulta = useDatos<ProductoDetalle>(`/productos/${id}`)
  const [abierto, setAbierto] = useState<'' | 'editar' | 'contar'>('')
  const cerrar = () => setAbierto('')
  return (
    <Cargar consulta={consulta}>{(p) => (
      <Pantalla titulo={p.nombre} volver={{ a: '/stock', texto: 'Stock' }} accion={esTitular && <button onClick={() => setAbierto('editar')}>Editar</button>}
        bajada={<>{p.droga} {p.concentracion}, {p.forma.toLowerCase()} por {p.unidades}. {p.laboratorio}. <EtiquetaCondicion condicion={p.condicion} /></>}>
        <div className="existenciaGrande">
          <p className="cifra">{p.disponible}<small>para vender{p.enCamino > 0 && `, y ${p.enCamino} en camino`}</small></p>
          <Nivel disponible={p.disponible} enCamino={p.enCamino} objetivo={p.objetivo} bajo={p.disponible <= p.puntoPedido} />
          <small>Se repone al llegar a {p.puntoPedido}, hasta {p.objetivo}. Lo trae {p.proveedor}.{p.reservado > 0 && ` Hay ${p.reservado} más ${p.reservado === 1 ? 'reservado' : 'reservados'} para encargos.`}</small>
        </div>
        <OtrasSucursales p={p} />
        <dl className="datos">
          <div><dt>Precio de venta</dt><dd>{pesos(p.precio)}</dd></div>
          <div><dt>Costo</dt><dd>{pesos(p.costo)}</dd></div>
          <div><dt>Código de barras</dt><dd>{p.codigoBarras}</dd></div>
        </dl>
        <Seccion titulo="Lotes" accion={esTecnico && p.lotes.length > 0 && <button onClick={() => setAbierto('contar')}>Contar</button>}>
          {p.lotes.length === 0 ? <p className="nada">No queda ningún lote.</p> : (
            <div className="lista">{p.lotes.map((l) => (
              <div className="fila" key={l.id}>
                <span><strong>{l.numero}</strong><small>Vence {mesCorto(l.vencimiento)}</small></span>
                {l.vencimiento < fechaArgentina(new Date()) ? <Etiqueta tono="malo">Vencido</Etiqueta> : l.apartado && <Etiqueta tono="ojo">Apartado</Etiqueta>}
                <b>{l.cantidad}</b>
              </div>
            ))}</div>
          )}
        </Seccion>
        {p.equivalentes.length > 0 && (
          <Seccion titulo="Misma droga, concentración y forma"><TablaProductos lista={p.equivalentes} /></Seccion>
        )}
        <Seccion titulo="Últimos movimientos">
          <div className="lista">{p.movimientos.map((m) => (
            <div className="fila" key={m.id}>
              <span><strong>{TIPO_MOVIMIENTO[m.tipo]}</strong><small>{fechaHora(m.creado)}, lote {m.lote}. {m.detalle}</small></span>
              <b className={m.cantidad > 0 ? 'bien' : ''}>{m.cantidad > 0 ? '+' : ''}{m.cantidad}</b>
            </div>
          ))}</div>
        </Seccion>
        {p.precios.length > 0 && (
          <Seccion titulo="Cambios de precio">
            <div className="lista">{p.precios.map((c) => <div className="fila" key={c.id}><span><strong>{pesos(c.anterior)} a {pesos(c.nuevo)}</strong><small>{fechaCorta(fechaArgentina(new Date(c.creado)))}, {c.motivo}</small></span></div>)}</div>
          </Seccion>
        )}
        <Dialogo titulo="Editar producto" abierto={abierto === 'editar'} cerrar={cerrar}><FormProducto producto={p} alGuardar={cerrar} /></Dialogo>
        <Dialogo titulo={`Contar ${p.nombre}`} abierto={abierto === 'contar'} cerrar={cerrar}><Contar p={p} alGuardar={cerrar} /></Dialogo>
      </Pantalla>
    )}</Cargar>
  )
}

function OtrasSucursales({ p }: { p: ProductoDetalle }) {
  const pedirlo = useAccion((origenId: number) => pedir('POST', '/transferencias', { origenId, items: [{ productoId: p.id, cantidad: 1 }] }), undefined, 'Pedido a la otra sucursal')
  return <>
    <div className="lista">{p.otrasSucursales.map((s) => (
      <div className="fila" key={s.sucursalId}><span><strong>Sucursal {s.sucursal}</strong><small>{s.disponible > 0 ? `Tiene ${s.disponible} para vender` : 'No le queda'}</small></span>
        {s.disponible > 0 && <button disabled={pedirlo.isPending} onClick={() => pedirlo.mutate(s.sucursalId)}>Pedir uno</button>}</div>
    ))}</div>
    <Fallo error={pedirlo.error} />
  </>
}

function Contar({ p, alGuardar }: { p: ProductoDetalle; alGuardar: () => void }) {
  const [contado, setContado] = useState<Record<number, number>>(() => Object.fromEntries(p.lotes.map((l) => [l.id, l.cantidad])))
  const [motivo, setMotivo] = useState('Conteo de estante')
  const guardar = useAccion(() => pedir('POST', '/conteos', { motivo, lotes: p.lotes.map((l) => ({ loteId: l.id, contado: contado[l.id] })) }), alGuardar, 'Conteo guardado')
  return (
    <form onSubmit={(e) => { e.preventDefault(); guardar.mutate(undefined) }}>
      <p>Escribí lo que hay de cada lote. La diferencia queda registrada como ajuste.</p>
      {p.lotes.map((l) => (
        <CampoNumero key={l.id} etiqueta={`Lote ${l.numero}, vence ${mesCorto(l.vencimiento)}`} valor={contado[l.id]!}
          alCambiar={(n) => setContado({ ...contado, [l.id]: n })} ayuda={`El sistema tiene ${l.cantidad}`} />
      ))}
      <Campo etiqueta="Motivo"><input value={motivo} onChange={(e) => setMotivo(e.target.value)} required /></Campo>
      <Fallo error={guardar.error} />
      <button className="principal" disabled={guardar.isPending}>Guardar conteo</button>
    </form>
  )
}

type Borrador = Omit<Producto, 'precio' | 'costo'> & { precio: number | null; costo: number | null }

function FormProducto({ producto, alGuardar }: { producto?: ProductoDetalle; alGuardar: (id: number) => void }) {
  const laboratorios = useDatos<Opcion[]>('/laboratorios')
  const proveedores = useDatos<ProveedorResumen[]>('/proveedores')
  const [d, setD] = useState<Borrador>(() => producto ? { ...producto } : {
    codigoBarras: '', nombre: '', droga: '', concentracion: '', forma: 'Comprimidos', unidades: 1, laboratorioId: 0, proveedorId: 0,
    condicion: 'receta', cronico: false, precio: null, costo: null, reserva: 3, objetivo: 15,
  })
  const cambiar = (cambios: Partial<Borrador>) => setD({ ...d, ...cambios })
  const texto = (clave: 'codigoBarras' | 'nombre' | 'droga' | 'concentracion' | 'forma', etiqueta: string, requerido = true) =>
    <Campo etiqueta={etiqueta}><input value={d[clave]} required={requerido} inputMode={clave === 'codigoBarras' ? 'numeric' : undefined} onChange={(e) => cambiar({ [clave]: e.target.value })} /></Campo>
  const guardar = useAccion(
    () => producto ? pedir('PUT', `/productos/${producto.id}`, d).then(() => ({ id: producto.id })) : pedir<{ id: number }>('POST', '/productos', d),
    ({ id }) => alGuardar(id), 'Producto guardado')
  return (
    <form onSubmit={(e) => { e.preventDefault(); guardar.mutate(undefined) }}>
      {laboratorios.data?.length === 0 && <p className="nota ojo">Primero cargá un laboratorio.<Link to="/configuracion">Ir a Configuración</Link></p>}
      {proveedores.data?.length === 0 && <p className="nota ojo">Primero cargá quién te lo vende.<Link to="/proveedores">Ir a Proveedores</Link></p>}
      {texto('nombre', 'Nombre')}
      <div className="dos">{texto('droga', 'Droga')}{texto('concentracion', 'Concentración', false)}</div>
      <div className="dos">{texto('forma', 'Forma', false)}<CampoNumero etiqueta="Unidades por envase" valor={d.unidades} minimo={1} alCambiar={(unidades) => cambiar({ unidades })} /></div>
      {texto('codigoBarras', 'Código de barras')}
      <div className="dos">
        <Campo etiqueta="Laboratorio"><Elegir opciones={laboratorios.data} valor={d.laboratorioId} alCambiar={(laboratorioId) => cambiar({ laboratorioId })} /></Campo>
        <Campo etiqueta="Proveedor"><Elegir opciones={proveedores.data} valor={d.proveedorId} alCambiar={(proveedorId) => cambiar({ proveedorId })} /></Campo>
      </div>
      <Campo etiqueta="Condición de venta">
        <select value={d.condicion} onChange={(e) => cambiar({ condicion: e.target.value as Condicion })}>
          {Object.entries(NOMBRE_CONDICION).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
        </select>
      </Campo>
      <label className="tilde"><input type="checkbox" checked={d.cronico} onChange={(e) => cambiar({ cronico: e.target.checked })} />Es para tratamiento crónico</label>
      <div className="dos">
        <CampoPesos etiqueta="Precio de venta" valor={d.precio} alCambiar={(precio) => cambiar({ precio })} />
        <CampoPesos etiqueta="Costo" valor={d.costo} alCambiar={(costo) => cambiar({ costo })} />
      </div>
      <div className="dos">
        <CampoNumero etiqueta="Reserva" valor={d.reserva} alCambiar={(reserva) => cambiar({ reserva })} ayuda="Lo mínimo que querés tener" />
        <CampoNumero etiqueta="Objetivo" valor={d.objetivo} alCambiar={(objetivo) => cambiar({ objetivo })} ayuda="Hasta dónde reponer" />
      </div>
      <Fallo error={guardar.error} />
      <button className="principal" disabled={guardar.isPending || d.precio === null || d.costo === null}>Guardar producto</button>
    </form>
  )
}

export function Elegir({ opciones, valor, alCambiar }: { opciones: Opcion[] | undefined; valor: number; alCambiar: (id: number) => void }) {
  return (
    <select value={valor || ''} required onChange={(e) => alCambiar(Number(e.target.value))}>
      <option value="" disabled>Elegir</option>
      {opciones?.map((o) => <option key={o.id} value={o.id}>{o.nombre}</option>)}
    </select>
  )
}
