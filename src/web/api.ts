import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { avisar } from './avisos.tsx'

export class ErrorApi extends Error {
  estado: number
  codigo: string
  constructor(mensaje: string, estado: number, codigo: string) {
    super(mensaje)
    this.estado = estado
    this.codigo = codigo
  }
}

/** Cómo viaja un pedido. En la demo se reemplaza por una API que corre dentro del navegador. */
type Transporte = (pedido: Request) => Promise<Response>
let transporte: Transporte = (pedido) => fetch(pedido)
export const usarTransporte = (nuevo: Transporte) => { transporte = nuevo }

export async function pedir<T>(metodo: 'GET' | 'POST' | 'PUT', ruta: string, cuerpo?: unknown): Promise<T> {
  let respuesta: Response
  try {
    respuesta = await transporte(new Request(new URL(`/api${ruta}`, location.origin === 'null' ? 'https://demo.invalid' : location.origin), {
      method: metodo,
      headers: metodo === 'GET' ? {} : { 'content-type': 'application/json' },
      body: metodo === 'GET' ? undefined : JSON.stringify(cuerpo ?? {}),
    }))
  } catch {
    throw new ErrorApi('No hay conexión con el servidor. Revisá internet y probá de nuevo.', 0, 'red')
  }
  const datos = await respuesta.json().catch(() => ({ mensaje: 'El servidor respondió algo inesperado. Probá de nuevo.', codigo: 'red' }))
  if (!respuesta.ok) throw new ErrorApi(datos.mensaje, respuesta.status, datos.codigo)
  return datos as T
}

export const useDatos = <T,>(ruta: string | null) =>
  useQuery<T, ErrorApi>({ queryKey: [ruta], queryFn: () => pedir<T>('GET', ruta!), enabled: ruta !== null })

/** Una acción que cambia datos. Al terminar bien se actualiza todo lo que está en pantalla. */
export function useAccion<Entrada, Salida = unknown>(hacer: (entrada: Entrada) => Promise<Salida>, alTerminar?: (salida: Salida) => void, aviso?: string) {
  const cliente = useQueryClient()
  return useMutation<Salida, ErrorApi, Entrada>({
    mutationFn: hacer,
    onSuccess: async (salida) => {
      alTerminar?.(salida)
      if (aviso) avisar(aviso)
      await cliente.invalidateQueries()
    },
  })
}
