-- Lo que hace falta para trabajar como una cadena: sucursales, transferencias, encargos,
-- tratamientos, promociones, club de puntos y agenda de servicios.
-- Lo que ya estaba cargado queda en la primera sucursal.

CREATE TABLE sucursal (id serial PRIMARY KEY, nombre text NOT NULL UNIQUE, direccion text NOT NULL DEFAULT '');
INSERT INTO sucursal (nombre) VALUES ('Casa central');

ALTER TABLE usuario ADD COLUMN sucursal_id int NOT NULL DEFAULT 1 REFERENCES sucursal;
ALTER TABLE sesion ADD COLUMN sucursal_id int NOT NULL DEFAULT 1 REFERENCES sucursal;
ALTER TABLE caja ADD COLUMN sucursal_id int NOT NULL DEFAULT 1 REFERENCES sucursal;
ALTER TABLE caja DROP CONSTRAINT caja_nombre_key, ADD UNIQUE (sucursal_id, nombre);
ALTER TABLE movimiento_stock ADD COLUMN sucursal_id int NOT NULL DEFAULT 1 REFERENCES sucursal;
ALTER TABLE pedido ADD COLUMN sucursal_id int NOT NULL DEFAULT 1 REFERENCES sucursal;
ALTER TABLE asiento_libro ADD COLUMN sucursal_id int NOT NULL DEFAULT 1 REFERENCES sucursal;
-- El valor por defecto era solo para los datos viejos: de ahora en más hay que decir siempre en qué sucursal.
ALTER TABLE usuario ALTER COLUMN sucursal_id DROP DEFAULT;
ALTER TABLE sesion ALTER COLUMN sucursal_id DROP DEFAULT;
ALTER TABLE caja ALTER COLUMN sucursal_id DROP DEFAULT;
ALTER TABLE movimiento_stock ALTER COLUMN sucursal_id DROP DEFAULT;
ALTER TABLE pedido ALTER COLUMN sucursal_id DROP DEFAULT;
ALTER TABLE asiento_libro ALTER COLUMN sucursal_id DROP DEFAULT;

DROP INDEX pedido_borrador;
CREATE UNIQUE INDEX pedido_borrador ON pedido (proveedor_id, sucursal_id) WHERE estado = 'borrador';
-- Cada sucursal lleva sus propios libros, con su propia numeración.
ALTER TABLE asiento_libro DROP CONSTRAINT asiento_libro_libro_numero_key, ADD UNIQUE (sucursal_id, libro, numero);
UPDATE contador SET nombre = 'libro_1_' || substr(nombre, 7) WHERE nombre LIKE 'libro_%';

ALTER TABLE movimiento_stock DROP CONSTRAINT movimiento_stock_tipo_check;
ALTER TABLE movimiento_stock ADD CONSTRAINT movimiento_stock_tipo_check
  CHECK (tipo IN ('compra', 'venta', 'anulacion', 'ajuste', 'devolucion', 'transferencia'));

-- Un lote puede estar repartido entre sucursales, y apartarse en una sola.
CREATE TABLE lote_apartado (lote_id int NOT NULL REFERENCES lote, sucursal_id int NOT NULL REFERENCES sucursal, PRIMARY KEY (lote_id, sucursal_id));
INSERT INTO lote_apartado SELECT id, 1 FROM lote WHERE apartado;
DROP VIEW existencia;
ALTER TABLE lote DROP COLUMN apartado;
CREATE VIEW existencia AS
  SELECT l.id AS lote_id, m.sucursal_id, l.producto_id, l.numero, l.vencimiento,
         EXISTS (SELECT 1 FROM lote_apartado a WHERE a.lote_id = l.id AND a.sucursal_id = m.sucursal_id) AS apartado,
         sum(m.cantidad)::int AS cantidad
  FROM lote l JOIN movimiento_stock m ON m.lote_id = l.id
  GROUP BY l.id, m.sucursal_id;

-- ---------- Transferencias entre sucursales ----------

CREATE TABLE transferencia (
  id serial PRIMARY KEY,
  origen_id int NOT NULL REFERENCES sucursal,
  destino_id int NOT NULL REFERENCES sucursal,
  estado text NOT NULL DEFAULT 'pedida' CHECK (estado IN ('pedida', 'enviada', 'recibida', 'cancelada')),
  creado timestamptz NOT NULL,
  enviado timestamptz,
  recibido timestamptz,
  CHECK (origen_id <> destino_id)
);
CREATE TABLE transferencia_item (
  transferencia_id int NOT NULL REFERENCES transferencia,
  producto_id int NOT NULL REFERENCES producto,
  cantidad int NOT NULL CHECK (cantidad > 0),
  PRIMARY KEY (transferencia_id, producto_id)
);
-- Qué lotes viajaron, para que lleguen los mismos que salieron.
CREATE TABLE transferencia_lote (
  transferencia_id int NOT NULL REFERENCES transferencia,
  lote_id int NOT NULL REFERENCES lote,
  cantidad int NOT NULL CHECK (cantidad > 0),
  PRIMARY KEY (transferencia_id, lote_id)
);

-- ---------- Promociones y club ----------

