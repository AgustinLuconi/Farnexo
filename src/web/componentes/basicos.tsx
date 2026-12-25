import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router'
import { leerPesos } from '../../compartido/dinero.ts'
import { NOMBRE_APP } from '../../compartido/marca.ts'
import { NOMBRE_CONDICION, type Condicion } from '../../compartido/reglas.ts'
import type { ErrorApi } from '../api.ts'

/** La marca: dos piezas iguales que se unen y forman la cruz. */
export const Cruz = () => <svg className="cruz" viewBox="0 0 32 32" aria-hidden="true"><path d="M12 2h8a2 2 0 0 1 2 2v6L10 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h6V4a2 2 0 0 1 2-2z" className="una" transform="translate(-.7 -.7)" /><path d="M22 10h6a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-6v6a2 2 0 0 1-2 2h-8a2 2 0 0 1-2-2v-6z" className="otra" transform="translate(.7 .7)" /></svg>

export const Logo = () => <strong className="logo"><Cruz />{NOMBRE_APP}</strong>

export function Pantalla({ titulo, bajada, volver, accion, ancha, children }: {
  titulo: string; bajada?: ReactNode; volver?: { a: string; texto: string }; accion?: ReactNode; ancha?: boolean; children: ReactNode
}) {
  useEffect(() => { document.title = `${titulo}, ${NOMBRE_APP}` }, [titulo])
  return (
    <main className={ancha ? 'pantalla ancha' : 'pantalla'}>
      {volver && <p className="migas"><Link to={volver.a} aria-label={`Volver a ${volver.texto}`}>{volver.texto}</Link><span aria-hidden="true">›</span><span>{titulo}</span></p>}
      <header className="cabezal">
        <div>
          <h1>{titulo}</h1>
          {bajada && <p>{bajada}</p>}
        </div>
        {accion && <div className="botones">{accion}</div>}
      </header>
      {children}
    </main>
  )
}

export function Seccion({ titulo, accion, children }: { titulo: string; accion?: ReactNode; children: ReactNode }) {
  return (
    <section className="seccion">
      <div className="encabezado"><h2>{titulo}</h2>{accion}</div>
      {children}
    </section>
  )
}

export const Vacio = ({ children }: { children: ReactNode }) => <p className="vacio">{children}</p>

/** Muestra carga, error o lista vacía, y si hay datos los pasa a `children`. */
export function Cargar<T>({ consulta, vacio, children }: {
  consulta: { data: T | undefined; error: ErrorApi | null; refetch: () => unknown }
  vacio?: ReactNode
  children: (datos: T) => ReactNode
}) {
  if (consulta.data === undefined) {
    if (consulta.error) return <div className="nota malo"><p>{consulta.error.message}</p><button type="button" onClick={() => consulta.refetch()}>Probar de nuevo</button></div>
    return <div className="cargando" role="status">Cargando…</div>
  }
  if (vacio && Array.isArray(consulta.data) && consulta.data.length === 0) return typeof vacio === 'string' ? <Vacio>{vacio}</Vacio> : vacio
  return children(consulta.data)
}

export const Fallo = ({ error }: { error: { message: string } | null }) => error && <p className="nota malo" role="alert">{error.message}</p>

export function Campo({ etiqueta, ayuda, children }: { etiqueta: string; ayuda?: string; children: ReactNode }) {
  // La ayuda va fuera del label: así el nombre del campo queda corto para quien usa lector de pantalla.
  return <div className="campo"><label><span>{etiqueta}</span>{children}</label>{ayuda && <small>{ayuda}</small>}</div>
}

/** Campo de pesos. Entrega centavos, o null mientras lo escrito no se entienda. */
export function CampoPesos({ etiqueta, ayuda, valor, alCambiar, requerido = true }: {
  etiqueta: string; ayuda?: string; valor: number | null; alCambiar: (centavos: number | null) => void; requerido?: boolean
}) {
  const [texto, setTexto] = useState(valor === null ? '' : String(valor / 100).replace('.', ','))
  const malo = texto !== '' && leerPesos(texto) === null
  return (
    <Campo etiqueta={etiqueta} ayuda={malo ? 'Escribí un importe, por ejemplo 12.500,50' : ayuda}>
      <span className="pesos">
        <input inputMode="decimal" value={texto} required={requerido} aria-invalid={malo} autoComplete="off"
          onChange={(e) => { setTexto(e.target.value); alCambiar(leerPesos(e.target.value)) }} />
      </span>
    </Campo>
  )
}

