import { serve } from '@hono/node-server'
import { serveStatic } from '@hono/node-server/serve-static'
import { Hono } from 'hono'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import { secureHeaders } from 'hono/secure-headers'
import { fechaArgentina } from '../compartido/fechas.ts'
import { crearApp, type Sesion } from './app.ts'
import { nuevoToken } from './claves.ts'
import { cargarEjemplo } from './datos/ejemplo.ts'
import { una } from './db.ts'
import { preparar } from './preparar.ts'

const produccion = process.env.NODE_ENV === 'production'
const COOKIE = 'sesion'
const opciones = { path: '/', httpOnly: true, sameSite: 'Lax', secure: produccion } as const

const sesion: Sesion = {
  leer: (c) => getCookie(c, COOKIE),
  guardar: (c, token) => setCookie(c, COOKIE, token, { ...opciones, maxAge: 12 * 3600 }),
  borrar: (c) => { deleteCookie(c, COOKIE, opciones) },
}

/**
 * DATOS_EJEMPLO=si       carga los datos inventados si la base está vacía.
 * DATOS_EJEMPLO=renovar  además, si la última venta no es de hoy, BORRA TODO y los carga de nuevo.
 *                        Sirve para una demo pública, donde los datos envejecen y cualquiera los cambia.
 */
const ejemplo = process.env.DATOS_EJEMPLO
let db = await preparar()
const ultima = await una<{ creado: string }>(db, 'SELECT creado FROM venta ORDER BY creado DESC LIMIT 1')
if (ejemplo === 'renovar' && ultima && fechaArgentina(new Date(ultima.creado)) !== fechaArgentina(new Date())) {
  await db.ejecutar('DROP SCHEMA public CASCADE; CREATE SCHEMA public')
  await db.cerrar()
  db = await preparar()
}
if (ejemplo && !(await una(db, 'SELECT 1 FROM usuario'))) {
  console.log('Cargo los datos de ejemplo.')
  await cargarEjemplo(db)
}

// En una base vacía, la primera persona que entra crea la farmacia. El código evita que sea un desconocido.
let instalacion: string | undefined
if (!ejemplo && !(await una(db, 'SELECT 1 FROM usuario LIMIT 1'))) {
  instalacion = process.env.CODIGO_INSTALACION?.trim() || nuevoToken().slice(0, 12)
  console.log(`La base está vacía. Abrí la aplicación y creá tu farmacia con este código: ${instalacion}`)
}

const app = new Hono()
app.use(secureHeaders({
  contentSecurityPolicy: { defaultSrc: ["'self'"], styleSrc: ["'self'", "'unsafe-inline'"], imgSrc: ["'self'", 'data:'], frameAncestors: ["'none'"] },
}))
app.route('/', crearApp({ db, sesion, ejemplo: !!ejemplo, instalacion }))
app.use(serveStatic({ root: './dist/web' }))
app.get('*', serveStatic({ path: './dist/web/index.html' }))

const servidor = serve({ fetch: app.fetch, port: Number(process.env.PORT ?? 3000) }, ({ port }) => console.log(`Farnexo escuchando en http://localhost:${port}`))
for (const senal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(senal, () => servidor.close(() => void db.cerrar().then(() => process.exit(0))))
}
