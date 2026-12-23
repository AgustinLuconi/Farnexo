import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// Cada archivo arma su base. Con PostgreSQL es una sola y compartida, así que van de a uno.
export default defineConfig({
  plugins: [react()],
  test: { include: ['pruebas/**/*.test.{ts,tsx}'], testTimeout: 30_000, hookTimeout: 60_000, fileParallelism: !process.env.DATABASE_URL_PRUEBAS },
})