export function CampoNumero({ etiqueta, ayuda, valor, alCambiar, minimo = 0, maximo, paso }: {
  etiqueta: string; ayuda?: string; valor: number; alCambiar: (n: number) => void; minimo?: number; maximo?: number; paso?: number
}) {
  return (
    <Campo etiqueta={etiqueta} ayuda={ayuda}>
      <input type="number" inputMode={paso ? 'decimal' : 'numeric'} min={minimo} max={maximo} step={paso} required value={Number.isNaN(valor) ? '' : valor}
        onChange={(e) => alCambiar(e.target.valueAsNumber)} />
    </Campo>
  )
}

/** Elegir una entre pocas opciones, todas a la vista. */
export function Opciones<T extends string | number | null>({ titulo, nombre, valor, opciones, alCambiar, compacto }: {
  titulo: string; nombre: string; valor: T; compacto?: boolean; alCambiar: (v: T) => void
  opciones: { valor: T; texto: string; detalle?: string; bloqueada?: boolean }[]
}) {
  return (
    <fieldset className={compacto ? 'opciones compacto' : 'opciones'}><legend className={compacto ? 'oculto' : ''}>{titulo}</legend>
      <div>{opciones.map((o) => (
        <label key={String(o.valor)}><input type="radio" name={nombre} required disabled={o.bloqueada} checked={valor === o.valor} onChange={() => alCambiar(o.valor)} />
          <span>{o.texto}{o.detalle && <small>{o.detalle}</small>}</span></label>
      ))}</div>
    </fieldset>
  )
}

