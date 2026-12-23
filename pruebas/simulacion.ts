/**
 * Simulación: varias personas trabajan a la vez en las dos sucursales, durante días, con clientes y errores al azar.
 * Todo pasa por la API, igual que desde la pantalla. Al terminar cada día se revisan las cuentas de `controles.ts`.
 *
 *   npm run simular -- --dias=15 --semilla=7
 */
import { fechaArgentina, sumarDias } from '../src/compartido/fechas.ts'
import { BILLETES, exigeReceta, type Condicion } from '../src/compartido/reglas.ts'
import { cargarEjemplo } from '../src/servidor/datos/ejemplo.ts'
import type { Db } from '../src/servidor/db.ts'
import { baseDePrueba, ingresar, type Cliente, type Respuesta } from './base.ts'
import { CANTIDAD_DE_CONTROLES, controlar } from './controles.ts'

export interface Resultado { operaciones: number; ventas: number; rechazos: Record<string, number>; fallas: string[]; descuadres: string[] }

export async function simular(db: Db, { dias, semilla, vueltas = 30 }: { dias: number; semilla: number; vueltas?: number }): Promise<Resultado> {
  let estado = semilla
  const azar = () => { estado = (estado * 1664525 + 1013904223) >>> 0; return estado / 4294967296 }
  const entre = (a: number, b: number) => a + Math.floor(azar() * (b - a + 1))
  const elegir = <T,>(l: readonly T[]): T => l[Math.floor(azar() * l.length)]!
  const pasa = (p: number) => azar() < p

  let ahora = new Date()
  const r: Resultado = { operaciones: 0, ventas: 0, rechazos: {}, fallas: [], descuadres: [] }
  // Más gente y más cajas que en los datos de ejemplo, para que de verdad se crucen.
  await db.filas(`INSERT INTO usuario (nombre, usuario, clave_hash, rol, sucursal_id)
    SELECT 'Persona ' || n, 'p' || n, (SELECT clave_hash FROM usuario LIMIT 1), CASE WHEN n % 3 = 0 THEN 'farmaceutico' ELSE 'cajero' END, 1 + n % 2 FROM generate_series(1, 6) n`)
  await db.filas(`INSERT INTO caja (nombre, sucursal_id) SELECT 'Extra ' || n, 1 + n % 2 FROM generate_series(1, 8) n`)
  await db.filas(`UPDATE turno SET cerrado = now(), contado = x.esperado, esperado = x.esperado FROM (
    SELECT t.id, t.fondo + coalesce(sum(m.importe) FILTER (WHERE m.medio = 'efectivo'), 0) AS esperado FROM turno t LEFT JOIN movimiento_caja m ON m.turno_id = t.id WHERE t.cerrado IS NULL GROUP BY t.id) x WHERE x.id = turno.id`)
  const gente = await db.filas<{ id: number; usuario: string; rol: string; sucursalId: number }>('SELECT id, usuario, rol, sucursal_id FROM usuario ORDER BY id')
  const productos = await db.filas<{ id: number; condicion: Condicion; codigoBarras: string; proveedorId: number }>('SELECT id, condicion, codigo_barras, proveedor_id FROM producto ORDER BY id')
  const clientes = await db.filas<{ id: number; nombre: string; dni: string; planId: number | null }>('SELECT c.id, c.nombre, c.dni, (SELECT plan_id FROM afiliacion WHERE cliente_id = c.id LIMIT 1) AS plan_id FROM cliente c ORDER BY c.id')
  let nro = 0

  /** Un rechazo con explicación es parte del trabajo. Una falla interna, nunca. */
  const anotar = (que: string, x: Respuesta): any => {
    r.operaciones++
    if (x.estado >= 500) r.fallas.push(`${que}: ${JSON.stringify(x.datos)}`)
    else if (x.estado >= 400) r.rechazos[`${que}: ${String(x.datos.mensaje).replace(/\d[\d.,]*/g, 'N').slice(0, 70)}`] = (r.rechazos[`${que}: ${String(x.datos.mensaje).replace(/\d[\d.,]*/g, 'N').slice(0, 70)}`] ?? 0) + 1
    else return x.datos
    return null
  }

  async function vender(api: Cliente, encargo?: any) {
    const elegidos: { productoId: number; cantidad: number }[] = encargo
      ? encargo.items.map((i: any) => ({ productoId: i.productoId, cantidad: i.cantidad }))
      // Pocos productos muy pedidos: así dos cajas pelean por las mismas unidades.
      : [...new Set(Array.from({ length: entre(1, 4) }, () => (pasa(0.5) ? productos[entre(0, 5)]! : elegir(productos)).id))].map((productoId) => ({ productoId, cantidad: pasa(0.2) ? entre(2, 4) : 1 }))
    const conReceta = elegidos.some((i) => exigeReceta(productos.find((p) => p.id === i.productoId)!.condicion))
    const cliente = encargo?.clienteId ? clientes.find((c) => c.id === encargo.clienteId)! : pasa(0.65) ? elegir(clientes) : null
    const planId = conReceta && cliente && pasa(0.8) ? cliente.planId : null
    const cuerpo: any = {
      clave: crypto.randomUUID(), items: elegidos, encargoId: encargo?.id ?? null, clienteId: cliente?.id ?? null, planId, pagos: [],
      receta: conReceta && !pasa(0.03) ? {
        cuir: pasa(0.02) ? `S${semilla}-${Math.max(1, nro - 3)}` : `S${semilla}-${++nro}`, fecha: sumarDias(fechaArgentina(ahora), -entre(0, 33)), medico: 'Dra. Simulada', matricula: '1',
        retiraNombre: 'Quien retira', retiraDni: '20000003', token: pasa(0.03) ? '000000' : '123456',
      } : null,
    }
    const c = anotar('cotizar', await api('POST', '/cotizar', cuerpo))
    if (!c) return
    if (c.aCargo > 0) {
      const puntos = cliente && pasa(0.25) ? Math.min(entre(1, 400) * 100, c.libre, c.aCargo) : 0
      const p = puntos - (puntos % 100)
      const resto = c.aCargo - p
      const medio = cliente && pasa(0.2) ? 'cuenta' : elegir(['efectivo', 'efectivo', 'debito', 'credito', 'transferencia'])
      if (p > 0) cuerpo.pagos.push({ medio: 'puntos', importe: p })
      if (resto > 1 && medio !== 'debito' && pasa(0.1)) {
        const parte = entre(1, resto - 1)
        cuerpo.pagos.push({ medio, importe: parte }, { medio: 'debito', importe: resto - parte })
      } else if (resto > 0) cuerpo.pagos.push({ medio, importe: resto })
    }
    // A veces se toca «Cobrar» dos veces.
    const envios = await Promise.all(Array.from({ length: pasa(0.1) ? 2 : 1 }, () => api('POST', '/ventas', cuerpo)))
    const hechas = envios.map((e) => anotar(encargo ? 'entregar' : 'vender', e)).filter(Boolean)
    if (hechas.length) r.ventas++
    if (hechas.length === 2 && hechas[0].id !== hechas[1].id) r.descuadres.push('Un doble toque en Cobrar registró dos ventas')
  }

  const uno = async (api: Cliente, ruta: string) => elegir((anotar(ruta, await api('GET', ruta)) ?? []) as any[])

  async function algo(api: Cliente, yo: (typeof gente)[number]) {
    const post = async (que: string, ruta: string, cuerpo: unknown = {}) => anotar(que, await api('POST', ruta, cuerpo))
    const tecnico = yo.rol !== 'cajero'
    const x = azar()
    if (x < 0.5) return vender(api)
    if (x < 0.68) {
      // Encargos: el que esté en la lista avanza un paso.
      const e = pasa(0.3) ? null : await uno(api, '/encargos')
      if (!e || ['entregado', 'cancelado'].includes(e.estado)) {
        const c = elegir(clientes)
        return post('encargar', '/encargos', { clienteId: c.id, nombre: c.nombre, canal: elegir(['mostrador', 'telefono', 'whatsapp']), minutos: 60,
          items: Array.from({ length: entre(1, 3) }, () => ({ productoId: elegir(productos).id, cantidad: entre(1, 2) })) })
      }
      if (pasa(0.08)) return post('cancelar encargo', `/encargos/${e.id}/cancelar`)
      if (e.estado === 'nuevo') return post('preparar', `/encargos/${e.id}/preparar`)
      if (e.estado === 'listo') return vender(api, e)
      for (const i of e.items) for (let n = i.controlado; n < i.cantidad; n++) await post('controlar', `/encargos/${e.id}/controlar`, { codigo: pasa(0.1) ? elegir(productos).codigoBarras : i.codigoBarras })
      return
    }
    if (x < 0.72) { const c = elegir(clientes); return post('cobrar cuenta', `/clientes/${c.id}/pagos`, { importe: entre(100, 3_000_000), medio: elegir(['efectivo', 'debito']) }) }
    if (x < 0.75) return post('mover caja', '/turnos/movimientos', { tipo: elegir(['retiro', 'gasto', 'ingreso']), importe: entre(100, 2_000_000), detalle: 'Simulado' })
    if (x < 0.77) return post('faltante', '/faltantes', { productoId: elegir(productos).id, cantidad: entre(1, 3) })
    if (x < 0.8) {
      const c = elegir(clientes)
      return post('reservar cita', '/citas', { servicioId: entre(1, 3), clienteId: c.id, nombre: c.nombre, fecha: sumarDias(fechaArgentina(ahora), entre(0, 1)), hora: `${entre(9, 19)}:${elegir(['00', '15', '30', '45'])}` })
    }
    if (x < 0.82) { const a = anotar('agenda', await api('GET', `/agenda?fecha=${fechaArgentina(ahora)}`)); const c = a?.citas.find((k: any) => k.estado === 'reservada'); return c && post('atender', `/citas/${c.id}/atender`, { medio: 'efectivo' }) }
    if (x < 0.83) { const c = elegir(clientes); return post('seguir', '/tratamientos', { clienteId: c.id, productoId: elegir(productos).id, porDia: entre(1, 3) }) }
    if (x < 0.84) return post('pedir envío', '/transferencias', { origenId: 3 - yo.sucursalId, items: Array.from({ length: entre(1, 3) }, () => ({ productoId: elegir(productos).id, cantidad: entre(1, 4) })) })
    if (!tecnico) return anotar('mirar', await api('GET', elegir(['/inicio', '/productos?q=a', '/clientes', '/turnos/actual', '/planes', '/tratamientos'])))
    if (x < 0.87) { const v = await uno(api, '/ventas'); return v && post('anular', `/ventas/${v.id}/anular`, { motivo: 'Simulado' }) }
    if (x < 0.9) {
      const t = await uno(api, '/transferencias')
      return t && post('mover envío', `/transferencias/${t.id}/${t.estado === 'enviada' ? 'recibir' : pasa(0.1) ? 'cancelar' : 'enviar'}`)
    }
    if (x < 0.92) {
      const p = anotar('producto', await api('GET', `/productos/${elegir(productos).id}`))
      return p?.lotes.length && post('contar', '/conteos', { motivo: 'Conteo simulado', lotes: p.lotes.map((l: any) => ({ loteId: l.id, contado: Math.max(0, l.cantidad + entre(-1, 1)) })) })
    }
    if (x < 0.935) { const l = await uno(api, '/vencimientos'); return l && (l.apartado && pasa(0.6) ? post('devolver', '/devoluciones', { proveedorId: l.proveedorId, lotes: [l.id] }) : post('apartar', `/lotes/${l.id}/apartar`, { apartado: !l.apartado })) }
    if (x < 0.95) return post('sugerir pedido', `/proveedores/${entre(1, 3)}/pedido-sugerido`)
    if (x < 0.985) {
      const p = await uno(api, '/pedidos')
      if (p?.estado === 'borrador') return post('enviar pedido', `/pedidos/${p.id}/enviar`)
      if (p?.estado !== 'enviado') return
      const d = anotar('pedido', await api('GET', `/pedidos/${p.id}`))
      const items = d?.items.filter((i: any) => i.recibido < i.cantidad && pasa(0.9)) ?? []
      return items.length && post('recibir', `/pedidos/${p.id}/recibir`, { comprobante: `S-${++nro}`, items: items.map((i: any) => ({ productoId: i.productoId, cantidad: i.cantidad - i.recibido, costo: i.costo, lote: `S${entre(1, 40)}`, vencimiento: sumarDias(fechaArgentina(ahora), entre(20, 400)).slice(0, 7) })) })
    }
    const planId = entre(1, 4)
    if (pasa(0.5)) {
      const l = (anotar('recetas', await api('GET', `/planes/${planId}/recetas`)) ?? []) as any[]
      return l.length && post('presentar', '/presentaciones', { planId, recetas: l.map((q) => q.id) })
    }
    const s = await uno(api, '/presentaciones')
    if (!s || s.cobrado) return
    const d = anotar('presentación', await api('GET', `/presentaciones/${s.id}`))
    return d && post('cobrar presentación', `/presentaciones/${s.id}/cobrar`, { debitos: d.detalle.filter(() => pasa(0.1)).map((q: any) => ({ recetaId: q.id, motivo: 'Simulado', refacturable: pasa(0.5) })) })
  }

  const primero = sumarDias(fechaArgentina(ahora), 1)
  for (let d = 0; d < dias; d++) {
    const fecha = sumarDias(primero, d)
    const a = (hora: number) => new Date(new Date(`${fecha}T00:00:00-03:00`).getTime() + hora * 3_600_000)
    ahora = a(8.5)
    const equipo = await Promise.all(gente.map(async (g) => ({ g, api: await ingresar(db, g.usuario, () => ahora) })))
    const cajas = await db.filas<{ id: number; sucursalId: number }>('SELECT id, sucursal_id FROM caja ORDER BY id')
    await Promise.all(equipo.map(({ g, api }) => { const i = cajas.findIndex((c) => c.sucursalId === g.sucursalId); const [c] = cajas.splice(i, 1); return api('POST', '/turnos', { cajaId: c!.id, fondo: 3_000_000 }).then((x) => anotar('abrir turno', x)) }))
    for (let v = 0; v < vueltas; v++) {
      ahora = a(8.6 + (v * 11.4) / vueltas)
      await Promise.all(equipo.map(({ g, api }) => algo(api, g)))
    }
    ahora = a(20.2)
    await Promise.all(equipo.map(async ({ g, api }) => {
      const [t] = await db.filas<{ total: number }>(`SELECT (t.fondo + coalesce(sum(m.importe) FILTER (WHERE m.medio = 'efectivo'), 0))::bigint AS total FROM turno t LEFT JOIN movimiento_caja m ON m.turno_id = t.id WHERE t.usuario_id = $1 AND t.cerrado IS NULL GROUP BY t.id`, [g.id])
      if (!t) return
      let resto = t.total
      const billetes: Record<string, number> = {}
      for (const b of BILLETES) { billetes[b] = Math.floor(resto / (b * 100)); resto -= billetes[b]! * b * 100 }
      anotar('cerrar turno', await api('POST', '/turnos/cerrar', { billetes, monedas: resto + (pasa(0.1) ? 100 : 0), motivo: 'Simulado' }))
    }))
    for (const m of await controlar(db, fecha)) r.descuadres.push(`Día ${d + 1}: ${m}`)
    if (r.descuadres.length || r.fallas.length > 20) break
  }
  return r
}

