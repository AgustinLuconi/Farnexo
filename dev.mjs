/** Levanta juntos el servidor y la web, en cualquier sistema operativo. */
import { spawn } from 'node:child_process'

const procesos = [
  spawn(process.execPath, ['--watch', '--env-file-if-exists=.env', 'src/servidor/index.ts'], { stdio: 'inherit', env: { DATOS_EJEMPLO: 'si', ...process.env } }),
  spawn(process.execPath, ['node_modules/vite/bin/vite.js'], { stdio: 'inherit' }),
]
const terminar = () => { for (const p of procesos) p.kill() }
for (const p of procesos) p.on('exit', terminar)
process.on('SIGINT', terminar)
