# RF-06 · Inventario de reglas

Revisión 9bf55cdce86b951a32adc1dd20345438af7de0a2 en main. Valor observado por familia y recomendación con fundamento inferido. Aprobado habilita el cambio descrito, pendiente requiere ratificación, satisfecho se conserva e invariante queda fuera de Variables. Ubicaciones por coincidencia léxica de símbolos y términos, incluidos consumidores, pruebas y PMV. Pueden incluir referencias incidentales y omitir usos indirectos.

Orden por dependencia — autorización y persistencia, política, catálogos y operaciones, lotes, indicadores y verificación integrada. Ausentes en esta revisión — entidad proveedor, cuenta contable, tarifa por proveedor, precio de venta y permisos específicos de clientes.

## Lectura de la candidata

La base se relevó antes de las migraciones en `1f14075`. Cada título identifica ámbito, entidades y clasificación original. En las recomendaciones, el riesgo evitado explica el beneficio y el fundamento inferido. El [registro de aceptación](aceptacion.md) reúne los criterios RF y el estado final. En esta tabla, «fijo» indica un control que no debe exponerse como política comercial. Las operaciones usan la API persistente. El PMV en memoria sirve como antecedente y fuente de datos de demostración.

| Familia | Alcance efectivo en `f98c319` | Conflicto, riesgo o decisión |
| --- | --- | --- |
| R01–R03 | Cuenta y permisos efectivos en cada petición. Eventos en la transacción de escritura y versiones independientes para recuperar valores. | Los permisos directos y heredados deben respetar la misma denegación en la API. Intentos y caducidad quedan en Seguridad. |
| R04–R05 | Unidad por artículo, kg o u en productos. Mínimo individual y aviso hasta ese valor inclusive. | Se eliminó el multiplicador adicional en el recorrido persistente. La proyección de planilla en kg sigue acotada al PMV. |
| R06–R07 | Negativos globales desactivados. Saldos y cantidades de movimientos conservan sus validaciones aritméticas. | El antiguo bloqueo SQL incondicional impedía el parámetro. La política se aplica ahora en `postStock`. Una escritura por SQL por fuera del servicio podría eludirla. |
| R08 | Planilla histórica y regalos por texto. | Pendiente T04. Separar motivo estructurado o acordar tratamiento neto con el negocio antes de automatizarlo. |
| R09–R11 | Rendimiento por versión. Inicio directo, aprobación opcional global, umbral de pérdida por receta con herencia y desvío global. | Separar diferencia de rendimiento de la pérdida declarada evita retirar dos veces el insumo. La unidad indivisible se calcula antes de redondear. |
| R12–R14 | Total de línea con centavos, descuento según permisos y topes de 5, 15 y 100 % iniciales. Caja y compensaciones fijas. | Se reemplazó la fórmula duplicada de vista previa. La corrección optimista evita aplicar dos devoluciones por un reintento. |
| R15 | Relación opcional con cliente activo. Anonimato global habilitado. | El proveedor habitual solo sugiere texto. El requisito de completarlo en la pantalla de compra se distingue del contrato HTTP opcional. No se creó una política de proveedores. |
| R16–R17 | Categorías, recurrencias y balance mensual versionado en caja. | Las versiones previas son históricas. Se requiere definición contable adicional para bloqueo formal y mayor de partida doble. |
| R18–R19 | Fecha civil de operación y momento del movimiento. Transacción serializable con reintentos. | Un ajuste de hoy no reemplaza un asiento viejo. La fecha del panel comercial sigue a la venta. |
| R20 | Panel global de 10 categorías y umbral 10 %. La cobertura compara mínimos por artículo. | Separar unidades evita sumar kg con u. No se ofrece un ranking patrimonial basado en costos incompletos. |
| R21 | Búsqueda remota comercial de 20 en 20. Columnas por entidad y filtro local para colecciones ya cargadas. | El tamaño de página es una decisión técnica. Las listas históricas crecen y siguen pendientes de paginación. |

### Ampliación de consulta en `562581c`

- R11 · `src/components/produccion/ProductionBatches.tsx:58-81,88-92,100-115,244,254-269,273-275,279,287-294` · `losses` y `ProductionBatches`. Se filtra la cantidad en su unidad de origen y el costo solo cuando hay datos autorizados. Los lotes históricos conservan todas sus pérdidas. Recorrido a 390 px en `scripts/aceptacion.mjs:193-200`.
- R21 · `src/server/customers.ts:71-78,95-96` · `customerRouter`. Los separadores del documento se omiten al buscar en la columna normalizada. Prueba de consulta en `src/server/trade.integration.test.ts:67-68`.

### Ubicaciones modificadas en `f98c319`

Se incluyen los intervalos agregados o modificados respecto de `9bf55cd`, con sus símbolos de referencia. Las supresiones se consultan en la base o con `git diff -U0 9bf55cd f98c319`. Una línea de integración puede corresponder a más de una familia. El índice delimita evidencia por archivo y no certifica cobertura semántica de todas las reglas indirectas.

<details><summary>Rutas, intervalos y símbolos del cambio</summary>

- `prisma/initial-data.ts:30,53,75-104,129-131` · `seedInitialData`
- `prisma/migrations/20261220000100_gestion/migration.sql:1-121` · `módulo`, `item_inventariable`, `operacion_contable`, `produccion`, `politica_comercial`, `cliente`, `reasignacion`, `correccion_venta`, `revision_produccion`, `existencia_stock`, `movimiento_stock`
- `prisma/migrations/20261220000200_permisos_gestion/migration.sql:1-42` · `módulo`
- `prisma/reset.test.ts:62-63` · `database`
- `prisma/reset.ts:34` · `verifyInitialState`
- `prisma/schema.prisma:23-24,237-238,351-366,368-373,376-378,415-419,447,499,572-640` · `ModuloPermiso`, `ItemInventariable`, `Produccion`, `OperacionContable`, `CategoriaMovimiento`, `ConsumoProduccion`, `PoliticaComercial`, `Cliente`, `Reasignacion`, `CorreccionVenta`, `RevisionProduccion`
- `prisma/showcase-data.ts:61,213` · `catalog`, `populateShowcase`
- `scripts/aceptacion.mjs:1-197` · `módulo`, `require`, `url`, `chrome`, `browser`, `page`, `errors`, `button`, `login`, `choose`
- `src/App.tsx:1,10,18-19,122-123` · `módulo`, `Variables`, `Workspace`
- `src/application/accountingApi.ts:10,12,15,17-19,43,102` · `OperationLine`, `AccountingItem`, `AccountingCatalog`, `Operation`, `OperationInput`, `accountingApi`
- `src/application/stockApi.ts:5-7,19,21-22,35-36,60-61,70,72,98,113-115` · `StockInventoryRow`, `StockRecipe`, `StockBatch`, `StockSnapshot`, `ItemForm`, `BatchForm`, `FinishBatchForm`, `stockApi`
- `src/components/ArchitectureView.tsx:3-4` · `modules`
- `src/components/Customers.tsx:1-295` · `módulo`, `labels`, `flags`, `Customer`, `RequestRow`, `CustomerForm`, `Customers`
- `src/components/Dashboard.tsx:18,30-31` · `presets`, `Dashboard`
- `src/components/Sidebar.tsx:32` · `Sidebar`
- `src/components/Variables.tsx:1-279` · `módulo`, `State`, `entities`, `display`, `Variables`
- `src/components/contabilidad/MovementsPanel.tsx:19,26,38` · `MovementsPanel`
- `src/components/contabilidad/OperationForm.tsx:3-12,18-32,35,37-41,43,67-70,72-80,83,88,91,108-109,114-119,124,133-425,427-475,477-479` · `módulo`, `DraftLine`, `newLine`, `suggested`, `totalOf`, `OperationForm`
- `src/components/contabilidad/OperationQuantityField.tsx:17,19,26` · `OperationQuantityField`
- `src/components/contabilidad/OperationsPanel.tsx:12,28,36,71,181-182` · `módulo`, `OperationsPanel`, `OperationDetails`
- `src/components/contabilidad/SaleCorrection.tsx:1-105` · `módulo`, `SaleCorrection`
- `src/components/dashboard/Charts.tsx:2,5,30,34,40-41,65-66,73,83,86,93,100` · `módulo`, `Canvas`, `Bars`, `Doughnut`
- `src/components/dashboard/DashboardSections.tsx:25,83,101,129,143,153-200,204-215,219-363,391-393` · `stockStates`, `AccountingPanel`, `StockPanel`, `Distribution`, `InventoryComparison`, `ProductionPanel`
- `src/components/produccion/FinishForm.tsx:1-247` · `módulo`, `Props`, `FinishForm`
- `src/components/produccion/ProduccionModule.tsx:24,38-40` · `ProduccionModule`
- `src/components/produccion/ProductionBatches.tsx:1-3,36,39,49,59,62-64,73-76,91,100,115-116,137-139,148,167-173,207-209,229,306-313,315-316,327-329,337,344-386,388-390,393-425,498-499,515` · `módulo`, `BatchAction`, `Props`, `ProductionBatches`, `PlanForm`, `BatchTrace`
- `src/components/produccion/RecipeCatalog.tsx:1-2,32,175-176,178,202-203` · `módulo`, `RecipeCatalog`, `RecipeForm`
- `src/components/seguridad/AccessLog.tsx:1,22,88,90-92,95` · `módulo`, `AccessLog`
- `src/components/seguridad/RolesView.tsx:2,19,54,60,72` · `módulo`, `RolesView`
- `src/components/seguridad/UserAccessEditor.tsx:1,21,26,37,39,78` · `módulo`, `moduleLabels`, `UserAccessEditor`
- `src/components/seguridad/UserPermissionsView.tsx:2,25-26,42-43,56` · `módulo`, `UserPermissionsView`
- `src/components/seguridad/UsersTable.tsx:2,37-38,102` · `módulo`, `UsersTable`
- `src/components/stock/InventoryCatalog.tsx:1,20,45,106,122-123,155,171-172,197,205` · `módulo`, `statuses`, `InventoryCatalog`, `CatalogForm`
- `src/components/stock/InventoryMovements.tsx:1-2,42,56,71,78,98,140,196,202,258-260,289-291` · `módulo`, `Props`, `InventoryMovements`, `MovementForm`
- `src/components/stock/StockModule.tsx:93` · `StockModule`
- `src/components/ui/Search.tsx:1-287` · `módulo`, `Option`, `Page`, `Props`, `Search`, `localPage`
- `src/config/modules.ts:3,45-51` · `AppModule`, `moduleCatalog`
- `src/domain/accounting.ts:10-16,18-22,24-25` · `EconomicLine`
- `src/domain/operatingCalendar.ts:8,12-13` · `RangePreset`, `presetDateRange`
- `src/domain/participation.test.ts:1-23` · `módulo`
- `src/domain/participation.ts:1-21` · `módulo`, `participation`, `coverage`
- `src/domain/policy.ts:1-111` · `módulo`, `percent`, `columns`, `policySchema`, `Policy`, `defaults`, `descriptions`, `keys`, `critical`, `fields`, `differences`
- `src/domain/security.ts:4-16,37` · `PermissionCode`, `SecurityModule`
- `src/domain/yield.ts:1-32` · `módulo`, `YieldInput`, `yieldEstimate`, `exceeds`
- `src/lib/search.ts:1-5` · `normalizeSearch`, `matches`
- `src/server/accounting/accounting-issues.integration.test.ts:16` · `módulo`
- `src/server/accounting/correction.integration.test.ts:1-124` · `módulo`
- `src/server/accounting/operations.ts:6-8,12,32-33,94-96,98-99,113-115,125-126,131,141,229,254-354` · `módulo`, `discountLimit`, `operationRow`, `trade`, `reverseOperation`, `renewExpense`, `correctSale`
- `src/server/accounting/routes.ts:7,14,16,43,49,53,62,78-87` · `módulo`, `createAccountingRouter`
- `src/server/accounting/validation.ts:12-13,21,28,36-42` · `line`, `operationInput`, `operationFilters`, `equityInput`, `correctionInput`
- `src/server/customers.ts:1-233` · `módulo`, `optional`, `customer`, `query`, `audit`, `activeCustomer`, `customerRouter`
- `src/server/dashboard/participation.integration.test.ts:1-108` · `módulo`
- `src/server/dashboard/routes.ts:6-8,37,40,45,49,56,87,100,103,109-110,125-126,141-142,144-162,174-184,186-190,199-202` · `módulo`, `stockDashboard`, `productionDashboard`, `accountingDashboard`, `readDashboard`
- `src/server/index.ts:5-6,45-46` · `módulo`, `app`
- `src/server/policy.integration.test.ts:1-77` · `módulo`
- `src/server/policy.ts:1-101` · `módulo`, `readPolicy`, `actions`, `update`, `policyRouter`
- `src/server/search.integration.test.ts:1-37` · `módulo`
- `src/server/security/auth.ts:17` · `permissionModules`
- `src/server/security/integration-fixture.ts:5-6,28-29` · `módulo`, `startSecurityIntegration`
- `src/server/security/legacy-role-repair.integration.test.ts:21-22` · `migrationFile`
- `src/server/security/seed.ts:48-71` · `seedSecurity`
- `src/server/stock/production.ts:2-3,33,58,85-86,100-103,105-130,134-142,144-152,154-183,186-189,192-193,198-203,205-221,225-254,257-263,266,268-273,278,282-297,299-306,310,312-336,351,365` · `módulo`, `preview`, `saveBatch`, `validateBatch`, `startBatch`, `approveBatch`, `finishBatch`, `adjustBatch`, `cancelBatch`
- `src/server/stock/repository.ts:2,67,89` · `módulo`, `postStock`, `stockStatus`
- `src/server/stock/routes.ts:11-12,18,20,24-31,38,53,61,67,83,91-95,136-137,142,161,220,246-267,274-276,280` · `módulo`, `inventoryPermissions`, `batchPermissions`, `lossCost`, `readStock`, `createStockRouter`
- `src/server/stock/validation.ts:15-16,47,49,52` · `editableItem`, `batchInput`, `finishInput`
- `src/server/stock/yield.integration.test.ts:1-186` · `módulo`
- `src/server/trade.integration.test.ts:1-108` · `módulo`
- `vite.config.ts:12-13` · `módulo`

