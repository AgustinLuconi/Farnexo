/** Los íconos de la aplicación, dibujados para ella. */
import type { ReactNode } from 'react'

const ICONOS = {
  buscar: <><circle cx="10.5" cy="10.5" r="6.5" /><path d="M15.5 15.5L21 21" /></>,
  persona: <><circle cx="12" cy="8" r="4" /><path d="M4 21c0-5 3.5-7 8-7s8 2 8 7" /></>,
  clientes: <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c0-4 3-5.5 6.5-5.5s6.5 1.5 6.5 5.5M16 5a3.3 3.3 0 0 1 0 6.3M18 15c2.3.6 3.5 2.2 3.5 5" /></>,
  inicio: <path d="M3 11l9-8 9 8M6 9v11h12V9M12 13v4M10 15h4" />,
  encargos: <path d="M5 8h14l1 13H4zM8.5 11V7a3.5 3.5 0 0 1 7 0v4" />,
  stock: <path d="M4 8h13v12H4zM4 8l3-4h13l-3 4M20 4v12l-3 4M4 14h13" />,
  menu: <path d="M4 6h16M4 12h16M4 18h16" />,
  caja: <path d="M4 10h16v10H4zM7 10V4h10v6M9 7h6M4 15h16" />,
  ventas: <path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6" />,
  agenda: <path d="M4 6h16v14H4zM4 10.5h16M8.5 3v5M15.5 3v5" />,
  reponer: <path d="M12 3v11M7.5 9.5L12 14l4.5-4.5M4 14v6h16v-6" />,
  vencimientos: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3.5 2" /></>,
  proveedores: <><path d="M2.5 6h11v10.5h-11zM13.5 10h4l3.5 3.5v3h-7.5" /><path d="M7 16.5V19M17 16.5V19" /></>,
  tratamientos: <path d="M10.5 20.5l10-10a4.6 4.6 0 0 0-6.5-6.5l-10 10a4.6 4.6 0 0 0 6.5 6.5zM9 9l6.5 6.5" />,
  obras: <path d="M12 3l8 3v6c0 5-3.5 7.5-8 9c-4.5-1.5-8-4-8-9V6zM12 8.5v7M8.5 12h7" />,
  promociones: <path d="M4 4h8l8.5 8.5l-8 8L4 12zM8 8h.01" />,
  reportes: <path d="M4 20h16M7 20v-7M12 20V5M17 20V10" />,
  precios: <path d="M12 3v18M16 7.5c-1-1.2-2.4-1.7-4-1.7c-2.3 0-4 1.1-4 3s1.7 2.7 4 3.2s4 1.3 4 3.2s-1.7 3-4 3c-1.8 0-3.2-.6-4-1.8" />,
  libros: <path d="M5 4h14v13H8a3 3 0 0 0-3 3zM5 20h14v-3" />,
  configuracion: <path d="M4 7h9M17 7h3M4 17h3M11 17h9M15 4.8v4.4M9 14.8v4.4" />,
  mas: <path d="M12 5v14M5 12h14" />,
  codigo: <path d="M4 5v14M7.5 5v14M11 5v14M14 5v14M17 5v14M20 5v14" />,
  seguir: <path d="M9.5 6l6 6-6 6" />,
  cerrar: <path d="M6 6l12 12M18 6L6 18" />,
  abrir: <path d="M7 10l5 5 5-5" />,
} satisfies Record<string, ReactNode>
export type NombreIcono = keyof typeof ICONOS
export const Icono = ({ de }: { de: NombreIcono }) => (
  <svg className="icono" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{ICONOS[de]}</svg>
)
