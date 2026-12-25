/** Forma de lo que responde el servidor. */
import type { Condicion, Medio, RenglonCalculado } from './reglas.ts'

export type Rol = 'titular' | 'farmaceutico' | 'cajero'
export const NOMBRE_ROL: Record<Rol, string> = {
  titular: 'Titular',
  farmaceutico: 'Farmacéutico',
  cajero: 'Caja',
}
export interface Usuario { id: number; nombre: string; usuario: string; rol: Rol; sucursalId: number; sucursal: string }

/** Una persona del equipo, como la ve el titular en Configuración. */
export interface Miembro extends Usuario { activo: boolean }
/** Lo que se sabe antes de ingresar. */
export interface Salud {
  ok: true
  /** Datos inventados: se muestran los accesos de prueba. */
  ejemplo: boolean
  /** Base nueva, sin nadie cargado: hay que crear la farmacia. */
  instalar: boolean
  accesos: { nombre: string; usuario: string; rol: Rol; clave: string }[]
}

export interface Opcion { id: number; nombre: string }

export interface ProductoResumen {
  id: number
  codigoBarras: string
  nombre: string
  droga: string
  concentracion: string
  forma: string
  unidades: number
  laboratorio: string
  condicion: Condicion
  cronico: boolean
  precio: number
  reserva: number
  objetivo: number
  /** Lo que se puede vender hoy en esta sucursal: sin vencidos, apartados ni reservados para encargos. */
  disponible: number
  reservado: number
  proximoVencimiento: string | null
}
export interface Lote { id: number; numero: string; vencimiento: string; cantidad: number; apartado: boolean }
export interface ProductoDetalle extends ProductoResumen {
  laboratorioId: number
  proveedorId: number
  proveedor: string
  costo: number
  enCamino: number
  puntoPedido: number
  lotes: Lote[]
  equivalentes: ProductoResumen[]
  otrasSucursales: { sucursalId: number; sucursal: string; disponible: number }[]
  movimientos: { id: number; tipo: string; cantidad: number; lote: string; detalle: string; usuario: string; creado: string }[]
  precios: { id: number; anterior: number; nuevo: number; motivo: string; creado: string }[]
}
export interface LotePorVencer extends Lote {
  productoId: number
  producto: string
  proveedorId: number
  proveedor: string
  dias: number
  costo: number
  aceptaDevolucion: boolean
}

export interface Plan {
  id: number
  obraSocial: string
  nombre: string
  cobertura: number
  coberturaCronica: number
  diasValidez: number
  maxProductos: number
  maxEnvases: number
  diasPresentar: number
  pideToken: boolean
}
export interface ResumenPlan extends Plan {
  pendientes: number
  importePendiente: number
  importePresentado: number
  /** Días que quedan para presentar la receta más vieja. Null si no hay pendientes. */
  diasRestantes: number | null
}
export interface RecetaResumen {
  id: number
  ventaId: number
  cuir: string
  fecha: string
  paciente: string
  afiliado: string
  autorizacion: string
  cobertura: number
  estado: string
  creado: string
  diasRestantes: number
  motivoDebito: string | null
}
export interface Presentacion {
  id: number
  plan: string
  total: number
  debitado: number
  recetas: number
  creado: string
  cobrado: string | null
}
export interface PresentacionDetalle extends Presentacion { detalle: RecetaResumen[] }

export interface ClienteResumen {
  id: number
  nombre: string
  dni: string
  telefono: string
  limiteCredito: number
  saldo: number
  club: boolean
  aceptaAvisos: boolean
  puntos: number
  afiliaciones: { planId: number; plan: string; numero: string }[]
}
export interface ClienteDetalle extends ClienteResumen {
  movimientos: { id: number; importe: number; detalle: string; creado: string }[]
  compras: VentaResumen[]
  tratamientos: Tratamiento[]
  /** Crónicos que ya compró y todavía no se siguen. */
  paraSeguir: Opcion[]
}

export interface ProveedorResumen {
  id: number
  nombre: string
  cuit: string
  telefono: string
  diasEntrega: number
  diasDevolucion: number
  saldo: number
}
export interface ProveedorDetalle extends ProveedorResumen {
  movimientos: { id: number; importe: number; detalle: string; creado: string }[]
}

export interface Turno {
  id: number
  caja: string
  cajaId: number
  usuario: string
  usuarioId: number
  sucursal: string
  sucursalId: number
  fondo: number
  abierto: string
  cerrado: string | null
  contado: number | null
  esperado: number | null
  diferencia: number | null
  motivo: string
}
export interface TurnoDetalle extends Turno {
  movimientos: { id: number; tipo: string; medio: Medio; importe: number; detalle: string; ventaId: number | null; creado: string }[]
  /** Solo se informa con el turno cerrado, para que el conteo sea a ciegas. */
  totales: { medio: Medio; importe: number }[] | null
}
export interface CajaEstado extends Opcion { ocupadaPor: string | null }

