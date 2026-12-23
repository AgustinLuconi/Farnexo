/** Todos los dibujos de la aplicación, hechos para ella: productos e íconos de navegación. */
import type { ReactNode } from 'react'

/* ---------- Productos: como en una vidriera, cada uno con su envase ---------- */

const COLORES = ['#c23f2b', '#1c6f9e', '#c97a0e', '#5d4a96', '#0d7a60', '#ad3560', '#294a87', '#5a7a27']
/** El color sale del nombre: el mismo producto se ve igual en toda la aplicación. */
export const colorDe = (nombre: string) => COLORES[[...nombre].reduce((t, l) => (t * 31 + l.codePointAt(0)!) % 9973, 7) % COLORES.length]!

/** Parte «Losartán Algarrobo 50» en marca, apellido y dosis, para imprimirlos en el envase. */
export function partesDelNombre(nombre: string): { marca: string; resto: string; dosis: string } {
  const dosis = nombre.match(/\s(\d[\d.,]*(?:\s?(?:g|mg|ml|%).*)?)$/)?.[1] ?? ''
  const [marca = '', ...resto] = nombre.slice(0, nombre.length - dosis.length).trim().split(/\s+/)
  return { marca, resto: resto.join(' '), dosis: dosis.length > 7 ? '' : dosis }
}

const Texto = ({ children, x, y, ancho, maximo, ...resto }: { children: string; x: number; y: number; ancho: number; maximo: number } & React.SVGProps<SVGTextElement>) => (
  <text x={x} y={y} fontSize={Math.min(maximo, ancho / (Math.max(children.length, 1) * 0.58)).toFixed(1)} fontWeight="700" {...resto}>{children}</text>
)

export function Envase({ nombre, forma }: { nombre: string; forma: string }) {
  const color = colorDe(nombre)
  const { marca, resto, dosis } = partesDelNombre(nombre)
  let dibujo: ReactNode
  if (/aerosol|spray/i.test(forma)) dibujo = <>
    <path d="M52 8h12v7H52z" fill="#c3ccc7" /><path d="M46 15h28a3 3 0 0 1 3 3v8H43v-8a3 3 0 0 1 3-3z" fill={color} />
    <path d="M41 26h38v60a4 4 0 0 1-4 4H45a4 4 0 0 1-4-4z" fill="#f7f9f8" stroke="#ccd5d0" /><path d="M41 40h38v26H41z" fill={color} />
    <Texto x={60} y={56} ancho={33} maximo={9} textAnchor="middle" fill="#fff">{marca}</Texto><path d="M46 73h20M46 78h14" stroke="#b4bfb9" strokeWidth="2" />
  </>
  else if (/soluci|jarabe|suspensi|gotas|l[íi]quid/i.test(forma)) dibujo = <>
    <path d="M50 6h20v11H50z" fill={color} /><path d="M52 17h16v6h-16z" fill="#dfe7e3" />
    <path d="M52 23h16c0 5 13 6 13 14v49a4 4 0 0 1-4 4H43a4 4 0 0 1-4-4V37c0-8 13-9 13-14z" fill="#eaf4f8" stroke="#bfd0d8" />
    <path d="M39 44h42v32H39z" fill="#fff" /><path d="M39 44h42v7H39zM39 72h42v4H39z" fill={color} />
    <Texto x={60} y={65} ancho={38} maximo={10} textAnchor="middle" fill="#26332c">{marca}</Texto>
  </>
  else if (/crema|pomada|gel|emulsi/i.test(forma)) dibujo = <>
    <path d="M36 6h48v7H36z" fill="#ccd5d0" /><path d="M36 13h48l-7 62H43z" fill="#fff" stroke="#ccd5d0" /><path d="M39.5 44h41l-3.5 31H43z" fill={color} />
    <path d="M46 77h28v12a2 2 0 0 1-2 2H48a2 2 0 0 1-2-2z" fill={color} opacity="0.75" />
    <Texto x={60} y={32} ancho={38} maximo={10} textAnchor="middle" fill="#26332c">{marca}</Texto>{dosis && <Texto x={60} y={64} ancho={26} maximo={13} textAnchor="middle" fill="#fff">{dosis}</Texto>}
  </>
  else if (/polvo|sobre/i.test(forma)) dibujo = <>
    <g transform="rotate(9 78 50)"><path d="M50 16h42v64H50z" fill="#eef2f0" stroke="#ccd5d0" /><path d="M50 16h42v7H50z" fill={color} opacity="0.6" /></g>
    <path d="M28 18h44v66H28z" fill="#fff" stroke="#ccd5d0" /><path d="M28 18h44v8H28zM28 58h44v26H28z" fill={color} /><Texto x={50} y={46} ancho={38} maximo={12} textAnchor="middle" fill="#26332c">{marca}</Texto>
  </>
  else dibujo = <>
    <path d="M10 24l9-9h92l-9 9z" fill="#fff" stroke="#ccd5d0" strokeLinejoin="round" /><path d="M102 24l9-9v46l-9 9z" fill={color} /><path d="M102 24l9-9v46l-9 9z" opacity="0.25" />
    <path d="M10 24h92v46H10z" fill="#fff" stroke="#ccd5d0" /><path d="M10 54h92v16H10z" fill={color} />
    <Texto x={16} y={40} ancho={80} maximo={16} fill="#26332c">{marca}</Texto>{resto && <Texto x={16} y={49.5} ancho={80} maximo={7.5} fontWeight="400" fill="#5b6a62">{resto}</Texto>}
    {dosis && <Texto x={97} y={66} ancho={40} maximo={12} textAnchor="end" fill="#fff">{dosis}</Texto>}
    <path d="M20 70h64a3 3 0 0 1 3 3v15a3 3 0 0 1-3 3H20a3 3 0 0 1-3-3V73a3 3 0 0 1 3-3z" fill="#dde4e0" stroke="#c3cdc7" />
    {[0, 1, 2, 3, 4].map((i) => /c[áa]psula/i.test(forma)
      ? <g key={i} transform={`translate(${26 + i * 13} 80.5)`}><path d="M-3.5-1v-2a3.5 3.5 0 0 1 7 0v2z" fill={color} /><path d="M-3.5-1h7v4a3.5 3.5 0 0 1-7 0z" fill="#fff" /></g>
      : <g key={i}><circle cx={26 + i * 13} cy={80.5} r={4.6} fill="#fff" /><path d={`M${22.5 + i * 13} 80.5h7`} stroke="#c3cdc7" /></g>)}
  </>
  return <svg className="envase" viewBox="0 0 120 96" aria-hidden="true">{dibujo}</svg>
}

