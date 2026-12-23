# Investigación y diseño

Lo que se leyó antes de programar y las decisiones que salieron de ahí. Cómo quedó hecha la aplicación está en el [README](../README.md).
Proyecto de práctica: no está certificado ni sirve para dispensar medicamentos reales.

## 1. Lo que muestra la investigación

Páginas leídas el 23/12/2026 (algunas en copia guardada de días o semanas antes).

| Hecho | Qué implica para la aplicación | Fuente |
|---|---|---|
| Desde el 1/1/2027 el troquel deja de acreditar la entrega. Hay que validar y registrar cada dispensa en forma digital y anotar el documento de quien retira | La venta con receta guarda validación, token (simulado) y DNI de quien retira. No se diseña alrededor del troquel | [Res. 638/2026](https://www.boletinoficial.gob.ar/detalleAviso/primera/342821/20260605), [Infobae](https://www.infobae.com/salud/ciencia/2026/12/02/adios-al-troquel-desde-el-1-de-enero-cambiara-el-sistema-para-retirar-medicamentos-en-las-farmacias/) |
| La receta es electrónica y lleva un código único (CUIR). Hay libro recetario digital para receta archivada y venta restringida | Campo CUIR único y libro recetario que se completa solo | [Res. 2214/2025](https://www.argentina.gob.ar/normativa/nacional/norma-415349/texto) |
| Cuatro condiciones de venta: libre, bajo receta, bajo receta archivada y legalmente restringida. Las dos últimas se conservan al menos 3 años y los asientos no se alteran | La condición de venta define qué exige el mostrador. El libro no se edita: se corrige con otro asiento | [Ley 17.565](https://www.mendoza.gov.ar/wp-content/uploads/sites/7/2021/09/Ley-17565-texto-ordenado.pdf) |
| Si el médico sugiere una marca, a pedido del cliente se reemplaza por una más barata con igual droga, concentración, forma y cantidad similar | Buscador de equivalentes ordenado por precio | [Decreto 63/2024](https://www.argentina.gob.ar/normativa/nacional/396144/texto) |
| Ejemplo de norma de una obra social: receta válida 30 días, máximo 2 productos, presentación mensual por plan, 30 días para presentar, 3 meses para refacturar. Debita recetas vencidas, duplicadas o sin validar | Reglas por plan y control de la receta antes de vender | [Norma OSECAC, 11/2024](https://colfarma.org.ar/wp-content/uploads/OSECAC-–-Norma-vigente-Noviembre-2024-4.pdf) |
| Las recetas electrónicas de PAMI vencen a los 30 días | Aviso de receta vencida | [Perfil](https://www.perfil.com/noticias/economia/recetas-pami-psicofarmacos-cronicos-requisitos-obligatorios-retirar-medicamentos-farmacias-a35.phtml) |
| Las obras sociales pagan con atraso | Seguimiento de lo presentado, cobrado y debitado | [Memoria del Colegio de CABA 2026](https://cofybcf.org.ar/descargas/memoria-balance/memoria_farma_2026.pdf) |
| Una farmacia relevada recibe dos entregas diarias de tres droguerías, anota faltantes a mano, pide sin mirar el stock y se sobrestockea | Faltantes y pedido sugerido, un solo pedido abierto por droguería | [Relevamiento UNT](https://face.unt.edu.ar/web/iadmin/wp-content/uploads/sites/2/2024/05/PP-31_compressed.pdf) |
| Otra registra caja y stock a mano, sin lotes ni vencimientos | Arqueo por turno, lotes y mínimos | [Relevamiento UNT 2](https://face.unt.edu.ar/web/iadmin/wp-content/uploads/sites/2/2024/05/P93-RelevamientoEvaluacion-y-seleccion-de-un-Software-tipo-ERP-de-Gestion-en-una-Farmacia.pdf) |
| Vencimiento mes/año = último día del mes. Se dispensa primero el lote más viejo. Conviene acordar devoluciones con el proveedor | Reglas de vencimiento y devolución | [CIME, UNC](https://cime.fcq.unc.edu.ar/wp-content/uploads/2021/10/Informe-CIME-VtoMtos-v.2021-v.final_.pdf) |
| El comprador se identifica desde $10.000.000 | Umbral configurable en el comprobante simulado | [RG 5824/2026](https://www.argentina.gob.ar/normativa/nacional/norma-423160/texto) |
| Winfarma ofrece búsqueda por droga, equivalencias, liquidación, cuentas corrientes y varias terminales | Piso de lo que se espera de un sistema así | [Alfabeta](https://www.alfabeta.net/productos/winfarma-ar.jsp) |

Sin confirmar: normas actuales de OSEP y otras reglas propias de Mendoza, IVA de medicamentos, márgenes y plazos de devolución de cada droguería, qué debe informar una farmacia a la trazabilidad de ANMAT. En la aplicación irán como configuración o datos de ejemplo.

## 2. Funciones

Pedidas: turnos de caja, obras sociales, proveedores, clientes, stock.

Agregadas y por qué:

1. **Control de receta antes de vender:** evita débitos por receta vencida, repetida o sin validar.
2. **Presentación mensual y débitos:** muestra cuánto debe cada obra social y qué se puede refacturar.
3. **Lotes y vencimientos:** evita vender vencidos y avisa a tiempo para devolver.
4. **Pedido sugerido y faltantes:** reemplaza la planilla a mano.
5. **Equivalentes por droga:** permite ofrecer la opción más barata.
6. **Libro recetario digital:** se completa con cada venta que lo exige.
7. **Cuenta corriente de clientes:** cubre el fiado habitual con un límite.
8. **Actualización de precios por laboratorio:** cambia muchos precios juntos y guarda el historial.

### Lo que se sumó de las grandes cadenas

Páginas leídas el 23/12/2026.

| Cómo trabajan | Qué se hizo acá | Fuente |
|---|---|---|
| Farmacity tiene más de 350 sucursales. El retiro en tienda es la opción más elegida, con personal preparado para armar pedidos más rápido | Tablero de encargos con hora prometida, reserva de stock y código de retiro | [Google, sobre Farmacity](https://blog.google/intl/es-419/actualizaciones-de-producto/informacion/el-cliente-en-el-centro-las-claves-de-la-transformacion-digital-de-farmacity/) |
| En su aplicación la receta queda en el perfil, un farmacéutico la valida, y se retira con un QR sin hacer fila | El encargo listo abre la venta ya cargada, con cliente y productos | [App de Farmacity](https://www.farmacity.com/app-farmacity) |
| Ofrece vacunas e inyectables en gabinetes, con turno por internet, y descuentos por fidelidad | Agenda con un gabinete por sucursal, club de puntos y promociones | [Salud y farmacia](https://www.farmacity.com/salud-y-farmacia) |
| Anunció avisos de recompra | Tratamientos con fecha de finalización y mensaje para copiar | [SaludNews24](https://www.saludnews24.com/noticia/salud/farmacity-digitaliza-la-experiencia-en-farmacia-con-el-lanzamiento-de-su-nueva-app) |
| RD Saúde (Brasil) entregó o dejó listo en una hora el 97 % de los pedidos digitales. Tiene 2,5 millones de clientes con recordatorios | Plazo visible en cada encargo, y aviso de atraso | [Informe 2025](https://rdsaude.com.br/wp-content/uploads/2026/07/RD_Saude_RS2025_EN04-00.pdf) (leído en parte) |
| Walgreens avisa antes de que se termine la medicación y cuando un pedido no se retira | «Para hacer hoy» junta los tratamientos por terminar y los encargos sin retirar | [Presentación de Walgreens](https://pqa.memberclicks.net/assets/meetingpdf/Walgreens_Adherence_Summary.pdf) |
| PioneerRx separa el trabajo en estaciones y controla cada envase con el lector | Estados del encargo y doble control por escaneo | [PioneerRx](https://pioneerrx.com/blog/all-in-a-days-workflow-the-art-of-a-customizable-workflow) |
| Los sistemas argentinos para cadenas manejan sucursales y envíos entre ellas | Stock, caja y libros por sucursal, y transferencias con los lotes que viajan | [Zafiro](https://www.zafirofarmacias.com.ar/software-para-cadenas-de-farmacias--news--8-127) |
| Un buen punto de venta deja a mano lo frecuente y muestra el stock de otros locales y los datos del cliente | Productos frecuentes, stock de otras sucursales y puntos en la misma venta | [Shopify](https://www.shopify.com/blog/pos-ui) |

Decisiones propias: las promociones y los puntos valen solo en venta libre, para no incentivar el consumo de medicamentos con receta. Entre varias promociones se aplica la que más conviene, sin sumarlas. Un punto vale $ 1, y lo que se paga con puntos no suma puntos.

Quedaron afuera: aplicación para el cliente, venta por internet, envíos a domicilio y robot de estantería.

Simulado y rotulado así en pantalla: validador de obras sociales, token del paciente y factura de ARCA. La trazabilidad de ANMAT quedó afuera: no se pudo confirmar qué tiene que informar una farmacia.

## 3. Datos

Las tablas están en [migraciones](../migraciones), con comentarios: `001_inicial.sql` es la primera versión y `002_cadena.sql` suma lo de las cadenas. Tres ideas las ordenan: la plata va en centavos enteros, la existencia se calcula sumando movimientos por lote, y los movimientos y los libros solo se agregan.

## 4. Flujos

**Venta con obra social:** turno abierto → productos → receta y plan → control de reglas → validación simulada → cobertura y copago → cobro → en una sola operación: baja lotes, suma a la caja, deja la receta lista para presentar y escribe el libro si corresponde.

**Encargo:** anotar productos y plazo → empezar a preparar reserva el stock → leer cada envase → listo, con quién controló → avisar → entregar abre la venta cargada → cobrar lo cierra.

**Envío entre sucursales:** una pide → la otra despacha, y bajan sus lotes → la primera recibe, y entran esos mismos lotes.

**Turno:** abrir con fondo → ventas, retiros y gastos → contar billetes sin ver el esperado → diferencia con motivo → cierre que no se modifica.

**Compra:** faltantes y mínimos → pedido sugerido → envío → recepción con lote y vencimiento → control contra lo pedido → entra al stock y a la deuda con el proveedor.

**Presentación:** recetas del período por plan → cierre → cobro → débitos con motivo → refacturación.

**Anulación:** devuelve los mismos lotes y revierte caja y receta con movimientos nuevos.

## 5. Stock

- La existencia sale de sumar movimientos por lote.
- Se vende primero el lote que vence antes. Un lote vencido no se puede vender.
- Aviso a 90 días del vencimiento (configurable) y apartado para devolver.
- Punto de pedido = venta diaria promedio de 30 días × días de demora + reserva.
- Cantidad sugerida = objetivo − disponible − lo que ya está en camino.
- Ejemplo: 4 por día, demora de 1 día, reserva 8 → pide al llegar a 12. Con objetivo de 40, 5 disponibles y 6 en camino, sugiere 29.
- Conteo por estante: la diferencia entra como ajuste con motivo.

## 6. Pantallas

Arriba, una tira verde con la sucursal y la persona, y debajo el buscador general. En la computadora sigue una fila de secciones: el mostrador a la vista y Stock, Clientes y Gestión desplegables. En el teléfono, una barra inferior con Inicio, Encargos, Vender en el centro, Stock y Más.

- **Vender** entra en una sola pantalla en la computadora: productos a la izquierda, cliente y cobro a la derecha. En el teléfono son tres pasos con el total siempre a la vista, y si falta un dato lleva hasta él.
- **Inicio** ordena por urgencia lo que hay para hacer, y cada línea lleva a donde se resuelve.
### El lenguaje visual

La referencia es la tienda en línea de Farmacity, mirada el 23 de diciembre de 2026. Es una inspiración: el logo, el nombre, los textos y los dibujos de esta aplicación son propios, y no se usa ninguna imagen de esa tienda.

| Qué se tomó | Cómo se adaptó al mostrador |
| --- | --- |
| Tira verde y buscador grande arriba | La tira dice en qué sucursal estás, y el buscador encuentra productos, clientes, encargos y ventas |
| Ficha de producto: foto, nombre, laboratorio, etiqueta y precio fuerte | La ficha suma cómo se vende y cuánto stock queda |
| Botón verde de lado a lado para agregar | «Lo que más sale», para vender sin buscar |
| Accesos redondos en la portada | Los pendientes del día, con cuántos hay |
| Carteles amarillos con el descuento en rojo | Las promociones vigentes |
| Barra inferior con el carrito en el medio | La misma barra, con Vender en el medio |

- **El nombre es Farnexo,** de farmacia y nexo, porque la aplicación une sucursales, stock y obras sociales. El logo son dos piezas que se unen y forman la cruz.
- **Los envases están dibujados por código,** en `src/web/componentes/dibujos.tsx`. La forma sale del tipo de producto, el color sale del nombre y la marca va impresa. Un producto nuevo ya tiene su dibujo.
- **Los colores tienen trabajo.** Verde es acción. Rojo es oferta o algo que no puede esperar. Naranja es el club y los avisos. Amarillo es solo para carteles de promoción. Los estados siempre llevan texto.
- **La letra es Roboto,** angosta en los rótulos cortos. Los números tienen el mismo ancho, para comparar precios.
- **No hay animaciones.** Hay modo claro y oscuro, según el teléfono.

## 7. Tecnologías

React con servidor: React y TypeScript en la pantalla, Node con Hono en el servidor y PostgreSQL para los datos. La alternativa era React sin servidor, más simple de publicar pero sin mostrar trabajo de servidor ni de base de datos.
