import { expect, test } from 'vitest'
import { horariosLibres } from '../src/web/pantallas/Agenda.tsx'
import { falta } from '../src/web/pantallas/Encargos.tsx'
import { billetesProbables } from '../src/web/pantallas/Vender.tsx'

test('cuentas chicas de las pantallas', () => {
  const ahora = Date.parse('2026-12-23T12:00:00Z')
  expect(falta('2026-12-23T12:25:00Z', ahora)).toEqual({ texto: 'En 25 min', tarde: false })
  expect(falta('2026-12-23T09:00:00Z', ahora)).toEqual({ texto: 'Atrasado 3 h', tarde: true })
  const citas = [{ inicio: '2026-12-23T13:00:00Z', fin: '2026-12-23T13:20:00Z', estado: 'reservada' as const }]
  // Ahora son las 9 en Argentina, y a las 10 hay una cita de 20 minutos.
  expect(horariosLibres('2026-12-23', 20, citas, ahora).slice(0, 4)).toEqual(['09:15', '09:30', '10:30', '10:45'])
  expect(horariosLibres('2026-12-23', 20, citas, ahora).at(-1)).toBe('19:30')
  expect(billetesProbables(522_000)).toEqual([600_000, 1_000_000, 2_000_000])
})