if (import.meta.main) {
  const dato = (nombre: string, porDefecto: number) => Number(process.argv.find((x) => x.startsWith(`--${nombre}=`))?.split('=')[1] ?? porDefecto)
  const dias = dato('dias', 10), semilla = dato('semilla', 1), vueltas = dato('vueltas', 30)
  const inicio = Date.now()
  const callar = console.error
  if (!process.argv.includes('--detalle')) console.error = () => {}
  const db = await baseDePrueba()
  await cargarEjemplo(db)
  const r = await simular(db, { dias, semilla, vueltas })
  console.error = callar
  console.log(`Semilla ${semilla}: ${dias} días, ${r.operaciones} operaciones y ${r.ventas} ventas en ${Math.round((Date.now() - inicio) / 1000)} s.`)
  if (process.argv.includes('--rechazos')) for (const [m, n] of Object.entries(r.rechazos).sort((x, y) => y[1] - x[1])) console.log(`  ${n} × ${m}`)
  console.log(`Rechazadas con explicación: ${Object.values(r.rechazos).reduce((t, n) => t + n, 0)}. Fallas internas: ${r.fallas.length}. Cuentas revisadas por día: ${CANTIDAD_DE_CONTROLES}.`)
  for (const f of [...new Set(r.fallas)].slice(0, 8)) console.log(`  FALLA ${f}`)
  for (const f of r.descuadres.slice(0, 12)) console.log(`  NO CIERRA ${f}`)
  if (!r.fallas.length && !r.descuadres.length) console.log('Todo cierra.')
  await db.cerrar()
  process.exit(r.fallas.length || r.descuadres.length ? 1 : 0)
}