</details>

## Revisión original `9bf55cd`

## R01 · Seguridad · Usuario, Rol y Permiso · invariante

Herencia activa y permisos directos. Se recomienda evitar escalamiento al extender catálogo.

<details><summary>Ubicaciones y símbolos en la revisión base</summary>

- prisma/initial-data.ts:29-30 · seedInitialData
- prisma/migrations/20261129000100_initial/migration.sql:11,58,68-69,73,75,79,81,83,96,98,100,424,427,496,499,505,508,511,514,517 · rol, permiso, usuario_permiso, rol_permiso, consumo_produccion, usuario_rol, rol_jerarquia
- prisma/migrations/20261214000200_restore_legacy_batch_read_grant/migration.sql:1,5,7,17-19,28,33-34,36,41-42 · nivel de archivo
- prisma/reset.ts:24,28-29,31 · verifyInitialState
- prisma/schema.prisma:22,77-78,90,95-98,100,103-104,108-110,112,115,117,119,121-122,130,136,138-140,142-143,149-150 · ModuloPermiso, Usuario, Rol, Permiso, UsuarioPermiso, UsuarioRol, RolPermiso, RolJerarquia
- prisma/seed.ts:10 · demo
- prisma/showcase-runner.ts:6,19,22,25-27 · runShowcase
- src/App.tsx:50,52,73,75-76,80,86,91,112,147 · App, Workspace
- src/application/database.ts:1,34-35,66-67,71 · InMemoryDatabase
- src/application/navigation.ts:11-16,21-22 · resolveDefaultModuleForUser, canAccessModule
- src/application/persistence.ts:2-3,11,15,20-21,26,60,108-114,118-119,128,131-136,138,141,146-148,150-152 · PersistedRole, PersistedUserAccess, PersistedSecurityState, builtInRoleIds, captureSecurityState, applySecurityState
- src/application/securityApi.ts:2,4,15,25,28-31,40-41,50-51,84,86-87,89-91,140,162-166 · SecurityRole, RoleInput, UpdateUserAccessInput, SerializedSecurityOverview, SecurityOverview, parseUser, toDomainUser, securityApi, SecurityAction
- src/application/services.test.ts:26,36,41,46-49,105,111-114,117-118,125,127,132,137,143,145-146,149,151,155,161,163-164,172-173,177,183-184,186-187,190,195-196,198,201,207-210,321,332-333,338 · nivel de archivo
- src/application/services.ts:6,8-9,33-36,42,46-47,223,225,230,240-241,243-245,247-248,250-254,257-258,260-262,266-267,269-270,274-275,277-279,283-284,286-288,292-295,297,299-301,303-304,314-317,324-331,335-336,373,401-404,407-410,413-414,602,620,634,669 · UserListItem, RoleSummary, SecurityApplicationService, StockApplicationService
- src/components/ArchitectureView.tsx:2,16,22 · modules, layers, patterns
- src/components/Dashboard.tsx:83-84 · DashboardResult
- src/components/Sidebar.tsx:64 · Sidebar
- src/components/contabilidad/BalancesPanel.tsx:96,120 · BalancesPanel
- src/components/contabilidad/ContabilidadModule.tsx:23-25,27-29,35,71 · ContabilidadModule
- src/components/contabilidad/MovementsPanel.tsx:53 · MovementsPanel
- src/components/dashboard/Charts.tsx:37 · Canvas
- src/components/dashboard/DashboardSections.tsx:33 · DashboardSections
- src/components/produccion/ProduccionModule.tsx:20-24,29 · ProduccionModule
- src/components/produccion/ProductionBatches.tsx:113,294-295,422-423 · ProductionBatches, Requirements, FinishForm
- src/components/seguridad/AccessLog.tsx:115 · AccessLog
- src/components/seguridad/AccountFields.tsx:60 · FormNotice
- src/components/seguridad/RolesView.tsx:3-4,9-11,13-14,17,20-23,32-33,36,38,46,49-50,52,54,56-59,66,68-70,72-73,80,91-92,94,96,101-102,106-107,116,118-119,122-123,125,127,130,135,137-139,147,155,159,161-162,164-165,167-170 · RolesViewProps, RolesView, PermissionGroup
- src/components/seguridad/SecurityControlPanel.tsx:98 · SecurityControlPanel
- src/components/seguridad/SeguridadModule.tsx:8,10,13,22-25,28-29,55,82,95-101,104-105,110-111 · Tab, SeguridadModule
- src/components/seguridad/UserAccessEditor.tsx:3-4,13-15,22-26,30-37,47,60-63,67-68,70,77-78,80-82,84-86,90,94-95,98,101-103,106-107,111,113-114,125 · UserAccessEditorProps, UserAccessEditor
- src/components/seguridad/UserPermissionsView.tsx:4,6,11,13-14,21-23,26,28-29,37,46-47,69-70,75-76,80-81,83,94,105,113,119 · UserPermissionsViewProps, UserPermissionsView, PermissionDetails, visibleModulesFor
- src/components/seguridad/UsersTable.tsx:121,138 · UsersTable
- src/components/seguridad/userAccessDraft.test.ts:2,5-8,13-14,19-21,27-29,36 · roles, user
- src/components/seguridad/userAccessDraft.ts:1-2,4,15-23,27-31 · AccessSelection, describeUserAccessChange
- src/components/stock/StockControls.tsx:103 · Notice
- src/components/stock/StockModule.tsx:29-33,38,61 · StockModule
- src/components/ui/PdfReport.tsx:49 · PdfButton
- src/config/modules.ts:1,12,26,29,37,45,60 · ModuleDescriptor, moduleCatalog
- src/data/seed.ts:2,17-29,32-37,39-43,45-49,51-52,54-60,62-63,67-71 · createSeedDatabase
- src/domain/accounting.ts:49 · CommercialTotal
- src/domain/dashboard.ts:1,5 · dashboardAccess
- src/domain/security.ts:3,6,35-36,40,43,51,55,64,80-81,84-86,90-91,94-95,129-130,166-167,171-173,177-180,183-185,189-190,193-195,199-200,203-205,209,217-218 · PermissionCode, SecurityNode, Permission, RoleComposite, User
- src/server/accounting/operations.ts:5,15,18,28-30,40-42 · operationPermissions, hasPermission, discountLimit, requireWrite
- src/server/accounting/routes.ts:5,13,17-19,41-43,55,57-58,69,77,86,96,106,127,131,139,143,147,149,152 · changePermissions, access, readBalance, createAccountingRouter
- src/server/dashboard/dashboard.integration.test.ts:9,33,79 · nivel de archivo
- src/server/dashboard/routes.ts:168,170,172 · createDashboardRouter
- src/server/http.ts:24 · apiError
- src/server/security/access-revocation.integration.test.ts:4,15-16,55,58-65,67,69,71,74-78,80,86,89,91,93,95,97-99,102,105,108,110-112,115,117-118 · nivel de archivo
- src/server/security/admin.ts:3,9,18-19,32-40,45,50-56,60,63-64,70,72-73,75,83-85,120,187-192,195-203,206-207,210-215,217-218,220,223,230-231,234-235,237,240-241,285-287,292,296,298-300,303-305,308-313,324-326,328,330-335,339-347,351-355,357-360,366,369-370,375-379,381-385,388-391,393-394,396-398,403-404,406 · permission, role, securityActionSchema, securityActionPermission, can, denied, getSecurityView, runSecurityAction, getRole, assertAssignable, assertCanAdministerUser, assertCanAdministerRole, assertRoleAssignable, updateUserAccess, assertAdministratorExists, saveRole
- src/server/security/audit-http.integration.test.ts:62 · waitForHealth
- src/server/security/auth.ts:4,10,17,61-62,66,71-72,86,89,91-92,94,116-117 · permissionModules, actorFromSession, requireCurrentActor, PrismaSecurityService
- src/server/security/direct-grant.integration.test.tsx:5,7,9,15,23,31-32,37,39,47-48,52-53,55-57,61,67-69,71,76-77,79 · nivel de archivo
- src/server/security/legacy-role-repair.integration.test.ts:4,10-11,19-23,25,29-30,33-35,41-42 · migrationFile
- src/server/security/model.ts:1-3,5-6,9,11,13-14,17-20,22-27,30,33,36-38,40,52-55,63,65-72 · roleRelations, userRelations, StoredRole, PublicRole, toPermission, loadRoles, toDomainUser, toPublicUser, toPublicRole
- src/server/security/router.ts:5,88,93,100,105,114,119,128,134,141 · createSecurityRouter
- src/server/security/seed.ts:3,11,25-27,30-31,33-44,46,56,58-63,66-70,72-78,80-85,96 · accountingPermissions, seedSecurity
- src/server/security/user-access-editor.integration.test.ts:4,22-25,29,34,46,52,57,61,64-65,69-71,78,80-81,86,90,92-93,101,104,108-110,114,117,120-121,123,129-130,138-139,147-148,152 · nivel de archivo
- src/server/security/user-management.integration.test.ts:43,48,61-62 · nivel de archivo
- src/server/stock/batch-access.integration.test.tsx:25,30,34-38,59,65-69,71,73 · nivel de archivo
- src/server/stock/catalog-access.integration.test.ts:10,12,24,26,35,39,41,43,45,56-57,59 · nivel de archivo
- src/server/stock/routes.ts:6,15,17-21,25-28,95,97,114,224,239-244,248 · catalogPermissions, inventoryPermissions, recipePermissions, batchPermissions, movementPermissions, permits, readStock, createStockRouter

