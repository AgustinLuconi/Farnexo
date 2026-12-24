import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import { pesos, pesosRedondos } from '../../compartido/dinero.ts'
import { fechaArgentina } from '../../compartido/fechas.ts'
import { exigeReceta, MEDIOS, NOMBRE_CONDICION, NOMBRE_MEDIO, type Medio } from '../../compartido/reglas.ts'
import type { CotizacionRespuesta, ProductoResumen, TurnoDetalle } from '../../compartido/tipos.ts'
import { pedir, useAccion, useDatos, type ErrorApi } from '../api.ts'
import { conCliente, useVentas, ventaNueva, type Borrador } from '../borrador.ts'
import { Campo, CampoPesos, Cantidad, Cargar, Fallo, Opciones, Pantalla, plural, useDemorado, Vacio } from '../componentes/basicos.tsx'
import { BuscarProducto } from '../componentes/BuscarProducto.tsx'
import { Icono } from '../componentes/dibujos.tsx'
import { ElegirCliente } from '../componentes/ElegirCliente.tsx'
import { AbrirTurno } from './Caja.tsx'

type Paso = 'productos' | 'cliente' | 'cobro'
const PASOS: { valor: Paso; texto: string }[] = [{ valor: 'productos', texto: 'Productos' }, { valor: 'cliente', texto: 'Cliente' }, { valor: 'cobro', texto: 'Cobro' }]

export function Vender() {
  const turno = useDatos<TurnoDetalle | null>('/turnos/actual')
  return (
    <Cargar consulta={turno}>{(t) => t ? <Mostrador /> : (
      <Pantalla titulo="Nueva venta" bajada="Para vender necesitás un turno de caja abierto."><AbrirTurno /></Pantalla>
    )}</Cargar>
  )
}

