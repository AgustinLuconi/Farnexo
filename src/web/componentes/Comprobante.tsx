import { useEffect, useState } from 'react'
import { createPortal, flushSync } from 'react-dom'
import { pesos } from '../../compartido/dinero.ts'
import { fechaArgentina, fechaCorta, fechaHora } from '../../compartido/fechas.ts'
import { NOMBRE_MEDIO } from '../../compartido/reglas.ts'
import type { VentaDetalle } from '../../compartido/tipos.ts'
import { useUsuario } from '../sesion.tsx'

/**
 * El botón de imprimir y el papel que sale. El ancho es el de una impresora de tickets de 80 mm, y también entra en una hoja común.
 * El papel se arma recién al imprimir, con el botón o con Ctrl+P, y en pantalla no se ve.
 */
export function ImprimirComprobante({ v }: { v: VentaDetalle }) {
  const [armado, setArmado] = useState(false)
  useEffect(() => {
    const armar = () => flushSync(() => setArmado(true))
    window.addEventListener('beforeprint', armar)
    return () => window.removeEventListener('beforeprint', armar)
  }, [])
  return <>
    <button type="button" onClick={() => { flushSync(() => setArmado(true)); window.print() }}>Imprimir</button>
    {armado && createPortal(<Papel v={v} />, document.body)}
  </>
}

function Papel({ v }: { v: VentaDetalle }) {
  const { sucursal } = useUsuario()
  return (
    <article className="papel" aria-hidden="true">
      <header>
        <strong>Sucursal {sucursal}</strong>
        <span>Venta {v.numero}</span>
        <span>{fechaCorta(fechaArgentina(new Date(v.creado)))}, {fechaHora(v.creado).slice(-5)}</span>
        <span>Atendió {v.vendedor}</span>
      </header>
      <p className="aviso">{v.estado === 'anulada' ? 'VENTA ANULADA' : 'COMPROBANTE SIMULADO'}<br />Sin valor fiscal</p>
      <p>Cliente: {v.cliente ?? 'consumidor final'}</p>
      <ul>{v.items.map((i) => (
        <li key={i.productoId}>
          <span>{i.nombre}<small>{i.cantidad} × {pesos(i.precio)}{i.coberturaPct > 0 && `, cubre ${i.coberturaPct} %`}</small></span><b>{pesos(i.precio * i.cantidad)}</b>
        </li>
      ))}</ul>
      <dl>
        {v.descuento > 0 && <div><dt>Promociones</dt><dd>−{pesos(v.descuento)}</dd></div>}
        <div><dt>Total</dt><dd>{pesos(v.total)}</dd></div>
        {v.cobertura > 0 && <div><dt>Cubre {v.plan}</dt><dd>−{pesos(v.cobertura)}</dd></div>}
        <div className="final"><dt>Pagó el cliente</dt><dd>{pesos(v.aCargo)}</dd></div>
        {v.pagos.map((p) => <div key={p.medio}><dt>{NOMBRE_MEDIO[p.medio]}</dt><dd>{pesos(p.importe)}</dd></div>)}
      </dl>
      <footer>CAE de prueba {v.caeSimulado}</footer>
    </article>
  )
}