</details>

## R02 · Seguridad · Sesión y Token · invariante

12 caracteres, cinco fallos, bloqueo 15 min, sesión 8 h, límite por IP en memoria. Se recomienda conservar administración restringida para impedir accesos indebidos.

<details><summary>Ubicaciones y símbolos en la revisión base</summary>

- prisma/initial-data.ts:24,28,31 · seedInitialData
- prisma/migrations/20261129000100_initial/migration.sql:5,8,46,48-49,112-113,115,117,122,126-127,129-130,132,135,142-144,430,433,436,439,520,523 · usuario, sesion, token_usuario, politica_seguridad, consumo_produccion
- prisma/migrations/20261214000100_account_token_purposes/migration.sql:1-2 · nivel de archivo
- prisma/reset.test.ts:9,12,18-19,53 · database
- prisma/schema.prisma:12,15,17,19,69,71-72,76,79,156-157,159,161,168,171-172,174-175,177,182,188-190 · EstadoUsuario, TipoTokenUsuario, Usuario, Sesion, TokenUsuario, PoliticaSeguridad
- prisma/showcase-runner.ts:13-14,28 · runShowcase
- src/App.tsx:12,20,27,30,33,45,50,52,57,60,65,104,110,146,148 · App, Workspace
- src/application/database.ts:1,13,21,37,48,72,87 · SequenceName, DatabaseSnapshot, InMemoryDatabase
- src/application/persistence.ts:2,31,34,36,56,160-167,187-194,208,229,244 · PersistedSession, PersistedSecurityRuntimeState, captureSecurityRuntimeState, applySecurityRuntimeState, mergeRuntimeState, emptyRuntimeState
- src/application/securityApi.ts:4,8,10,17,20-21,24,36,42,52,58,67-68,79,91,97-98,118-119,122-123,127-128,130-134,141,145-147,161,169 · SerializedUser, SecuritySession, authLinkModes, AuthLink, PasswordInput, SerializedSession, SerializedSecurityOverview, SecurityOverview, parseSession, parseUser, toDomainUser, getAuthLink, securityApi, SecurityAction
- src/application/securityPolicy.ts:2-5,9-12,17-20 · SecurityPolicy, defaultSecurityPolicy, normalizeSecurityPolicy
- src/application/services.test.ts:16,18,22,38,52,54,58-61,64,66-68,74-75,77,83,86,92,94,101,107,120,134,158,179,192,203,213,215,217-218,222,228-229,233,246,271,286,295-296,301,321,323-324,328,332,344-345,350,375 · fixedClock
- src/application/services.ts:5,7,10,25,37-38,58,64,164-165,169-170,180,184,188-189,191,195-196,198,200,204-206,209-213,216-220,234-235,318-319,348-350,352-353,355-356,359-363,390,425,672,774,796,814-816 · Clock, UserListItem, SessionRow, SecurityApplicationService, StockApplicationService, createApplicationServices
- src/components/ArchitectureView.tsx:2 · modules
- src/components/Dashboard.tsx:33,72,75-76 · Dashboard
- src/components/Header.tsx:25,37-38 · Header
- src/components/LoginScreen.tsx:7,12,25,27,31-32,40,65,68,72-73,81,83,86-87,89,121,125-126,142 · copy, LoginScreen
- src/components/contabilidad/AccountingControls.tsx:9,17 · fieldClass, Field
- src/components/contabilidad/OperationForm.tsx:151 · OperationForm
- src/components/contabilidad/OperationsPanel.tsx:192 · OperationDetails
- src/components/dashboard/Charts.tsx:101,115 · Doughnut, Swatch
- src/components/produccion/ProductionBatches.tsx:563 · BatchTrace
- src/components/produccion/RecipeCatalog.tsx:105 · RecipeTableRows
- src/components/seguridad/AccessLog.tsx:173-174 · eventLabel
- src/components/seguridad/AccountFields.tsx:2,12,30,33,35,48-52 · AccountField, PasswordFields, readPassword
- src/components/seguridad/AccountPasswordForm.tsx:3,6,13,16-18,22,25,30,32-33,36-37 · AccountPasswordForm
- src/components/seguridad/RolesView.tsx:72-73 · RolesView
- src/components/seguridad/SecurityControlPanel.tsx:5,14,17,21-24,29,33-34,37-39,45-46,48,51,85-86,89-94,97-98,113-114,116-117,119-125,129,142-143 · SecurityControlPanelProps, policyFields, SecurityControlPanel, sessionStatus
- src/components/seguridad/SeguridadModule.tsx:5,13,30,32,55,83,91,115,119,121 · Tab, SeguridadModule
- src/components/seguridad/UserAccessEditor.tsx:85-86,113-114 · UserAccessEditor
- src/components/seguridad/UsersTable.tsx:18,21,24,26,28,31,80,83-84,100,102,107,139,150,153,158-160 · UsersTableProps, UserAction, actionText, UsersTable
- src/components/seguridad/userAccessDraft.test.ts:15 · user
- src/components/stock/InventoryCatalog.tsx:112,117 · InventoryCatalog
- src/components/stock/InventoryMovements.tsx:147,151,162,165 · InventoryMovements
- src/data/seed.ts:2,15,19,64,67-71 · createSeedDatabase
- src/domain/security.ts:25,106-108,111-113,116-117,127,131-132,138-139,141-142,147-148,151-155,160-161,215,219-220,226,230,232,238,246,249,251 · UserStatus, PasswordHashStrategy, DemoPasswordHashStrategy, User, Session
- src/lib/api.ts:1 · nivel de archivo
- src/server/dashboard/dashboard.integration.test.ts:4,6,28-30,78 · nivel de archivo
- src/server/prisma.integration.test.ts:18,27,34 · nivel de archivo
- src/server/prisma.ts:18,20,24-25 · isTransactionConflict, transact
- src/server/security/access-revocation.integration.test.ts:5,8,13,21,29,49-50,69,76,118 · nivel de archivo
- src/server/security/account-mail.integration.test.ts:4-5,8,11,18-20,22,25,53,69-71,73-77,80,83,85,87-92,94,96-100,103,106-107 · password
- src/server/security/admin.ts:7-8,21-24,31,42,49,59,72,76,86,91-94,98-100,126,141-142,153,160,163-164,167-168,172,174,178-180,182-185,251,256-262,269,272 · policy, securityActionSchema, securityActionPermission, getSecurityView, listSessions, runSecurityAction
- src/server/security/audit-http.integration.test.ts:28,61,70,74 · waitForHealth
- src/server/security/auth.ts:1,8-9,12-14,16,19-21,23,32-35,39-41,43-44,46-47,51-52,55-58,61,64-66,68,72-73,81-83,88,99,101,103,108-110,112,119-120,122-123,125,130,134,136-138,141,145-146,148,150-151,155-157,161,164-165,168-169,176,179-180,184,186,190,197,200,202,205,216,218,224-226,229,231,233-234,236,241,243,245-246,248,253-256,259-263,269,272-274,278,294,296-301 · sessionCookie, invalidCredentials, invalidToken, PasswordInput, PublicTokenKind, PasswordTokenKind, Actor, readSecurityPolicy, validatePassword, closeUserSessions, sessionToken, actorFromSession, requireCurrentActor, PrismaSecurityService, userRuntime, createEmailToken, hasInvitation, consumeEmailToken
- src/server/security/credentials.ts:5-8,16,18,25-26,28,32,36,40,44-45,48-49 · DEFAULT_DATABASE_SECURITY_POLICY, deriveKey, hashPassword, verifyPassword, generateToken, hashToken, containsLettersAndNumbers
- src/server/security/direct-grant.integration.test.tsx:10,13,19,24,34,37,39,46,71,77 · nivel de archivo
- src/server/security/integration-fixture.ts:13,41-42,46 · startSecurityIntegration
- src/server/security/mail.ts:2,4,7-9,11,18,25-28,30-33,35,41,45-46,49,54,59-60 · tokenValidityMinutes, AccountMessage, templates, renderAccountMail
- src/server/security/model.ts:35,41,56-57 · toDomainUser, toPublicUser
- src/server/security/router.ts:5,7,9-12,14,44,48-49,51,56,59,68-69,71-72,75-78,80-84,87,89,92,94-96,127,130-131,158,160,165,169-170,172-173,177-178 · password, credentials, newPassword, token, currentPassword, createSecurityRouter, rateLimit
- src/server/security/seed.ts:5,7,9,51-54,56,63,93 · DEMO_PASSWORD, SeedOptions, seedSecurity
- src/server/security/user-access-editor.integration.test.ts:5,8,13,21,33,39-40,55,61,68,137,144,152 · nivel de archivo
- src/server/security/user-management.integration.test.ts:4,7,12,17,25,59,75,78-80,94,109-110 · nivel de archivo
- src/server/stock/batch-access.integration.test.tsx:9,11,20,24-25 · nivel de archivo
- src/server/stock/catalog-access.integration.test.ts:6,8,18,22,32,44-46,61 · nivel de archivo

</details>

## R03 · Seguridad · Evento · invariante

Auditoría de solo anexado con detalle de 500 caracteres. Se recomienda guardar revisiones completas para evitar truncamiento.

<details><summary>Ubicaciones y símbolos en la revisión base</summary>