export interface CotizacionRespuesta {
  renglones: (RenglonCalculado & { productoId: number; nombre: string; condicion: Condicion; cantidad: number; precio: number; disponible: number; enOtras: string })[]
  total: number
  descuento: number
  puntosQueSuma: number
  /** Parte de venta libre: lo único que se puede pagar con puntos. */
  libre: number
  cobertura: number
  aCargo: number
  problemas: string[]
}
export interface VentaResumen {
  id: number
  numero: number
  creado: string
  cliente: string | null
  vendedor: string
  total: number
  cobertura: number
  aCargo: number
  estado: 'emitida' | 'anulada'
  plan: string | null
  sucursal: string
}
export interface VentaDetalle extends VentaResumen {
  caeSimulado: string
  motivoAnulacion: string
  descuento: number
  items: { productoId: number; nombre: string; cantidad: number; precio: number; descuento: number; promocion: string | null; coberturaPct: number; cobertura: number; lotes: string }[]
  pagos: { medio: Medio; importe: number }[]
  receta: { cuir: string; medico: string; matricula: string; fecha: string; retiraNombre: string; retiraDni: string; autorizacion: string; estado: string } | null
}

export interface PedidoResumen {
  id: number
  proveedorId: number
  proveedor: string
  estado: 'borrador' | 'enviado' | 'recibido' | 'cancelado'
  creado: string
  enviado: string | null
  productos: number
  total: number
}
export interface PedidoDetalle extends PedidoResumen {
  items: { productoId: number; nombre: string; cantidad: number; recibido: number; costo: number; disponible: number }[]
}
export interface Sugerencia {
  productoId: number
  nombre: string
  proveedorId: number
  proveedor: string
  disponible: number
  enCamino: number
  puntoPedido: number
  objetivo: number
  sugerido: number
  costo: number
  /** Otra sucursal con sobrante: conviene traerlo antes que comprarlo. */
  sobraEn: { sucursalId: number; sucursal: string; cantidad: number } | null
}

export interface Asiento {
  id: number
  numero: number
  creado: string
  producto: string
  lote: string
  entra: number
  sale: number
  saldo: number
  detalle: string
  usuario: string
  cuir: string | null
  medico: string | null
}

export interface CambioPrecio { productoId: number; nombre: string; anterior: number; nuevo: number }

export interface Inicio {
  ventasHoy: number
  importeHoy: number
  porDia: { fecha: string; importe: number }[]
  porReponer: number
  porVencer: number
  vencidos: number
  recetasUrgentes: number
  encargosPorPreparar: number
  encargosListos: number
  tratamientosPorTerminar: number
  citasHoy: number
  transferencias: number
  importeAyerMismaHora: number
  porCobrarObrasSociales: number
  fiado: number
}

export type EstadoEncargo = 'nuevo' | 'preparando' | 'listo' | 'entregado' | 'cancelado'
export type Canal = 'mostrador' | 'telefono' | 'whatsapp' | 'tratamiento'
export const NOMBRE_CANAL: Record<Canal, string> = { mostrador: 'Mostrador', telefono: 'Teléfono', whatsapp: 'WhatsApp', tratamiento: 'Tratamiento' }
export interface Encargo {
  id: number
  codigo: string
  clienteId: number | null
  nombre: string
  telefono: string
  canal: Canal
  nota: string
  estado: EstadoEncargo
  creado: string
  prometido: string
  listo: string | null
  controlo: string | null
  ventaId: number | null
  items: { productoId: number; nombre: string; codigoBarras: string; forma: string; condicion: Condicion; cantidad: number; controlado: number; disponible: number }[]
}

export interface Tratamiento {
  id: number
  clienteId: number
  cliente: string
  telefono: string
  aceptaAvisos: boolean
  productoId: number
  producto: string
  porDia: number
  /** Día en que se le termina la medicación. */
  hasta: string
  dias: number
  avisado: string | null
  disponible: number
}

export interface TransferenciaResumen {
  id: number
  origenId: number
  origen: string
  destinoId: number
  destino: string
  estado: 'pedida' | 'enviada' | 'recibida' | 'cancelada'
  creado: string
  items: { productoId: number; nombre: string; cantidad: number }[]
}

export interface Promocion {
  id: number
  nombre: string
  tipo: 'porcentaje' | 'segunda_unidad'
  valor: number
  productoId: number | null
  laboratorioId: number | null
  alcance: string
  desde: string
  hasta: string
  soloClub: boolean
  activa: boolean
  vigente: boolean
  usos: number
  descontado: number
}

export interface Servicio { id: number; nombre: string; minutos: number; precio: number }
export interface Cita {
  id: number
  servicio: string
  precio: number
  nombre: string
  telefono: string
  inicio: string
  fin: string
  estado: 'reservada' | 'atendida' | 'ausente' | 'cancelada'
  nota: string
}
export interface Agenda { servicios: Servicio[]; citas: Cita[] }

export interface Reporte {
  importe: number
  importeAntes: number
  ventas: number
  ventasAntes: number
  margen: number
  margenAntes: number
  porDia: { fecha: string; importe: number }[]
  porHora: { hora: number; ventas: number }[]
  porSucursal: { nombre: string; importe: number; ventas: number }[]
  porVendedor: { nombre: string; importe: number; ventas: number }[]
  porMedio: { medio: Medio | 'obra_social'; importe: number }[]
  productos: { productoId: number; nombre: string; unidades: number; importe: number; margen: number }[]
  /** Plata parada: productos con stock que no se vendieron en el período. */
  quietos: { productoId: number; nombre: string; unidades: number; costo: number }[]
}

export interface Busqueda {
  productos: { id: number; nombre: string; detalle: string }[]
  clientes: { id: number; nombre: string; detalle: string }[]
  encargos: { id: number; nombre: string; detalle: string }[]
  ventas: { id: number; nombre: string; detalle: string }[]
}
