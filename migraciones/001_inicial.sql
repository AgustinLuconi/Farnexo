-- Importes en centavos (bigint). Fechas sin hora en date, momentos en timestamptz.

CREATE TABLE usuario (
  id serial PRIMARY KEY,
  nombre text NOT NULL,
  usuario text NOT NULL UNIQUE,
  clave_hash text NOT NULL,
  rol text NOT NULL CHECK (rol IN ('titular', 'farmaceutico', 'cajero')),
  activo boolean NOT NULL DEFAULT true
);

CREATE TABLE sesion (
  token_hash text PRIMARY KEY,
  usuario_id int NOT NULL REFERENCES usuario,
  vence timestamptz NOT NULL
);

CREATE TABLE configuracion (
  id int PRIMARY KEY CHECK (id = 1),
  dias_aviso_vencimiento int NOT NULL,
  dias_promedio int NOT NULL,
  monto_identificar bigint NOT NULL
);

-- Numeración sin huecos para comprobantes y libros.
CREATE TABLE contador (nombre text PRIMARY KEY, valor int NOT NULL DEFAULT 0);

-- ---------- Productos y stock ----------

CREATE TABLE laboratorio (id serial PRIMARY KEY, nombre text NOT NULL UNIQUE);

CREATE TABLE proveedor (
  id serial PRIMARY KEY,
  nombre text NOT NULL,
  cuit text NOT NULL UNIQUE,
  telefono text NOT NULL DEFAULT '',
  dias_entrega int NOT NULL CHECK (dias_entrega >= 0),
  dias_devolucion int NOT NULL CHECK (dias_devolucion >= 0)
);

CREATE TABLE producto (
  id serial PRIMARY KEY,
  codigo_barras text NOT NULL UNIQUE,
  nombre text NOT NULL,
  droga text NOT NULL,
  concentracion text NOT NULL DEFAULT '',
  forma text NOT NULL DEFAULT '',
  unidades int NOT NULL CHECK (unidades > 0),
  laboratorio_id int NOT NULL REFERENCES laboratorio,
  proveedor_id int NOT NULL REFERENCES proveedor,
  condicion text NOT NULL CHECK (condicion IN ('libre', 'receta', 'archivada', 'restringida')),
  cronico boolean NOT NULL DEFAULT false,
  precio bigint NOT NULL CHECK (precio > 0),
  costo bigint NOT NULL CHECK (costo >= 0),
  reserva int NOT NULL DEFAULT 0 CHECK (reserva >= 0),
  objetivo int NOT NULL DEFAULT 0 CHECK (objetivo >= 0)
);
CREATE INDEX producto_droga ON producto (lower(droga));

CREATE TABLE precio_historial (
  id serial PRIMARY KEY,
  producto_id int NOT NULL REFERENCES producto,
  anterior bigint NOT NULL,
  nuevo bigint NOT NULL,
  motivo text NOT NULL,
  usuario_id int NOT NULL REFERENCES usuario,
  creado timestamptz NOT NULL
);

CREATE TABLE lote (
  id serial PRIMARY KEY,
  producto_id int NOT NULL REFERENCES producto,
  numero text NOT NULL,
  vencimiento date NOT NULL,
  apartado boolean NOT NULL DEFAULT false,
  UNIQUE (producto_id, numero, vencimiento)
);

-- ---------- Obras sociales y clientes ----------

CREATE TABLE obra_social (id serial PRIMARY KEY, nombre text NOT NULL UNIQUE);

CREATE TABLE plan (
  id serial PRIMARY KEY,
  obra_social_id int NOT NULL REFERENCES obra_social,
  nombre text NOT NULL,
  cobertura int NOT NULL CHECK (cobertura BETWEEN 0 AND 100),
  cobertura_cronica int NOT NULL CHECK (cobertura_cronica BETWEEN 0 AND 100),
  dias_validez int NOT NULL,
  max_productos int NOT NULL,
  max_envases int NOT NULL,
  dias_presentar int NOT NULL,
  pide_token boolean NOT NULL,
  UNIQUE (obra_social_id, nombre)
);

CREATE TABLE cliente (
  id serial PRIMARY KEY,
  nombre text NOT NULL,
  dni text NOT NULL UNIQUE,
  telefono text NOT NULL DEFAULT '',
  limite_credito bigint NOT NULL DEFAULT 0 CHECK (limite_credito >= 0)
);

CREATE TABLE afiliacion (
  cliente_id int NOT NULL REFERENCES cliente,
  plan_id int NOT NULL REFERENCES plan,
  numero text NOT NULL,
  PRIMARY KEY (cliente_id, plan_id)
);

-- ---------- Caja ----------

CREATE TABLE caja (id serial PRIMARY KEY, nombre text NOT NULL UNIQUE);

