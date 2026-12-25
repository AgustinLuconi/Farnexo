/** Forma de los datos que entran al servidor. La web usa los mismos tipos. */
import { z } from 'zod'
import es from 'zod/v4/locales/es.js'
import { MEDIOS } from './reglas.ts'

z.config(es())

// PostgreSQL no guarda el carácter nulo.
const SIN_NULOS = /^[^\0]*$/
const texto = (max = 120) => z.string().trim().min(1, 'Completá este dato').max(max).regex(SIN_NULOS)
const opcional = (max = 200) => z.string().trim().max(max).regex(SIN_NULOS).optional().default('')
const fecha = z.iso.date('Fecha inválida')
const centavos = z.number().int().min(0).max(100_000_000_000)
const positivo = centavos.min(1, 'El importe tiene que ser mayor a cero')
const id = z.number().int().positive().max(2_147_483_647)
const cantidad = z.number().int().min(1).max(100_000)

export const Ingreso = z.object({ usuario: texto(40), clave: z.string().min(1).max(200) })

const usuario = z.string().trim().toLowerCase().regex(/^[a-z0-9._-]{3,40}$/, 'El usuario lleva entre 3 y 40 letras sin acento, números, puntos o guiones')
const claveNueva = z.string().min(10, 'La clave lleva al menos 10 caracteres').max(200)
const rol = z.enum(['titular', 'farmaceutico', 'cajero'])

/** La primera vez: crea la farmacia y a su titular. */
export const Instalar = z.object({ codigo: texto(200), sucursal: texto(60), nombre: texto(), usuario, clave: claveNueva })
export const NuevoMiembro = z.object({ nombre: texto(), usuario, rol, sucursalId: id, clave: claveNueva })
export const CambiarMiembro = z.object({ nombre: texto(), rol, sucursalId: id, activo: z.boolean() })
export const ClaveNueva = z.object({ clave: claveNueva })
export const MiClave = z.object({ actual: z.string().min(1, 'Escribí tu clave actual').max(200), clave: claveNueva })

export const Nombre = z.object({ nombre: texto(60) })
export const NuevaSucursal = z.object({ nombre: texto(60), direccion: opcional() })
export const NuevoServicio = z.object({ nombre: texto(60), minutos: z.number().int().min(5).max(120), precio: centavos })

export const Producto = z.object({
  codigoBarras: z.string().trim().regex(/^\d{8,14}$/, 'El código de barras lleva entre 8 y 14 números'),
  nombre: texto(),
  droga: texto(),
  concentracion: opcional(40),
  forma: opcional(40),
  unidades: z.number().int().min(1).max(10_000),
  laboratorioId: id,
  proveedorId: id,
  condicion: z.enum(['libre', 'receta', 'archivada', 'restringida']),
  cronico: z.boolean(),
  precio: positivo,
  costo: centavos,
  reserva: z.number().int().min(0).max(10_000),
  objetivo: z.number().int().min(0).max(100_000),
})
export type Producto = z.infer<typeof Producto>

export const Receta = z.object({
  cuir: texto(60),
  fecha,
  medico: texto(),
  matricula: texto(20),
  retiraNombre: texto(),
  retiraDni: z.string().trim().regex(/^\d{7,8}$/, 'El DNI lleva 7 u 8 números'),
  token: opcional(10),
})
export type Receta = z.infer<typeof Receta>

export const Cotizacion = z.object({
  /** Encargo que se está entregando, si la venta viene de uno. */
  encargoId: id.nullable().optional().default(null),
  items: z.array(z.object({ productoId: id, cantidad })).min(1, 'Agregá al menos un producto').max(50),
  clienteId: id.nullable(),
  planId: id.nullable(),
  receta: Receta.nullable(),
})

export const Venta = Cotizacion.extend({
  /** La genera la pantalla. Si la misma venta llega dos veces, se registra una sola. */
  clave: z.uuid(),
  pagos: z.array(z.object({ medio: z.enum(MEDIOS), importe: positivo })).max(5),
})
export type Venta = z.infer<typeof Venta>

export const Motivo = z.object({ motivo: texto(200) })

export const AbrirTurno = z.object({ cajaId: id, fondo: centavos })
export const MovimientoCaja = z.object({ tipo: z.enum(['retiro', 'gasto', 'ingreso']), importe: positivo, detalle: texto(200) })
export const CerrarTurno = z.object({
  billetes: z.record(z.string(), z.number().int().min(0).max(100_000)),
  monedas: centavos,
  motivo: opcional(),
})

