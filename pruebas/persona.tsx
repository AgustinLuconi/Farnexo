/** Una persona usando la aplicación: escribe, toca botones y lee. Por debajo corre la API de verdad con su base. */
import { cleanup, configure, render, screen, waitFor, within } from '@testing-library/react'
import userEvent, { type UserEvent } from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterAll, afterEach, beforeAll, beforeEach, expect } from 'vitest'
import { crearApp } from '../src/servidor/app.ts'
import { cargarEjemplo } from '../src/servidor/datos/ejemplo.ts'
import type { Db } from '../src/servidor/db.ts'
import { App } from '../src/web/App.tsx'
import { usarTransporte } from '../src/web/api.ts'
import { baseDePrueba } from './base.ts'

// Con la computadora ocupada una pantalla puede tardar más que el segundo que trae por defecto.
configure({ asyncUtilTimeout: 5000 })

export let db: Db
let token: string | undefined
export let persona: UserEvent

beforeAll(async () => {
  // jsdom todavía no implementa los diálogos nativos.
  HTMLDialogElement.prototype.showModal = function () { this.open = true }
  HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event('close')) }
  window.scrollTo = () => {}
  db = await baseDePrueba()
  await cargarEjemplo(db)
  const api = crearApp({ db, ejemplo: true, sesion: { leer: () => token, guardar: (_, t) => { token = t }, borrar: () => { token = undefined } } })
  usarTransporte(async (p) => api.fetch(p))
})
afterAll(() => db.cerrar())
beforeEach(() => { sessionStorage.clear(); persona = userEvent.setup() })
afterEach(async () => {
  await persona.click(screen.getAllByRole('button', { name: 'Salir' })[0]!)
  await screen.findByLabelText('Usuario')
  cleanup()
})

export async function entrar(como: 'Titular' | 'Farmacéutico' | 'Caja' | 'Sucursal Norte') {
  render(<MemoryRouter><App /></MemoryRouter>)
  await persona.click(await screen.findByRole('button', { name: new RegExp(`^${como}`) }))
  await screen.findByRole('heading', { name: 'Para hacer hoy' })
}
export const ir = async (seccion: string) => {
  await persona.click(within(screen.getByRole('navigation', { name: 'Secciones' })).getByRole('link', { name: seccion }))
  await screen.findByRole('heading', { level: 1 })
}
export const escribir = async (campo: string | RegExp, texto: string) => {
  const caja = await screen.findByLabelText(campo)
  await persona.clear(caja)
  await persona.type(caja, texto)
}
export const tocar = async (nombre: string | RegExp) => {
  const boton = await screen.findByRole('button', { name: nombre })
  await waitFor(() => expect((boton as HTMLButtonElement).disabled).toBe(false))
  await persona.click(boton)
}
