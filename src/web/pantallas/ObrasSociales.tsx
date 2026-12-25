import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { pesos } from '../../compartido/dinero.ts'
import { fechaArgentina, fechaCorta } from '../../compartido/fechas.ts'
import type { Presentacion, PresentacionDetalle, RecetaResumen, ResumenPlan, Salud } from '../../compartido/tipos.ts'
import { pedir, useAccion, useDatos } from '../api.ts'
import { Campo, CampoNumero, Cargar, Dialogo, Etiqueta, Fallo, Pantalla, plural, Seccion } from '../componentes/basicos.tsx'
import { useUsuario } from '../sesion.tsx'

const ESTADO = {
  sin_plan: ['neutro', 'Particular'], pendiente: ['ojo', 'Por presentar'], presentada: ['marca', 'Presentada'], cobrada: ['bien', 'Cobrada'],
  debitada: ['malo', 'Debitada'], perdida: ['malo', 'No se cobra'], anulada: ['neutro', 'Anulada'],
} as const
export function EtiquetaReceta({ estado }: { estado: string }) {
  const [tono, texto] = ESTADO[estado as keyof typeof ESTADO]
  return <Etiqueta tono={tono}>{texto}</Etiqueta>
}
const dia = (iso: string) => fechaCorta(fechaArgentina(new Date(iso)))
const plazo = (dias: number) => dias < 0 ? `Se pasó el plazo por ${plural(-dias, 'día')}` : dias === 0 ? 'El plazo termina hoy' : dias === 1 ? 'Queda 1 día para presentar' : `Quedan ${dias} días para presentar`

export function ObrasSociales() {
  const { esTecnico, esTitular } = useUsuario()
  const [nuevo, setNuevo] = useState(false)
  const navegar = useNavigate()
  const ejemplo = useDatos<Salud>('/salud').data?.ejemplo
  const planes = useDatos<ResumenPlan[]>('/planes')
  const presentaciones = useDatos<Presentacion[]>(esTecnico ? '/presentaciones' : null)
  return (
    <Pantalla titulo="Obras sociales" accion={esTitular && <button className="principal" onClick={() => setNuevo(true)}>Agregar plan</button>}>
      {ejemplo && <p className="subtitulo">Las obras sociales y sus porcentajes son inventados.</p>}
      <Cargar consulta={planes} vacio="Todavía no hay planes. Agregá uno con las reglas del convenio para poder vender con obra social.">{(lista) => (
        <div className="lista">{lista.map((p) => (
          <Link className="fila" key={p.id} to={`/obras-sociales/planes/${p.id}`}>
            <span><strong>{p.obraSocial}, {p.nombre}</strong><small>Cubre {p.cobertura} %, crónicos {p.coberturaCronica} %. {p.diasRestantes !== null && `${plazo(p.diasRestantes)}.`}</small></span>
            {p.pendientes > 0 && <span className="derecha"><b>{pesos(p.importePendiente)}</b><small>{plural(p.pendientes, 'receta')}</small></span>}
          </Link>
        ))}</div>
      )}</Cargar>
      {esTecnico && (
        <Seccion titulo="Presentaciones">
          <Cargar consulta={presentaciones} vacio="Todavía no presentaste recetas. Entrá a un plan para armar la primera.">{(lista) => (
            <div className="lista">{lista.map((p) => (
              <Link className="fila" key={p.id} to={`/obras-sociales/presentaciones/${p.id}`}>
                <span><strong>{p.plan}</strong><small>{dia(p.creado)}, {plural(p.recetas, 'receta')}{p.debitado > 0 && `. Débitos: ${pesos(p.debitado)}`}</small></span>
                <Etiqueta tono={p.cobrado ? 'bien' : 'marca'}>{p.cobrado ? 'Cobrada' : 'Por cobrar'}</Etiqueta><b>{pesos(p.total)}</b>
              </Link>
            ))}</div>
          )}</Cargar>
        </Seccion>
      )}
      <Dialogo titulo="Agregar plan" abierto={nuevo} cerrar={() => setNuevo(false)}><FormPlan alGuardar={(id) => navegar(`/obras-sociales/planes/${id}`)} /></Dialogo>
    </Pantalla>
  )
}

