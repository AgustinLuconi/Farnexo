/** Claves y sesiones con WebCrypto, que existe igual en Node y en el navegador. */
const ITERACIONES = 600_000
const texto = new TextEncoder()

const aHex = (b: ArrayBuffer | Uint8Array) => [...new Uint8Array(b as ArrayBuffer)].map((n) => n.toString(16).padStart(2, '0')).join('')
const deHex = (h: string) => new Uint8Array(h.match(/../g)!.map((p) => parseInt(p, 16)))

async function derivar(clave: string, sal: Uint8Array<ArrayBuffer>, iteraciones: number): Promise<string> {
  const base = await crypto.subtle.importKey('raw', texto.encode(clave), 'PBKDF2', false, ['deriveBits'])
  return aHex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: sal, iterations: iteraciones }, base, 256))
}

export async function cifrarClave(clave: string, iteraciones = ITERACIONES): Promise<string> {
  const sal = crypto.getRandomValues(new Uint8Array(16))
  return `${iteraciones}:${aHex(sal)}:${await derivar(clave, sal, iteraciones)}`
}

export async function claveCorrecta(clave: string, guardada: string): Promise<boolean> {
  const [iteraciones, sal, esperado] = guardada.split(':') as [string, string, string]
  const obtenido = await derivar(clave, deHex(sal), Number(iteraciones))
  let distinto = 0
  for (let i = 0; i < esperado.length; i++) distinto |= esperado.charCodeAt(i) ^ obtenido.charCodeAt(i)
  return distinto === 0
}

export const nuevoToken = () => aHex(crypto.getRandomValues(new Uint8Array(32)))
/** En la base se guarda solo la huella del token: con la base sola no se puede entrar. */
export const huella = async (token: string) => aHex(await crypto.subtle.digest('SHA-256', texto.encode(token)))