CREATE TABLE turno (
  id serial PRIMARY KEY,
  caja_id int NOT NULL REFERENCES caja,
  usuario_id int NOT NULL REFERENCES usuario,
  fondo bigint NOT NULL CHECK (fondo >= 0),
  abierto timestamptz NOT NULL,
  cerrado timestamptz,
  contado bigint,
  esperado bigint,
  diferencia bigint GENERATED ALWAYS AS (contado - esperado) STORED,
  motivo text NOT NULL DEFAULT '',
  billetes jsonb,
  CHECK ((cerrado IS NULL) = (contado IS NULL)),
  CHECK ((cerrado IS NULL) = (esperado IS NULL))
);
CREATE UNIQUE INDEX turno_abierto_por_caja ON turno (caja_id) WHERE cerrado IS NULL;
CREATE UNIQUE INDEX turno_abierto_por_usuario ON turno (usuario_id) WHERE cerrado IS NULL;

-- ---------- Ventas y recetas ----------

CREATE TABLE venta (
  id serial PRIMARY KEY,
  clave uuid NOT NULL UNIQUE,
  numero int NOT NULL UNIQUE,
  turno_id int NOT NULL REFERENCES turno,
  usuario_id int NOT NULL REFERENCES usuario,
  cliente_id int REFERENCES cliente,
  total bigint NOT NULL,
  cobertura bigint NOT NULL,
  a_cargo bigint NOT NULL,
  cae_simulado text NOT NULL,
  estado text NOT NULL DEFAULT 'emitida' CHECK (estado IN ('emitida', 'anulada')),
  motivo_anulacion text NOT NULL DEFAULT '',
  creado timestamptz NOT NULL,
  CHECK (total = cobertura + a_cargo)
);
CREATE INDEX venta_creado ON venta (creado);

CREATE TABLE venta_item (
  id serial PRIMARY KEY,
  venta_id int NOT NULL REFERENCES venta,
  producto_id int NOT NULL REFERENCES producto,
  cantidad int NOT NULL CHECK (cantidad > 0),
  precio bigint NOT NULL,
  cobertura_pct int NOT NULL,
  cobertura bigint NOT NULL
);
CREATE INDEX venta_item_venta ON venta_item (venta_id);

CREATE TABLE venta_pago (
  venta_id int NOT NULL REFERENCES venta,
  medio text NOT NULL CHECK (medio IN ('efectivo', 'debito', 'credito', 'transferencia', 'cuenta')),
  importe bigint NOT NULL CHECK (importe > 0),
  PRIMARY KEY (venta_id, medio)
);

CREATE TABLE receta (
  id serial PRIMARY KEY,
  venta_id int NOT NULL UNIQUE REFERENCES venta,
  cuir text NOT NULL,
  fecha date NOT NULL,
  medico text NOT NULL,
  matricula text NOT NULL,
  retira_nombre text NOT NULL,
  retira_dni text NOT NULL,
  plan_id int REFERENCES plan,
  afiliado text NOT NULL DEFAULT '',
  autorizacion text NOT NULL DEFAULT '',
  cobertura bigint NOT NULL,
  estado text NOT NULL CHECK (estado IN ('sin_plan', 'pendiente', 'presentada', 'cobrada', 'debitada', 'perdida', 'anulada'))
);
-- Una receta se usa una sola vez, salvo que su venta se haya anulado.
CREATE UNIQUE INDEX receta_cuir ON receta (cuir) WHERE estado <> 'anulada';
CREATE INDEX receta_estado ON receta (plan_id, estado);

CREATE TABLE presentacion (
  id serial PRIMARY KEY,
  plan_id int NOT NULL REFERENCES plan,
  total bigint NOT NULL,
  debitado bigint NOT NULL DEFAULT 0,
  creado timestamptz NOT NULL,
  cobrado timestamptz
);

CREATE TABLE presentacion_receta (
  presentacion_id int NOT NULL REFERENCES presentacion,
  receta_id int NOT NULL REFERENCES receta,
  importe bigint NOT NULL,
  motivo_debito text,
  PRIMARY KEY (presentacion_id, receta_id)
);

-- ---------- Movimientos: solo se agregan ----------

CREATE TABLE movimiento_caja (
  id serial PRIMARY KEY,
  turno_id int NOT NULL REFERENCES turno,
  tipo text NOT NULL CHECK (tipo IN ('venta', 'anulacion', 'retiro', 'gasto', 'ingreso', 'cobro_cuenta')),
  medio text NOT NULL CHECK (medio IN ('efectivo', 'debito', 'credito', 'transferencia')),
  importe bigint NOT NULL CHECK (importe <> 0),
  detalle text NOT NULL DEFAULT '',
  venta_id int REFERENCES venta,
  usuario_id int NOT NULL REFERENCES usuario,
  creado timestamptz NOT NULL
);
CREATE INDEX movimiento_caja_turno ON movimiento_caja (turno_id);

