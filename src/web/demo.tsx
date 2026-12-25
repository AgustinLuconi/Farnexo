/**
 * Demo sin servidor. En lugar de llamar por internet, la pantalla le habla a la misma API
 * corriendo acá mismo, con PostgreSQL compilado para el navegador (PGlite) y datos inventados.
 * Los cambios se guardan en el navegador: ver guardado.ts.
 */
import { PGlite } from '@electric-sql/pglite'
import datosUrl from '../../node_modules/@electric-sql/pglite/dist/pglite.data?url'
import initdbUrl from '../../node_modules/@electric-sql/pglite/dist/initdb.wasm?url'
import motorUrl from '../../node_modules/@electric-sql/pglite/dist/pglite.wasm?url'
import { useState, useSyncExternalStore } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router'
import '@fontsource-variable/ibm-plex-sans/wght.css'
import { crearApp } from '../servidor/app.ts'
import { cargarEjemplo, citasDeEjemplo } from '../servidor/datos/ejemplo.ts'
import { envolverPglite } from '../servidor/db-pglite.ts'
import type { Db } from '../servidor/db.ts'
import { migrar } from '../servidor/migrar.ts'
import { usarTransporte } from './api.ts'
import { App, olvidarTodo } from './App.tsx'
import { Dialogo, Logo } from './componentes/basicos.tsx'
import './estilos.css'
import { abrirGuardado, borrarGuardado, escucharGuardado, estadoGuardado, guardarAhora, guardarPronto, sesionGuardada, type EstadoGuardado } from './guardado.ts'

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

async function encender(): Promise<Db> {
  const TOTAL = 16_100_000
  let bajado = 0
  const avance = (n: number) => { bajado += n; mostrar(`Bajando la base de datos: ${(bajado / 1e6).toFixed(0)} de ${(TOTAL / 1e6).toFixed(0)} MB`, Math.min(bajado / TOTAL, 1) * 0.6) }
  const [datos, initdb, motor] = await Promise.all([datosUrl, initdbUrl, motorUrl].map((u) => bajar(u, avance)))
  mostrar('Encendiendo la base de datos…', 0.65)
  const compilar = async (b: Blob) => WebAssembly.compile(await b.arrayBuffer())
  const base = await PGlite.create({ fsBundle: datos, initdbWasmModule: await compilar(initdb!), pgliteWasmModule: await compilar(motor!) })
  return envolverPglite(base)
}

const migraciones = Object.entries(MIGRACIONES).map(([ruta, sql]) => ({ nombre: ruta.split('/').pop()!, sql }))

async function empezar() {
  const db = await encender()
  await migrar(db, migraciones)
  mostrar('Abriendo tus datos…', 0.7)
  if (await abrirGuardado(db, migraciones.map((m) => m.nombre).sort())) {
    // Al volver otro día, la agenda no tiene que estar vacía.
    await citasDeEjemplo(db)
    guardarPronto()
  } else await inventar(db)
  abrirApp(db)
}

async function inventar(db: Db) {
  await cargarEjemplo(db, new Date(), (parte) => mostrar('Inventando un mes de ventas…', 0.7 + parte * 0.3))
  await guardarAhora()
}

async function reiniciar(db: Db) {
  mostrar('Preparando la demo de nuevo…', 0.6)
  await borrarGuardado()
  olvidarTodo()
  await db.ejecutar('DROP SCHEMA public CASCADE; CREATE SCHEMA public')
  await migrar(db, migraciones)
  await inventar(db)
  abrirApp(db)
}

function abrirApp(db: Db) {
  const api = crearApp({ db, ejemplo: true, sesion: sesionGuardada })
  usarTransporte(async (pedido) => {
    const respuesta = await api.fetch(pedido)
    if (pedido.method !== 'GET' && !pedido.url.endsWith('/cotizar') && respuesta.ok) guardarPronto()
    return respuesta
  })
  raiz.render(<MemoryRouter><App pie={<Franja alReiniciar={() => { reiniciar(db).catch(noArranca) }} />} /></MemoryRouter>)
}

/** Texto largo para la computadora y corto para el celular. */
const TEXTO: Record<EstadoGuardado, [string, string]> = {
  abriendo: ['Demo con datos inventados.', 'Demo'],
  guardando: ['Demo con datos inventados. Guardando…', 'Demo. Guardando…'],
  guardado: ['Demo con datos inventados. Tus cambios quedan guardados en este navegador.', 'Demo. Guardado en este navegador'],
  sinLugar: ['Este navegador no permite guardar: los cambios se borran al cerrar la página.', 'No se puede guardar en este navegador'],
  otraPestana: ['Farnexo ya está abierta en otra pestaña. Lo que hagas en esta no se guarda.', 'Abierta en otra pestaña: acá no se guarda'],
  danado: ['No se pudieron abrir tus datos guardados. Lo que hagas ahora no se guarda hasta que reinicies la demo.', 'No se guarda: hay que reiniciar'],
}

function Franja({ alReiniciar }: { alReiniciar: () => void }) {
  const estado = useSyncExternalStore(escucharGuardado, estadoGuardado)
  const [preguntando, setPreguntando] = useState(false)
  const [largo, corto] = TEXTO[estado]
  return (
    <div className={estado === 'sinLugar' || estado === 'otraPestana' || estado === 'danado' ? 'demo alerta' : 'demo'}>
      <span className="largo">{largo}</span><span className="corto">{corto}</span>
      <button type="button" onClick={() => setPreguntando(true)}>Reiniciar</button>
      <Dialogo titulo="Reiniciar la demo" abierto={preguntando} cerrar={() => setPreguntando(false)}>
        <p>{estado === 'otraPestana'
          ? 'Esta pestaña vuelve a empezar con datos inventados. Lo guardado desde la otra pestaña no cambia.'
          : 'Se borra todo lo que cargaste en este navegador y se vuelve a empezar con datos inventados. No se puede deshacer.'}</p>
        <div className="botones">
          <button type="button" className="peligro" onClick={() => { setPreguntando(false); alReiniciar() }}>Borrar y reiniciar</button>
          <button type="button" onClick={() => setPreguntando(false)}>Cancelar</button>
        </div>
      </Dialogo>
    </div>
  )
}

function noArranca(error: unknown) {
  console.error(error)
  raiz.render(
    <main className="carga">
      <h1>La demo no pudo arrancar</h1>
      <p>Este navegador no dejó encender la base de datos. Probá con Chrome actualizado o recargá la página.</p>
      <p className="suave">Detalle: {error instanceof Error ? error.message : String(error)}</p>
    </main>,
  )
}

empezar().catch(noArranca)
