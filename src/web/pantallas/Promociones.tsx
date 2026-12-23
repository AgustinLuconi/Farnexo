import { useState } from 'react'
import { pesosRedondos } from '../../compartido/dinero.ts'
import { fechaArgentina, fechaCorta, sumarDias } from '../../compartido/fechas.ts'
import type { Opcion, ProductoResumen, Promocion } from '../../compartido/tipos.ts'
import { pedir, useAccion, useDatos } from '../api.ts'
import { Campo, CampoNumero, Cargar, Dialogo, Etiqueta, Fallo, Opciones, Pantalla, plural, Vacio } from '../componentes/basicos.tsx'
import { useUsuario } from '../sesion.tsx'
import { Elegir } from './Stock.tsx'

export function Promociones() {
  const { esTitular } = useUsuario()
  const [nueva, setNueva] = useState(false)
  const activar = useAccion((p: Promocion) => pedir('POST', `/promociones/${p.id}/activar`, { activa: !p.activa }), undefined, 'Promoción actualizada')
  return (
    <Pantalla titulo="Promociones" bajada="Se aplican solas al vender, y solo en productos de venta libre. Si hay más de una, vale la que más conviene."
      accion={esTitular && <button className="principal" onClick={() => setNueva(true)}>Nueva promoción</button>}>
      <Fallo error={activar.error} />
      <Cargar consulta={useDatos<Promocion[]>('/promociones')} vacio={<Vacio>Todavía no hay promociones.</Vacio>}>{(lista) => (
        <div className="grilla">{lista.map((p) => (
          <article className="promo" key={p.id} data-vigente={p.vigente}>
            <div className="oferta"><b>{p.valor} %</b><small>{p.tipo === 'porcentaje' ? 'de descuento' : 'en la 2.ª unidad'}</small></div>
            <div>
              <h2>{p.nombre}</h2>
              <p>{p.alcance}, del {fechaCorta(p.desde)} al {fechaCorta(p.hasta)}</p>
              <p className="suave">{p.usos ? `Se usó ${plural(p.usos, 'vez', 'veces')} y descontó ${pesosRedondos(p.descontado)}` : 'Todavía no se usó'}</p>
              <div className="botones">
                {p.soloClub && <Etiqueta tono="club">Solo club</Etiqueta>}
                <Etiqueta tono={p.vigente ? 'bien' : 'neutro'}>{p.vigente ? 'Vigente' : p.activa ? 'Fuera de fecha' : 'Pausada'}</Etiqueta>
                {esTitular && <button className="simple" aria-label={`${p.activa ? 'Pausar' : 'Activar'} ${p.nombre}`} disabled={activar.isPending} onClick={() => activar.mutate(p)}>{p.activa ? 'Pausar' : 'Activar'}</button>}
              </div>
            </div>
          </article>
        ))}</div>
      )}</Cargar>
      <Dialogo titulo="Nueva promoción" abierto={nueva} cerrar={() => setNueva(false)}><Nueva alGuardar={() => setNueva(false)} /></Dialogo>
    </Pantalla>
  )
}

function Nueva({ alGuardar }: { alGuardar: () => void }) {
  const hoy = fechaArgentina(new Date())
  const [d, setD] = useState({ nombre: '', tipo: 'porcentaje' as Promocion['tipo'], valor: 20, desde: hoy, hasta: sumarDias(hoy, 30), soloClub: false })
  const [sobre, setSobre] = useState<'laboratorio' | 'producto'>('laboratorio')
  const [elegido, setElegido] = useState(0)
  const laboratorios = useDatos<Opcion[]>('/laboratorios')
  const productos = useDatos<ProductoResumen[]>('/productos?q=')
  const guardar = useAccion(() => pedir('POST', '/promociones', { ...d, productoId: sobre === 'producto' ? elegido : null, laboratorioId: sobre === 'laboratorio' ? elegido : null }), alGuardar, 'Promoción creada')
  return (
    <form onSubmit={(e) => { e.preventDefault(); guardar.mutate(undefined) }}>
      <Campo etiqueta="Nombre"><input value={d.nombre} onChange={(e) => setD({ ...d, nombre: e.target.value })} required placeholder="Por ejemplo, Verano" /></Campo>
      <Opciones titulo="Tipo" nombre="tipoPromo" valor={d.tipo} alCambiar={(tipo) => setD({ ...d, tipo })} opciones={[{ valor: 'porcentaje', texto: 'Descuento' }, { valor: 'segunda_unidad', texto: 'Segunda unidad' }]} />
      <Opciones titulo="Sobre qué" nombre="sobre" valor={sobre} alCambiar={(s) => { setSobre(s); setElegido(0) }} opciones={[{ valor: 'laboratorio', texto: 'Un laboratorio' }, { valor: 'producto', texto: 'Un producto' }]} />
      <Campo etiqueta={sobre === 'laboratorio' ? 'Laboratorio' : 'Producto'}><Elegir opciones={sobre === 'laboratorio' ? laboratorios.data : productos.data?.filter((p) => p.condicion === 'libre')} valor={elegido} alCambiar={setElegido} /></Campo>
      <CampoNumero etiqueta="Descuento (%)" valor={d.valor} minimo={1} maximo={100} alCambiar={(valor) => setD({ ...d, valor })} />
      <div className="dos">
        <Campo etiqueta="Desde"><input type="date" value={d.desde} onChange={(e) => setD({ ...d, desde: e.target.value })} required /></Campo>
        <Campo etiqueta="Hasta"><input type="date" value={d.hasta} min={d.desde} onChange={(e) => setD({ ...d, hasta: e.target.value })} required /></Campo>
      </div>
      <label className="tilde"><input type="checkbox" checked={d.soloClub} onChange={(e) => setD({ ...d, soloClub: e.target.checked })} />Solo para socios del club</label>
      <Fallo error={guardar.error} />
      <button className="principal" disabled={guardar.isPending || !elegido}>Crear promoción</button>
    </form>
  )
}