- prisma/initial-data.ts:8,89,107 · seedInitialData
- prisma/migrations/20261129000100_initial/migration.sql:150,162,442,445,526,631-632,634,637-638 · evento_auditoria, consumo_produccion
- prisma/migrations/20261214000200_restore_legacy_batch_read_grant/migration.sql:2-6,8-10,14,20,22,27,29,35,40,42 · nivel de archivo
- prisma/reset.ts:26 · verifyInitialState
- prisma/schema.prisma:80,195,210 · Usuario, EventoAuditoria
- prisma/showcase-data.ts:4,86-87,94,130,146,150,166,218,234,247,252,258 · populateShowcase
- prisma/showcase-integrity.ts:23,25,70-71,75,86,123,126 · verifyShowcase
- prisma/showcase-runner.ts:4,15,32,36 · runShowcase
- prisma/showcase.integration.test.ts:27,52 · db
- src/application/database.ts:1,14,22,38,49,73,88 · SequenceName, DatabaseSnapshot, InMemoryDatabase
- src/application/navigation.ts:13 · resolveDefaultModuleForUser
- src/application/persistence.ts:2-3,41,49,57,169,196,209,230,245 · PersistedAuditEvent, PersistedSecurityRuntimeState, captureSecurityRuntimeState, applySecurityRuntimeState, mergeRuntimeState, emptyRuntimeState
- src/application/securityApi.ts:2,16,18-19,34,43-44,53-54,71,109,142,149-151,153 · AuditIdentity, SecurityAuditEvent, AuditQuery, SerializedAuditEvent, SerializedSecurityOverview, SecurityOverview, parseAuditEvent, auditParameters, securityApi
- src/application/services.test.ts:52,78-80,83,95,102,109,111-114,181,183-184,186-187,213,223,318,321,335 · nivel de archivo
- src/application/services.ts:3-4,51,55,179,184,190,205,213,237,253,262,270,279,288,304,339-340,375,379,383,389-390,613,616,653,656,751,754 · AuditEventFilters, SecurityApplicationService, StockApplicationService
- src/components/ArchitectureView.tsx:2,26 · modules, patterns
- src/components/seguridad/AccessLog.tsx:4,10-11,21,23,36-37,44,69,71-72,80,162,166 · AccessLogProps, AccessLog, actorName, entityName
- src/components/seguridad/SeguridadModule.tsx:13,24,30-31,35,125 · Tab, SeguridadModule
- src/components/seguridad/userAccessDraft.test.ts:6,13-14,23,31,37 · roles, user
- src/config/modules.ts:26,29 · moduleCatalog
- src/data/seed.ts:21,45,47,57,63,70 · createSeedDatabase
- src/domain/security.ts:7,26,258,267,273 · PermissionCode, AuditResult, AuditEvent
- src/server/accounting/routes.ts:9,28,33 · createAccountingRouter
- src/server/security/access-revocation.integration.test.ts:82,101,110-111 · nivel de archivo
- src/server/security/admin.ts:6,71-72,76-78,86-87,105-106,128-129,150,169,184,192,203,223,227,246,253,262,323,357-360 · getSecurityView, listAuditEvents, runSecurityAction, updateUserAccess
- src/server/security/audit-http.integration.test.ts:36,63,79,83-84 · waitForHealth
- src/server/security/audit.ts:2,4,10,16-17 · AuditInput, writeAudit
- src/server/security/auth.ts:7,90,108,113,119,125,129,137,151,170,191,206,220,235,244,263,280 · PrismaSecurityService, hasInvitation
- src/server/security/direct-grant.integration.test.tsx:78 · nivel de archivo
- src/server/security/legacy-role-repair.integration.test.ts:10,19,21,24,26,30,35-36,43 · migrationFile
- src/server/security/router.ts:5-6,16,27,100,116,128,133-135,137-138,140-143,153 · auditFilters, auditWhere, createSecurityRouter
- src/server/security/seed.ts:8,30,35,46,60 · Accounts, seedSecurity
- src/server/security/user-access-editor.integration.test.ts:15,22,24,51,59,61,64,77,95 · nivel de archivo
- src/server/security/user-management.integration.test.ts:43,53,56,61,64,86,89-90,99,111,114 · nivel de archivo
- src/server/stock/catalog-access.integration.test.ts:38,56 · nivel de archivo
- src/server/stock/routes.ts:9,92,101,107 · readStock, createStockRouter

</details>

## R04 · Stock · Item y Producto · aprobado

Código único, unidad base, producto en kg con sabor, presentación y peso. Se recomienda admitir u y kg independientes para evitar conversiones falsas.

<details><summary>Ubicaciones y símbolos en la revisión base</summary>

- prisma/initial-data.ts:40,42,52,55,68,70 · seedInitialData
- prisma/migrations/20261129000100_initial/migration.sql:166-167,173,182,250,264,448,451,529,559,568 · unidad_medida, item_inventariable, receta, detalle_receta, consumo_produccion
- prisma/reset.ts:31 · verifyInitialState
- prisma/schema.prisma:213-214,224,232,237,262,318,326,337,341 · UnidadMedida, ItemInventariable, Producto, Receta, DetalleReceta
- prisma/seed.ts:10 · demo
- prisma/showcase-data.ts:41,44,51,54,60,62,64,72,121,126 · catalog, populateShowcase
- prisma/showcase.integration.test.ts:42,45 · db
- src/application/services.test.ts:258 · nivel de archivo
- src/application/services.ts:91,107,117,531,552,586,698,712,727,741,776 · MovementRow, RecipeRow, ProductionRequirementRow, StockApplicationService
- src/application/stockApi.ts:13,17,26,60 · StockInventoryRow, StockRecipe, StockBatch, ItemForm
- src/components/ArchitectureView.tsx:10 · indicators
- src/components/contabilidad/OperationQuantityField.test.tsx:15 · nivel de archivo
- src/components/dashboard/DashboardSections.tsx:167,202 · InventoryComparison, ProductionPanel
- src/components/produccion/ProductionBatches.tsx:107-108,302-303,306,349,382,429,434,437,445,492,542,565-566 · ProductionBatches, Requirements, PlanForm, FinishForm, AdjustmentForm, BatchTrace
- src/components/produccion/RecipeCatalog.tsx:102,122 · RecipeTableRows
- src/components/stock/InventoryCatalog.tsx:51,175,185,202 · InventoryCatalog, CatalogForm
- src/components/stock/InventoryMovements.tsx:80,83,156,158-159,263 · InventoryMovements, MovementForm
- src/data/seed.ts:77,86,216 · createSeedDatabase, seedInitialStock
- src/domain/stock.ts:102,105,120,160,191,253,268,279,285,295,311,321,428 · FinishedProduct, StockMovement, StockMovementFactory, MovementParams, RecipeDetail, RecipeVersion, ProductionBatch
- src/server/accounting/operations.ts:110 · trade
- src/server/accounting/routes.ts:50 · createAccountingRouter
- src/server/dashboard/dashboard.integration.test.ts:41 · nivel de archivo
- src/server/dashboard/routes.ts:37,45,56,72 · stockDashboard, productionDashboard
- src/server/stock/batch-access.integration.test.tsx:45 · nivel de archivo
- src/server/stock/production.ts:10,26-27,31,35 · recipeInclude, preview
- src/server/stock/repository.ts:7,53-54,60,67 · itemInclude, postStock
- src/server/stock/routes.ts:33,38,44,48,55,61,66,73,75,85,88,118-121,123,125,129,138-139,142,148,203,208,211,218 · readStock, createStockRouter
- src/server/stock/validation.ts:20 · editableItem

</details>

## R05 · Stock · Existencia e Item · aprobado

Mínimo duplicado en existencia e ítem, alerta hasta 1,5 veces el mínimo. Se recomienda usar mínimo individual para evitar alertas contradictorias.

<details><summary>Ubicaciones y símbolos en la revisión base</summary>

- prisma/initial-data.ts:52 · seedInitialData
- prisma/migrations/20261129000100_initial/migration.sql:184,215,625 · item_inventariable, existencia_stock
- prisma/schema.prisma:234,274 · ItemInventariable, ExistenciaStock
- prisma/showcase-data.ts:18-23,51,60,72 · materials, catalog
- prisma/showcase.integration.test.ts:45 · db
- src/application/services.ts:77,80,440,443,796,802-805 · InventoryRow, StockApplicationService
- src/application/stockApi.ts:53 · ItemForm
- src/components/ArchitectureView.tsx:9 · indicators
- src/components/contabilidad/OperationQuantityField.tsx:5,25,36 · minimum, OperationQuantityField
- src/components/dashboard/DashboardSections.tsx:24-25,123,136-137,165,178 · stockStates, StockPanel, InventoryComparison
- src/components/seguridad/SecurityControlPanel.tsx:20-24,74 · policyFields, SecurityControlPanel
- src/components/stock/InventoryCatalog.tsx:17-19,53,97,102,120,168,191 · statuses, InventoryCatalog, CatalogForm
- src/data/seed.ts:22,209 · createSeedDatabase, seedInitialStock
- src/domain/stock.ts:47,53-54,67,72,82,97,104,115,130,144 · InventoriableItem, RawMaterial, FinishedProduct, StockExistence
- src/server/accounting/purchase-payments.integration.test.ts:21 · nivel de archivo
- src/server/dashboard/dashboard.integration.test.ts:41,91 · nivel de archivo
- src/server/dashboard/routes.ts:12,37,44-45 · stockDashboard
- src/server/stock/repository.ts:72,85-88 · postStock, stockStatus
- src/server/stock/routes.ts:12,53,56-57,123,126-127,138,145-146 · readStock, createStockRouter
- src/server/stock/validation.ts:5,14 · amount, editableItem

</details>

## R06 · Stock · Existencia y Movimiento · aprobado

Saldo no negativo en SQL, dominio y repositorio. Se recomienda habilitación global crítica y reposición parcial para evitar bloquear ingresos.

<details><summary>Ubicaciones y símbolos en la revisión base</summary>

- prisma/migrations/20261129000100_initial/migration.sql:214,233,625-626 · existencia_stock, movimiento_stock
- prisma/schema.prisma:273,292,482 · ExistenciaStock, MovimientoStock, CategoriaMovimiento
- prisma/showcase-data.ts:195 · populateShowcase
- prisma/showcase-integrity.ts:149,155-156,159-160 · verifyShowcase
- src/application/accountingApi.ts:12 · AccountingItem
- src/application/services.test.ts:226,237-238,241,314-315,366-367 · nivel de archivo
- src/application/services.ts:76,116,439,443,585,587,697-698,762,764,802-805 · InventoryRow, ProductionRequirementRow, StockApplicationService
- src/components/contabilidad/OperationForm.tsx:126 · OperationForm
- src/components/dashboard/DashboardSections.tsx:61,64,77,127 · Metric, AccountingPanel, StockPanel
- src/components/produccion/ProductionBatches.tsx:303,306,385,427,434 · Requirements, FinishForm
- src/components/stock/InventoryCatalog.tsx:53,119 · InventoryCatalog
- src/components/stock/InventoryMovements.tsx:219,286 · MovementForm
- src/data/seed.ts:220 · seedInitialStock
- src/domain/stock.ts:53-54,129,135,137,139,144,428 · InventoriableItem, StockExistence, ProductionBatch
- src/server/accounting/accounting-issues.integration.test.ts:16 · nivel de archivo
- src/server/accounting/routes.ts:51 · createAccountingRouter
- src/server/dashboard/routes.ts:37,43 · stockDashboard
- src/server/security/router.ts:17 · auditFilters
- src/server/stock/production.ts:32,35,98,175,189,192-193 · preview, startBatch, adjustBatch, cancelBatch
- src/server/stock/repository.ts:51,66-67,72-73,79 · postStock
- src/server/stock/routes.ts:52,56-57,68,127,146,175 · readStock, createStockRouter

</details>

## R07 · Stock · Movimiento · invariante

Cantidad positiva con tres decimales según unidad, inicial único y reversa vinculada. Se recomienda mantener postStock contra la doble imputación.

<details><summary>Ubicaciones y símbolos en la revisión base</summary>

