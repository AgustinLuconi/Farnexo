/** Demo sin servidor: la misma web y la misma API, corriendo las dos dentro del navegador. */
import { rename } from 'node:fs/promises'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

const pagina: Plugin = {
  name: 'pagina-de-la-demo',
  transformIndexHtml: (html) => html.replaceAll(' crossorigin', ''),
  closeBundle: () => rename('dist/demo/demo.html', 'dist/demo/index.html').catch(() => {}),
}

export default defineConfig({
  plugins: [react(), pagina],
  base: './',
  optimizeDeps: { exclude: ['@electric-sql/pglite'] },
  build: {
    outDir: 'dist/demo',
    // La letra viaja dentro del CSS. La base de datos, en archivos aparte para poder mostrar el avance.
    assetsInlineLimit: (archivo) => archivo.endsWith('.woff2'),
    rolldownOptions: { input: 'demo.html', onwarn(aviso, mostrar) { if (aviso.code !== 'EVAL') mostrar(aviso) } },
  },
})
