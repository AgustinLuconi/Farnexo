import { createContext, use } from 'react'
import type { Usuario } from '../compartido/tipos.ts'

export const Sesion = createContext<Usuario | null>(null)

export function useUsuario() {
  const usuario = use(Sesion)!
  return { ...usuario, esTitular: usuario.rol === 'titular', esTecnico: usuario.rol !== 'cajero' }
}
