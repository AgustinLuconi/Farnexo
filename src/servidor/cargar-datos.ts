import { cargarEjemplo } from './datos/ejemplo.ts'
import { CLAVE_EJEMPLO, USUARIOS_EJEMPLO } from './datos/usuarios.ts'
import { preparar } from './preparar.ts'

const db = await preparar()
await cargarEjemplo(db)
console.log(`Listo. Podés entrar como ${USUARIOS_EJEMPLO.map((u) => u.usuario).join(', ')} con la clave "${CLAVE_EJEMPLO}".`)
await db.cerrar()