CREATE TABLE promocion (
  id serial PRIMARY KEY,
  nombre text NOT NULL,
  tipo text NOT NULL CHECK (tipo IN ('porcentaje', 'segunda_unidad')),
  valor int NOT NULL CHECK (valor BETWEEN 1 AND 100),
  producto_id int REFERENCES producto,
  laboratorio_id int REFERENCES laboratorio,
  desde date NOT NULL,
  hasta date NOT NULL,
  solo_club boolean NOT NULL DEFAULT false,
  activa boolean NOT NULL DEFAULT true,
  CHECK (hasta >= desde),
  CHECK (num_nonnulls(producto_id, laboratorio_id) = 1)
);
ALTER TABLE cliente ADD COLUMN club boolean NOT NULL DEFAULT false;
ALTER TABLE cliente ADD COLUMN acepta_avisos boolean NOT NULL DEFAULT false;
ALTER TABLE configuracion ADD COLUMN puntos_pct int NOT NULL DEFAULT 5 CHECK (puntos_pct BETWEEN 0 AND 50);
-- Un punto vale un peso.
CREATE TABLE movimiento_puntos (
  id serial PRIMARY KEY,
  cliente_id int NOT NULL REFERENCES cliente,
  puntos int NOT NULL CHECK (puntos <> 0),
  detalle text NOT NULL,
  venta_id int REFERENCES venta,
  creado timestamptz NOT NULL
);
CREATE INDEX movimiento_puntos_cliente ON movimiento_puntos (cliente_id);
CREATE TRIGGER fijo BEFORE UPDATE OR DELETE ON movimiento_puntos FOR EACH ROW EXECUTE FUNCTION no_se_modifica();

-- venta.total ya viene con las promociones descontadas. `descuento` dice cuánto se descontó.
ALTER TABLE venta ADD COLUMN descuento bigint NOT NULL DEFAULT 0;
ALTER TABLE venta_item ADD COLUMN descuento bigint NOT NULL DEFAULT 0;
ALTER TABLE venta_item ADD COLUMN promocion_id int REFERENCES promocion;
-- Costo al momento de vender, para conocer el margen aunque después cambie.
ALTER TABLE venta_item ADD COLUMN costo bigint NOT NULL DEFAULT 0;
UPDATE venta_item i SET costo = p.costo FROM producto p WHERE p.id = i.producto_id;
ALTER TABLE venta_pago DROP CONSTRAINT venta_pago_medio_check;
ALTER TABLE venta_pago ADD CONSTRAINT venta_pago_medio_check
  CHECK (medio IN ('efectivo', 'debito', 'credito', 'transferencia', 'cuenta', 'puntos'));

-- ---------- Encargos: se preparan, se controlan y se retiran ----------

CREATE TABLE encargo (
  id serial PRIMARY KEY,
  codigo text NOT NULL UNIQUE,
  sucursal_id int NOT NULL REFERENCES sucursal,
  cliente_id int REFERENCES cliente,
  nombre text NOT NULL,
  telefono text NOT NULL DEFAULT '',
  canal text NOT NULL CHECK (canal IN ('mostrador', 'telefono', 'whatsapp', 'tratamiento')),
  nota text NOT NULL DEFAULT '',
  estado text NOT NULL DEFAULT 'nuevo' CHECK (estado IN ('nuevo', 'preparando', 'listo', 'entregado', 'cancelado')),
  creado timestamptz NOT NULL,
  prometido timestamptz NOT NULL,
  listo timestamptz,
  controlo_id int REFERENCES usuario,
  venta_id int REFERENCES venta
);
CREATE INDEX encargo_abierto ON encargo (sucursal_id, estado);
CREATE TABLE encargo_item (
  encargo_id int NOT NULL REFERENCES encargo,
  producto_id int NOT NULL REFERENCES producto,
  cantidad int NOT NULL CHECK (cantidad > 0),
  controlado int NOT NULL DEFAULT 0 CHECK (controlado BETWEEN 0 AND cantidad),
  PRIMARY KEY (encargo_id, producto_id)
);
-- Lo que está en una bolsa esperando a su dueño no se le vende a otro.
CREATE VIEW reservado AS
  SELECT e.sucursal_id, i.producto_id, sum(i.cantidad)::int AS cantidad
  FROM encargo e JOIN encargo_item i ON i.encargo_id = e.id
  WHERE e.estado IN ('preparando', 'listo') GROUP BY 1, 2;

-- ---------- Tratamientos ----------

CREATE TABLE tratamiento (
  id serial PRIMARY KEY,
  cliente_id int NOT NULL REFERENCES cliente,
  producto_id int NOT NULL REFERENCES producto,
  por_dia numeric(5, 2) NOT NULL CHECK (por_dia > 0),
  desde date NOT NULL,
  activo boolean NOT NULL DEFAULT true,
  avisado timestamptz,
  UNIQUE (cliente_id, producto_id)
);

-- ---------- Agenda de servicios ----------

CREATE TABLE servicio (
  id serial PRIMARY KEY,
  nombre text NOT NULL UNIQUE,
  minutos int NOT NULL CHECK (minutos BETWEEN 5 AND 120),
  precio bigint NOT NULL CHECK (precio >= 0)
);
CREATE TABLE cita (
  id serial PRIMARY KEY,
  sucursal_id int NOT NULL REFERENCES sucursal,
  servicio_id int NOT NULL REFERENCES servicio,
  cliente_id int REFERENCES cliente,
  nombre text NOT NULL,
  telefono text NOT NULL DEFAULT '',
  inicio timestamptz NOT NULL,
  fin timestamptz NOT NULL,
  estado text NOT NULL DEFAULT 'reservada' CHECK (estado IN ('reservada', 'atendida', 'ausente', 'cancelada')),
  nota text NOT NULL DEFAULT ''
);
CREATE INDEX cita_inicio ON cita (sucursal_id, inicio);
ALTER TABLE movimiento_caja DROP CONSTRAINT movimiento_caja_tipo_check;
ALTER TABLE movimiento_caja ADD CONSTRAINT movimiento_caja_tipo_check
  CHECK (tipo IN ('venta', 'anulacion', 'retiro', 'gasto', 'ingreso', 'cobro_cuenta', 'servicio'));