export function VerPlan() {
  const { id } = useParams()
  const { esTecnico, esTitular } = useUsuario()
  const navegar = useNavigate()
  const planes = useDatos<ResumenPlan[]>('/planes')
  const recetas = useDatos<RecetaResumen[]>(esTecnico ? `/planes/${id}/recetas` : null)
  const [quitadas, setQuitadas] = useState<Set<number>>(new Set())
  const [editando, setEditando] = useState(false)
  const elegidas = recetas.data?.filter((r) => !quitadas.has(r.id)) ?? []
  const presentar = useAccion(() => pedir<{ id: number }>('POST', '/presentaciones', { planId: Number(id), recetas: elegidas.map((r) => r.id) }),
    (p) => navegar(`/obras-sociales/presentaciones/${p.id}`))
  const alternar = (r: number) => { const n = new Set(quitadas); if (!n.delete(r)) n.add(r); setQuitadas(n) }
  return (
    <Cargar consulta={planes}>{(lista) => {
      const p = lista.find((x) => x.id === Number(id))
      if (!p) return <Pantalla titulo="Ese plan no existe" volver={{ a: '/obras-sociales', texto: 'Obras sociales' }}>{null}</Pantalla>
      return (
        <Pantalla titulo={`${p.obraSocial}, ${p.nombre}`} volver={{ a: '/obras-sociales', texto: 'Obras sociales' }} accion={esTitular && <button onClick={() => setEditando(true)}>Editar reglas</button>}>
          <dl className="datos">
            <div><dt>Cobertura</dt><dd>{p.cobertura} %</dd></div>
            <div><dt>Cobertura en crónicos</dt><dd>{p.coberturaCronica} %</dd></div>
            <div><dt>La receta vale</dt><dd>{plural(p.diasValidez, 'día')}</dd></div>
            <div><dt>Por receta</dt><dd>{plural(p.maxProductos, 'producto')}, hasta {plural(p.maxEnvases, 'envase')} de cada uno</dd></div>
            <div><dt>Plazo para presentar</dt><dd>{plural(p.diasPresentar, 'día')}</dd></div>
            <div><dt>Token del paciente</dt><dd>{p.pideToken ? 'Lo pide' : 'No lo pide'}</dd></div>
          </dl>
          {esTecnico && (
            <Seccion titulo="Recetas por presentar">
              <Cargar consulta={recetas} vacio="No hay recetas pendientes de este plan.">{(lista) => <>
                <div className="lista">{lista.map((r) => (
                  <label className="fila tildable" key={r.id}>
                    <input type="checkbox" checked={!quitadas.has(r.id)} onChange={() => alternar(r.id)} />
                    <span><strong>{r.paciente}</strong><small>{r.cuir}, vendida el {dia(r.creado)}. {plazo(r.diasRestantes)}.{r.motivoDebito && ` Débito anterior: ${r.motivoDebito}.`}</small></span>
                    {r.estado === 'debitada' && <EtiquetaReceta estado="debitada" />}
                    <b>{pesos(r.cobertura)}</b>
                  </label>
                ))}</div>
                <Fallo error={presentar.error} />
                <button className="principal" disabled={presentar.isPending || elegidas.length === 0} onClick={() => presentar.mutate(undefined)}>
                  Presentar {plural(elegidas.length, 'receta')} por {pesos(elegidas.reduce((t, r) => t + r.cobertura, 0))}
                </button>
              </>}</Cargar>
            </Seccion>
          )}
          <Dialogo titulo="Reglas del plan" abierto={editando} cerrar={() => setEditando(false)}><FormPlan plan={p} alGuardar={() => setEditando(false)} /></Dialogo>
        </Pantalla>
      )
    }}</Cargar>
  )
}

const PLAN_NUEVO = { obraSocial: '', nombre: '', cobertura: 40, coberturaCronica: 70, diasValidez: 30, maxProductos: 2, maxEnvases: 2, diasPresentar: 30, pideToken: false }

function FormPlan({ plan, alGuardar }: { plan?: ResumenPlan; alGuardar: (id: number) => void }) {
  const [d, setD] = useState(() => ({ ...PLAN_NUEVO, ...plan }))
  const guardar = useAccion(() => plan ? pedir('PUT', `/planes/${plan.id}`, d).then(() => ({ id: plan.id })) : pedir<{ id: number }>('POST', '/planes', d), ({ id }) => alGuardar(id))
  const numero = (clave: 'cobertura' | 'coberturaCronica' | 'diasValidez' | 'maxProductos' | 'maxEnvases' | 'diasPresentar', etiqueta: string, minimo = 1, maximo = 365) =>
    <CampoNumero etiqueta={etiqueta} valor={d[clave]} minimo={minimo} maximo={maximo} alCambiar={(n) => setD({ ...d, [clave]: n })} />
  return (
    <form onSubmit={(e) => { e.preventDefault(); guardar.mutate(undefined) }}>
      {!plan && <>
        <Campo etiqueta="Obra social o prepaga"><input value={d.obraSocial} onChange={(e) => setD({ ...d, obraSocial: e.target.value })} maxLength={60} required /></Campo>
        <Campo etiqueta="Plan"><input value={d.nombre} onChange={(e) => setD({ ...d, nombre: e.target.value })} maxLength={60} required /></Campo>
      </>}
      <div className="dos">{numero('cobertura', 'Cobertura (%)', 0, 100)}{numero('coberturaCronica', 'En crónicos (%)', 0, 100)}</div>
      <div className="dos">{numero('diasValidez', 'Días que vale la receta')}{numero('diasPresentar', 'Días para presentar')}</div>
      <div className="dos">{numero('maxProductos', 'Productos por receta', 1, 20)}{numero('maxEnvases', 'Envases por producto', 1, 20)}</div>
      <label className="tilde"><input type="checkbox" checked={d.pideToken} onChange={(e) => setD({ ...d, pideToken: e.target.checked })} />Pide el token del paciente</label>
      <Fallo error={guardar.error} />
      <button className="principal" disabled={guardar.isPending}>{plan ? 'Guardar reglas' : 'Agregar plan'}</button>
    </form>
  )
}

