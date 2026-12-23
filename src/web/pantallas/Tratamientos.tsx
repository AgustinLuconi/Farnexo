import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { fechaArgentina, fechaCorta } from '../../compartido/fechas.ts'
import type { Tratamiento } from '../../compartido/tipos.ts'
import { pedir, useAccion, useDatos } from '../api.ts'
import { Cargar, Dialogo, Etiqueta, Fallo, Mensaje, Pantalla, plural, Seccion, Vacio } from '../componentes/basicos.tsx'
import { useUsuario } from '../sesion.tsx'

const cuando = (dias: number) => dias < 0 ? `Sin medicación hace ${plural(-dias, 'día')}` : dias === 0 ? 'Se termina hoy' : `Le queda para ${plural(dias, 'día')}`

export function Tratamientos() {
  return (
    <Pantalla titulo="Tratamientos" bajada="Según lo que compró y cuánto toma, cuándo se queda sin medicación cada cliente crónico.">
      <Cargar consulta={useDatos<Tratamiento[]>('/tratamientos')} vacio={<Vacio>Todavía no seguís ningún tratamiento. Entrá a un cliente que compre medicación crónica para empezar.</Vacio>}>{(lista) => {
        const grupos = [['Se terminan esta semana', lista.filter((t) => t.dias <= 7)], ['Más adelante', lista.filter((t) => t.dias > 7)]] as const
        return <>{grupos.map(([titulo, g]) => g.length > 0 && <Seccion key={titulo} titulo={titulo}><ListaTratamientos lista={g} conCliente /></Seccion>)}</>
      }}</Cargar>
    </Pantalla>
  )
}

export function ListaTratamientos({ lista, conCliente }: { lista: Tratamiento[]; conCliente?: boolean }) {
  const { sucursal } = useUsuario()
  const navegar = useNavigate()
  const [avisando, setAvisando] = useState<Tratamiento | null>(null)
  const avisado = useAccion((id: number) => pedir('POST', `/tratamientos/${id}/avisado`))
  const encargar = useAccion((id: number) => pedir<{ id: number }>('POST', `/tratamientos/${id}/encargar`), ({ id }) => navegar(`/encargos/${id}`), 'Encargo armado para mañana')
  const dejar = useAccion((id: number) => pedir('POST', `/tratamientos/${id}/dejar`), undefined, 'Ya no se sigue')
  return <>
    <Fallo error={encargar.error ?? dejar.error ?? avisado.error} />
    <div className="lista">{lista.map((t) => (
      <div className="fila conAcciones" key={t.id}>
        <span>{conCliente && <Link to={`/clientes/${t.clienteId}`}><strong>{t.cliente}</strong></Link>}{conCliente ? <small>{t.producto}</small> : <strong>{t.producto}</strong>}
          <small>Hasta el {fechaCorta(t.hasta)}. {t.disponible > 0 ? `Hay ${t.disponible} en stock` : 'No hay stock'}{t.avisado && `. Avisado el ${fechaCorta(fechaArgentina(new Date(t.avisado)))}`}</small></span>
        <Etiqueta tono={t.dias < 0 ? 'malo' : t.dias <= 7 ? 'ojo' : 'neutro'}>{cuando(t.dias)}</Etiqueta>
        <span className="botones">
          {t.aceptaAvisos ? <button onClick={() => setAvisando(t)}>Avisar</button> : <small>No quiere avisos</small>}
          <button disabled={encargar.isPending} onClick={() => encargar.mutate(t.id)}>Encargar</button>
          {!conCliente && <button className="simple" disabled={dejar.isPending} onClick={() => dejar.mutate(t.id)}>Dejar de seguir</button>}
        </span>
      </div>
    ))}</div>
    <Dialogo titulo={`Avisar a ${avisando?.cliente ?? ''}`} abierto={avisando !== null} cerrar={() => setAvisando(null)}>
      {avisando && <>
        {/* El remedio no se nombra: otra persona puede leer el mensaje. */}
        <p>La aplicación no manda mensajes. Al copiarlo queda anotado que le avisaste. No nombra el medicamento, por si lo lee otra persona.</p>
        <Mensaje alCopiar={() => avisado.mutate(avisando.id)} texto={`Hola ${avisando.cliente.split(' ')[0]}, te escribimos de la farmacia, sucursal ${sucursal}. Por la fecha de tu última compra, tu tratamiento se termina ${avisando.dias < 0 ? 'por estos días' : `el ${fechaCorta(avisando.hasta)}`}. Si querés te lo dejamos preparado. Acordate de pedirle la receta nueva a tu médico.`} />
      </>}
    </Dialogo>
  </>
}