function Mostrador() {
  const { actual: b, enEspera, cambiar, reemplazar, elegir, nueva, terminar } = useVentas()
  const navegar = useNavigate()
  const [paso, setPaso] = useState<Paso>('productos')
  const llevaReceta = b.items.some((i) => exigeReceta(i.condicion))
  const recetaCargada = b.receta.cuir !== '' && b.receta.fecha !== ''
  // La obra social cubre solo lo recetado: en una venta libre no se manda el plan.
  const planId = llevaReceta ? b.planId : null
  const items = b.items.map(({ productoId, cantidad }) => ({ productoId, cantidad }))
  const enPantalla = JSON.stringify({
    items, clienteId: b.cliente?.id ?? null, planId, encargoId: b.encargo?.id ?? null,
    // Para calcular alcanza con el código y la fecha. El resto se controla al cobrar.
    receta: llevaReceta && recetaCargada ? { cuir: b.receta.cuir, fecha: b.receta.fecha, medico: '-', matricula: '-', retiraNombre: '-', retiraDni: '0000000' } : null,
  })
  const pedido = useDemorado(enPantalla)
  const cotizacion = useQuery<CotizacionRespuesta, ErrorApi>({
    queryKey: ['cotizar', pedido], queryFn: () => pedir('POST', '/cotizar', JSON.parse(pedido)), enabled: JSON.parse(pedido).items.length > 0, placeholderData: keepPreviousData,
  })
  const c = b.items.length > 0 ? cotizacion.data : undefined
  const problemas = c?.problemas.filter((p) => !(llevaReceta && !recetaCargada && p.includes('Cargá la receta'))) ?? []

  const aCargo = c?.aCargo ?? 0
  const enSegundo = b.segundo?.importe ?? 0
  const conPuntos = b.segundo?.medio === 'puntos'
  const canjeable = b.cliente?.club && c ? Math.min(b.cliente.puntos * 100, Math.floor(c.libre / 100) * 100, aCargo) : 0
  const pagos = [{ medio: b.medio, importe: aCargo - enSegundo }, ...(b.segundo ? [{ medio: b.segundo.medio, importe: enSegundo }] : [])].filter((p) => p.importe !== 0)
  const efectivo = pagos.find((p) => p.medio === 'efectivo')?.importe ?? 0
  const alDia = pedido === enPantalla && !cotizacion.isPlaceholderData
  const maximoSegundo = conPuntos ? canjeable : aCargo - 1
  const pagoMalo = b.segundo !== null && (!enSegundo || enSegundo > maximoSegundo)

  const vender = useAccion(
    () => pedir<{ id: number }>('POST', '/ventas', { clave: b.clave, items, clienteId: b.cliente?.id ?? null, planId, encargoId: b.encargo?.id ?? null, receta: llevaReceta ? b.receta : null, pagos }),
    ({ id }) => { terminar(); navegar(`/ventas/${id}`, { state: { nueva: true } }) }, 'Venta registrada')

  /** Si cambia la compra, el canje de puntos se vuelve a elegir: el máximo ya no es el mismo. */
  const conItems = (nuevos: Borrador['items']) => cambiar({ items: nuevos, segundo: b.segundo?.medio === 'puntos' ? null : b.segundo })
  const agregar = (p: ProductoResumen) => {
    const ya = b.items.find((i) => i.productoId === p.id)
    conItems(ya ? b.items.map((i) => i === ya ? { ...i, cantidad: i.cantidad + 1 } : i) : [...b.items, { productoId: p.id, nombre: p.nombre, forma: p.forma, condicion: p.condicion, cantidad: 1 }])
  }
  const cantidad = (productoId: number, n: number) =>
    conItems(n <= 0 ? b.items.filter((i) => i.productoId !== productoId) : b.items.map((i) => i.productoId === productoId ? { ...i, cantidad: n } : i))
  const vaciar = () => { reemplazar(ventaNueva()); setPaso('productos') }
  const unidades = b.items.reduce((t, i) => t + i.cantidad, 0)

  const alCobrar = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    // En el celular cada paso ocupa la pantalla: si falta un dato en otro paso, se va hasta ahí.
    const form = e.currentTarget
    const falta = [...form.elements].find((x) => x instanceof HTMLInputElement && !x.checkValidity())
    if (!falta) return vender.mutate(undefined)
    setPaso(falta.closest<HTMLElement>('[data-parte]')!.dataset.parte as Paso)
    setTimeout(() => form.reportValidity())
  }

  return (
    <Pantalla titulo="Nueva venta" ancha accion={b.items.length > 0 && <>
      <button type="button" className="simple" onClick={vaciar}>Vaciar venta</button>
      <button type="button" onClick={() => { nueva(); setPaso('productos') }}>Dejar en espera</button>
    </>}>
      {enEspera.length > 0 && (
        <div className="enEspera" aria-label="Ventas en espera" role="group">
          <span className="suave">En espera</span>
          {enEspera.map((v) => <button type="button" key={v.clave} onClick={() => { elegir(v.clave); setPaso('productos') }}>{v.cliente?.nombre ?? v.items[0]?.nombre ?? 'Venta vacía'}<small>{plural(v.items.reduce((t, i) => t + i.cantidad, 0), 'producto')}</small></button>)}
        </div>
      )}
      {b.encargo && <p className="nota marca">Estás entregando el encargo {b.encargo.codigo}. Al cobrar queda como entregado.</p>}
      <form className="mostrador" data-paso={paso} noValidate onSubmit={alCobrar} key={b.clave}>
        <div className="pasos" role="group" aria-label="Pasos de la venta">
          {PASOS.map((p, i) => <button type="button" key={p.valor} aria-current={paso === p.valor ? 'step' : undefined} disabled={p.valor !== 'productos' && b.items.length === 0} onClick={() => setPaso(p.valor)}><span>{i + 1}</span>{p.texto}</button>)}
        </div>

        <div data-parte="productos" className="parte">
          <Buscador alElegir={agregar} />
          {b.items.length === 0 ? <Vacio>Buscá un producto o pasá el lector de código de barras para empezar.</Vacio> : (
            <div className="lista carrito">
              <div className="titulos" aria-hidden="true"><span>Producto</span><span>Cantidad</span><span>Precio</span><span>Cubre</span><span>Paga</span></div>
              {b.items.map((i) => {
                const r = c?.renglones.find((x) => x.productoId === i.productoId)
                return (
                  <div className="renglon" key={i.productoId}>
                    <span className="que"><strong>{i.nombre}</strong><small>{NOMBRE_CONDICION[i.condicion]}{r && i.cantidad > 1 && `, ${pesos(r.precio)} cada uno`}</small>
                      {r?.promocion && <small className="bien">{r.promocion}: <span className="junto">−{pesos(r.descuento)}</span></small>}</span>
                    <Cantidad nombre={i.nombre} valor={i.cantidad} alCambiar={(n) => cantidad(i.productoId, n)} />
                    <span className="precioLista">{r && pesos(r.subtotal + r.descuento)}</span>
                    <span className="cubre">{r && r.cobertura > 0 && <><span className="bien">{pesos(r.cobertura)}</span><small>{r.coberturaPct} %</small></>}</span>
                    <b>{r && pesos(r.aCargo)}</b>
                  </div>
                )
              })}
            </div>
          )}
          <Frecuentes alElegir={agregar} />
        </div>

        <div className="ticketCol">
          <div data-parte="cliente" className="parte">
            <h2>Cliente</h2>
            <Cliente b={b} llevaReceta={llevaReceta} cambiar={cambiar} reemplazar={reemplazar} />
            {llevaReceta && <Receta b={b} cambiar={cambiar} />}
          </div>
          <div data-parte="cobro" className="parte">
            <h2>Cobro</h2>
            {!c ? <p className="suave">El total aparece cuando agregás un producto.</p> : <>
              <dl className="ticket">
                {(c.cobertura > 0 || c.descuento > 0) && <div><dt>Subtotal</dt><dd>{pesos(c.total + c.descuento)}</dd></div>}
                {c.descuento > 0 && <div><dt>Promociones</dt><dd className="bien">−{pesos(c.descuento)}</dd></div>}
                {c.cobertura > 0 && <div><dt>Cubre la obra social</dt><dd className="bien">−{pesos(c.cobertura)}</dd></div>}
                <div className="final"><dt>Paga el cliente</dt><dd>{pesos(c.aCargo)}</dd></div>
              </dl>
              {c.puntosQueSuma > 0 && !conPuntos && <p className="puntos">Suma {plural(c.puntosQueSuma, 'punto')} del club</p>}
              {problemas.length > 0 && <ul className="nota malo">{problemas.map((p) => <li key={p}>{p}</li>)}</ul>}
              {aCargo > 0 && <>
                {!(conPuntos && enSegundo === aCargo) && <ElegirMedio nombre="medio" titulo="Cómo paga" valor={b.medio} excluir={b.segundo?.medio} conCuenta={b.cliente !== null} alCambiar={(medio) => cambiar({ medio })} />}
                {conPuntos ? (
                  <p className="puntos">Paga {pesos(enSegundo)} con puntos<button type="button" className="simple" onClick={() => cambiar({ segundo: null })}>Quitar</button></p>
                ) : b.segundo ? <>
                  <ElegirMedio nombre="segundo" titulo="Y el resto con" valor={b.segundo.medio} excluir={b.medio} conCuenta={b.cliente !== null} alCambiar={(medio) => cambiar({ segundo: { ...b.segundo!, medio } })} />
                  <CampoPesos etiqueta={`Parte en ${NOMBRE_MEDIO[b.segundo.medio].toLowerCase()}`} valor={b.segundo.importe} alCambiar={(importe) => cambiar({ segundo: { ...b.segundo!, importe } })}
                    ayuda={`Quedan ${pesos(aCargo - enSegundo)} en ${NOMBRE_MEDIO[b.medio].toLowerCase()}`} />
                  <button type="button" className="simple" onClick={() => cambiar({ segundo: null })}>Pagar todo junto</button>
                </> : (
                  <div className="botones">
                    <button type="button" className="simple" onClick={() => cambiar({ segundo: { medio: b.medio === 'debito' ? 'efectivo' : 'debito', importe: null } })}>Dividir en dos medios</button>
                    {canjeable > 0 && <button type="button" className="simple" onClick={() => cambiar({ segundo: { medio: 'puntos', importe: canjeable } })}>Usar {plural(canjeable / 100, 'punto')}</button>}
                  </div>
                )}
                {efectivo > 0 && <Vuelto efectivo={efectivo} />}
              </>}
              <Fallo error={vender.error ?? cotizacion.error} />
              <button className="principal grande" disabled={vender.isPending || problemas.length > 0 || !alDia || pagoMalo}>
                {vender.isPending ? 'Registrando…' : aCargo > 0 ? `Cobrar ${pesos(aCargo)}` : 'Registrar venta'}
              </button>
            </>}
          </div>
        </div>

        {c && paso !== 'cobro' && (
          <div className="resumen">
            <span><strong>{pesos(aCargo)}</strong><small>{plural(unidades, 'producto')}{problemas.length > 0 && ', hay algo para revisar'}</small></span>
            <button type="button" className="principal" onClick={() => { setPaso(paso === 'productos' ? 'cliente' : 'cobro'); window.scrollTo(0, 0) }}>{paso === 'productos' ? 'Seguir' : 'Ir a cobrar'}</button>
          </div>
        )}
      </form>
    </Pantalla>
  )
}