-- Positivo: el cliente debe más. Negativo: pagó.
CREATE TABLE movimiento_cliente (
  id serial PRIMARY KEY,
  cliente_id int NOT NULL REFERENCES cliente,
  importe bigint NOT NULL CHECK (importe <> 0),
  detalle text NOT NULL,
  venta_id int REFERENCES venta,
  creado timestamptz NOT NULL
);
CREATE INDEX movimiento_cliente_cliente ON movimiento_cliente (cliente_id);

CREATE TABLE pedido (
  id serial PRIMARY KEY,
  proveedor_id int NOT NULL REFERENCES proveedor,
  estado text NOT NULL DEFAULT 'borrador' CHECK (estado IN ('borrador', 'enviado', 'recibido', 'cancelado')),
  creado timestamptz NOT NULL,
  enviado timestamptz,
  cerrado timestamptz
);
-- Un solo borrador por droguería: así dos personas no piden lo mismo por separado.
CREATE UNIQUE INDEX pedido_borrador ON pedido (proveedor_id) WHERE estado = 'borrador';

CREATE TABLE pedido_item (
  pedido_id int NOT NULL REFERENCES pedido,
  producto_id int NOT NULL REFERENCES producto,
  cantidad int NOT NULL CHECK (cantidad > 0),
  recibido int NOT NULL DEFAULT 0 CHECK (recibido >= 0),
  PRIMARY KEY (pedido_id, producto_id)
);

-- Positivo: le debemos más al proveedor. Negativo: pagamos o devolvimos.
CREATE TABLE movimiento_proveedor (
  id serial PRIMARY KEY,
  proveedor_id int NOT NULL REFERENCES proveedor,
  importe bigint NOT NULL,
  detalle text NOT NULL,
  pedido_id int REFERENCES pedido,
  creado timestamptz NOT NULL
);

CREATE TABLE movimiento_stock (
  id serial PRIMARY KEY,
  lote_id int NOT NULL REFERENCES lote,
  cantidad int NOT NULL CHECK (cantidad <> 0),
  tipo text NOT NULL CHECK (tipo IN ('compra', 'venta', 'anulacion', 'ajuste', 'devolucion')),
  detalle text NOT NULL DEFAULT '',
  venta_id int REFERENCES venta,
  usuario_id int NOT NULL REFERENCES usuario,
  creado timestamptz NOT NULL
);
CREATE INDEX movimiento_stock_lote ON movimiento_stock (lote_id);
CREATE INDEX movimiento_stock_venta ON movimiento_stock (venta_id);

CREATE TABLE asiento_libro (
  id serial PRIMARY KEY,
  libro text NOT NULL CHECK (libro IN ('recetario', 'control')),
  numero int NOT NULL,
  producto_id int NOT NULL REFERENCES producto,
  lote_id int NOT NULL REFERENCES lote,
  entra int NOT NULL DEFAULT 0,
  sale int NOT NULL DEFAULT 0,
  saldo int NOT NULL,
  detalle text NOT NULL,
  receta_id int REFERENCES receta,
  usuario_id int NOT NULL REFERENCES usuario,
  creado timestamptz NOT NULL,
  UNIQUE (libro, numero)
);

CREATE FUNCTION no_se_modifica() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Los registros de % no se modifican ni se borran: se corrigen con uno nuevo', TG_TABLE_NAME;
END $$;

CREATE TRIGGER fijo BEFORE UPDATE OR DELETE ON movimiento_stock FOR EACH ROW EXECUTE FUNCTION no_se_modifica();
CREATE TRIGGER fijo BEFORE UPDATE OR DELETE ON movimiento_caja FOR EACH ROW EXECUTE FUNCTION no_se_modifica();
CREATE TRIGGER fijo BEFORE UPDATE OR DELETE ON movimiento_cliente FOR EACH ROW EXECUTE FUNCTION no_se_modifica();
CREATE TRIGGER fijo BEFORE UPDATE OR DELETE ON movimiento_proveedor FOR EACH ROW EXECUTE FUNCTION no_se_modifica();
CREATE TRIGGER fijo BEFORE UPDATE OR DELETE ON asiento_libro FOR EACH ROW EXECUTE FUNCTION no_se_modifica();

-- La existencia no se guarda: se calcula sumando los movimientos de cada lote.
CREATE VIEW existencia AS
  SELECT l.id AS lote_id, l.producto_id, l.numero, l.vencimiento, l.apartado,
         coalesce(sum(m.cantidad), 0)::int AS cantidad
  FROM lote l LEFT JOIN movimiento_stock m ON m.lote_id = l.id
  GROUP BY l.id;