- prisma/initial-data.ts:12,41,59,61 · seedInitialData
- prisma/migrations/20261129000100_initial/migration.sql:17,303,629 · operacion_contable, consumo_produccion
- prisma/schema.prisma:35,44,217,415 · TipoMovimientoStock, UnidadMedida, OperacionContable
- prisma/showcase-data.ts:7,143-144,146,249 · populateShowcase
- prisma/showcase-integrity.ts:75,108 · verifyShowcase
- src/application/services.ts:15,88 · MovementRow
- src/application/stockApi.ts:16,73,77,139-141 · StockMovementRow, ManualMovementForm, listMonthlyStockSheets
- src/components/ArchitectureView.tsx:4-5,24 · modules, patterns
- src/components/contabilidad/OperationsPanel.tsx:154,196 · OperationDetails
- src/components/dashboard/DashboardSections.tsx:19,21,119,144-146 · movementNames, StockPanel
- src/components/produccion/ProductionBatches.tsx:9,198-199,562-563 · ProductionBatches, BatchTrace
- src/components/stock/InventoryMovements.tsx:12,18,23,30-31,33,35,65,82,99,103,129,137,154,183,187,209-210,213-214,238,250,263,294 · OperationKind, movementLabels, manualKinds, movementKindLabel, InventoryMovements, movementReference, canCorrectManually, MovementForm
- src/domain/stock.ts:5-6,15,157,164,166,195,205,241,244,257,272,281 · MovementKind, StockMovement, StockMovementFactory, MovementParams, RecipeDetail
- src/server/accounting/operations.ts:8,95,140,215,219,224 · operationRow, trade, reverseOperation
- src/server/dashboard/dashboard.integration.test.ts:35,42,92 · nivel de archivo
- src/server/dashboard/routes.ts:47 · stockDashboard
- src/server/stock/production.ts:6,31,132,137,147,169,193,198-199 · preview, finishBatch, adjustBatch, cancelBatch
- src/server/stock/repository.ts:3,20,35,44,49,53-54,63 · StockPosting, makeMovement, postStock
- src/server/stock/routes.ts:12,69,88,123,138,159-160,162,165,180,190,192,195,208 · readStock, createStockRouter
- src/server/stock/validation.ts:7,14,32,36-37,48,53 · quantity, editableItem, stockMovement, finishInput

</details>

## R08 · Stock · Planilla · pendiente

En kg, regalos por texto. Se recomienda ratificar neto mensual T04 para evitar doble cómputo.

<details><summary>Ubicaciones y símbolos en la revisión base</summary>

- src/application/services.test.ts:248,273,287,311,359-360 · nivel de archivo
- src/application/services.ts:139,141,154,156-158,449,451,454,466,468,470,488,820,822,824,835,858,885,897 · MonthlyStockCategory, MonthlyStockRow, MonthlyStockSheet, StockApplicationService, MonthlyStockValues, FinishedProductMonthlyStockSheet, finishedProductMonthlyStockSheets, monthlyStockSheets, createEmptyMonthlyStockValues, sumMonthlyRows
- src/application/stockApi.ts:1,121-122,131,144 · colors, listMonthlyStockSheets
- src/components/stock/MonthlyStockSheet.tsx:2,5-6,9,85,102 · MonthlyStockSheetProps, MonthlyStockSheet, NumericColumn, columnsFor
- src/components/stock/StockModule.tsx:3-4,10,13,35,41,70,72-73 · View, StockModule
- src/server/csv.ts:3 · Cell

</details>

## R09 · Producción · Receta y Detalle · aprobado

Versión vigente única, escala proporcional, techo tras redondeo. Se recomienda usar cociente exacto para evitar faltantes de indivisibles.

<details><summary>Ubicaciones y símbolos en la revisión base</summary>

- prisma/initial-data.ts:11,34,65-69,76-78,80,82 · seedInitialData
- prisma/migrations/20261129000100_initial/migration.sql:245-246,249-250,255,259-261,266,274,466,469,556,559,562,565,568,574,628 · receta, detalle_receta, produccion, consumo_produccion
- prisma/reset.ts:32 · verifyInitialState
- prisma/schema.prisma:221-222,242,264,313-314,317-318,323,326,329,332-334,338,343-344,351,361 · UnidadMedida, ItemInventariable, Producto, Receta, DetalleReceta, Produccion
- prisma/showcase-data.ts:6,109,114,116,120-122,129-130,182,184,195,203,255 · populateShowcase
- prisma/showcase-integrity.ts:17,122,124-128 · verifyShowcase
- prisma/showcase-runner.ts:24 · runShowcase
- src/application/database.ts:5,27,43,78,93 · DatabaseSnapshot, InMemoryDatabase
- src/application/navigation.ts:12 · resolveDefaultModuleForUser
- src/application/services.test.ts:118,137-138,145,151,161,172,251,256,258,351 · nivel de archivo
- src/application/services.ts:101,106,543-545,547-548,550-553,575-577,663,670-671,680,692,754,787-790,839-843 · RecipeRow, StockApplicationService, finishedProductMonthlyStockSheets
- src/application/stockApi.ts:1,17,21-22,33,39,42,46,63,92,101-103 · StockRecipe, StockBatch, StockSnapshot, WireSnapshot, emptyStock, BatchForm, stockApi
- src/components/ArchitectureView.tsx:4 · modules
- src/components/dashboard/DashboardSections.tsx:159 · InventoryComparison
- src/components/produccion/ProduccionModule.tsx:8,10,21,25,28,46,50,56-57,60-61 · View, ProduccionModule
- src/components/produccion/ProductionBatches.tsx:14,37,44,56,65,72,97,106-108,157,172,262-263,265-266,272,280,290,315,318,324,326-327,333,343-346,349,358,369,372,378,382,422,536 · Props, ProductionBatches, SummaryDatum, useRequirements, PlanningEstimate, PlanForm, FinishForm, BatchTrace
- src/components/produccion/RecipeCatalog.tsx:3,11-12,17,19,23,26-27,29-30,37,51-52,63-64,67-68,70-73,75-78,88-89,91,100-102,104-106,119,131,134,139,156,170,179-180,184 · RecipeVersionRow, RecipeInput, Props, RecipeCatalog, RecipeTableRows, RecipeForm
- src/config/modules.ts:42,45 · moduleCatalog
- src/data/seed.ts:6-7,27,39,42,82,98-99,109-113,116,126-130,133,143-147,150,160-163,166,176-180 · createSeedDatabase
- src/domain/security.ts:13 · PermissionCode
- src/domain/stock.ts:275,281,285,289,294,299,301-302,307,316,320,403,440 · RecipeDetail, RecipeVersion, ProductionBatch
- src/server/security/router.ts:172 · rateLimit
- src/server/security/seed.ts:30 · seedSecurity
- src/server/stock/batch-access.integration.test.tsx:43,45,52,54,61 · nivel de archivo
- src/server/stock/catalog-access.integration.test.ts:52 · nivel de archivo
- src/server/stock/production.ts:4,10-12,15-19,21,24-27,30-31,43,55-56,75,77,81,97,113 · recipeInclude, batchInclude, StoredRecipe, getRecipe, preview, getBatch, saveBatch, validateBatch, startBatch, finishBatch
- src/server/stock/routes.ts:11,13,16,18-19,26,29,32,36-37,43,71-73,79,200-201,214-218,220,223-226 · catalogPermissions, recipePermissions, batchPermissions, readStock, createStockRouter
- src/server/stock/validation.ts:41,43,46 · recipeInput, batchInput

</details>

## R10 · Producción · Lote · aprobado

Borrador, validación, inicio y cierre sin reserva. Se recomienda inicio directo con control concurrente y aprobación global opcional.

<details><summary>Ubicaciones y símbolos en la revisión base</summary>

- prisma/initial-data.ts:11,74,77,81-84,86-88,90 · seedInitialData
- prisma/migrations/20261129000100_initial/migration.sql:23,272,472 · produccion, consumo_produccion
- prisma/migrations/20261214000200_restore_legacy_batch_read_grant/migration.sql:1,36,42 · nivel de archivo
- prisma/reset.ts:35 · verifyInitialState
- prisma/schema.prisma:53,55-57,59,349 · EstadoProduccion, Produccion
- prisma/showcase-data.ts:6,8,202-203,205-207,217-218,254-255,258 · populateShowcase
- prisma/showcase-integrity.ts:16,20,37,59,122-123,126,128,136,142 · verifyShowcase
- prisma/showcase-plan.test.ts:18 · nivel de archivo
- prisma/showcase-runner.ts:24 · runShowcase
- prisma/showcase.ts:19 · main
- src/application/database.ts:4,28,44 · DatabaseSnapshot, InMemoryDatabase
- src/application/navigation.ts:12 · resolveDefaultModuleForUser
- src/application/services.test.ts:78,118,164,173,208,223,337,342,349,354,364-365 · nivel de archivo
- src/application/services.ts:17,121,179,184,190,558,561-571,620,661,669,675-676,686,695,702-703,713,751-752,754 · ProductionBatchRow, SecurityApplicationService, StockApplicationService
- src/application/stockApi.ts:1,18,34,39,43,46,63-64,84,93,104-111 · StockBatch, StockSnapshot, WireSnapshot, emptyStock, BatchForm, FinishBatchForm, batchRoute, stockApi
- src/components/ArchitectureView.tsx:4,9,24 · modules, indicators, patterns
- src/components/contabilidad/MovementsPanel.tsx:9,101 · statuses, MovementTable
- src/components/dashboard/DashboardSections.tsx:105,188,191-192,197-199,214-218 · AccountingPanel, ProductionPanel
- src/components/produccion/ProduccionModule.tsx:7,10,20,24-25,27-28,35,37-43,46,52-54 · View, ProduccionModule
- src/components/produccion/ProductionBatches.tsx:4,16-19,21-22,24-26,28,33,36,45-46,51,55-56,62,64,66-68,74,89,92,113,115-116,118,124,129,137-138,141,143,149,153,162,166,181,202,208-209,211,214-215,218,222,226-228,230-231,233-243,254-255,289-290,315,317,322,324-325,353,356,358,364,369,371,378,380,459,475,531-533,535-536,553,555 · BatchInput, FinishInput, BatchAdjustment, BatchDetail, batchStateLabels, BatchAction, Props, ProductionBatches, StateBadge, PlanningEstimate, PlanForm, FinishForm, AdjustmentForm, BatchTrace
- src/components/seguridad/AccessLog.tsx:100,132 · AccessLog
- src/components/seguridad/SeguridadModule.tsx:55 · SeguridadModule
- src/components/seguridad/userAccessDraft.test.ts:6-7,13-14,22,24,30-31,36-37 · roles, user
- src/components/stock/InventoryMovements.tsx:123 · InventoryMovements
- src/components/stock/StockModule.tsx:44,48 · StockModule
- src/config/modules.ts:42,45 · moduleCatalog
- src/data/seed.ts:28,39,43 · createSeedDatabase
- src/domain/dashboard.ts:11 · dashboardAccess
- src/domain/security.ts:14-15,26 · PermissionCode, AuditResult
- src/domain/stock.ts:17,19-21,23,340,346,350-351,355-356,360-361,366,370,385,387-389,391,396,409,432,436 · ProductionStateName, DraftState, ValidatingStockState, RejectedState, ConfirmedState, InProductionState, WithWasteState, FinishedState, productionStates, ProductionBatch
- src/server/accounting/reports.ts:38,74 · ledgerRows, queryMovements
- src/server/accounting/routes.ts:34 · createAccountingRouter
- src/server/accounting/validation.ts:30 · movementFilters
- src/server/dashboard/routes.ts:53,55,65-66,68-69,71,75-76,78-79,83,91-92 · productionDashboard
- src/server/security/access-revocation.integration.test.ts:15-16 · nivel de archivo
- src/server/security/auth.ts:92,108,113,119,125,129,246 · PrismaSecurityService
- src/server/security/direct-grant.integration.test.tsx:37-39,41,47,62,71,77,80 · nivel de archivo
- src/server/security/legacy-role-repair.integration.test.ts:6,12,20,33 · migrationFile
- src/server/security/router.ts:22,120 · auditFilters, createSecurityRouter
- src/server/security/seed.ts:30 · seedSecurity
- src/server/security/user-access-editor.integration.test.ts:65,70-71,78,81,90,92,96,98,112,114,130 · nivel de archivo
- src/server/stock/batch-access.integration.test.tsx:13,17,19,30,38,44-45,48-51,54-55,61,65-66,68 · nivel de archivo
- src/server/stock/catalog-access.integration.test.ts:41,52 · nivel de archivo
- src/server/stock/production.ts:4,7,11,13,40-43,49-50,53,57-61,65,67,71-73,76-78,83,85,88,94-96,99,104-106,115,129,132,141,145,149,156,161,164-165,168,170,176,180-181,199,204,208-209,211 · batchInclude, StoredBatch, getBatch, requireState, saveBatch, validateBatch, startBatch, finishBatch, adjustBatch, cancelBatch, reportWaste
- src/server/stock/repository.ts:48 · makeMovement
- src/server/stock/routes.ts:11,13,16-19,28-29,42,77-78,102,107,166,229-231,233-235,239-244,248-251 · catalogPermissions, inventoryPermissions, recipePermissions, batchPermissions, readStock, createStockRouter
- src/server/stock/validation.ts:46 · batchInput

