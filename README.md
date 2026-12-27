# Farnexo

Gestión de una farmacia argentina, con las herramientas de una cadena: ventas con obra social, encargos para retirar, dos sucursales, turnos de caja, stock por lote, tratamientos crónicos, agenda y reportes.

**[Probala en línea](https://farnexo.vercel.app)**, sin instalar nada. Los datos son inventados, los comparten todos los que entran y se renuevan cada día. Si el servidor estaba en reposo, la primera visita puede tardar un minuto o dos.

![Inicio: ventas, lo que hay para hacer y los últimos siete días](docs/capturas/inicio.png)

| Vender | En el celular |
|---|---|
| ![Venta con lo que cubre y lo que paga cada producto](docs/capturas/vender.png) | ![Carrito en el celular](docs/capturas/celular-vender.png) |

**Todavía no sirve para dispensar medicamentos reales:** la validación de obras sociales y la factura son simuladas. [Qué falta](#qué-falta-para-usarla-en-una-farmacia). En la demo, las personas, los laboratorios, las droguerías, las obras sociales, los precios y los porcentajes son inventados.

## Probarla en tu computadora

Necesitás [Node.js](https://nodejs.org) 22.18 o más nuevo. No hace falta instalar PostgreSQL.

```bash
git clone https://github.com/AgustinLuconi/Farnexo.git
cd Farnexo
npm install
npm run dev
```

Abrí `http://localhost:5173`. Se entra con `titular`, `farmaceutico`, `caja` o `norte` (otra sucursal), y la clave `farmacia`.

Para usar un PostgreSQL propio, corré `docker compose up -d`, copiá `.env.example` como `.env` y activá `DATABASE_URL`.

| Comando | Qué hace |
|---|---|
| `npm run dev` | Servidor y web, con recarga al guardar |
| `npm test` | Todas las pruebas, con la base en memoria |
| `npm run simular -- --dias=5 --semilla=1` | Diez personas trabajando a la vez en las dos sucursales, y 22 cuentas que tienen que cerrar cada día |
| `npm run tipos` | Revisa los tipos |
| `npm run build` y `npm start` | Versión final, todo en el puerto 3000 |
| `npm run demo` | Arma en `dist/demo` la versión que corre entera en el navegador y guarda los cambios ahí |

Para correr las pruebas contra PostgreSQL, definí `DATABASE_URL_PRUEBAS` con una base aparte: **se borra en cada corrida**.

## Qué hace

**La base:** turnos de caja, obras sociales, proveedores, clientes y stock.

**Para el trabajo diario de una farmacia argentina:**

1. **Control de receta antes de vender:** una receta vencida, repetida o sin validar termina en un débito.
2. **Presentaciones y débitos:** muestra cuánto falta cobrar y qué se puede volver a presentar.
3. **Lotes y vencimientos:** sale primero lo que vence antes, y lo vencido no se vende.
4. **Pedido sugerido y faltantes:** reemplaza la planilla a mano y evita pedir dos veces lo mismo.
5. **Equivalentes:** misma droga, concentración y forma, del más barato al más caro.
6. **Libros:** el recetario y el de control se completan solos y no se pueden modificar.
7. **Cuenta corriente:** fiado con límite por cliente.
8. **Precios por laboratorio:** muestra cómo quedan antes de aplicar, y guarda el historial.

**Lo que usan las grandes cadenas:**

1. **Encargos:** el cliente pide antes y retira con un código corto. Lo que se prepara queda reservado.
2. **Control por escaneo:** cada envase se lee antes de cerrar la bolsa, y uno equivocado se rechaza.
3. **Sucursales:** cada una con su stock, su caja y sus libros. En la venta se ve si otra tiene lo que falta, y se puede traer.
4. **Tratamientos:** calcula cuándo se queda sin medicación cada cliente crónico, para avisarle antes.
5. **Club y promociones:** puntos y descuentos que se aplican solos, únicamente en venta libre.
6. **Agenda:** horarios para vacunas, presión e inyectables, sin que dos citas se pisen.
7. **Reportes:** ventas, margen, horas pico y plata parada en el estante, por sucursal o de toda la cadena.
8. **Mostrador rápido:** ventas en espera, productos frecuentes, billetes sugeridos y un buscador general.

**Para empezar de cero:** en una base vacía, la primera persona crea su farmacia y queda como titular. Desde Configuración suma a su equipo, las cajas, las sucursales, los laboratorios y los servicios; en Obras sociales carga los planes.

La investigación, con sus fuentes, está en [docs/diseno.md](docs/diseno.md).

## Cómo está hecha

```
src/compartido   Reglas del negocio y formas de los datos. Las usan el servidor y la web.
src/servidor     API con Hono. app.ts tiene las rutas y servicios/ lo que hace cada una.
src/web          Pantallas con React.
migraciones      La base, en SQL.
pruebas          Reglas, API y pantallas.
```

TypeScript en todo, React, Hono, PostgreSQL y SQL escrito a mano, sin ORM. Node ejecuta el TypeScript del servidor directamente, sin compilar.

Por dónde empezar a leer:

- `src/compartido/reglas.ts`: funciones cortas, sin base ni pantalla. Lo más fácil de entender y de probar.
- `src/servidor/servicios/ventas.ts`: la operación más completa. Una venta toca stock, caja, receta, cuenta y libro en una sola transacción.
- `src/servidor/servicios/encargos.ts`: un flujo por estados, corto y fácil de seguir.
- `src/web/pantallas/Vender.tsx`: la pantalla más completa. En el celular va por pasos.

Decisiones de diseño:

- **La plata va en centavos enteros.** Con decimales, los redondeos terminan sin cerrar.
- **El stock no se guarda: se suma.** Cada entrada y salida es un movimiento, y un disparador de la base impide modificarlos o borrarlos.
- **Dos cajas no pueden vender la misma última unidad.** La venta bloquea los productos hasta terminar, siempre en el mismo orden para no trabarse.
- **Tocar "Cobrar" dos veces registra una sola venta.** La pantalla genera una clave única por venta.
- **El cierre de caja es a ciegas.** Si no coincide, avisa sin decir cuánto falta.
- **Lo reservado no se guarda: se calcula.** Sale de los encargos en preparación o listos, así no puede quedar desactualizado.
- **La base cambia con migraciones.** `002_cadena.sql` suma las sucursales sin perder datos, y hay una prueba que lo comprueba con una base de la versión anterior.
- **La demo corre la misma API en el navegador.** `app.ts` recibe la base desde afuera, así que da igual si es PostgreSQL o PGlite. `guardado.ts` copia la base al navegador después de cada cambio.
- **Una farmacia nueva se crea con un código.** Aparece en los registros del servidor, para que un desconocido que encuentre la dirección no se quede con ella.
- **Siempre queda un titular.** Nadie se quita el permiso a sí mismo, y dos titulares que se lo quitan a la vez no lo logran los dos.

## Cómo se probó

- **Pruebas:** reglas, API y pantallas, en memoria y con PostgreSQL.
- **Simulación** (`pruebas/simulacion.ts`): ventas, encargos, envíos, conteos, devoluciones y anulaciones al azar, con gente que se cruza y se equivoca. Todo pasa por la API.
- **Controles** (`pruebas/controles.ts`): 22 consultas que buscan descuadres de stock, caja, puntos, libros y recetas.
- **Usos raros** (`pruebas/limites.test.ts`): dos cajas con el mismo cliente, dos dispositivos en distintas sucursales y datos rotos en cada campo.
- **Volumen:** con un año inventado de 60.000 ventas en PostgreSQL, una venta de tres productos tardó unos 20 ms en el servidor y el reporte anual de la cadena, 0,6 segundos.

Esas pruebas encontraron seis fallas, ya corregidas. La más interesante: dos cajas atendiendo al mismo cliente podían trabarse entre sí. Se resolvió con un bloqueo más liviano (`FOR NO KEY UPDATE`) y un reintento automático.

## Qué está simulado

| Qué | Dónde | Para hacerlo real |
|---|---|---|
| Validador de obras sociales y token del paciente | `src/servidor/simulados/validador.ts` | Convenio y credenciales de cada validador |
| Factura y CAE de ARCA | `src/servidor/simulados/facturador.ts` | CUIT, certificado digital y punto de venta |

Los pedidos no se envían a la droguería: se marcan como enviados. Los avisos a clientes tampoco se envían: la aplicación arma el mensaje y vos lo mandás. El mensaje de un tratamiento no nombra el medicamento. Con los datos de prueba, el control de encargos ofrece simular la lectura del código de barras.

## Qué falta para usarla en una farmacia

Casi todo depende de trámites y convenios de cada farmacia:

1. **Factura electrónica de ARCA:** certificado digital y punto de venta. Se conecta en `simulados/facturador.ts`. También faltan las notas de crédito.
2. **Validación de recetas:** convenio y credenciales con cada validador. Se conecta en `simulados/validador.ts`.
3. **Trazabilidad de ANMAT:** no está hecha.
4. **Libros:** los de la aplicación no reemplazan a los habilitados por la autoridad sanitaria.
5. **Datos personales y de salud:** revisar con un profesional qué exige la ley, y tener copias de seguridad de la base que se hayan probado recuperar.

Tampoco incluye medicamentos fraccionados ni recetarios en papel.

## Publicarla

Límites leídos entre el 23 y el 27/12/2026 en la documentación de cada servicio. Cambian seguido.

| Opción | Gratis | Qué necesitás |
|---|---|---|
| **[Railway](https://docs.railway.com/pricing/free-plan)** | US$ 5 de uso por mes. Un proyecto con hasta 3 servicios y la base incluida (0,5 GB). Se duerme sin uso y despierta con la próxima visita | Una cuenta y el código en GitHub. Sin tarjeta |
| **Vercel, [Render](https://render.com/docs/free) y [Neon](https://neon.com/docs/introduction/plans)** | Render: 750 horas por mes. Se duerme a los 15 minutos y tarda cerca de un minuto en despertar. Neon da 1 GB por proyecto | Tres cuentas y el código en GitHub |
| **Render solo** | Igual, pero su base gratis vence a los 30 días | Una cuenta. Sirve para una prueba corta |

### La demo en GitHub Pages

Es la que corre entera en el navegador, gratis y sin servidor. Se activa una sola vez: en el repositorio, **Settings**, **Pages**, y en **Source** elegí **GitHub Actions**. Desde ahí se actualiza con cada cambio en `main`. Para publicarla en el momento, en **Actions** abrí **Publicar la demo** y tocá **Run workflow**.

### Con servidor: Vercel, Render y Neon

La web va en Vercel, la API en Render y la base en Neon. Vercel reenvía `/api` a Render, así que el navegador ve un solo dominio y la sesión funciona sin configurar nada más. Hacelo en este orden:

1. **Neon:** creá un proyecto en la región **AWS US East 1 (N. Virginia)**. En **Connect**, apagá **Connection pooling** y copiá la dirección. Es la conexión directa, la que necesitan las migraciones.
2. **Render:** **New**, **Blueprint**, y elegí este repositorio. Lee [`render.yaml`](render.yaml) y te pide `DATABASE_URL`: pegá la de Neon. Cuando los registros digan «Listo para usar», copiá la dirección del servicio, por ejemplo `https://farnexo-api.onrender.com`.
3. **Vercel:** en [`vercel.json`](vercel.json), poné en `destination` la dirección de tu servicio de Render. Después **Add New**, **Project**, y elegí tu repositorio. No hace falta cargar ninguna variable.

`render.yaml` deja una **demo**: con `DATOS_EJEMPLO=renovar`, la primera visita de cada día **borra toda la base** y vuelve a cargar los datos inventados. **No lo uses con datos que quieras conservar.**

En el plan gratis Render se duerme a los 15 minutos sin visitas y tarda cerca de un minuto en despertar. La primera visita del día tarda más, porque recarga los datos. Mientras tanto la web muestra que está esperando y entra sola.

### Con servidor: todo en Railway

1. Hacé un fork de este repositorio.
2. Creá un proyecto desde tu fork y agregale una base PostgreSQL.
3. En las variables del servicio cargá `DATABASE_URL` con el valor `${{Postgres.DATABASE_URL}}`, `NODE_ENV` con `production` y, si es una demo, `DATOS_EJEMPLO` con `renovar`.
4. Generá un dominio público.

### Una farmacia propia

Igual que arriba, pero **sin** `DATOS_EJEMPLO` y con `CODIGO_INSTALACION`, un texto largo que elijas vos. En Render, sacá `DATOS_EJEMPLO` de `render.yaml` antes de crear el servicio. Al abrir la aplicación por primera vez te pide el código para crear la farmacia. Si no lo definís, el servidor inventa uno y lo muestra en sus registros. Usá planes que no borren la base, no se duerman y hagan copias de seguridad.
