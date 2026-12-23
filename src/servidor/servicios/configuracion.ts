import type { Configuracion } from '../../compartido/esquemas.ts'
import { una, type Consulta } from '../db.ts'

export async function leerConfiguracion(db: Consulta): Promise<Configuracion> {
  return (await una<Configuracion>(db, 'SELECT dias_aviso_vencimiento, dias_promedio, monto_identificar, puntos_pct FROM configuracion WHERE id = 1'))!
}

export async function guardarConfiguracion(db: Consulta, c: Configuracion) {
  await db.filas('UPDATE configuracion SET dias_aviso_vencimiento = $1, dias_promedio = $2, monto_identificar = $3, puntos_pct = $4 WHERE id = 1',
    [c.diasAvisoVencimiento, c.diasPromedio, c.montoIdentificar, c.puntosPct])
}
