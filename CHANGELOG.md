# Changelog

Todos los cambios notables de este proyecto se documentan en este archivo.

Basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y [Semantic Versioning](https://semver.org/lang/es/).


# [1.5.0](https://github.com/yordo81/tiendaMiBarrio-mysql/compare/v1.4.0...v1.5.0) (2026-12-08)


### Bug Fixes

* **auth:** redirigir al login cuando expira la sesión ([99a55b8](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/99a55b8eeb9d17763719a8461e0314972091143e))
* **catalogo:** no romper la portada cuando falla el catálogo ([43004b2](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/43004b2efa51a3fcd928a4c00040fc65f9402341))
* **db:** schema.sql re-ejecutable sin duplicar la FK de pos ([19ba03d](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/19ba03d1c16497a7859689800686a6d2abe97066))


### Features

* **monedas:** borrar solo monedas sin movimientos y reportar por moneda ([cfd5330](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/cfd5330207ed2b5ed391d5036f5410124357a09c))
* **ventas:** negociar el precio también en las ventas a crédito ([83e08bb](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/83e08bbcbb6ac3e9e9b7d4cb8d542c87a957c11a))

# [1.4.0](https://github.com/yordo81/tiendaMiBarrio-mysql/compare/v1.3.0...v1.4.0) (2026-11-20)


### Bug Fixes

* **compras:** desajuste de placeholders en los INSERT con la nueva columna unit ([05f1036](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/05f10367ac7cf43caa5a8f9ac0231c9f1ce1b28a))
* **ventas:** no perder la fecha al editarla en el POS táctil ([828eb42](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/828eb42270e9f536f1fcaf3db1e65811eef27f7b))


### Features

* **compras:** comprar en una unidad y vender en otra (factor 037) ([26d7677](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/26d7677b5c6db9f83ddde9c913d3a99d0e016b18))
* **contabilidad:** ganancias bruta y neta por periodo y ajustes de caja negativos ([0d32d47](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/0d32d47b3a514c41ef7d025f8082037e8ca4ca16))
* **db:** columnas de moneda en gastos (migration 035 y 036) ([514becc](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/514becc23e77f379c5932256751bd203e758b3b9))
* **db:** unidades de compra y factor de conversión (migration 037) ([0e56602](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/0e566022c603480dfdbd51f47f03a4d3c2dbbe70))
* **gastos:** registrar el gasto en su propia moneda y mixto multi-moneda ([2f61528](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/2f615283fb7ec8e123d995cc4eefb62543ffb0cc))

# [1.3.0](https://github.com/yordo81/tiendaMiBarrio-mysql/compare/v1.2.1...v1.3.0) (2026-10-06)


### Bug Fixes

* **auth:** unificar TTL de sesión entre la cookie y el sello de iron-session ([bcd9c3e](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/bcd9c3e6e9b0c153db379f0bb7dedf7466393681))


### Features

* **ventas:** mostrar la moneda base en el badge de todas las ventas ([a1ae81b](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/a1ae81b9c1aaaa8d1beeeb509de1d04f71f56c7d))

## [1.2.1](https://github.com/yordo81/tiendaMiBarrio-mysql/compare/v1.2.0...v1.2.1) (2026-10-01)


### Bug Fixes

* **ventas:** permitir abonos parciales de cualquier monto en ventas a crédito ([1a2488a](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/1a2488a353b02b349594700be990f65b52275b22))

# [1.2.0](https://github.com/yordo81/tiendaMiBarrio-mysql/compare/v1.1.0...v1.2.0) (2026-09-30)


### Features

* **reportes:** ventas por turno, más vendidos y vendidos en el día con exports ([5eafb02](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/5eafb020092442ef1b7b81ef161f5c1c91729412))
* **turnos:** arqueo de cierre por moneda con el contado declarado en cada moneda física ([832572a](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/832572a79ab3f95e688cca37ae787767fc3a172a))
* **ventas:** modificar precios de una venta a crédito mientras se abona ([5939eab](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/5939eaba6126b6f380b5349cdff145f6ea8d8bdd))

# [1.1.0](https://github.com/yordo81/tiendaMiBarrio-mysql/compare/v1.0.0...v1.1.0) (2026-09-29)


### Features

* **ventas:** asistente de cobro de abonos y bloqueo por dinero faltante ([c82ba75](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/c82ba75027fdd62f8f665f34a22741471cd3c388))
* **ventas:** ofertas negociadas, cobro parcial multi-moneda y método de la venta ([66d1c74](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/66d1c74383864a15b07cc4aa1d917c122b87adc4))

# 1.0.0 (2026-09-28)


### Bug Fixes

* actualizar etiquetas de periodo en contabilidad a 'Este mes' y 'esta semana' ([b3fdc27](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/b3fdc27020722a2c637cbd81f77ef79dd305dc47))
* actualizar workflow de Docker para Node.js 24 en GitHub Actions\n\n- actions/checkout@v4 → actions/checkout@v7 (usa Node.js 24)\n- Agregar docker/login-action@v3 con secrets de Docker Hub\n- Usar docker/build-push-action@v6 con tags latest + SHA del commit ([4802ead](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/4802ead6f973812eb553ce59299e33205f7311c2))
* agregar DB_HOST, DB_PORT y DB_USER a .env.example y documentación de variables de entorno ([cb3e9a4](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/cb3e9a4525a5de19c19b4313a53fc1541a2ecb92))
* Auditoria etiqueta entidades y acciones que se mostraban en crudo - Impresora, Reservacion y Configuracion (entidades) y Creacion, Actualizacion y Confirmacion (acciones) no tenian etiqueta ni color y no eran filtrables; ademas el detalle de los cambios de Configuracion queda vacio, ahora muestra negocio y modo de operacion ([0752be3](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/0752be3064885694d56ce5ba302449699be9423b))
* **auth:** hacer la cookie de sesión compatible con HTTP plano ([5d51f51](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/5d51f5186de350472e319e267357cf70dd97ddd0))
* **auth:** mostrar la version real del proyecto en el pie de pagina del login ([784d3d1](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/784d3d1155f1dcc9ed9bd968c76d6b0e3a52d38e))
* **build:** corregir errores de tipos que bloqueaban el build de Docker ([51ca051](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/51ca05199a9eb3e3b3afe7ad5102ccc0f91712fa))
* **cache:** prevenir caché de datos dinámicos en respuestas API ([3a2df57](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/3a2df57d2ee01fdac6ac5070fa0715d198b44e64))
* cambiar filtros de semana y mes de ventanas móviles a rangos calendario ([94a5235](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/94a5235f0a10cc3e6b72c9124e16d26fbabd0e46))
* **ci:** corregir Docker Login que fallaba en PRs y agregar caché de capas ([61c4b64](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/61c4b64665a76239486cf7001825ababff1ab6e1))
* **compose:** consolidar migraciones en un solo archivo y corregir despliegue Docker ([2c6bbde](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/2c6bbdec9a1b060cd7bc73332cd1c95a48647bda))
* corregir doble signo negativo en compras de inventario en contabilidad ([4547ed6](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/4547ed6cd333f774d70876d282ab574511f51958))
* corregir error 500 en el reporte de reabastecimiento al filtrar por almacén (faltaba un parámetro en la consulta) ([feccc6b](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/feccc6b22ed56445dbe0921d0676fb39a6f5a3bc))
* corregir error 500 en reabastecimiento filtrando stock cero en JS en lugar de HAVING ([699a672](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/699a6726ae983f5ce8289bf8f019aeaa910a6b42))
* corregir error de tipo en pool.on('connection') - cambiar callback por .catch() y envolver en try/catch ([e030dfd](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/e030dfdd89a34cb01671601785c52f0dabc9738b))
* corregir filtro de fechas 'hasta' para incluir todo el día (append 23:59:59) ([d6c0b00](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/d6c0b00aba1d31c93bbdd284ad4be741d01d7716))
* corregir tooltip duplicado en InfoTooltip al renderizar children personalizados ([2dd1d90](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/2dd1d9047233e74190501cd621669b8171e22075))
* corregir total de egresos y signo de compras en reporte de turnos ([f0a9ceb](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/f0a9ceb77fb63105d3845f86eb99b6938633c92d))
* **db:** corregir sintaxis inválida en MySQL 8 y hacer los esquemas re-ejecutables ([9d9c86a](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/9d9c86ac759736f34f433531d4d6f5c0961a18fa))
* **deploy:** corregir entrypoint y esquemas para despliegues nuevos ([74d502d](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/74d502dc97273485e21fce5f5b73c99fe8eabf20))
* **deploy:** detectar esquema completo de 01-schema.sql y evitar loop infinito en entrypoint ([92ac2fc](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/92ac2fcb9dfed723107244f1b28b9c02d51d25e7))
* **deploy:** usar INSERT IGNORE en el registro de migraciones y declarar depends_on en docker-compose ([089eaf1](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/089eaf11e9b0a854864953d16bdfaafee86d27c8))
* descripción de ventas en contabilidad y paginación en movimientos ([36a8115](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/36a811548db4d1e0bbcb9457a584de615ae7d697))
* disparar el evento 401 desde todas las llamadas del dashboard ([cacbbd8](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/cacbbd8913f1de98b0aece3c4d1f237efc834841))
* el filtro de fechas de Gastos comparaba hora local contra e.date en UTC - un gasto registrado de noche (p. ej. 21:30 en Cuba = 02:30 UTC del dia siguiente) desaparecia del filtro de su dia, misma clase de bug que el de las ventas moviles; la API convierte los limites locales a UTC con localToUtcDb (mismo patron que el modulo Movimientos) y el cliente compara con la fecha local del negocio (formatDate) ([e7f7085](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/e7f7085d418814634856994bf96fa0797c31056b))
* eliminar flash de tema claro/oscuro al cargar páginas ([74731c8](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/74731c8d7bd88466d763f9a3cd30c64d905bf48f))
* entrada de stock suma el stock global y se registra como 'in' - la rama 'entrada' de /api/location-movements restaba stock (stock-?) y guardaba el movimiento como 'out', invirtiendo la logica: una carga a almacen reducia el inventario global y aparecia como salida en Movimientos; ahora suma (stock+?) y registra 'Carga a almacen' como tipo 'in', y el modal de Almacenes deja de decir que el stock global se reduce ([fe73cbd](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/fe73cbd058f5e43856c208ab1caadcb1b8606baf))
* error de tipo 'Property name does not exist on type { stock: number; }' ([4688493](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/468849382855696f1383b1cbe0ae4601ba0b0537))
* filtros del modulo de movimientos - los traslados se registran como traslado_out/traslado_in y se agregan a los botones de filtro y al resumen, el filtro por numero de factura encuentra las compras (la nota del movimiento incluye Factura #...), y los filtros Desde/Hasta convierten las fechas locales a UTC porque created_at se guarda en UTC ([96bee2b](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/96bee2bc755703f51f44c50096990fb9f01a47fc))
* gastos con producto como movimiento tipo 'gasto' - se agrega 'gasto' al ENUM de location_movements.type (migracion 023 + schemas) para evitar el error de truncado, los gastos se registran con reference_id y al borrarlos se revierte el stock por reference_id (con respaldo por nota para gastos antiguos), y el modulo Almacenes muestra la etiqueta Gasto ([00ad811](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/00ad811984900f882e965b278fadea82395f418c))
* guardar image_url al crear y editar productos ([d688945](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/d6889450d4b5a44ad365d63dc42ecf441fc4063a))
* la navegacion movil oculta los modulos segun el rol - la barra movil mostraba a un vendedor Inventario, Movimientos, Compras, Almacenes, Caja, Reportes y Auditoria (la API ya devuelve 403, pero la UI los mostraba igual); ahora aplica la misma matriz de roles que el Sidebar y el vendedor solo ve Ventas ([80dde35](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/80dde356b4f3b73833bccf192469c34d825d44ea))
* las notificaciones se regeneraban en cada cambio de filtro o pagina - la pagina llamaba a /api/notifications/check-expiration dentro de fetchNotifications, asi que navegar por paginas o cambiar filtros disparaba trabajo redundante y la regeneracion de alertas; ahora solo se ejecuta al montar (la campana del Topbar ya hace polling cada 2 minutos) ([622f99d](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/622f99d643b3eb30cbc60734749fc9460354307a))
* los valores de rentabilidad ahora se ajustan al filtro de 7, 30 y 90 dias ([071ed63](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/071ed63bda257aa837d6744545f3b96fee71aa88))
* mejorar manejo de sesión expirada y errores de API ([7b964cc](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/7b964cc53531c541ef9684cec7f0185a178ee2fe))
* mejoras responsive en modales, layout y estilos globales ([0c9b192](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/0c9b192ca2df9527dddca27246cf8c9c6227991a))
* mover botones de accion arriba de las tarjetas de resumen en almacenes ([10eeb5f](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/10eeb5fcb423aa0c5573b84bfbb6e09aec532172))
* normalizar expiration_date en la API de productos - convertir cadena vacia o invalida a NULL para evitar el error de MySQL "Incorrect date value" ([4e56296](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/4e56296753aa7262c3e85d9feddd111100341406))
* ocultar productos con stock en cero en el reporte de reabastecimiento ([dcee74b](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/dcee74b587d340228917890bbb548180f379ce99))
* **productos:** borrar movimientos antes de eliminar el producto y agregar manual ([962e715](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/962e7156a83cc0dad90ec13a5d1832e950d1bdd7))
* **productos:** corregir conteo de placeholders en INSERT que bloqueaba la creación ([1e1f43c](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/1e1f43ce844b8ce3cff8d740fb706eeef6a6cd04))
* proteger acceso a localStorage en inventario para evitar error en SSR ([b2213c6](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/b2213c6a617b175832934be2b4b12df4aeff1f95))
* RBAC en la API - nuevo helper requireRole() (owner/admin/warehouse) con ForbiddenError manejado por el wrapper handle (403 limpio), aplicado a las rutas de finanzas (accounting, cash-register, expenses GET/POST, expense-categories), inventario (purchases, stock-movements, location-movements, stock-transfers, suppliers, locations, purchase-prices, upload) y reportes (todos los tipos sensibles); el sidebar ya ocultaba estos modulos por rol pero la API solo exigia autenticacion, permitiendo a un vendedor leer contabilidad o registrar compras/gastos directamente; se conservan accesibles para vendedor/bodeguero los endpoints operativos (ventas, clientes, POS, turnos, impresoras) y los reportes seller/stock_movements ([cb9ad19](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/cb9ad192a90f6bf69d78d5414d579d57ff7b4e52))
* redirigir al login automáticamente al expirar la sesión ([5026753](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/502675359f753d061fa3189c6adcf2066e68b73e))
* **reportes:** convertir ventas y pagos multi-moneda a la moneda base ([a1039ad](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/a1039adb97db7c5c0e1c434d9517bd188f80cfdb))
* se cambia la propiedad step="0.01" por step="1" ([212de8b](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/212de8b9591f4259fc004a078b0b1a458402fbcc))
* **security:** proteger Valkey con contraseña y mejorar caché ([2c61244](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/2c612440b85c01c7b6a2e678e06c2f628d5c3e30))
* ticket de venta sin id, vendedor, caja ni metodo de pago - el ticket impreso (formato navegador y ESC/POS) muestra solo negocio, fecha, cliente, productos, total, nota y agradecimiento ([b5538c6](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/b5538c606efc389240c79181f11976e2e231329b))
* tooltips cortados en tablas dentro de contenedores overflow-x-auto ([2482777](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/24827771a916a259001c2bc73542bd5f7da12254))
* **touch-pos:** categorías no filtraban productos al hacer clic ([bf8083d](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/bf8083d2b18a184f6d604bd271ae09f4f9d4e4c2))
* **turnos:** corregir arqueo de caja con ventas multi-moneda ([eac65a7](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/eac65a71b89b42a593564271b3debab1056daf21))
* **ui:** mover las tarjetas de resumen arriba del panel de filtros en movimientos ([979ad4f](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/979ad4f4efdd32aae89880bbeddd73090e8384de))
* **ui:** toasts rotos al acceder por HTTP — crypto.randomUUID no existe fuera de contextos seguros ([2325d2b](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/2325d2bcf2367ff56b1910bddd2272e21031c396))
* usar async/await en pool.on('connection') en lugar de .catch() sobre conn.execute() ([9515601](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/95156014ec0114c5bd43d49c5ac0cc7b1302eb50))
* usar imagen de Docker Hub y corregir error de historial de movimientos ([136a9ab](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/136a9ab56625d40029dcb4074760db53db0c6886))
* validacion de entrada e integridad de precios - helpers requirePositiveNumber/requireNonNegativeNumber en validate.ts, aplicados a productos (precio/costo/stock/min_stock no negativos y nombre obligatorio), gastos (monto > 0), compras (cantidad > 0, precio >= 0), precios de compra y caja (montos >= 0 con al menos uno > 0); las ventas (/api/sales y /api/mobile/sales) ya no confian en el unit_price/cost del cliente: resuelven el producto en la BD y usan su sale_price y cost reales, rechazando cantidades <= 0 y productos inexistentes - esto evita que un vendedor manipule precios (vender a $0.01) o cantidades negativas que incrementaban el stock ([0ccaec5](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/0ccaec55dfe0dcfaa3802422d7557764c1b7c514))
* validar la sesión real en el proxy y romper el bucle de 401 ([b7d7549](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/b7d754995a3299fb3fc2576b1a0175cfd617bfc9))
* ventas moviles guardan la fecha en hora local del negocio (TIMEZONE) ([98fb6c5](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/98fb6c5fe4b5e75de01190adca2e4600c9b72480))
* **ventas:** ocultar datos de la transferencia en mixto multi-moneda sin monedas digitales ([b9452e8](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/b9452e86731c729051d83c12dfdb8bdf4e111024))


### Features

* abrir modal de nueva venta y registrar compra desde el dashboard ([656c5d4](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/656c5d4c60ee4df4e7da743dd1bd80987ac71a9f))
* acumulado en vivo del turno en Topbar, dashboard del vendedor y módulo Turnos ([b82097f](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/b82097f0150584a446e3292aaf2ef3532076adad))
* agregar acciones rápidas y widget de reservaciones pendientes en el dashboard ([76194d1](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/76194d1546095a9976df006e2219d00bd26b0205))
* agregar API móvil y endpoints de notificaciones ([22ae98e](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/22ae98e50aeff7ddd5ffcbf7f225d9ff6ea7195e))
* agregar botón para ocultar aviso de stock bajo en inventario y filtro por fecha en ventas ([7f10885](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/7f1088585c79bf7648259e050408fe53760132f6))
* agregar campos barcode, expiration_date e is_perishable a productos y compras ([5eaba02](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/5eaba029c69b8b8ee7a6d7619844786e086a3e00))
* agregar componente SearchableSelect con autocompletado, debounce, animaciones y auto-select ([2a4c699](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/2a4c699b7ed395b3141cd7674e33478236dfdfe5))
* agregar edición inline de cantidad y notas en reservaciones del dashboard ([ba862c1](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/ba862c13431fc45d7be1bea90bb4f2a0fe61b80e))
* agregar filtro de periodo (semana, mes, 90 dias) en contabilidad ([a863a99](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/a863a9953677804a4bd75550f7dfacb2e7d0d7ac))
* agregar filtro de periodo en contabilidad y reordenar sidebar ([15cf368](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/15cf3685968dcea9df5dbd4301a2d64fdc0e0bca))
* agregar filtro por rango de fechas en la página de gastos ([48b83c4](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/48b83c408b317fc4fd3b8a4b6f050da67d2e97e9))
* agregar migraciones SQL para barcode, expiration, is_perishable y notification_logs ([b2b9611](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/b2b9611ec77838e45b781bd2055b29695c876768))
* agregar modal de aporte de capital en contabilidad ([021bc5f](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/021bc5fab1e3f2e602b0e10b766ac46b152d8c75))
* agregar opción de aporte de capital en compras y nuevos productos ([c3da486](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/c3da486e7be6c7c0f1fcfade65ad633299d8813c))
* agregar opcion de cerrar sesion en sidebar y nav movil ([9370354](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/937035425c5b2fc2df86b5afdb1253c5fd0a2e1b))
* agregar paginacion y filtrado en almacenes/traslados ([72fcc35](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/72fcc3505006577a6541c196ca10c1c3ae9cfc9d))
* agregar selector de rango de fechas personalizado y tooltips en contabilidad ([dac18a7](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/dac18a7959fda36a7524738504b8b8ed7d394d08))
* agregar usuario administrador por defecto en init SQL\n\n- Agrega INSERT del usuario Admin (a@a.com) con rol owner en 01-schema.sql\n- Corrige ruta de import de tipos generados en next-env.d.ts\n  (de .next/dev/types a .next/types) ([e500d5b](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/e500d5b36391a7f728dbca6e3dd35fb37ba95eac))
* agrupar el sidebar por categorías con acordeón y dejar Dashboard fijo ([60b4b68](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/60b4b68bd3097522775b292205ee4d7d3b3fdca8))
* API de cajas (crear, editar, activar/desactivar) asociadas a puntos de venta con validación de caja activa ([aa28ff5](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/aa28ff5f32253f8386d7c2db2d5c7cc3c1dcace3))
* **api:** mejorar rutas de productos, stock-movements y reports con stock por almacén ([bfa264d](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/bfa264d3df16a2e4db3b20bb84d1130cbffbbdbe))
* **api:** rutas de compras, pago/cancelación de ventas y stock por almacén ([841b9c6](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/841b9c65658d01c8bf9bf520946feb64a9daca59))
* asociar las cajas (pos) a puntos de venta — migración 016 y esquemas canónicos ([39c086b](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/39c086bd74c93425ebbeb0d4268e06e3068bb1e4))
* auditoría de cambios de contraseña y permiso para el rol admin de cambiarlas en vendedores y bodegueros ([6b8ed22](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/6b8ed229d49a45828e53949bd84682250bf24a68))
* auditoria y sincronizacion completa para ajustes de stock ([2a7f4e7](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/2a7f4e77a695601f5c8602d8af597cf7a1c1ae9b))
* **cache:** caché de reportes pesados en Valkey con TTLs diferenciados ([91560f2](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/91560f2f68a1f541b036c5c6189fee8374af6c2b))
* **cache:** integrar Valkey como caché distribuida compatible con Redis ([5fc6f40](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/5fc6f40b82de66b6c9e6ce618b792398b979f22f))
* cambio de contraseña - endpoint para el usuario propio con verificación de la actual, modal reutilizable e integración en el menú del Topbar ([ec63a30](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/ec63a30996cacffdf07877257c079753da203542))
* columna batch_id en stock_transfers para agrupar traslados por lote (migración 018) ([b4bcd4c](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/b4bcd4c5fa0e61cc63d4792c7ba149538a10e5b0))
* **compose:** pasar COOKIE_SECURE al contenedor de la app ([e447539](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/e447539c447736b57f488fef38708a6153abb863))
* compras por factura — entrada múltiple de productos, campo invoice_number, filtros y agrupación ([a7358e9](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/a7358e99c7749a9406ebb7778bc470fc8ab0360f))
* **config:** agregar pestaña Monedas en Configuración ([6131dad](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/6131dad79bf3e1f14d41b04bee1e336ef5faa942))
* **config:** origen de dev configurable via env y version de app desde package.json ([dc12d61](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/dc12d61291ddbe5875fe2cc02331910e6b6445a0))
* configuracion Docker, zona horaria y dependencias ([fc39200](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/fc392001805b10a632778ae9dc7edfac66520607))
* convertir landing page en catálogo de productos con carrito y reservaciones multi-producto ([1a42be0](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/1a42be056f247bf8885d5dae988e5ca194e931be))
* convertir reservacion de un solo producto en carrito de compras multi-producto ([d757d14](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/d757d14d71fb7758d62eea351557ec36b65b02f9))
* crear producto al vuelo en la entrada por factura y compra - componente QuickProductCreate, fix del label que mostraba 'null' en el codigo de barras ([3a84c29](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/3a84c29f4c654a01b83d34102c976343adb05934))
* **customers:** activar/desactivar clientes para ocultarlos de ventas a crédito ([1411dcc](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/1411dcc4ec0feeaa90802d65dc9859392a82e1fb))
* dashboard con filtro de periodo (hoy/semana/mes) y metricas desglosadas de gastos, COGS y ganancia neta ([9dfb54a](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/9dfb54a7ab40a77808039e98d1c4accf810556c8))
* dashboard con reloj del sistema y zona horaria configurable ([0ea8600](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/0ea860098482213e65ce3487c299a977c131a692))
* dashboard personalizado para el rol vendedor con panel de turno de caja ([7b1185e](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/7b1185e8ead1955f79da5ad9714c5d607d77769d))
* **dashboard:** paginación, vinculación pagos-ventas y nueva página de movimientos ([e466254](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/e46625488c7a50aa2e61a728ba2b8cd08b10ad92))
* **db:** migraciones para ON DELETE SET NULL, tabla de compras y auditoría ([edc1c06](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/edc1c06fb6ee2ae0466f07c1cc91787bdea7d617))
* desglose de ventas por metodo de pago en el cierre de turno - al cerrar, audit_logs guarda payment_breakdown (cash/transfer/mixed con tickets, total y partes en efectivo/transferencia, misma ventana y caja que el arqueo, excluyendo canceladas) y el endpoint del reporte lo incluye con la misma definicion; la fila de Auditoria muestra el desglose en una segunda linea y el modal/PDF del reporte agrega la seccion 'Ventas por metodo de pago' ([f06f2e9](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/f06f2e9ba1a84fbd1d98bf73652ba6293516cc89))
* **docker:** agregar Dockerfile, docker-compose y documentación de despliegue ([5fae16a](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/5fae16a6216129c32bc1200f5390a8c13fb66411))
* **docker:** migraciones SQL automaticas al arrancar el contenedor ([7200d21](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/7200d217a64c5720d8e3b684584aa18722549cec))
* el filtro de almacen en inventario selecciona el primer almacen por defecto ([0439fc0](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/0439fc06502be973a92a5e7eccc857663d681991))
* eliminar el dashboard del vendedor - el rol vendedor entra directo al punto de venta tactil (o a la pagina de ventas con modal si el POS esta desactivado en Configuracion), se elimina el componente SellerDashboard y el enlace Dashboard del sidebar y la navegacion movil para el rol vendedor, y el resumen del turno incluye el conteo de ventas (sales_count) para la pildora del topbar del POS tactil ([633c7b7](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/633c7b759a73a6175dc7b1ec10d4160cad3c9cf2))
* error NaN ([c760809](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/c760809469680b113e0a2be886e5ddd548ef676b))
* escanear código de barras en el modal de nueva venta ([5f539b2](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/5f539b28be9f71fcd131c55cc3692fc09f1907b7))
* **expenses:** agregar soporte de método de pago (efectivo/transferencia/mixto) ([f693ce8](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/f693ce8108a6ff99a04466726030c6021417b30c))
* exportar e imprimir inventario en PDF/Excel, reorganizar la barra de herramientas y trasladar el aviso de stock bajo a notificaciones ([9864df7](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/9864df7a43c0baecf9d793835491c4e922560836))
* filtro por caja en el historial de ventas para ver lo vendido por punto de venta ([92867bd](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/92867bd3579624daa54aae1595a621aae5155b8d))
* filtro stock cero en inventario y grafico contable con escala dinamica ([9052436](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/90524369718a46fc1f95b5c5ddfac6e58b6de3f1))
* generar alertas de stock bajo al abrir el módulo de notificaciones ([963fbfb](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/963fbfbb69dee26d7d9c32a1f7ea8a548609844d))
* gestión de cajas en la UI — pestaña Cajas en Almacenes y tienda asociada en los selectores ([8173d0b](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/8173d0bae17814014e13bc53614dc748626a329c))
* gestor de impresoras - tabla printers (migracion 019) y API CRUD /api/printers ([d721b08](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/d721b081b785e8427de9ba1f74980e0ddf061349))
* **health:** endpoint de healthcheck para verificar MySQL y Valkey ([57cc51a](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/57cc51abc4ec9e08ed21ec76104a9dccbffee584))
* historial de ventas solo del vendedor - la columna Vendedor se agrega a la tabla, la API GET /api/sales acepta el filtro user_id, y el rol vendedor ve unicamente sus ventas: desde la apertura de su turno abierto en modo turnos (la API de turnos expone opened_at_local en hora local del negocio porque las ventas se guardan en hora local y los turnos en UTC) o las de hoy en modo dias, ocultando los filtros de fecha/caja y mostrando una etiqueta con su rango actual ([a1d2bda](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/a1d2bda038c7259a0929377f036e5711c29bcdbf))
* **https:** soporte para HTTPS local con certificados autofirmados ([d2361d0](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/d2361d001bb07b2355ce7b0f8fa4db2c7da09dbc))
* implementar auditoría, validación de ENUMs, compras y resumen de stock ([490c153](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/490c153d1ecab27fff76f83a840941bcb4d04793))
* impresion de tickets multi-impresora - impresora predeterminada por WebUSB en el flujo de ventas ([288c1b7](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/288c1b79d2a68f826890bbd3ea9482d785d8a2da))
* imprimir el comprobante del cliente automáticamente en cada venta y reimprimir desde el historial ([1396c76](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/1396c76d3d81e09f545f396fac47eb29bbb10e4a))
* indicador de turno abierto en el Topbar con apertura directa desde la píldora ([b7eca77](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/b7eca770f2038663b0fd961f4a788fdc0d8cd56a))
* integrar compras e inversiones en el módulo de contabilidad ([8186cfe](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/8186cfeb8936fcd8a150c30699c715f9e9d2dab6))
* **inventory:** mostrar solo productos con existencia y agotados en el día ([9536c6a](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/9536c6a6851fd01d79f15479a9265bb5e47068ac))
* **inventory:** paginación y filtrado de fechas en historial de movimientos ([db88499](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/db884992566633bf158d305e9f8aebb1559836eb))
* **inventory:** simplificar reportes de inventario y ordenar por proveedor ([ce26cb4](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/ce26cb48a5caea467ce4eb8b8bbea9ca90b88bc7))
* **lib:** mejorar sesión de usuario y cliente API con soporte para compras y pagos ([886d1f0](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/886d1f06d3c10ef1547ca75b3779d3ec219327ee))
* mejoras al POS tactil - el boton Cobrar queda bloqueado sin un turno de ventas abierto en la caja (modo por turnos), se valida el telefono celular cubano (+53 5XXXXXXX) en los pagos por transferencia, se elimina la opcion de cobro por credito, la columna Pedido actual muestra bien los datos del producto, la cantidad por codigo (2*7501) muestra el producto mientras se escribe y acepta codigos parciales, las categorias se deslizan con clic y arrastre, y el menu de usuario permite abrir/cerrar el turno de la caja del vendedor, cambiar la contrasena y cerrar sesion ([6b4d9a4](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/6b4d9a4f30ae45aca985076d236209fe46860255))
* migración 018 y configuración de impresión de tickets (ancho 57/80 mm, método navegador/USB, autoimpresión) ([707fb66](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/707fb66c8938b4e7b8ebfb930064032d2ffde850))
* **migraciones:** declarar esquema inicial completo con migraciones integradas ([f206cb2](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/f206cb210f2a031f6d582da6be9ee312c1ac9e22))
* módulo de configuración del negocio y turnos de caja con arqueo ([5d02de6](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/5d02de6369e0450f395f59b5d718fa39923d4a11))
* modulo de contabilidad con libro de caja (efectivo y transferencia) ([4c8f922](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/4c8f9228bd07f435e302e16edc23a2d874fab9d5))
* módulo de contabilidad con libro de caja (efectivo y transferencia) ([1b348fa](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/1b348fac62b42e531713d27092ca00bf2a1ea74c))
* módulo de notificaciones completo con eliminación permanente ([9ec8ff8](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/9ec8ff8cf2c7c220106b10eb92edcd4e17570bae))
* modulo de reservaciones + catalogo publico de productos + landing page ([6d2cfc6](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/6d2cfc6f50f5c80d66ed38c80dd059201a118829))
* módulo independiente de turnos de caja con arqueo, fuera de Contabilidad ([f202961](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/f2029613ba894f6f48e2c478ec3303d2d350192b))
* **monedas:** migrar las tasas de cambio a referencia USD ([3c6c505](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/3c6c5056a3d1c880f2ec6ef35918ac6706cccddd))
* **monedas:** tipos de moneda física (efectivo) y digital (transferencia) ([c8e396b](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/c8e396bb7863d6b79717fd786d80e57a1141464f))
* mostrar el acumulado en vivo del turno abierto en el Topbar (ventas, efectivo y esperado) ([688962a](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/688962ae29b939321cc27d30952abd5b45317bc7))
* mostrar el módulo de turnos en la navegación solo en modo por turnos ([4486171](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/4486171c42f841827525165611be35666c97875f))
* mostrar nombre y logotipo del negocio configurado en todo el sistema ([4612448](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/46124489ea57bef448742bd414e64e950b103603))
* mostrar solo productos con existencia en el almacén de origen al registrar un gasto ([30cd94e](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/30cd94e5f5667ef7cb08d3f02b2a55a73447f949))
* mostrar turnos y filtrar por rango de fechas en el módulo de auditoría ([062ff54](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/062ff5427f662a23270a4e135fb650827a353433))
* mostrar y buscar productos por código de barras en el inventario ([e798264](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/e798264455b81bd2006a51332a2c27b40a95cd32))
* motor de tickets térmicos (HTML por navegador y ESC/POS por WebUSB) y tarjeta de impresión en Configuración ([1f0499a](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/1f0499a73de04011ea738b43e6d1de124859f843))
* **movimientos:** buscar productos por nombre y código en filtros ([8e40028](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/8e40028c3bed9f306c66c577cc23db6dbf46422e))
* **multi-currency:** soporte multi-moneda con API y tablas ([5b1bf93](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/5b1bf9359ef63b4f97d06ef56fedd1c32c3b0c1c))
* **notifications:** mensajes de vencimiento más descriptivos y caso "vence hoy" ([e3e74ed](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/e3e74eded2d2dde37c7a50225e15b742802240a8))
* ocultar en ventas los productos sin stock en el almacén de salida seleccionado ([8949e7a](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/8949e7a35b7bd83255b27708c092ca8ad8b3c7d5))
* opción para mostrar u ocultar el módulo de reservaciones - toggle en Configuración (migración 020), redirección de la página de entrada / a /inicio en proxy y cliente, y ocultado del módulo en menú, dashboards e inicio ([c31fe69](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/c31fe69ff9712063a0ac10319471e248ef34c23f))
* página de detalle de producto y enlaces desde notificaciones ([bf33cff](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/bf33cffe60397c45c380557f6523aea819954939))
* payment_method en gastos y gráfico de evolución diaria en contabilidad ([e14061f](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/e14061f82fdebf3298142a965bd33e098bcf3cd8))
* permitir a los vendedores abrir y cerrar turnos y bloquear las ventas sin turno abierto en modo por turnos ([9714175](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/9714175eee1ce4e6e94ac531803775fe62a74114))
* POS tactil y apertura de turno fijos a la caja del vendedor - en modo turnos el vendedor con caja asignada trabaja en su almacen sin selectores de caja ni almacen, el modal de apertura preselecciona y limita a su caja, y en Usuarios se asigna/muestra la caja de cada usuario ([882cc4a](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/882cc4a2e0ee981b1d5e49fceb1b0cf8240a3277))
* **products:** eliminación real de productos en lugar de soft delete ([7eeb976](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/7eeb976dea1c870e2388aad453a3dcba808e98e9))
* proteger rutas del dashboard con middleware de autenticación ([38a90e9](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/38a90e99479edda44c6f04d2a01141736bd774c7))
* punto de venta tactil para vendedores - pagina /dashboard/ventas/touch con catalogo por categorias, carrito persistente, metodos de pago, impresion de ticket y atajos de teclado; DashboardChrome oculta el marco del dashboard en esa ruta y los vendedores son redirigidos ahi desde ventas, dashboard y menus ([5c8c408](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/5c8c4080817d78a056e9a71927c31abde142dd7b))
* quitar métodos de pago del modal de gastos y ocultar la columna Método ([f27c575](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/f27c575d1d21d6e15618c3318c8dfb0d12579647))
* redisenar Configuracion por pestanas con gestor de impresoras ([357c68f](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/357c68f04fc11c482489413467b422cc12286add))
* reemplazar selects por SearchableSelect en almacenes, inventario, gastos y ventas ([050b8b1](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/050b8b19e79e061c9f2d78a760d266d180fb36e0))
* reemplazar selects por SearchableSelect en movimientos, reportes, proveedores, clientes, compras y auditoría ([ee233d0](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/ee233d0b04f28ffe7be5f9143a1dbcee04d613de))
* registrar en auditoría la apertura y cierre de turnos de caja ([a5d642b](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/a5d642b4c0285c500556963f7a66f6b6075a7b5e))
* registrar la caja (punto de venta) en las ventas para el arqueo del turno ([5d42382](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/5d423822939ac47a029230b7c8f137ae14fa427b))
* registrar la caja en gastos y compras para atribuirlos al turno ([bf77185](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/bf771852c74ccf90f04e71959043ad078d5c7d7a))
* reporte de pagos por transferencia - nueva pestaña Transferencias en Reportes con tipo 'transfers' en la API que lista cada linea de producto vendida con pago por transferencia/mixto (producto, precio de venta, cantidad, subtotal), extrayendo el telefono del cliente y la referencia bancaria de las notas del pago (formato del POS tactil "ID pago: X · Tel: Y") o del telefono del cliente asociado, con resumen de totales, filtros de rango y almacen, exportacion CSV y PDF (jsPDF + autotable) ([601ade4](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/601ade4616df1439ffda73462d897126f229de1f))
* **reportes:** desglosar el resumen diario de ventas por moneda ([6c83b37](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/6c83b37ffa9aa76bbe4e782a737180790cfe3a23))
* **reportes:** filtro y columna de moneda en transferencias ([860e060](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/860e0606e5587514df40123d84074d9a575af9ef))
* **reports:** desglose efectivo/transferencia y rango de fechas en ventas ([6bcbfbe](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/6bcbfbec1e726bd61b770dbbd792f4b358ae1237))
* **reports:** filtro de fechas personalizado en módulo de reportes ([04f4741](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/04f474118a844013792404bd3e85276336d394a5))
* reutilizar el modal compartido de apertura de turno en el módulo Turnos ([7b1bc4a](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/7b1bc4a1b0d9e3b18a237f3baf63ec1a690e5766))
* **sales:** mostrar indicador de precio modificado en detalle de venta ([552dcf7](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/552dcf79002e1d9d074a78cd686c207e9a2803ac))
* **sales:** permitir admin y dueño modificar precio de venta al crear venta ([f753a34](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/f753a34fac0dae50f4e5f9c25107b98ea2c06c9e))
* **sales:** registrar auditoría cuando admin/dueño modifica precio de venta ([681c3a8](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/681c3a8172bcaf48d9ef1b4ba3f2889dd8dba879))
* **sales:** selector de moneda en ventas y reportes multi-moneda ([ae564f6](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/ae564f6165941ae85e04f62e38e3c42e12a9d9d4))
* selector de almacén dentro del modal de exportación de inventario ([1a419a0](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/1a419a04125b685f190de34493736be1f528c2ea))
* toggle para activar o desactivar el punto de venta tactil - columna enable_touch_pos en settings (migracion 021) y switch en Configuracion > Operacion > Modulos del sistema; al desactivarlo los vendedores vuelven a la pagina de ventas con la ventana modal y la ruta /dashboard/ventas/touch muestra un aviso ([bed11e7](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/bed11e7eac43f6783e388072f94b5dc490456324))
* traslado múltiple de stock con selección de varios productos y agrupación por lote ([f3499db](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/f3499db7836a7a27eca84e1f573da43cf4b562da))
* turnos de caja por punto de venta con validación de apertura y reporte de arqueo ([3c1eeb3](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/3c1eeb3a3b3f26c7b509d33ffea36d66f3800a8b))
* UI de productos perecederos, alertas de vencimiento y reportes ([e82fd3a](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/e82fd3a1453e7dd4bb5e07d4efc44168c72ee9e6))
* **ui:** componentes de paginación, tooltip y mejoras en layout ([d180134](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/d1801342c346ae45a7b5dc9c498b969a3e4bcdc9))
* **ui:** multi-select para proveedores en formulario de productos ([fb31400](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/fb314004ed88718df3c89f32d14bbb5705578886))
* **users:** invalidación de caché de usuario al desactivarlo o reactivarlo ([02ac577](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/02ac5772d42a9debb8abb932b542cb3609dfe11c))
* validacion de stock en tiempo real al crear ventas ([d0f2261](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/d0f226165d47bdc3ee67af746996484c2a32a5c7))
* validacion y normalizacion de telefono en clientes, proveedores y reservaciones ([94043c7](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/94043c7ce900c8f6504f049fa3a6d8f7efe0b877))
* validar unicidad del código de barras al crear y actualizar productos ([e56985a](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/e56985a4c9a958c3fd5ad918439beb0ec03b13ba))
* validar y escanear código de barras al registrar compras ([4b73c84](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/4b73c84a4a2cb1b694b684a7bbef7e8fbc87199f))
* vendedores asociados a un punto de venta (caja) - columna users.pos_id (migracion 022), la sesion expone pos_id (auth/me fresco desde BD), la API de usuarios asigna y devuelve la caja, y los turnos solo se abren en cajas vinculadas a almacenes tipo store (un vendedor con caja asignada solo puede abrir turnos en la suya) ([bb35bc5](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/bb35bc55364cbb631e4a602cb5e48fddf5bb7fda))
* ventas a crédito sin cliente y datos de transferencia en el POS táctil - se elimina el selector de cliente (la deuda queda pendiente en el historial) y en pagos por transferencia/mixtos se capturan teléfono e ID de pago como referencia en el comprobante ([8e4fd62](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/8e4fd62027d0b5ca739a6142063d4c4f209b43a6))
* **ventas:** cobro parcial multi-moneda, redondeo a 0.05 y tickets ([953209b](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/953209bd4e66861de40b7e7dea6808c80585ec1c))
* **ventas:** crédito en POS táctil para owner/admin y acceso al POS desde "Nueva venta" ([e402a0d](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/e402a0d54282a731320e9b502385a788591e0aaf))
* **ventas:** hacer opcional el teléfono del cliente en pagos por transferencia ([1b6a615](https://github.com/yordo81/tiendaMiBarrio-mysql/commit/1b6a6156693f3889be7ea01aeefcc6d0f1e98cc9))