</details>

## R11 · Producción · Consumo y Lote · aprobado

Merma por insumo y producto, causa por desvío o cero. Se recomienda una pérdida por lote con umbral opcional para evitar doble salida.

<details><summary>Ubicaciones y símbolos en la revisión base</summary>

- prisma/initial-data.ts:83,88 · seedInitialData
- prisma/migrations/20261129000100_initial/migration.sql:17,23,278,283-284,406,411,414,619,622,627 · produccion, consumo_produccion
- prisma/schema.prisma:38-39,58,244,355,364-366,541-542,547,553 · TipoMovimientoStock, EstadoProduccion, ItemInventariable, Produccion, ConfiguracionContable, ConsumoProduccion
- prisma/showcase-data.ts:208-211,215,225 · populateShowcase
- prisma/showcase-integrity.ts:17,122,127-136,139,141-142 · verifyShowcase
- src/application/services.test.ts:342,353 · nivel de archivo
- src/application/services.ts:126,504,566,665-666,706,713,719-721,723,726-728,731-732,740,746,863 · ProductionBatchRow, StockApplicationService, monthlyStockSheets
- src/application/stockApi.ts:26-27,65-66,68-69,73,108 · StockBatch, FinishBatchForm, ManualMovementForm, stockApi
- src/components/ArchitectureView.tsx:4 · modules
- src/components/LoginScreen.tsx:56 · LoginScreen
- src/components/dashboard/DashboardSections.tsx:19-20,193,200,206,208-210,212 · movementNames, ProductionPanel
- src/components/produccion/ProduccionModule.tsx:51 · ProduccionModule
- src/components/produccion/ProductionBatches.tsx:27,33,50,56,108,137-139,175,177,181,231,240,254,367,379-381,383-384,390,392-393,395,398,401,409-410,413,415-416,418-419,426,428,437,445,449-450,453,460,462,532-533,538-548,553 · batchStateLabels, BatchAction, Props, ProductionBatches, StateBadge, PlanForm, FinishForm, BatchTrace
- src/components/stock/InventoryMovements.tsx:21,24,33,220 · movementLabels, manualKinds, MovementForm
- src/data/seed.ts:24,32 · createSeedDatabase
- src/domain/stock.ts:9-10,22,167-168,216-217,220-221,361,364-365,390,405,427-429,442 · MovementKind, ProductionStateName, StockMovement, StockMovementFactory, InProductionState, WithWasteState, productionStates, ProductionBatch
- src/server/dashboard/routes.ts:55-56,62,73-74,76,78-79,87-89 · productionDashboard
- src/server/security/auth.ts:218,229,294 · PrismaSecurityService, consumeEmailToken
- src/server/stock/batch-access.integration.test.tsx:45,55 · nivel de archivo
- src/server/stock/production.ts:11,44,66,87,103,106-107,111-113,115-116,118,120,122-123,125-127,130,132,135-137,140,142,145-146,148,153,155,157,159,174,176,208,210 · batchInclude, getBatch, saveBatch, validateBatch, startBatch, finishBatch, adjustBatch, reportWaste
- src/server/stock/repository.ts:38-39 · makeMovement
- src/server/stock/routes.ts:11,44,79,81,84,86,241 · readStock, createStockRouter
- src/server/stock/validation.ts:32,48-49,51-53 · stockMovement, finishInput

</details>

## R12 · Contabilidad · DetalleOperacion · aprobado

ARS HALF_UP en dominio, Math.round en vista, precio unitario manual. Se recomienda total autoritativo y referencia por ítem para evitar redondeo y recarga.

<details><summary>Ubicaciones y símbolos en la revisión base</summary>

- prisma/initial-data.ts:52,97,99 · seedInitialData
- prisma/migrations/20261129000100_initial/migration.sql:185,300-301,320-322,331-332,341-342,366,380-382,400 · item_inventariable, operacion_contable, detalle_operacion, envio_venta, descuento_venta, movimiento_economico, balance_mensual, configuracion_contable
- prisma/schema.prisma:235,402,412-413,441-443,454-455,464-465,490,512-514,536 · ItemInventariable, TipoDescuento, OperacionContable, DetalleOperacion, EnvioVenta, DescuentoVenta, MovimientoEconomico, BalanceMensual, ConfiguracionContable
- prisma/showcase-data.ts:18-23,26-28,52,61,72,138,174,196,226,241,244 · materials, products, catalog, populateShowcase
- prisma/showcase.integration.test.ts:45 · db
- src/application/accountingApi.ts:10,12,25,32,113 · OperationLine, AccountingItem, Operation, accountingMoney
- src/application/services.ts:78,441 · InventoryRow, StockApplicationService
- src/application/stockApi.ts:54 · ItemForm
- src/components/contabilidad/AccountingControls.tsx:2,61-63 · LedgerTotals
- src/components/contabilidad/BalancesPanel.tsx:3,102,106-107,143,151,170-172 · BalancesPanel, BalanceTable
- src/components/contabilidad/MovementsPanel.tsx:3,98-100 · MovementTable
- src/components/contabilidad/OperationForm.tsx:3,13,16,43-45,56,115,122,126,137,143,154 · DraftLine, newLine, OperationForm
- src/components/contabilidad/OperationsPanel.tsx:4,82-84,148-150,160-161,165,170-172 · OperationsPanel, OperationDetails
- src/components/dashboard/DashboardSections.tsx:2,13 · currency
- src/components/stock/InventoryCatalog.tsx:121,169,194 · InventoryCatalog, CatalogForm
- src/domain/accounting.test.ts:2,6,9,15 · nivel de archivo
- src/domain/accounting.ts:5,7-8,11,13,19,27,31,35,39-43,47,51,57-58 · money, EconomicLine, Discount, FixedDiscount, PercentageDiscount, CommercialTotal, EconomicBalance
- src/domain/stock.ts:48,68,72,83,98,104,116 · InventoriableItem, RawMaterial, FinishedProduct
- src/lib/format.ts:19 · moneyFormatter
- src/server/accounting/accounting-issues.integration.test.ts:20 · nivel de archivo
- src/server/accounting/operations.ts:3,83,86,93-94,97,115,121,124,132,134,144,152,155,171,173-174,198 · settlement, operationRow, trade, addSettlement, recordPayment, recordOperation
- src/server/accounting/purchase-payments.integration.test.ts:21,25,31 · nivel de archivo
- src/server/accounting/reports.ts:3,47,52,171-172 · metrics, accountingSummary
- src/server/accounting/routes.ts:51 · createAccountingRouter
- src/server/accounting/validation.ts:9-10,12,14-15,20-21,25 · money, positiveMoney, line, trade, standalone, operationInput, paymentInput
- src/server/dashboard/dashboard.integration.test.ts:36,41,45,47,50 · nivel de archivo
- src/server/dashboard/routes.ts:5,131-133,140 · accountingDashboard
- src/server/stock/routes.ts:56,126,145 · readStock, createStockRouter
- src/server/stock/validation.ts:15 · editableItem

</details>

## R13 · Contabilidad · Descuento y Envío · aprobado

5, 15 o 100 por permiso, envío cobrado primero y costo separado. Se recomienda topes globales por permiso conservando prioridad para conciliar caja.

<details><summary>Ubicaciones y símbolos en la revisión base</summary>

- prisma/initial-data.ts:15,31,100 · catalog, seedInitialData
- prisma/migrations/20261129000100_initial/migration.sql:38,328,334,338,340,344,592,595 · envio_venta, descuento_venta
- prisma/migrations/20261214000300_accounting_shipping_and_recurrence/migration.sql:4,8-9 · operacion_contable
- prisma/schema.prisma:397,427-428,451,458,461,463,468 · TipoDescuento, OperacionContable, EnvioVenta, DescuentoVenta
- prisma/showcase-data.ts:227-228 · populateShowcase
- prisma/showcase-integrity.ts:85,88-90,92-93,96,103-107 · verifyShowcase
- prisma/showcase.integration.test.ts:23 · db
- src/application/accountingApi.ts:8-9,15,33-34,50-51 · Discount, Shipping, AccountingCatalog, Operation, OperationInput
- src/components/ArchitectureView.tsx:27 · patterns
- src/components/contabilidad/OperationForm.tsx:3,31-34,44-45,77-78,142-143,147-148 · OperationForm
- src/components/contabilidad/OperationsPanel.tsx:160-162 · OperationDetails
- src/components/seguridad/useActionFeedback.ts:3 · nivel de archivo
- src/domain/accounting.test.ts:2,5,7,10,14,16-17 · nivel de archivo
- src/domain/accounting.ts:17,22,26,30,36,39,41-43,45-47,49,51 · Discount, FixedDiscount, PercentageDiscount, CommercialTotal
- src/domain/security.ts:20 · PermissionCode
- src/server/accounting/accounting-issues.integration.test.ts:5,20,26-27 · nivel de archivo
- src/server/accounting/operations.ts:3,21,26,29,85,98-99,114,117-120,135-136,144-147,152,156-157,161-162,173-174 · operationInclude, extraCategories, discountLimit, settlement, operationRow, trade, addSettlement, recordPayment
- src/server/accounting/routes.ts:13,51 · createAccountingRouter
- src/server/accounting/validation.ts:20-21 · operationInput
- src/server/dashboard/dashboard.integration.test.ts:50 · nivel de archivo
- src/server/dashboard/routes.ts:121 · accountingDashboard
- src/server/security/admin.ts:272 · runSecurityAction
- src/server/security/auth.ts:208 · PrismaSecurityService
- src/server/security/legacy-role-repair.integration.test.ts:29 · migrationFile
- src/server/security/seed.ts:16,43 · accountingPermissions, seedSecurity
- src/server/security/user-management.integration.test.ts:107 · nivel de archivo

</details>

## R14 · Contabilidad · Operación y Movimiento · invariante

