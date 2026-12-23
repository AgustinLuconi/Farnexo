import { PGlite } from '@electric-sql/pglite'
import { expect, test } from 'vitest'
import { envolverPglite } from '../src/servidor/db-pglite.ts'
import { migrar } from '../src/servidor/migrar.ts'
import { leerMigraciones } from '../src/servidor/preparar.ts'

test('una base de la primera versión, con datos, pasa a tener sucursales sin perder nada', async () => {
  const db = envolverPglite(await PGlite.create())
  const migraciones = await leerMigraciones()
  await migrar(db, migraciones.slice(0, 1))
  await db.ejecutar(`
    INSERT INTO usuario (nombre, usuario, clave_hash, rol) VALUES ('Ana', 'ana', 'x', 'titular');
    INSERT INTO laboratorio (nombre) VALUES ('Lab');
    INSERT INTO proveedor (nombre, cuit, dias_entrega, dias_devolucion) VALUES ('Prov', '1', 1, 1);
    INSERT INTO producto (codigo_barras, nombre, droga, unidades, laboratorio_id, proveedor_id, condicion, precio, costo) VALUES ('1', 'P', 'D', 1, 1, 1, 'restringida', 100, 70);
    INSERT INTO lote (producto_id, numero, vencimiento, apartado) VALUES (1, 'A', '2030-01-31', true), (1, 'B', '2030-01-31', false);
    INSERT INTO movimiento_stock (lote_id, cantidad, tipo, usuario_id, creado) VALUES (1, 5, 'ajuste', 1, now()), (2, 7, 'ajuste', 1, now());
    INSERT INTO caja (nombre) VALUES ('Caja 1');
    INSERT INTO contador VALUES ('libro_control', 4);`)
  expect(await migrar(db, migraciones)).toEqual(['002_cadena.sql'])
  expect(await db.filas('SELECT numero, sucursal_id, apartado, cantidad FROM existencia ORDER BY numero')).toEqual([
    { numero: 'A', sucursalId: 1, apartado: true, cantidad: 5 }, { numero: 'B', sucursalId: 1, apartado: false, cantidad: 7 }])
  expect(await db.filas('SELECT nombre, valor FROM contador')).toEqual([{ nombre: 'libro_1_control', valor: 4 }])
  expect(await migrar(db, migraciones)).toEqual([])
  await db.cerrar()
})
