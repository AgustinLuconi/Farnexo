/**
 * SIMULADO. Hace de validador en línea de la obra social.
 * Para conectar uno real hay que escribir otra función con esta misma forma: necesita convenio y credenciales.
 */
import { ErrorNegocio } from '../errores.ts'

export interface PedidoValidacion { plan: string; afiliado: string; cuir: string; pideToken: boolean; token: string }

export async function validarReceta(p: PedidoValidacion): Promise<{ autorizacion: string }> {
  if (p.afiliado.endsWith('99')) {
    throw new ErrorNegocio('El validador (simulado) respondió: afiliado dado de baja.', 422, 'validador')
  }
  if (p.pideToken && !/^\d{6}$/.test(p.token)) {
    throw new ErrorNegocio('Este plan pide el token de 6 números que el paciente ve en su celular. En la prueba sirve cualquiera, menos 000000.', 422, 'validador')
  }
  if (p.pideToken && p.token === '000000') {
    throw new ErrorNegocio('El validador (simulado) respondió: token vencido. Pedile uno nuevo al paciente.', 422, 'validador')
  }
  return { autorizacion: `SIM-${numeroAlAzar(8)}` }
}

export function numeroAlAzar(largo: number): string {
  return [...crypto.getRandomValues(new Uint8Array(largo))].map((n) => n % 10).join('')
}
