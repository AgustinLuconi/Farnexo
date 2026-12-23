/** Todos los dibujos de la aplicación, hechos para ella: productos, tareas e íconos de navegación. */
import type { ReactNode } from 'react'

/* ---------- Productos: como en una vidriera, cada uno con su envase ---------- */

const COLORES = ['#e0452f', '#0b78b8', '#ef8a00', '#7a3fa0', '#00876a', '#cf2a6b', '#2f4ea3', '#5b8a1c']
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

/* ---------- Tareas: figuras llenas para los pendientes del día ---------- */

const V = '#00813c', C = '#9fdcb8', N = '#f07a1c', R = '#dc2b22', B = '#fff', G = '#33413a'
const FIGURAS = {
  encargo: <><path d="M14 22h36l3 32H11z" fill={N} /><path d="M23 26v-7a9 9 0 0 1 18 0v7" fill="none" stroke={G} strokeWidth="3" /><path d="M20 36h24v10H20z" fill={B} /></>,
  listo: <><path d="M14 22h36l3 32H11z" fill={V} /><path d="M23 26v-7a9 9 0 0 1 18 0v7" fill="none" stroke={G} strokeWidth="3" /><path d="M23 40l6 6 12-12" fill="none" stroke={B} strokeWidth="4.5" /></>,
  vencido: <><path d="M12 20h40v32H12z" fill={B} stroke={G} strokeWidth="2" /><path d="M12 40h40v12H12z" fill={R} /><path d="M12 20l7-7h40l-7 7z" fill="#e5eae7" stroke={G} strokeWidth="2" /><path d="M20 26l10 9m0-9l-10 9" stroke={R} strokeWidth="4" /></>,
  receta: <><path d="M16 8h26l8 8v40H16z" fill={B} stroke={G} strokeWidth="2" /><path d="M42 8v8h8z" fill={C} /><path d="M29 18h5v5h5v5h-5v5h-5v-5h-5v-5h5z" fill={V} /><path d="M22 40h22M22 47h14" stroke={G} strokeWidth="3" /></>,
  cita: <><path d="M10 14h44v40H10z" fill={B} stroke={G} strokeWidth="2" /><path d="M10 14h44v11H10z" fill={N} /><path d="M20 9v9M44 9v9" stroke={G} strokeWidth="4" /><path d="M29.5 30h5v5.5H40v5h-5.5V46h-5v-5.5H24v-5h5.5z" fill={V} /></>,
  envio: <><path d="M6 18h32v28H6z" fill={V} /><path d="M38 27h11l9 10v9H38z" fill={N} /><path d="M43 31h5l5 6H43z" fill={B} /><circle cx="18" cy="47" r="6" fill={G} /><circle cx="46" cy="47" r="6" fill={G} /><path d="M12 28h16" stroke={B} strokeWidth="3" /></>,
  tratamiento: <><path d="M12 14h40a4 4 0 0 1 4 4v28a4 4 0 0 1-4 4H12a4 4 0 0 1-4-4V18a4 4 0 0 1 4-4z" fill={C} />{[18, 32, 46].map((x) => <circle key={x} cx={x} cy="24" r="5" fill={x === 18 ? V : B} />)}{[18, 32, 46].map((x) => <circle key={x} cx={x} cy="40" r="5" fill={B} />)}</>,
  reponer: <><path d="M8 50h48v5H8zM8 28h48v5H8z" fill={G} /><path d="M12 14h11v14H12z" fill={V} /><path d="M25 18h9v10h-9z" fill={N} /><path d="M13 37h12v13H13z" fill={N} /><path d="M38 14h14v14H38zM30 37h20v13H30z" fill="none" stroke="#a9b6af" strokeWidth="2" strokeDasharray="4 3" /></>,
  porVencer: <><path d="M8 24h32v28H8z" fill={B} stroke={G} strokeWidth="2" /><path d="M8 40h32v12H8z" fill={V} /><circle cx="43" cy="24" r="15" fill={N} /><circle cx="43" cy="24" r="10.5" fill={B} /><path d="M43 17v7l5 3" fill="none" stroke={G} strokeWidth="3" /></>,
} satisfies Record<string, ReactNode>
export type Figura = keyof typeof FIGURAS
export const Tarea = ({ de }: { de: Figura }) => <svg viewBox="0 0 64 64" aria-hidden="true">{FIGURAS[de]}</svg>

/* ---------- Íconos de navegación: solo donde ayudan a encontrar algo con el pulgar ---------- */

const ICONOS = {
  buscar: <><circle cx="10.5" cy="10.5" r="6.5" /><path d="M15.5 15.5L21 21" /></>,
  lugar: <><path d="M4 10l1.5-6h13L20 10M5 12v8h14v-8" /><path d="M4 10h16M10 20v-5h4v5" /></>,
  persona: <><circle cx="12" cy="8" r="4" /><path d="M4 21c0-5 3.5-7 8-7s8 2 8 7" /></>,
  inicio: <path d="M3 11l9-8 9 8M6 9v11h12V9M12 13v4M10 15h4" />,
  encargos: <path d="M5 8h14l1 13H4zM8.5 11V7a3.5 3.5 0 0 1 7 0v4" />,
  stock: <path d="M4 8h13v12H4zM4 8l3-4h13l-3 4M20 4v12l-3 4M4 14h13" />,
  menu: <path d="M4 6h16M4 12h16M4 18h16" />,
  vender: <><path d="M3 5h3l2.5 10h9L20 8H7" /><circle cx="10" cy="19" r="1.5" /><circle cx="16.5" cy="19" r="1.5" /></>,
  abrir: <path d="M7 10l5 5 5-5" />,
} satisfies Record<string, ReactNode>
export const Icono = ({ de }: { de: keyof typeof ICONOS }) => (
  <svg className="icono" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{ICONOS[de]}</svg>
)
