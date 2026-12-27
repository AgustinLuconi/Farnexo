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

async function abrirBase() {
  let db = await preparar()
  const hayGente = async () => !!(await una(db, 'SELECT 1 FROM usuario LIMIT 1'))
  if (ejemplo === 'renovar' && await hayGente()) {
    // Con gente pero sin ventas, una carga anterior quedó por la mitad.
    const ultima = await una<{ creado: string }>(db, 'SELECT creado FROM venta ORDER BY creado DESC LIMIT 1')
    if (!ultima || fechaArgentina(new Date(ultima.creado)) !== fechaArgentina(new Date())) {
      await db.ejecutar('DROP SCHEMA public CASCADE; CREATE SCHEMA public')
      await db.cerrar()
      db = await preparar()
    }
  }
  if (ejemplo && !(await hayGente())) {
    console.log('Cargo los datos de ejemplo. Con la base en otro servidor puede tardar unos minutos.')
    await cargarEjemplo(db)
    console.log('Datos de ejemplo listos.')
  }

  // En una base vacía, la primera persona que entra crea la farmacia. El código evita que sea un desconocido.
  let instalacion: string | undefined
  if (!ejemplo && !(await hayGente())) {
    instalacion = process.env.CODIGO_INSTALACION?.trim() || nuevoToken().slice(0, 12)
    console.log(`La base está vacía. Abrí la aplicación y creá tu farmacia con este código: ${instalacion}`)
  }
  return { db, api: crearApp({ db, sesion, ejemplo: !!ejemplo, instalacion }) }
}

// El servidor atiende desde el primer momento. Mientras se prepara la base responde 503, y la web espera y vuelve a probar.
let lista: Awaited<ReturnType<typeof abrirBase>> | undefined
const app = new Hono()
app.use(secureHeaders({
  contentSecurityPolicy: { defaultSrc: ["'self'"], styleSrc: ["'self'", "'unsafe-inline'"], imgSrc: ["'self'", 'data:'], frameAncestors: ["'none'"] },
}))
app.all('/api/*', async (c) => {
  const respuesta = lista ? await lista.api.fetch(c.req.raw) : c.json({ mensaje: 'El servidor se está preparando. Probá de nuevo en un momento.', codigo: 'preparando' }, 503)
  // Son datos de personas: ningún intermediario tiene que guardarlos.
  respuesta.headers.set('Cache-Control', 'no-store')
  return respuesta
})
app.use(serveStatic({ root: './dist/web' }))
app.get('*', serveStatic({ path: './dist/web/index.html' }))

const servidor = serve({ fetch: app.fetch, port: Number(process.env.PORT ?? 3000) }, ({ port }) => console.log(`Farnexo escuchando en http://localhost:${port}`))
for (const senal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(senal, () => servidor.close(() => void Promise.resolve(lista?.db.cerrar()).then(() => process.exit(0))))
}

try {
  lista = await abrirBase()
  console.log('Listo para usar.')
} catch (error) {
  console.error('No se pudo preparar la base.', error)
  process.exit(1)
}
