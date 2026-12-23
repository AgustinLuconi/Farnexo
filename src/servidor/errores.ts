/** Un error que la persona puede entender y resolver. Cualquier otro error se informa como falla interna. */
export class ErrorNegocio extends Error {
  estado: 400 | 401 | 403 | 404 | 409 | 422 | 429
  codigo: string
  constructor(mensaje: string, estado: ErrorNegocio['estado'] = 409, codigo = 'regla') {
    super(mensaje)
    this.estado = estado
    this.codigo = codigo
  }
}

export function encontrado<T>(valor: T | undefined, que: string): T {
  if (valor === undefined) throw new ErrorNegocio(`No se encontró ${que}.`, 404, 'no_encontrado')
  return valor
}
