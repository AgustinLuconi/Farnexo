import { useState } from 'react'
import { NOMBRE_ROL, type Rol } from '../../compartido/tipos.ts'
import { pedir, useAccion, useDatos } from '../api.ts'
import { Campo, Envase, Fallo, Logo } from '../componentes/basicos.tsx'

interface Acceso { nombre: string; usuario: string; rol: Rol; clave: string }

const VIDRIERA = [['Alcohol 70 %', 'Solución'], ['Ibuzonda 400', 'Comprimidos'], ['Protector FPS 50', 'Emulsión'], ['Omezonda 20', 'Cápsulas'], ['Repelente', 'Aerosol']] as const

export function Ingreso() {
  const [usuario, setUsuario] = useState('')
  const [clave, setClave] = useState('')
  const salud = useDatos<{ accesos: Acceso[] }>('/salud')
  const ingresar = useAccion((datos: { usuario: string; clave: string }) => pedir('POST', '/ingresar', datos))
  const accesos = salud.data?.accesos ?? []
  return (
    <main className="ingreso">
      <header className="tapa">
        <Logo /><h1>Gestión de farmacia</h1><p>Mostrador, stock y obras sociales en un solo lugar.</p>
        <div className="vidriera" aria-hidden="true">{VIDRIERA.map(([nombre, forma]) => <Envase key={nombre} nombre={nombre} forma={forma} />)}</div>
      </header>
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
    </main>
  )
}
