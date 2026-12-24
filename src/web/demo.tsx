/**
 * Demo sin servidor. En lugar de llamar por internet, la pantalla le habla a la misma API
 * corriendo acá mismo, con PostgreSQL compilado para el navegador (PGlite) y datos inventados.
 */
import { PGlite } from '@electric-sql/pglite'
import datosUrl from '../../node_modules/@electric-sql/pglite/dist/pglite.data?url'
import initdbUrl from '../../node_modules/@electric-sql/pglite/dist/initdb.wasm?url'
import motorUrl from '../../node_modules/@electric-sql/pglite/dist/pglite.wasm?url'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router'
import '@fontsource-variable/ibm-plex-sans/wght.css'
import { crearApp } from '../servidor/app.ts'
import { cargarEjemplo } from '../servidor/datos/ejemplo.ts'
import { envolverPglite } from '../servidor/db-pglite.ts'
import { migrar } from '../servidor/migrar.ts'
import { usarTransporte } from './api.ts'
import { App } from './App.tsx'
import { Logo } from './componentes/basicos.tsx'
import './estilos.css'

const MIGRACIONES = import.meta.glob<string>('../../migraciones/*.sql', { query: '?raw', import: 'default', eager: true })
const raiz = createRoot(document.getElementById('raiz')!)

function Carga({ paso, parte }: { paso: string; parte: number }) {
  return (
    <main className="carga">
      <Logo />
      <progress value={parte} max={1} aria-label="Avance de la carga" />
      <p role="status">{paso}</p>
    </main>
  )
}
const mostrar = (paso: string, parte: number) => raiz.render(<Carga paso={paso} parte={parte} />)

async function bajar(url: string, alAvanzar: (bytes: number) => void): Promise<Blob> {
  const respuesta = await fetch(url)
  if (!respuesta.ok || !respuesta.body) throw new Error(`No se pudo bajar ${url}`)
  const partes: Uint8Array<ArrayBuffer>[] = []
  const lector = respuesta.body.getReader()
  for (let r = await lector.read(); !r.done; r = await lector.read()) {
    partes.push(r.value)
    alAvanzar(r.value.length)
  }
  return new Blob(partes)
}

async function empezar() {
  const TOTAL = 16_100_000
  let bajado = 0
  const avance = (n: number) => { bajado += n; mostrar(`Bajando la base de datos: ${(bajado / 1e6).toFixed(0)} de ${(TOTAL / 1e6).toFixed(0)} MB`, Math.min(bajado / TOTAL, 1) * 0.6) }
  const [datos, initdb, motor] = await Promise.all([datosUrl, initdbUrl, motorUrl].map((u) => bajar(u, avance)))
  mostrar('Encendiendo la base de datos…', 0.65)
  const compilar = async (b: Blob) => WebAssembly.compile(await b.arrayBuffer())
  const base = await PGlite.create({ fsBundle: datos, initdbWasmModule: await compilar(initdb!), pgliteWasmModule: await compilar(motor!) })
  const db = envolverPglite(base)
  await migrar(db, Object.entries(MIGRACIONES).map(([ruta, sql]) => ({ nombre: ruta.split('/').pop()!, sql })))
  await cargarEjemplo(db, new Date(), (parte) => mostrar('Inventando un mes de ventas…', 0.7 + parte * 0.3))

  let token: string | undefined
  const api = crearApp({ db, ejemplo: true, sesion: { leer: () => token, guardar: (_, t) => { token = t }, borrar: () => { token = undefined } } })
  usarTransporte(async (pedido) => api.fetch(pedido))
  raiz.render(
    <MemoryRouter>
      <App pie={<p className="demo">Demo con datos inventados. Los cambios se borran al cerrar la página.</p>} />
    </MemoryRouter>,
  )
}

empezar().catch((error: unknown) => {
  console.error(error)
  raiz.render(
    <main className="carga">
      <h1>La demo no pudo arrancar</h1>
      <p>Este navegador no dejó encender la base de datos. Probá con Chrome actualizado o recargá la página.</p>
      <p className="suave">Detalle: {error instanceof Error ? error.message : String(error)}</p>
    </main>,
  )
})