export function Dialogo({ titulo, abierto, cerrar, children }: { titulo: string; abierto: boolean; cerrar: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  useEffect(() => {
    if (abierto && !ref.current!.open) ref.current!.showModal()
    if (!abierto && ref.current!.open) ref.current!.close()
  }, [abierto])
  // Va directo al cuerpo de la página, porque un formulario no puede estar adentro de otro. Lo que se envía acá no sube al de afuera.
  return createPortal(
    <dialog ref={ref} aria-labelledby={id} onClose={cerrar} onSubmit={(e) => e.stopPropagation()} onClick={(e) => { if (e.target === ref.current) cerrar() }}>
      {abierto && <div className="hoja">
        <div className="encabezado"><h2 id={id}>{titulo}</h2><button type="button" onClick={cerrar}>Cerrar</button></div>
        {children}
      </div>}
    </dialog>, document.body)
}

export type Tono = 'neutro' | 'bien' | 'ojo' | 'malo' | 'marca' | 'club' | 'oferta'
export const Etiqueta = ({ tono = 'neutro', children }: { tono?: Tono; children: ReactNode }) => <span className={`etiqueta ${tono}`}>{children}</span>

const TONO_CONDICION = { libre: 'neutro', receta: 'neutro', archivada: 'ojo', restringida: 'malo' } as const
export const EtiquetaCondicion = ({ condicion }: { condicion: Condicion }) => <Etiqueta tono={TONO_CONDICION[condicion]}>{NOMBRE_CONDICION[condicion]}</Etiqueta>

/** Cuánto hay sobre el stock objetivo. Lo que está en camino va más claro. */
export function Nivel({ disponible, enCamino = 0, objetivo, bajo }: { disponible: number; enCamino?: number; objetivo: number; bajo: boolean }) {
  const parte = (n: number) => `${objetivo > 0 ? Math.min(100, Math.round((Math.max(n, 0) / objetivo) * 100)) : 0}%`
  return (
    <span className={bajo ? 'nivel bajo' : 'nivel'} aria-hidden="true">
      {enCamino > 0 && <i className="pedida" style={{ width: parte(disponible + enCamino) }} />}<i style={{ width: parte(disponible) }} />
    </span>
  )
}

/** Con lugar de sobra, la lista y la ficha se ven juntas. En pantallas chicas, la ficha se abre aparte. */
export function useAncho(): boolean {
  const [ancho, setAncho] = useState(() => window.matchMedia?.(ANCHO).matches ?? false)
  useEffect(() => {
    const consulta = window.matchMedia?.(ANCHO)
    const alCambiar = () => setAncho(consulta.matches)
    consulta?.addEventListener('change', alCambiar)
    return () => consulta?.removeEventListener('change', alCambiar)
  }, [])
  return ancho
}
const ANCHO = '(min-width: 1320px)'

/** Enlace a una ficha. Con `alElegir` la muestra al costado, salvo que se pida abrirla en otra pestaña. */
export const EnlaceFicha = ({ a, elegida, alElegir, className, children }: { a: string; elegida?: boolean; alElegir?: () => void; className?: string; children: ReactNode }) => (
  <Link to={a} className={className} aria-current={elegida || undefined} onClick={(e) => { if (alElegir && !e.ctrlKey && !e.metaKey && !e.shiftKey) { e.preventDefault(); alElegir() } }}>{children}</Link>
)

export const plural = (n: number, uno: string, varios = `${uno}s`) => `${n} ${n === 1 ? uno : varios}`

export function useDemorado<T>(valor: T, ms = 250): T {
  const [listo, setListo] = useState(valor)
  useEffect(() => {
    const t = setTimeout(() => setListo(valor), ms)
    return () => clearTimeout(t)
  }, [valor, ms])
  return listo
}

/** Una cifra: el nombre, su valor y su comparación contra el período anterior. */
export function Indicador({ titulo, valor, antes, ahora, contra, pie }: { titulo: string; valor: string; ahora?: number; antes?: number; contra?: string; pie?: string }) {
  const cambio = antes && ahora !== undefined ? Math.round(((ahora - antes) / antes) * 100) : null
  return (
    <div className="indicador">
      <dt>{titulo}</dt>
      {cambio !== null
        ? <dd className="contra"><b className={cambio < 0 ? 'malo' : 'bien'}>{cambio > 0 ? '+' : cambio < 0 ? '−' : ''}{Math.abs(cambio)} %</b> {contra}</dd>
        : pie && <dd className="contra">{pie}</dd>}
      <dd className="valor">{valor}</dd>
    </div>
  )
}

/** Mensaje listo para que la persona lo copie y lo mande por donde quiera. La aplicación no envía nada. */
export function Mensaje({ texto, alCopiar }: { texto: string; alCopiar?: () => void }) {
  const ref = useRef<HTMLTextAreaElement>(null)
  const [copiado, setCopiado] = useState(false)
  const copiar = async () => {
    try { await navigator.clipboard.writeText(texto) } catch {
      // Sin permiso para el portapapeles queda seleccionado, para copiarlo a mano.
      ref.current?.select()
      document.execCommand?.('copy')
    }
    setCopiado(true)
    alCopiar?.()
  }
  return (
    <div className="mensaje">
      <textarea ref={ref} readOnly rows={4} value={texto} aria-label="Mensaje para el cliente" />
      <button type="button" className="principal" onClick={copiar}>{copiado ? 'Copiado' : 'Copiar mensaje'}</button>
    </div>
  )
}

export function Cantidad({ nombre, valor, alCambiar, bloqueada }: { nombre: string; valor: number; alCambiar: (n: number) => void; bloqueada?: boolean }) {
  return (
    <span className="cantidad">
      <button type="button" aria-label={valor === 1 ? `Quitar ${nombre}` : `Uno menos de ${nombre}`} disabled={bloqueada} onClick={() => alCambiar(valor - 1)}>−</button>
      <output aria-label={`Cantidad de ${nombre}`}>{valor}</output>
      <button type="button" aria-label={`Uno más de ${nombre}`} disabled={bloqueada} onClick={() => alCambiar(valor + 1)}>+</button>
    </span>
  )
}