/** Los billetes más probables para pagar ese importe, para no tener que escribirlo. */
export function billetesProbables(efectivo: number): number[] {
  const redondeos = [100_000, 200_000, 500_000, 1_000_000, 2_000_000].map((b) => Math.ceil(efectivo / b) * b)
  return [...new Set(redondeos)].filter((n) => n > efectivo).slice(0, 3)
}

function Vuelto({ efectivo }: { efectivo: number }) {
  const [recibido, alCambiar] = useState<number | null>(null)
  const [version, setVersion] = useState(0)
  return (
    <div className="vuelto">
      <CampoPesos key={version} etiqueta="Con cuánto paga" valor={recibido} alCambiar={alCambiar} requerido={false}
        ayuda={recibido === null ? 'Para calcular el vuelto' : recibido < efectivo ? `Faltan ${pesos(efectivo - recibido)}` : `Vuelto: ${pesos(recibido - efectivo)}`} />
      <div className="fichas">{billetesProbables(efectivo).map((n) => <button type="button" key={n} onClick={() => { alCambiar(n); setVersion(version + 1) }}>{pesosRedondos(n)}</button>)}</div>
    </div>
  )
}

function Buscador({ alElegir }: { alElegir: (p: ProductoResumen) => void }) {
  const faltante = useAccion((p: ProductoResumen) => pedir('POST', '/faltantes', { productoId: p.id, cantidad: 1 }), undefined, 'Anotado en el próximo pedido')
  return <>
    <BuscarProducto etiqueta="Buscar producto para vender" ayuda="Pasá el lector o escribí el producto o la droga" alElegir={alElegir} sinStock={(p) => <button type="button" disabled={faltante.isPending} onClick={() => faltante.mutate(p)}>Anotar faltante</button>} />
    <Fallo error={faltante.error} />
  </>
}

