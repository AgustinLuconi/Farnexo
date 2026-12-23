/** SIMULADO. ARCA devuelve un CAE por cada comprobante. Acá es un número al azar, sin valor fiscal. */
import { numeroAlAzar } from './validador.ts'

export async function pedirCae(_comprobante: { numero: number; importe: number }): Promise<string> {
  return numeroAlAzar(14)
}
