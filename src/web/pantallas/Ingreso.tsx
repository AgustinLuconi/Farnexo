import { useState } from 'react'
import { NOMBRE_ROL, type Salud } from '../../compartido/tipos.ts'
import { pedir, useAccion, useDatos } from '../api.ts'
import { Campo, Cruz, Envase, Fallo, Logo } from '../componentes/basicos.tsx'

const VIDRIERA = [['Alcohol 70 %', 'Solución'], ['Ibuzonda 400', 'Comprimidos'], ['Protector FPS 50', 'Emulsión'], ['Omezonda 20', 'Cápsulas'], ['Repelente', 'Aerosol']] as const

export function Ingreso() {
  const [usuario, setUsuario] = useState('')
  const [clave, setClave] = useState('')
  const salud = useDatos<Salud>('/salud')
  const ingresar = useAccion((datos: { usuario: string; clave: string }) => pedir('POST', '/ingresar', datos))
  const accesos = salud.data?.accesos ?? []
  return (
    <main className="ingreso">
      <header className="tapa">
        <div className="cruzGrande" aria-hidden="true"><Cruz /></div>
        <Logo /><h1>Gestión de farmacia</h1><p>Mostrador, stock y obras sociales en un solo lugar.</p>
        <div className="vidriera" aria-hidden="true">{VIDRIERA.map(([nombre, forma]) => <Envase key={nombre} nombre={nombre} forma={forma} />)}</div>
      </header>
      {salud.data?.instalar ? <Instalar /> : (
        <div className="entrada">
          {accesos.length > 0 && (
            <section className="accesos">
              <h2>Entrá a probarla</h2>
              <p className="suave">Los datos son inventados. Elegí con quién querés entrar.</p>
              <div className="lista">{accesos.map((a) => (
                <button key={a.usuario} type="button" className="fila" disabled={ingresar.isPending} onClick={() => ingresar.mutate({ usuario: a.usuario, clave: a.clave })}>
                  <span><strong>{a.usuario === 'norte' ? 'Sucursal Norte' : NOMBRE_ROL[a.rol]}</strong><small>{a.nombre}</small></span>
                </button>
              ))}</div>
            </section>
          )}
          <form onSubmit={(e) => { e.preventDefault(); ingresar.mutate({ usuario, clave }) }}>
            {accesos.length > 0 && <h2>O con usuario y clave</h2>}
            <Campo etiqueta="Usuario"><input value={usuario} onChange={(e) => setUsuario(e.target.value)} autoComplete="username" autoCapitalize="none" required /></Campo>
            <Campo etiqueta="Clave"><input type="password" value={clave} onChange={(e) => setClave(e.target.value)} autoComplete="current-password" required /></Campo>
            <Fallo error={ingresar.error} />
            <button className={accesos.length ? '' : 'principal'} disabled={ingresar.isPending}>Ingresar</button>
          </form>
        </div>
      )}
    </main>
  )
}

/** La base está vacía: esta persona crea la farmacia y queda como titular. */
function Instalar() {
  const [d, setD] = useState({ codigo: '', sucursal: '', nombre: '', usuario: '', clave: '' })
  const crear = useAccion(() => pedir('POST', '/instalar', d), undefined, 'Tu farmacia está lista')
  const campo = (clave: keyof typeof d, etiqueta: string, ayuda?: string, extra: React.InputHTMLAttributes<HTMLInputElement> = {}) =>
    <Campo etiqueta={etiqueta} ayuda={ayuda}><input value={d[clave]} onChange={(e) => setD({ ...d, [clave]: e.target.value })} required {...extra} /></Campo>
  return (
    <div className="entrada">
      <form onSubmit={(e) => { e.preventDefault(); crear.mutate(undefined) }}>
        <h2>Creá tu farmacia</h2>
        <p className="suave">Es una sola vez. Vas a quedar como titular y después sumás a tu equipo.</p>
        {campo('codigo', 'Código de instalación', 'Aparece en los registros del servidor al encenderlo', { autoComplete: 'off', autoCapitalize: 'none' })}
        {campo('sucursal', 'Nombre de la farmacia o sucursal')}
        {campo('nombre', 'Tu nombre y apellido', undefined, { autoComplete: 'name' })}
        {campo('usuario', 'Usuario para ingresar', 'Letras sin acento, números, puntos o guiones', { autoComplete: 'username', autoCapitalize: 'none' })}
        {campo('clave', 'Clave', 'Al menos 10 caracteres', { type: 'password', autoComplete: 'new-password', minLength: 10 })}
        <Fallo error={crear.error} />
        <button className="principal" disabled={crear.isPending}>Crear farmacia</button>
      </form>
    </div>
  )
}
