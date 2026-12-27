/** La web en Vercel. Lo que pide a /api se reenvía al servidor de Render, así la sesión viaja por un solo dominio. */
const servidor = process.env.API_URL?.trim().replace(/\/+$/, '')
if (!/^https:\/\/[\w.-]+$/.test(servidor ?? '')) {
  throw new Error('Falta API_URL: cargá en Vercel la dirección del servidor de Render, por ejemplo https://farnexo-api.onrender.com')
}

export const config = {
  framework: 'vite',
  buildCommand: 'npm run build',
  outputDirectory: 'dist/web',
  rewrites: [
    { source: '/api/:path*', destination: `${servidor}/api/:path*` },
    // Las direcciones de la aplicación las resuelve la web. Un archivo que falta sí tiene que dar 404.
    { source: '/((?!api/|assets/).*)', destination: '/index.html' },
  ],
  headers: [{
    source: '/((?!api/).*)',
    headers: [
      { key: 'Content-Security-Policy', value: "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'" },
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'Referrer-Policy', value: 'no-referrer' },
    ],
  }],
}
