import { useState } from 'react'
import { Link } from 'react-router'
import { pesosRedondos } from '../../compartido/dinero.ts'
import { fechaCorta } from '../../compartido/fechas.ts'
import { NOMBRE_MEDIO } from '../../compartido/reglas.ts'
import type { Reporte } from '../../compartido/tipos.ts'
import { useDatos } from '../api.ts'
import { Barras, Ranking } from '../componentes/Barras.tsx'
import { Cargar, Indicador, Opciones, Pantalla, plural, Seccion } from '../componentes/basicos.tsx'
import { useUsuario } from '../sesion.tsx'

export function Reportes() {
  const { sucursal } = useUsuario()
  const [dias, setDias] = useState(7)
  const [donde, setDonde] = useState<'esta' | 'todas'>('esta')
  return (
    <Pantalla titulo="Reportes" ancha accion={<>
      <Opciones titulo="Período" nombre="dias" compacto valor={dias} alCambiar={setDias} opciones={[{ valor: 7, texto: '7 días' }, { valor: 30, texto: '30 días' }, { valor: 90, texto: '90 días' }]} />
      <Opciones titulo="Sucursal" nombre="donde" compacto valor={donde} alCambiar={setDonde} opciones={[{ valor: 'esta', texto: sucursal }, { valor: 'todas', texto: 'Toda la cadena' }]} />
    </>}>
      <Cargar consulta={useDatos<Reporte>(`/reportes?dias=${dias}&sucursal=${donde}`)}>{(r) => {
        const contra = `que los ${dias} días anteriores`
        const total = r.porMedio.reduce((t, m) => t + m.importe, 0) || 1
        const horas = r.porHora.filter((h, _, a) => { const con = a.filter((x) => x.ventas > 0).map((x) => x.hora); return h.hora >= Math.min(...con) && h.hora <= Math.max(...con) })
        return <>
          <dl className="indicadores">
            <Indicador titulo="Vendido" valor={pesosRedondos(r.importe)} ahora={r.importe} antes={r.importeAntes} contra={contra} />
            <Indicador titulo="Ventas" valor={r.ventas.toLocaleString('es-AR')} ahora={r.ventas} antes={r.ventasAntes} contra={contra} />
            <Indicador titulo="Venta promedio" valor={pesosRedondos(r.ventas ? r.importe / r.ventas : 0)} ahora={r.ventas ? r.importe / r.ventas : 0} antes={r.ventasAntes ? r.importeAntes / r.ventasAntes : 0} contra={contra} />
            <Indicador titulo="Margen bruto" valor={pesosRedondos(r.margen)} pie={`${r.importe ? Math.round((r.margen / r.importe) * 100) : 0} % de lo vendido`} />
          </dl>
          <div className="graficos">
            <Seccion titulo="Ventas por día"><div><Barras titulo="Tocá una barra para ver el día" cadaCuantas={Math.ceil(r.porDia.length / 6)}
              barras={r.porDia.map((d) => ({ clave: d.fecha, etiqueta: fechaCorta(d.fecha).slice(0, 5), valor: d.importe, texto: pesosRedondos(d.importe), detalle: `el ${fechaCorta(d.fecha)}` }))} /></div></Seccion>
            <Seccion titulo="A qué hora se vende"><div><Barras titulo="Sirve para decidir cuánta gente poner en cada horario" cadaCuantas={2}
              barras={horas.map((h) => ({ clave: String(h.hora), etiqueta: `${h.hora} h`, valor: h.ventas, texto: plural(h.ventas, 'venta'), detalle: `entre las ${h.hora} y las ${h.hora + 1}` }))} /></div></Seccion>
            <Seccion titulo="Lo más vendido"><div><Ranking filas={r.productos.map((p) => ({ clave: p.productoId, nombre: p.nombre, valor: p.importe, texto: pesosRedondos(p.importe), detalle: `${plural(p.unidades, 'unidad', 'unidades')}, margen ${p.importe ? Math.round((p.margen / p.importe) * 100) : 0} %` }))} /></div></Seccion>
            <div className="apilados">
              {r.porSucursal.length > 1 && <Seccion titulo="Por sucursal"><div><Ranking filas={r.porSucursal.map((s) => ({ clave: s.nombre, nombre: s.nombre, valor: s.importe, texto: pesosRedondos(s.importe), detalle: plural(s.ventas, 'venta') }))} /></div></Seccion>}
              <Seccion titulo="Por quien atendió"><div><Ranking filas={r.porVendedor.map((s) => ({ clave: s.nombre, nombre: s.nombre, valor: s.importe, texto: pesosRedondos(s.importe), detalle: plural(s.ventas, 'venta') }))} /></div></Seccion>
              <Seccion titulo="Cómo se paga"><div><Ranking filas={r.porMedio.map((m) => ({ clave: m.medio, nombre: m.medio === 'obra_social' ? 'Obras sociales' : NOMBRE_MEDIO[m.medio], valor: m.importe, texto: `${Math.round((m.importe / total) * 100)} %`, detalle: pesosRedondos(m.importe) }))} /></div></Seccion>
            </div>
          </div>
          {r.quietos.length > 0 && <Seccion titulo={`Sin ventas en ${dias} días`}>
            <p className="suave">{r.quietos.length === 1 ? 'Es' : 'Son'} lo que más plata tiene parada en el estante: {pesosRedondos(r.quietos.reduce((t, q) => t + q.costo, 0))} al costo. Puede servir en otra sucursal o en una promoción.</p>
            <div className="lista">{r.quietos.map((q) => <Link className="fila" key={q.productoId} to={`/stock/${q.productoId}`}><span><strong>{q.nombre}</strong><small>{plural(q.unidades, 'unidad', 'unidades')}</small></span><b>{pesosRedondos(q.costo)}</b></Link>)}</div>
          </Seccion>}
        </>
      }}</Cargar>
    </Pantalla>
  )
}