/* ---------- Íconos de navegación: todos de línea, con el mismo grosor ---------- */

const ICONOS = {
  buscar: <><circle cx="10.5" cy="10.5" r="6.5" /><path d="M15.5 15.5L21 21" /></>,
  lugar: <><path d="M4 10l1.5-6h13L20 10M5 12v8h14v-8" /><path d="M4 10h16M10 20v-5h4v5" /></>,
  persona: <><circle cx="12" cy="8" r="4" /><path d="M4 21c0-5 3.5-7 8-7s8 2 8 7" /></>,
  inicio: <path d="M3 11l9-8 9 8M6 9v11h12V9M12 13v4M10 15h4" />,
  encargos: <path d="M5 8h14l1 13H4zM8.5 11V7a3.5 3.5 0 0 1 7 0v4" />,
  stock: <path d="M4 8h13v12H4zM4 8l3-4h13l-3 4M20 4v12l-3 4M4 14h13" />,
  menu: <path d="M4 6h16M4 12h16M4 18h16" />,
  vender: <><path d="M3 5h3l2.5 10h9L20 8H7" /><circle cx="10" cy="19" r="1.5" /><circle cx="16.5" cy="19" r="1.5" /></>,
  caja: <path d="M4 10h16v10H4zM7 10V4h10v6M9 7h6M4 15h16M10.5 17.5h3" />,
  ventas: <path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6" />,
  agenda: <path d="M4 6h16v14H4zM4 10.5h16M8.5 3v5M15.5 3v5" />,
  reponer: <path d="M12 3v11M7.5 9.5L12 14l4.5-4.5M4 14v6h16v-6" />,
  vencimientos: <path d="M12 3.5a8.5 8.5 0 1 0 0 17a8.5 8.5 0 0 0 0-17zM12 7.5V12l3.5 2" />,
  proveedores: <path d="M2.5 6h11v10.5h-11zM13.5 10h4l3.5 3.5v3h-7.5M7 16.5v2.5M17 16.5v2.5" />,
  clientes: <path d="M9 11.5a3.5 3.5 0 1 0 0-7a3.5 3.5 0 0 0 0 7zM2.5 20c0-4 3-5.5 6.5-5.5s6.5 1.5 6.5 5.5M16 5a3.3 3.3 0 0 1 0 6.3M18 15c2.3.6 3.5 2.2 3.5 5" />,
  tratamientos: <path d="M10.5 20.5l10-10a4.6 4.6 0 0 0-6.5-6.5l-10 10a4.6 4.6 0 0 0 6.5 6.5zM9 9l6.5 6.5" />,
  obras: <path d="M12 3l8 3v6c0 5-3.5 7.5-8 9c-4.5-1.5-8-4-8-9V6zM12 8.5v7M8.5 12h7" />,
  promociones: <path d="M4 4h8l8.5 8.5l-8 8L4 12zM8 8h.01" />,
  reportes: <path d="M4 20h16M7 20v-7M12 20V5M17 20v-10" />,
  precios: <path d="M12 3v18M16.5 7c-1-1.5-2.5-2-4.5-2c-2.5 0-4.5 1-4.5 3.3c0 4.7 9.3 2.3 9.3 7.2c0 2.5-2.3 3.5-4.8 3.5c-2.3 0-4-.8-5-2.5" />,
  libros: <path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h11" />,
  configuracion: <path d="M4 7h9M17 7h3M4 17h3M11 17h9M15 4.8v4.4M9 14.8v4.4" />,
  salir: <path d="M10 4H5v16h5M14 8l4 4l-4 4M18 12H9.5" />,
  abrir: <path d="M7 10l5 5 5-5" />,
} satisfies Record<string, ReactNode>
export type NombreIcono = keyof typeof ICONOS
export const Icono = ({ de }: { de: NombreIcono }) => (
  <svg className="icono" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{ICONOS[de]}</svg>
)