function Frecuentes({ alElegir }: { alElegir: (p: ProductoResumen) => void }) {
  const productos = useDatos<ProductoResumen[]>('/frecuentes')
  if (!productos.data?.length) return null
  return (
    <section className="seccion"><h2>Lo que más sale</h2>
      <div className="frecuentes">{productos.data.map((p) => (
        <button type="button" key={p.id} aria-label={`Agregar ${p.nombre}`} onClick={() => alElegir(p)}><span>{p.nombre}<small>{pesosRedondos(p.precio)}</small></span><Icono de="mas" /></button>
      ))}</div>
    </section>
  )
}

type Parte = { b: Borrador; cambiar: (c: Partial<Borrador>) => void }

function Cliente({ b, cambiar, reemplazar, llevaReceta }: Parte & { reemplazar: (b: Borrador) => void; llevaReceta: boolean }) {
  if (!b.cliente) return <ElegirCliente ayuda="Nombre o DNI (opcional)" alElegir={(c) => reemplazar(conCliente(b, c))} />
  return <>
    <div className="fila elegido">
      <span><strong>{b.cliente.nombre}</strong><small>DNI {b.cliente.dni}{b.cliente.club && `. Club: ${plural(b.cliente.puntos, 'punto')}`}</small></span>
      <button type="button" className="simple" onClick={() => cambiar({ cliente: null, planId: null, medio: b.medio === 'cuenta' ? 'efectivo' : b.medio, segundo: null })}>Quitar</button>
    </div>
    {llevaReceta && b.cliente.planes.length > 0 && (
      <Opciones titulo="Obra social" nombre="plan" valor={b.planId} alCambiar={(plan) => cambiar({ planId: plan })}
        opciones={[...b.cliente.planes.map((p) => ({ valor: p.id as number | null, texto: p.nombre })), { valor: null, texto: 'Particular' }]} />
    )}
  </>
}

function Receta({ b, cambiar }: Parte) {
  const campo = (clave: keyof Borrador['receta'], etiqueta: string, extra: React.ComponentProps<'input'> = {}, ayuda?: string) => (
    <Campo etiqueta={etiqueta} ayuda={ayuda}><input required value={b.receta[clave]} onChange={(e) => cambiar({ receta: { ...b.receta, [clave]: e.target.value } })} {...extra} /></Campo>
  )
  return (
    <section className="receta">
      <h3>Receta electrónica</h3>
      {campo('cuir', 'Código de la receta (CUIR)', { autoCapitalize: 'characters' }, 'En la prueba sirve cualquier texto que no hayas usado')}
      {campo('fecha', 'Fecha de la receta', { type: 'date', max: fechaArgentina(new Date()) })}
      <div className="dos">{campo('medico', 'Médico')}{campo('matricula', 'Matrícula', { inputMode: 'numeric' })}</div>
      <div className="dos">{campo('retiraNombre', 'Quién retira')}{campo('retiraDni', 'DNI de quien retira', { inputMode: 'numeric' })}</div>
      {b.planId !== null && campo('token', 'Token del paciente (simulado)', { inputMode: 'numeric', required: false }, 'Si el plan lo pide, 6 números cualquiera, menos 000000')}
    </section>
  )
}

function ElegirMedio({ nombre, titulo, valor, excluir, conCuenta, alCambiar }: { nombre: string; titulo: string; valor: Medio; excluir?: Medio; conCuenta: boolean; alCambiar: (m: Medio) => void }) {
  return <Opciones titulo={titulo} nombre={nombre} valor={valor} alCambiar={alCambiar}
    opciones={MEDIOS.filter((m) => m !== excluir && m !== 'puntos' && (m !== 'cuenta' || conCuenta)).map((m) => ({ valor: m, texto: NOMBRE_MEDIO[m] }))} />
}