Contado completo, crédito parcial, anulación con compensación y devolución opcional. Se recomienda corregir por diferencias para preservar caja y saldo.

<details><summary>Ubicaciones y símbolos en la revisión base</summary>

- prisma/initial-data.ts:98,105 · seedInitialData
- prisma/migrations/20261129000100_initial/migration.sql:32,367-368,484,598 · movimiento_economico, consumo_produccion
- prisma/schema.prisma:384,482,491-494 · MedioPago, CategoriaMovimiento, MovimientoEconomico
- prisma/showcase-data.ts:1-3,32,85,100,135,163,165,171-172,176,188-189,222-223,233-234,239,242,246,256 · methods, populateShowcase
- prisma/showcase-integrity.ts:68-69,73,76,78,85-91,95,97-99,107,119 · verifyShowcase
- prisma/showcase.ts:19 · main
- src/application/accountingApi.ts:6,27-28,47-48,66,74,101-103 · PaymentMethod, Operation, OperationInput, Movement, MovementQuery, accountingApi
- src/components/ArchitectureView.tsx:11 · indicators
- src/components/LoginScreen.tsx:77 · LoginScreen
- src/components/contabilidad/AccountingControls.tsx:2,6,34,36,38-39 · paymentLabels, PaymentSelect
- src/components/contabilidad/MovementsPanel.tsx:6,9,26,43,60,80 · statuses, MovementsPanel, MovementTable
- src/components/contabilidad/OperationForm.tsx:4,10,68,75,102,136-137 · OperationForm
- src/components/contabilidad/OperationsPanel.tsx:5,11,76,83-84,86,108,117,119-120,122,124,128-129,149-150,180,189,191,195-196 · OperationsPanel, OperationDetails
- src/components/dashboard/DashboardSections.tsx:17,72,86-87,95,110-111 · paymentNames, AccountingPanel
- src/components/produccion/ProductionBatches.tsx:95,121,132,155,170,183,193,202,204,315,320,358,369,374,462,470,473,499,507,512,524 · ProductionBatches, PlanForm, FinishForm, AdjustmentForm, ReasonForm
- src/components/produccion/RecipeCatalog.tsx:47,132,137,224 · RecipeCatalog, RecipeForm
- src/components/seguridad/UsersTable.tsx:136 · UsersTable
- src/components/stock/InventoryCatalog.tsx:73,143,150,213 · InventoryCatalog, CatalogForm
- src/components/stock/InventoryMovements.tsx:108,192,201,292 · InventoryMovements, MovementForm
- src/components/stock/StockControls.tsx:74,76,80,91,95 · Tabs, useOperation
- src/domain/accounting.ts:55 · CommercialTotal
- src/server/accounting/accounting-issues.integration.test.ts:19,22-23,29,35,39,42 · nivel de archivo
- src/server/accounting/operations.ts:9,13,80,90,94,124-126,144,147,152-153,155-158,165,168,170-174,187,202,206-207,215,217,229 · PaymentInput, settlement, operationRow, trade, addSettlement, recordPayment, recordOperation, reverseOperation, renewExpense
- src/server/accounting/purchase-payments.integration.test.ts:6,10,12,24,27,30,40,43-44,46,48-49,51,53 · nivel de archivo
- src/server/accounting/reports.ts:37-38,40,70,72 · ledgerRows, queryMovements
- src/server/accounting/routes.ts:13,15,72,76,79-80,88,100,117,120 · createAccountingRouter
- src/server/accounting/validation.ts:6,11,14,25-26,30 · paymentMethod, common, trade, paymentInput, reversalInput, movementFilters
- src/server/dashboard/dashboard.integration.test.ts:44-46,49-51,61 · nivel de archivo
- src/server/dashboard/routes.ts:9,132-133,140,146-147 · accountingDashboard
- src/server/security/admin.ts:148,181-182,184 · runSecurityAction
- src/server/security/auth.ts:129,172 · PrismaSecurityService
- src/server/security/router.ts:65 · createSecurityRouter

</details>

## R15 · Contabilidad · Operación · aprobado

Cliente texto opcional, proveedor obligatorio solo en formulario. Se recomienda vínculo opcional y reasignación aprobada para evitar homónimos.

<details><summary>Ubicaciones y símbolos en la revisión base</summary>

- prisma/initial-data.ts:53,96,98 · seedInitialData
- prisma/migrations/20261129000100_initial/migration.sql:194,295 · materia_prima, operacion_contable
- prisma/schema.prisma:251,407 · MateriaPrima, OperacionContable
- prisma/showcase-data.ts:30-31,52,136,173,189,223,240,243 · suppliers, customers, catalog, populateShowcase
- src/application/accountingApi.ts:20,42 · Operation, OperationInput
- src/application/services.test.ts:302 · nivel de archivo
- src/application/services.ts:631,635,647,653 · StockApplicationService
- src/application/stockApi.ts:9,56 · StockInventoryRow, ItemForm
- src/components/contabilidad/OperationForm.tsx:73,98,141 · OperationForm
- src/components/contabilidad/OperationsPanel.tsx:76,81,137,146 · OperationsPanel, OperationDetails
- src/components/stock/InventoryCatalog.tsx:42,86,105,116,171,197 · InventoryCatalog, CatalogForm
- src/domain/stock.ts:70,85 · RawMaterial
- src/server/accounting/operations.ts:92,130 · operationRow, trade
- src/server/accounting/validation.ts:13 · trade
- src/server/stock/routes.ts:58,128,147 · readStock, createStockRouter
- src/server/stock/validation.ts:16 · editableItem

</details>

## R16 · Contabilidad · Categoría y Operación · satisfecho

Categoría activa por tipo y recurrencias con confirmación manual. Se recomienda mantener recordatorio para evitar cargos automáticos.

<details><summary>Ubicaciones y símbolos en la revisión base</summary>

- prisma/initial-data.ts:36,94 · seedInitialData
- prisma/migrations/20261129000100_initial/migration.sql:35,304-305,348,355,362,481,604 · operacion_contable, categoria_movimiento, movimiento_economico, consumo_produccion
- prisma/migrations/20261214000300_accounting_shipping_and_recurrence/migration.sql:1,3,7 · operacion_contable
- prisma/reset.ts:33 · verifyInitialState
- prisma/schema.prisma:391,416-418,471,479,486,496 · FrecuenciaEgreso, OperacionContable, CategoriaMovimiento, MovimientoEconomico
- prisma/seed.ts:10 · demo
- prisma/showcase-data.ts:42-44,77,83,163,170,176 · catalog, populateShowcase
- prisma/showcase-integrity.ts:77,85,88,92,103,107 · verifyShowcase
- prisma/showcase.integration.test.ts:23 · db
- src/application/accountingApi.ts:15,56 · AccountingCatalog, OperationInput
- src/components/contabilidad/BalancesPanel.tsx:129,140 · BalancesPanel
- src/components/contabilidad/ContabilidadModule.tsx:84 · ContabilidadModule
- src/components/contabilidad/MovementsPanel.tsx:11-12,41,58,87 · MovementsPanel, MovementTable
- src/components/contabilidad/OperationForm.tsx:42,85,99,139-140 · OperationForm
- src/components/contabilidad/OperationsPanel.tsx:63,129,157-159,181 · OperationsPanel, OperationDetails
- src/components/dashboard/DashboardSections.tsx:95 · AccountingPanel
- src/components/seguridad/SecurityControlPanel.tsx:105 · SecurityControlPanel
- src/server/accounting/accounting-issues.integration.test.ts:5,17,36 · nivel de archivo
- src/server/accounting/operations.ts:1,22,26,46,60-61,81,84-85,100,146,159,161,190,192,198-199,202,214,224,232-233,235,237-238,240 · operationInclude, extraCategories, dueDate, category, settlement, operationRow, trade, addSettlement, recordOperation, reverseOperation, renewExpense
- src/server/accounting/reports.ts:11,36,47,52,54,60,70 · ledgerInclude, ledgerRows, metrics, queryMovements
- src/server/accounting/routes.ts:45-46,49,89,117,119 · createAccountingRouter
- src/server/accounting/validation.ts:23 · operationInput
- src/server/dashboard/routes.ts:99,105,120-121 · accountingDashboard
- src/server/security/admin.ts:7,325 · updateUserAccess
- src/server/security/auth.ts:71 · requireCurrentActor

</details>

## R17 · Contabilidad · Balance y Configuración · invariante

Última versión mensual más patrimonio, sin cierre formal ni partida doble. Se recomienda preservar versiones para evitar reescribir informes.

<details><summary>Ubicaciones y símbolos en la revisión base</summary>

- prisma/initial-data.ts:5,93,112-113 · seedInitialData
- prisma/migrations/20261129000100_initial/migration.sql:376,378,386,390-391,394,400,493,610,613,616 · balance_mensual, balance_detalle, configuracion_contable, consumo_produccion
- prisma/migrations/20261214000200_restore_legacy_batch_read_grant/migration.sql:22 · nivel de archivo
- prisma/reset.test.ts:63,67,72,74 · database
- prisma/reset.ts:34 · verifyInitialState
- prisma/schema.prisma:85,500,508,510,518,520-521,524-525,527,530-531,536 · Usuario, MovimientoEconomico, BalanceMensual, BalanceDetalle, ConfiguracionContable
- prisma/showcase-integrity.ts:27-29,32,38-39,46-48,50,52-53,56-60,162,165 · verifyShowcase
- prisma/showcase-runner.ts:2,23,31-33 · runShowcase
- prisma/showcase.integration.test.ts:3,18,27,34-37 · db
- prisma/showcase.ts:3,16,21-23 · main
- src/application/accountingApi.ts:69,77-79,106-110 · Movement, Balance, BalanceDetails, GeneralBalance, accountingApi
- src/application/navigation.ts:16 · resolveDefaultModuleForUser
- src/application/services.ts:95-96,535-536,764 · MovementRow, StockApplicationService
- src/components/ArchitectureView.tsx:12 · indicators
- src/components/contabilidad/BalancesPanel.tsx:3,13,16,21,26,28,46-47,49,52,54,56,58,70-72,85,88-91,96,99-100,102-103,106-107,111,116,118,120,122,126,130,135-136,163,166-174,177 · BalancesPanelProps, BalancesPanel, BalanceTable
- src/components/contabilidad/ContabilidadModule.tsx:6,13,24-25,34,37,86 · Tab, ContabilidadModule
- src/components/contabilidad/MovementsPanel.tsx:100 · MovementTable
- src/components/dashboard/DashboardSections.tsx:70,100-101 · AccountingPanel
- src/components/produccion/ProductionBatches.tsx:566 · BatchTrace
- src/components/stock/InventoryMovements.tsx:83,158-159 · InventoryMovements
- src/config/modules.ts:57,61 · moduleCatalog
- src/data/seed.ts:29,52,220 · createSeedDatabase, seedInitialStock
- src/domain/accounting.test.ts:2,21-22,24-25 · nivel de archivo
- src/domain/accounting.ts:56 · EconomicBalance
- src/domain/dashboard.ts:12 · dashboardAccess
- src/domain/security.ts:21-22 · PermissionCode
- src/domain/stock.ts:149-150,176-178,197-198 · StockMovement
- src/server/accounting/accounting-issues.integration.test.ts:5,32-33,45-47 · nivel de archivo
- src/server/accounting/purchase-payments.integration.test.ts:48-49 · nivel de archivo
- src/server/accounting/reports.ts:3,15-16,19,31,33,39,46,48,51,55,59,83-85,90,92-93,95,98,100-101,105,107,113-115,118-121,124-126,129-130,132,134-137,140-141,143-147 · balanceInclude, StoredBalance, dateFilter, ledgerRows, metrics, generateBalance, balanceRow, hasNewMovements, status, selectedBalances, listBalances, detailBalance, generalBalance
- src/server/accounting/routes.ts:14-15,18-19,121,126-128,130-131,133-135,138-140,143-144,147,151-154,156-157 · access, readBalance, createAccountingRouter
- src/server/accounting/validation.ts:33 · equityInput
- src/server/dashboard/dashboard.integration.test.ts:71-73,75,77,79-81,83 · nivel de archivo
- src/server/dashboard/routes.ts:5,108-110,117-118,126-128,151-152 · accountingDashboard
- src/server/prisma.integration.test.ts:24,29-30,32-33 · nivel de archivo
- src/server/security/access-revocation.integration.test.ts:16,59,75 · nivel de archivo
- src/server/security/direct-grant.integration.test.tsx:64,67,69,73,77,82 · nivel de archivo
- src/server/security/seed.ts:17-18,40,46 · accountingPermissions, seedSecurity
- src/server/security/user-access-editor.integration.test.ts:56,65,70-71,81,129 · nivel de archivo
- src/server/stock/routes.ts:67-68 · readStock