export const Cliente = z.object({
  nombre: texto(),
  dni: z.string().trim().regex(/^\d{7,8}$/, 'El DNI lleva 7 u 8 números'),
  telefono: opcional(40),
  limiteCredito: centavos,
  club: z.boolean().optional().default(false),
  aceptaAvisos: z.boolean().optional().default(false),
  afiliaciones: z.array(z.object({ planId: id, numero: texto(30) })).max(5),
})
export const PagoCliente = z.object({ importe: positivo, medio: z.enum(['efectivo', 'debito', 'credito', 'transferencia']) })

export const Proveedor = z.object({
  nombre: texto(),
  cuit: z.string().trim().regex(/^\d{2}-?\d{8}-?\d$/, 'El CUIT lleva 11 números'),
  telefono: opcional(40),
  diasEntrega: z.number().int().min(0).max(60),
  diasDevolucion: z.number().int().min(0).max(365),
})
export const PagoProveedor = z.object({ importe: positivo, detalle: texto(200) })

export const Plan = z.object({
  cobertura: z.number().int().min(0).max(100),
  coberturaCronica: z.number().int().min(0).max(100),
  diasValidez: z.number().int().min(1).max(365),
  maxProductos: z.number().int().min(1).max(20),
  maxEnvases: z.number().int().min(1).max(20),
  diasPresentar: z.number().int().min(1).max(365),
  pideToken: z.boolean(),
})
export const NuevoPlan = Plan.extend({ obraSocial: texto(60), nombre: texto(60) })
export const NuevaPresentacion = z.object({ planId: id, recetas: z.array(id).min(1, 'Elegí al menos una receta').max(2000) })
export const CobroPresentacion = z.object({
  debitos: z.array(z.object({ recetaId: id, motivo: texto(200), refacturable: z.boolean() })),
})

export const ItemsPedido = z.object({
  items: z.array(z.object({ productoId: id, cantidad: z.number().int().min(0).max(100_000) })).max(500),
})
export const Faltante = z.object({ productoId: id, cantidad })
export const Recepcion = z.object({
  comprobante: texto(40),
  items: z.array(z.object({
    productoId: id,
    cantidad,
    costo: centavos,
    lote: texto(30),
    vencimiento: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Elegí mes y año'),
  })).min(1, 'Cargá al menos un producto').max(500),
})

export const Conteo = z.object({
  motivo: texto(200),
  lotes: z.array(z.object({ loteId: id, contado: z.number().int().min(0).max(100_000) })).min(1),
})
export const Apartar = z.object({ apartado: z.boolean() })
export const Devolucion = z.object({ proveedorId: id, lotes: z.array(id).min(1, 'Elegí al menos un lote') })

export const Aumento = z.object({
  laboratorioId: id,
  porcentaje: z.number().min(-90).max(500),
  redondeo: z.number().int().min(1).max(1_000_000),
})

export const Configuracion = z.object({
  diasAvisoVencimiento: z.number().int().min(1).max(720),
  diasPromedio: z.number().int().min(7).max(180),
  montoIdentificar: centavos,
  puntosPct: z.number().int().min(0).max(50),
})
export type Configuracion = z.infer<typeof Configuracion>

export const CambiarSucursal = z.object({ sucursalId: id })

const items = z.array(z.object({ productoId: id, cantidad })).min(1, 'Agregá al menos un producto').max(50)
export const NuevoEncargo = z.object({
  clienteId: id.nullable(),
  nombre: texto(),
  telefono: opcional(40),
  canal: z.enum(['mostrador', 'telefono', 'whatsapp', 'tratamiento']),
  nota: opcional(),
  /** En cuántos minutos tiene que estar. */
  minutos: z.number().int().min(5).max(60 * 24 * 7),
  items,
})
export const Controlar = z.object({ codigo: texto(20) })

export const NuevoTratamiento = z.object({ clienteId: id, productoId: id, porDia: z.number().min(0.25).max(50) })

export const NuevaTransferencia = z.object({ origenId: id, items })

export const NuevaPromocion = z.object({
  nombre: texto(60),
  tipo: z.enum(['porcentaje', 'segunda_unidad']),
  valor: z.number().int().min(1).max(100),
  productoId: id.nullable(),
  laboratorioId: id.nullable(),
  desde: fecha,
  hasta: fecha,
  soloClub: z.boolean(),
}).refine((p) => (p.productoId === null) !== (p.laboratorioId === null), 'Elegí un producto o un laboratorio')
  .refine((p) => p.hasta >= p.desde, 'La promoción termina antes de empezar')

export const NuevaCita = z.object({
  servicioId: id,
  nombre: texto(),
  telefono: opcional(40),
  clienteId: id.nullable(),
  fecha,
  hora: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Hora inválida'),
  nota: opcional(),
})
export const Atender = z.object({ medio: z.enum(['efectivo', 'debito', 'credito', 'transferencia']) })
