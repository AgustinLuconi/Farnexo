/** Listas que se cargan al empezar y casi no cambian: sucursales, cajas, laboratorios, servicios y planes. */
import type { z } from 'zod'
import type { NuevaSucursal, NuevoPlan, NuevoServicio } from '../../compartido/esquemas.ts'
import { enTransaccion, type Contexto } from '../contexto.ts'
import { sinRepetir, una } from '../db.ts'

type Creado = { id: number }

/** Una sucursal nace con su primera caja: sin caja no puede vender. */
export const agregarSucursal = (ctx: Contexto, d: z.infer<typeof NuevaSucursal>) => sinRepetir(`Ya hay una sucursal «${d.nombre}».`, () =>
  enTransaccion(ctx, async ({ db }) => {
    const sucursal = (await una<Creado>(db, 'INSERT INTO sucursal (nombre, direccion) VALUES ($1, $2) RETURNING id', [d.nombre, d.direccion]))!
    await db.filas(`INSERT INTO caja (nombre, sucursal_id) VALUES ('Caja 1', $1)`, [sucursal.id])
    return sucursal
  }))

export const agregarCaja = (ctx: Contexto, nombre: string) => sinRepetir(`Esta sucursal ya tiene una caja «${nombre}».`, async () =>
  (await una<Creado>(ctx.db, 'INSERT INTO caja (nombre, sucursal_id) VALUES ($1, $2) RETURNING id', [nombre, ctx.usuario.sucursalId]))!)

export const agregarLaboratorio = (ctx: Contexto, nombre: string) => sinRepetir(`El laboratorio «${nombre}» ya está cargado.`, async () =>
  (await una<Creado>(ctx.db, 'INSERT INTO laboratorio (nombre) VALUES ($1) RETURNING id', [nombre]))!)

export const agregarServicio = (ctx: Contexto, d: z.infer<typeof NuevoServicio>) => sinRepetir(`El servicio «${d.nombre}» ya está cargado.`, async () =>
  (await una<Creado>(ctx.db, 'INSERT INTO servicio (nombre, minutos, precio) VALUES ($1, $2, $3) RETURNING id', [d.nombre, d.minutos, d.precio]))!)

/** Si la obra social todavía no está, se crea junto con su primer plan. */
export const agregarPlan = (ctx: Contexto, d: z.infer<typeof NuevoPlan>) => sinRepetir(`${d.obraSocial} ya tiene un plan «${d.nombre}».`, () =>
  enTransaccion(ctx, async ({ db }) => {
    await db.filas('INSERT INTO obra_social (nombre) VALUES ($1) ON CONFLICT DO NOTHING', [d.obraSocial])
    return (await una<Creado>(db,
      `INSERT INTO plan (obra_social_id, nombre, cobertura, cobertura_cronica, dias_validez, max_productos, max_envases, dias_presentar, pide_token)
       SELECT id, $2, $3, $4, $5, $6, $7, $8, $9 FROM obra_social WHERE nombre = $1 RETURNING id`,
      [d.obraSocial, d.nombre, d.cobertura, d.coberturaCronica, d.diasValidez, d.maxProductos, d.maxEnvases, d.diasPresentar, d.pideToken]))!
  }))
