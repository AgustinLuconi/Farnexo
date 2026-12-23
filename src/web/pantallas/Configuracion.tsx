import { useState } from 'react'
import type { Configuracion as Datos } from '../../compartido/esquemas.ts'
import { pedir, useAccion, useDatos } from '../api.ts'
import { CampoNumero, CampoPesos, Cargar, Fallo, Pantalla } from '../componentes/basicos.tsx'

export function Configuracion() {
  return <Pantalla titulo="Configuración"><Cargar consulta={useDatos<Datos>('/configuracion')}>{(c) => <Formulario inicial={c} />}</Cargar></Pantalla>
}

function Formulario({ inicial }: { inicial: Datos }) {
  const [d, setD] = useState<Omit<Datos, 'montoIdentificar'> & { montoIdentificar: number | null }>(inicial)
  const guardar = useAccion(() => pedir('PUT', '/configuracion', d), undefined, 'Configuración guardada')
  return (
    <form className="angosto" onSubmit={(e) => { e.preventDefault(); guardar.mutate(undefined) }}>
      <CampoNumero etiqueta="Avisar vencimientos con esta anticipación, en días" valor={d.diasAvisoVencimiento} minimo={1} maximo={720} alCambiar={(diasAvisoVencimiento) => setD({ ...d, diasAvisoVencimiento })} />
      <CampoNumero etiqueta="Calcular la venta promedio con estos días" valor={d.diasPromedio} minimo={7} maximo={180} alCambiar={(diasPromedio) => setD({ ...d, diasPromedio })} ayuda="Se usa para sugerir pedidos" />
      <CampoPesos etiqueta="Identificar a quien compra desde" valor={d.montoIdentificar} alCambiar={(montoIdentificar) => setD({ ...d, montoIdentificar })} ayuda="ARCA pide $ 10.000.000. Actualizalo si cambia la norma." />
      <CampoNumero etiqueta="Puntos del club por cada $ 100 de venta libre" valor={d.puntosPct} maximo={50} alCambiar={(puntosPct) => setD({ ...d, puntosPct })} ayuda="Cada punto vale $ 1 en la próxima compra. En cero, el club no suma." />
      <Fallo error={guardar.error} />
      <button className="principal" disabled={guardar.isPending || d.montoIdentificar === null}>Guardar configuración</button>
    </form>
  )
}