export function VerPresentacion() {
  const { id } = useParams()
  const [cobrando, setCobrando] = useState(false)
  return (
    <Cargar consulta={useDatos<PresentacionDetalle>(`/presentaciones/${id}`)}>{(p) => (
      <Pantalla titulo={p.plan} volver={{ a: '/obras-sociales', texto: 'Obras sociales' }}
        accion={!p.cobrado && !cobrando && <button className="principal" onClick={() => setCobrando(true)}>Registrar cobro</button>}>
        <p className="subtitulo">Presentada el {dia(p.creado)}{p.cobrado && ` y cobrada el ${dia(p.cobrado)}`}.</p>
        <dl className="datos">
          <div><dt>Presentado</dt><dd>{pesos(p.total)}</dd></div>
          {p.cobrado && <><div><dt>Débitos</dt><dd>{pesos(p.debitado)}</dd></div><div><dt>Cobrado</dt><dd>{pesos(p.total - p.debitado)}</dd></div></>}
        </dl>
        {cobrando ? <Cobrar p={p} cerrar={() => setCobrando(false)} /> : (
          <div className="lista">{p.detalle.map((r) => (
            <Link className="fila" key={r.id} to={`/ventas/${r.ventaId}`}><span><strong>{r.paciente}</strong><small>{r.cuir}{r.motivoDebito && `. Débito: ${r.motivoDebito}`}</small></span><EtiquetaReceta estado={r.estado} /><b>{pesos(r.cobertura)}</b></Link>
          ))}</div>
        )}
      </Pantalla>
    )}</Cargar>
  )
}

function Cobrar({ p, cerrar }: { p: PresentacionDetalle; cerrar: () => void }) {
  const [debitos, setDebitos] = useState<Record<number, { motivo: string; refacturable: boolean }>>({})
  const guardar = useAccion(() => pedir('POST', `/presentaciones/${p.id}/cobrar`, { debitos: Object.entries(debitos).map(([recetaId, d]) => ({ recetaId: Number(recetaId), ...d })) }), cerrar)
  const total = p.total - p.detalle.reduce((t, r) => t + (debitos[r.id] ? r.cobertura : 0), 0)
  const alternar = (id: number) => { const { [id]: ya, ...resto } = debitos; setDebitos(ya ? resto : { ...debitos, [id]: { motivo: '', refacturable: true } }) }
  return (
    <form onSubmit={(e) => { e.preventDefault(); guardar.mutate(undefined) }}>
      <p>Marcá las recetas que la obra social no pagó. El resto queda cobrado.</p>
      <div className="lista">{p.detalle.map((r) => {
        const d = debitos[r.id]
        return (
          <div className="fila conDetalle" key={r.id}>
            <label className="tildable"><input type="checkbox" checked={!!d} onChange={() => alternar(r.id)} /><span><strong>{r.paciente}</strong><small>{r.cuir}</small></span></label><b>{pesos(r.cobertura)}</b>
            {d && <div className="detalle">
              <input aria-label={`Motivo del débito de ${r.cuir}`} placeholder="Motivo del débito" required value={d.motivo} onChange={(e) => setDebitos({ ...debitos, [r.id]: { ...d, motivo: e.target.value } })} />
              <label className="tilde"><input type="checkbox" checked={d.refacturable} onChange={(e) => setDebitos({ ...debitos, [r.id]: { ...d, refacturable: e.target.checked } })} />Se puede corregir y volver a presentar</label>
            </div>}
          </div>
        )
      })}</div>
      <Fallo error={guardar.error} />
      <div className="botones"><button className="principal" disabled={guardar.isPending}>Registrar cobro de {pesos(total)}</button><button type="button" onClick={cerrar}>Cancelar</button></div>
    </form>
  )
}
