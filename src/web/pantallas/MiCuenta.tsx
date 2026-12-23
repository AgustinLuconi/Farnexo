import { useState } from 'react'
import { NOMBRE_ROL } from '../../compartido/tipos.ts'
import { pedir, useAccion } from '../api.ts'
import { Campo, Fallo, Pantalla, Seccion } from '../componentes/basicos.tsx'
import { useUsuario } from '../sesion.tsx'

export function MiCuenta() {
  const usuario = useUsuario()
  return (
    <Pantalla titulo="Mi cuenta">
      <dl className="datos">
        <div><dt>Nombre</dt><dd>{usuario.nombre}</dd></div>
        <div><dt>Usuario</dt><dd>{usuario.usuario}</dd></div>
        <div><dt>Rol</dt><dd>{NOMBRE_ROL[usuario.rol]}</dd></div>
      </dl>
      <Seccion titulo="Cambiar mi clave"><FormClave /></Seccion>
    </Pantalla>
  )
}

function FormClave() {
  const [actual, setActual] = useState('')
  const [clave, setClave] = useState('')
  const guardar = useAccion(() => pedir('POST', '/mi-clave', { actual, clave }), () => { setActual(''); setClave('') }, 'Clave cambiada')
  return (
    <form className="angosto" onSubmit={(e) => { e.preventDefault(); guardar.mutate(undefined) }}>
      <Campo etiqueta="Clave actual"><input type="password" value={actual} onChange={(e) => setActual(e.target.value)} autoComplete="current-password" required /></Campo>
      <Campo etiqueta="Clave nueva" ayuda="Al menos 10 caracteres. Si entraste en otro dispositivo, ahí se cierra la sesión."><input type="password" value={clave} onChange={(e) => setClave(e.target.value)} autoComplete="new-password" minLength={10} required /></Campo>
      <Fallo error={guardar.error} />
      <button className="principal" disabled={guardar.isPending}>Cambiar clave</button>
    </form>
  )
}