</details>

## R18 · Transversal · Movimiento y Operación · satisfecho

Fecha civil Córdoba y stock por registro. Se recomienda mantener calendario contra desfases.

<details><summary>Ubicaciones y símbolos en la revisión base</summary>

- prisma/initial-data.ts:47 · seedInitialData
- prisma/showcase-integrity.ts:44,112 · verifyShowcase
- prisma/showcase-plan.test.ts:7-8 · nivel de archivo
- prisma/showcase-plan.ts:33 · showcasePlan
- prisma/showcase.integration.test.ts:19,41 · db
- prisma/showcase.ts:12 · main
- src/application/accountingApi.ts:1,116 · currentAccountingDate
- src/application/dashboardApi.ts:2 · nivel de archivo
- src/application/stockApi.ts:114-115 · periodFormat, monthFormat
- src/components/Dashboard.tsx:6 · nivel de archivo
- src/components/contabilidad/OperationForm.tsx:6 · nivel de archivo
- src/components/seguridad/AccessLog.tsx:16,77-78 · operatingDay, AccessLog
- src/components/stock/StockControls.tsx:9-11 · timezone, localDate, inputDate
- src/components/ui/DateInput.tsx:2,12 · DateInput
- src/domain/operatingCalendar.test.ts:2,5-7 · nivel de archivo
- src/domain/operatingCalendar.ts:1,3-4,10,36,42,48-49 · operatingCalendar, operatingDate, presetDateRange, startOfOperatingDay, operatingDateRange
- src/lib/printReport.ts:4 · generatedAt
- src/server/accounting/operations.ts:32-34,169,181,212,235 · ensureDate, recordPayment, recordOperation, reverseOperation, renewExpense
- src/server/accounting/reports.ts:18,70,84 · dateFilter, queryMovements, generateBalance
- src/server/accounting/routes.ts:14,60,123,148 · createAccountingRouter
- src/server/dashboard/dashboard.integration.test.ts:3,87,89 · nivel de archivo
- src/server/dashboard/routes.ts:7-8,40,54,66,92,97 · stockDashboard, productionDashboard, accountingDashboard
- src/server/http.ts:5,48-49 · today
- src/server/security/router.ts:153 · createSecurityRouter
- src/server/stock/routes.ts:5,80,169,182 · readStock, createStockRouter

</details>

## R19 · Transversal · Stock, Caja y Auditoría · invariante

Transacción serializable con seis intentos. Se recomienda conservar para evitar escrituras parciales.

<details><summary>Ubicaciones y símbolos en la revisión base</summary>

- prisma/initial-data.ts:20 · seedInitialData
- prisma/reset.ts:22,50 · verifyInitialState, reset
- prisma/seed.ts:2,9 · demo
- prisma/showcase-data.ts:12 · Tx
- prisma/showcase-integrity.ts:6 · Tx
- prisma/showcase-runner.ts:3,12 · runShowcase
- src/server/accounting/operations.ts:11 · Tx
- src/server/accounting/reports.ts:8 · Tx
- src/server/accounting/routes.ts:8,24,26 · createAccountingRouter
- src/server/dashboard/routes.ts:14,173 · Tx, createDashboardRouter
- src/server/http.ts:6,28 · apiError
- src/server/prisma.integration.test.ts:4,8-10,13,25 · nivel de archivo
- src/server/prisma.ts:11-12,15,19,22,24 · isTransactionConflict, transact
- src/server/security/admin.ts:5,127,279,285,295,303,322,364,375 · runSecurityAction, getUser, getRole, assertCanAdministerUser, assertCanAdministerRole, updateUserAccess, assertAdministratorExists, saveRole
- src/server/security/audit.ts:16 · writeAudit
- src/server/security/auth.ts:6,51,71,105,147,166,181,204,217,228,258,272,277,284,294 · closeUserSessions, requireCurrentActor, PrismaSecurityService, createEmailToken, hasInvitation, ensureUniqueIdentity, consumeEmailToken
- src/server/security/legacy-role-repair.integration.test.ts:17 · migrationFile
- src/server/security/seed.ts:21-23 · seedSecurity
- src/server/stock/production.ts:9 · Tx
- src/server/stock/repository.ts:5 · Tx
- src/server/stock/routes.ts:8,29,96,99,239-244 · readStock, createStockRouter

</details>

## R20 · Panel · Producto y Venta · aprobado

Indicadores por período y stock actual sin participación configurable. Se recomienda límite y participación globales con separación por unidad para comparar.

<details><summary>Ubicaciones y símbolos en la revisión base</summary>

- src/App.tsx:6,115-116 · Workspace
- src/application/dashboardApi.ts:1,4,6,8,10 · loadDashboard
- src/application/navigation.ts:17 · resolveDefaultModuleForUser
- src/components/ArchitectureView.tsx:10 · indicators
- src/components/Dashboard.tsx:4-5,10,14,23-24,29,75,80-81,88 · reportTitles, Sections, DashboardProps, Dashboard, DashboardResult
- src/components/contabilidad/ContabilidadModule.tsx:10-11,13,35,87 · Tab, ContabilidadModule
- src/components/dashboard/Charts.tsx:2,5,30,34-35,44,89 · Canvas, Bars, Doughnut
- src/components/dashboard/DashboardSections.tsx:3-4,7,9-11,28-29 · AccountingData, ProductionData, StockData, DashboardSections
- src/components/produccion/ProduccionModule.tsx:4-5,10,29,36 · View, ProduccionModule
- src/components/stock/StockModule.tsx:5,7,13,38-39,76 · View, StockModule
- src/components/ui/PdfReport.tsx:8 · Options
- src/config/modules.ts:3,17 · AppModule, moduleCatalog
- src/domain/dashboard.ts:3,5 · DashboardArea, dashboardAccess
- src/domain/operatingCalendar.test.ts:2,18 · nivel de archivo
- src/domain/operatingCalendar.ts:29 · rangeMonths
- src/lib/printReport.ts:10,65,82,101 · Report, printReport
- src/server/dashboard/dashboard.integration.test.ts:7,16,20 · nivel de archivo
- src/server/dashboard/routes.ts:6-7,15,17-18,34,52,58,96,107,155,157-159,163,165,170,173 · Access, dashboardDay, filters, stockDashboard, productionDashboard, accountingDashboard, readDashboard, DashboardData, createDashboardRouter
- src/server/index.ts:6,45 · app
- src/server/security/integration-fixture.ts:6,28 · startSecurityIntegration
- src/server/stock/batch-access.integration.test.tsx:39 · nivel de archivo
- src/server/stock/catalog-access.integration.test.ts:46 · nivel de archivo

</details>

## R21 · Búsqueda · Item, Receta, Usuario, Rol, Permiso y Operación · aprobado

Listas locales y filtros parciales. Se recomienda buscar en servidor para reducir transferencias y filtrar catálogos cargados.

<details><summary>Ubicaciones y símbolos en la revisión base</summary>

- prisma/reset-safety.ts:17,20 · resolveResetTarget
- prisma/showcase-plan.ts:21 · showcaseTarget
- src/App.tsx:140,142 · Workspace
- src/application/accountingApi.ts:31,54,60,74,82,104-105 · Operation, OperationInput, Movement, MovementQuery, endpoint, accountingApi
- src/application/dashboardApi.ts:9 · loadDashboard
- src/application/securityApi.ts:95,105,109-110,149,153 · getAuthLink, clearAuthLink, auditParameters, securityApi
- src/components/Dashboard.tsx:54-55 · Dashboard
- src/components/contabilidad/AccountingControls.tsx:29,36-39 · Select, PaymentSelect
- src/components/contabilidad/BalancesPanel.tsx:100,117,130 · BalancesPanel
- src/components/contabilidad/MovementsPanel.tsx:18-20,40-42,47,49,82,93-94,104 · MovementsPanel, MovementTable
- src/components/contabilidad/OperationForm.tsx:83,99,113,117-118,136,139,141-142 · OperationForm
- src/components/contabilidad/OperationsPanel.tsx:69,91,155 · OperationsPanel, OperationDetails
- src/components/dashboard/DashboardSections.tsx:167-168,202-203 · InventoryComparison, ProductionPanel
- src/components/produccion/ProductionBatches.tsx:58,68,218,220-222,227,230,344-346,490-492,494 · ProductionBatches, PlanForm, AdjustmentForm
- src/components/produccion/RecipeCatalog.tsx:24,30,56,65,67,174-176,205-207 · RecipeCatalog, RecipeForm
- src/components/seguridad/AccessLog.tsx:21,83,89-90,93-94,97,99-100,103,109-110,137,157 · AccessLog, FilterSelect
- src/components/seguridad/UsersTable.tsx:102,104-107 · UsersTable
- src/components/stock/InventoryCatalog.tsx:86,89-92,104,186-187,205-207 · InventoryCatalog, CatalogForm
- src/components/stock/InventoryMovements.tsx:43,53,55,68,75,124,127-129,136,139,249-250,254-256,260-261,263,268-270 · Props, InventoryMovements, MovementForm
- src/components/stock/StockModule.tsx:94 · StockModule
- src/server/accounting/accounting-issues.integration.test.ts:24,30 · nivel de archivo
- src/server/accounting/operations.ts:95,141,184,220,238 · operationRow, trade, recordOperation, reverseOperation, renewExpense
- src/server/accounting/purchase-payments.integration.test.ts:33,40,48-49,57,65 · nivel de archivo
- src/server/accounting/reports.ts:36,71 · ledgerRows, queryMovements
- src/server/accounting/routes.ts:14,56,78,80,87,90-91,97,100,107,113,118,120,128,144,148 · createAccountingRouter
- src/server/accounting/validation.ts:16,29 · standalone, movementFilters
- src/server/dashboard/dashboard.integration.test.ts:16,67 · nivel de archivo
- src/server/dashboard/routes.ts:169 · createDashboardRouter
- src/server/security/mail.ts:44-45 · renderAccountMail
- src/server/security/router.ts:135,142,146 · createSecurityRouter
- src/server/stock/repository.ts:25,57,77 · StockPosting, postStock

</details>
