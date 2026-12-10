-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "EstadoUsuario" AS ENUM ('ACTIVO', 'INACTIVO', 'BLOQUEADO');

-- CreateEnum
CREATE TYPE "TipoTokenUsuario" AS ENUM ('VERIFICAR_EMAIL', 'RESTABLECER_PASSWORD');

-- CreateEnum
CREATE TYPE "ModuloPermiso" AS ENUM ('SEGURIDAD', 'STOCK', 'PRODUCCION', 'CONTABILIDAD');

-- CreateEnum
CREATE TYPE "TipoItem" AS ENUM ('MATERIA_PRIMA', 'PRODUCTO_TERMINADO');

-- CreateEnum
CREATE TYPE "TipoMovimientoStock" AS ENUM ('STOCK_INICIAL', 'ENTRADA_MANUAL', 'SALIDA_MANUAL', 'MERMA', 'PRODUCCION_CONSUMO', 'PRODUCCION_INGRESO', 'AJUSTE', 'COMPRA_INGRESO', 'VENTA_SALIDA', 'ANULACION');

-- CreateEnum
CREATE TYPE "DireccionMovimiento" AS ENUM ('ENTRADA', 'SALIDA');

-- CreateEnum
CREATE TYPE "EstadoProduccion" AS ENUM ('BORRADOR', 'VALIDANDO_STOCK', 'RECHAZADO', 'CONFIRMADO', 'EN_PRODUCCION', 'CON_MERMA', 'FINALIZADO', 'AJUSTADO', 'ANULADO');

-- CreateEnum
CREATE TYPE "TipoOperacionContable" AS ENUM ('COMPRA', 'VENTA', 'INGRESO', 'EGRESO');

-- CreateEnum
CREATE TYPE "TipoMovimientoEconomico" AS ENUM ('INGRESO', 'EGRESO');

-- CreateEnum
CREATE TYPE "MedioPago" AS ENUM ('EFECTIVO', 'TRANSFERENCIA', 'TARJETA', 'OTRO');

-- CreateEnum
CREATE TYPE "FrecuenciaEgreso" AS ENUM ('SEMANAL', 'MENSUAL', 'ANUAL');

-- CreateEnum
CREATE TYPE "TipoDescuento" AS ENUM ('FIJO', 'PORCENTAJE');

-- CreateTable
CREATE TABLE "usuario" (
    "id_usuario" BIGSERIAL NOT NULL,
    "nombre" VARCHAR(100) NOT NULL,
    "email" VARCHAR(150) NOT NULL,
    "nombre_usuario" VARCHAR(80) NOT NULL,
    "password_hash" VARCHAR(255) NOT NULL,
    "estado" "EstadoUsuario" NOT NULL,
    "intentos_fallidos" INTEGER NOT NULL DEFAULT 0,
    "bloqueado_hasta" TIMESTAMP(3),
    "fecha_alta" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ultimo_acceso" TIMESTAMP(3),
    "email_verificado_en" TIMESTAMP(3),

    CONSTRAINT "usuario_pkey" PRIMARY KEY ("id_usuario")
);

-- CreateTable
CREATE TABLE "rol" (
    "id_rol" SERIAL NOT NULL,
    "nombre" VARCHAR(60) NOT NULL,
    "descripcion" VARCHAR(250),
    "activo" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "rol_pkey" PRIMARY KEY ("id_rol")
);

-- CreateTable
CREATE TABLE "permiso" (
    "id_permiso" SERIAL NOT NULL,
    "codigo" VARCHAR(80) NOT NULL,
    "nombre" VARCHAR(100),
    "descripcion" VARCHAR(250),
    "modulo" "ModuloPermiso" NOT NULL,

    CONSTRAINT "permiso_pkey" PRIMARY KEY ("id_permiso")
);

-- CreateTable
CREATE TABLE "usuario_permiso" (
    "id_usuario" BIGINT NOT NULL,
    "id_permiso" INTEGER NOT NULL,

    CONSTRAINT "usuario_permiso_pkey" PRIMARY KEY ("id_usuario","id_permiso")
);

-- CreateTable
CREATE TABLE "usuario_rol" (
    "id_usuario" BIGINT NOT NULL,
    "id_rol" INTEGER NOT NULL,
    "fecha_asignacion" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "usuario_rol_pkey" PRIMARY KEY ("id_usuario","id_rol")
);

-- CreateTable
CREATE TABLE "rol_permiso" (
    "id_rol" INTEGER NOT NULL,
    "id_permiso" INTEGER NOT NULL,

    CONSTRAINT "rol_permiso_pkey" PRIMARY KEY ("id_rol","id_permiso")
);

-- CreateTable
CREATE TABLE "rol_jerarquia" (
    "id_rol_padre" INTEGER NOT NULL,
    "id_rol_hijo" INTEGER NOT NULL,

    CONSTRAINT "rol_jerarquia_pkey" PRIMARY KEY ("id_rol_padre","id_rol_hijo")
);

-- CreateTable
CREATE TABLE "sesion" (
    "id_sesion" BIGSERIAL NOT NULL,
    "id_usuario" BIGINT NOT NULL,
    "token_hash" VARCHAR(255) NOT NULL,
    "fecha_inicio" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "fecha_expiracion" TIMESTAMP(3) NOT NULL,
    "fecha_cierre" TIMESTAMP(3),
    "activa" BOOLEAN NOT NULL DEFAULT true,
    "ip_origen" VARCHAR(45) NOT NULL,

    CONSTRAINT "sesion_pkey" PRIMARY KEY ("id_sesion")
);

-- CreateTable
CREATE TABLE "token_usuario" (
    "id_token" BIGSERIAL NOT NULL,
    "id_usuario" BIGINT NOT NULL,
    "tipo" "TipoTokenUsuario" NOT NULL,
    "token_hash" VARCHAR(64) NOT NULL,
    "creado_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expira_en" TIMESTAMP(3) NOT NULL,
    "usado_en" TIMESTAMP(3),

    CONSTRAINT "token_usuario_pkey" PRIMARY KEY ("id_token")
);

-- CreateTable
CREATE TABLE "politica_seguridad" (
    "id" INTEGER NOT NULL,
    "longitud_minima" INTEGER NOT NULL DEFAULT 12,
    "intentos_permitidos" INTEGER NOT NULL DEFAULT 5,
    "minutos_bloqueo" INTEGER NOT NULL DEFAULT 15,
    "horas_sesion" INTEGER NOT NULL DEFAULT 8,

    CONSTRAINT "politica_seguridad_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "evento_auditoria" (
    "id_evento" BIGSERIAL NOT NULL,
    "id_usuario" BIGINT,
    "fecha_hora" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "accion" VARCHAR(100) NOT NULL,
    "modulo" VARCHAR(50) NOT NULL,
    "entidad_afectada" VARCHAR(80) NOT NULL,
    "id_entidad_afectada" BIGINT,
    "resultado" VARCHAR(20) NOT NULL,
    "detalle" VARCHAR(500),
    "ip_origen" VARCHAR(45) NOT NULL,

    CONSTRAINT "evento_auditoria_pkey" PRIMARY KEY ("id_evento")
);

-- CreateTable
CREATE TABLE "unidad_medida" (
    "id_unidad_medida" SERIAL NOT NULL,
    "codigo" VARCHAR(20) NOT NULL,
    "nombre" VARCHAR(60) NOT NULL,
    "permite_decimal" BOOLEAN NOT NULL DEFAULT true,
    "activa" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "unidad_medida_pkey" PRIMARY KEY ("id_unidad_medida")
);

-- CreateTable
CREATE TABLE "item_inventariable" (
    "id_item" BIGSERIAL NOT NULL,
    "codigo" VARCHAR(30) NOT NULL,
    "nombre" VARCHAR(120) NOT NULL,
    "descripcion" VARCHAR(300),
    "id_unidad_base" INTEGER NOT NULL,
    "tipo_item" "TipoItem" NOT NULL,
    "stock_minimo" DECIMAL(18,3) NOT NULL,
    "costo_referencia" DECIMAL(18,2) NOT NULL,
    "activo" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "item_inventariable_pkey" PRIMARY KEY ("id_item")
);

-- CreateTable
CREATE TABLE "materia_prima" (
    "id_item" BIGINT NOT NULL,
    "proveedor_habitual" VARCHAR(120),
    "perecedero" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "materia_prima_pkey" PRIMARY KEY ("id_item")
);

-- CreateTable
CREATE TABLE "producto" (
    "id_item" BIGINT NOT NULL,
    "sabor" VARCHAR(80) NOT NULL,
    "presentacion" VARCHAR(120) NOT NULL,
    "peso_unitario" DECIMAL(18,3) NOT NULL,

    CONSTRAINT "producto_pkey" PRIMARY KEY ("id_item")
);

-- CreateTable
CREATE TABLE "existencia_stock" (
    "id_existencia" BIGSERIAL NOT NULL,
    "id_item" BIGINT NOT NULL,
    "stock_actual" DECIMAL(18,3) NOT NULL,
    "stock_minimo" DECIMAL(18,3) NOT NULL,
    "fecha_actualizacion" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "existencia_stock_pkey" PRIMARY KEY ("id_existencia")
);

-- CreateTable
CREATE TABLE "movimiento_stock" (
    "id_movimiento_stock" BIGSERIAL NOT NULL,
    "id_item" BIGINT NOT NULL,
    "id_usuario" BIGINT NOT NULL,
    "id_produccion" BIGINT,
    "fecha_hora" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "registrado_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "tipo_movimiento" "TipoMovimientoStock" NOT NULL,
    "direccion" "DireccionMovimiento" NOT NULL,
    "cantidad" DECIMAL(18,3) NOT NULL,
    "saldo_anterior" DECIMAL(18,3) NOT NULL,
    "saldo_posterior" DECIMAL(18,3) NOT NULL,
    "referencia" VARCHAR(100),
    "motivo" VARCHAR(300) NOT NULL,
    "origen_tipo" VARCHAR(60),
    "origen_id" BIGINT,
    "operacion_id" BIGINT,
    "id_movimiento_relacionado" BIGINT,

    CONSTRAINT "movimiento_stock_pkey" PRIMARY KEY ("id_movimiento_stock")
);

-- CreateTable
CREATE TABLE "receta" (
    "id_receta" BIGSERIAL NOT NULL,
    "id_producto" BIGINT NOT NULL,
    "version" INTEGER NOT NULL,
    "rendimiento_esperado" DECIMAL(18,3) NOT NULL,
    "id_unidad_rendimiento" INTEGER NOT NULL,
    "activa" BOOLEAN NOT NULL DEFAULT true,
    "fecha_vigencia_desde" TIMESTAMP(3) NOT NULL,
    "fecha_vigencia_hasta" TIMESTAMP(3),

    CONSTRAINT "receta_pkey" PRIMARY KEY ("id_receta")
);

-- CreateTable
CREATE TABLE "detalle_receta" (
    "id_detalle_receta" BIGSERIAL NOT NULL,
    "id_receta" BIGINT NOT NULL,
    "id_materia_prima" BIGINT NOT NULL,
    "cantidad_requerida" DECIMAL(18,3) NOT NULL,
    "id_unidad_medida" INTEGER NOT NULL,

    CONSTRAINT "detalle_receta_pkey" PRIMARY KEY ("id_detalle_receta")
);

-- CreateTable
CREATE TABLE "produccion" (
    "id_produccion" BIGSERIAL NOT NULL,
    "codigo_lote" VARCHAR(50) NOT NULL,
    "id_producto" BIGINT NOT NULL,
    "id_receta" BIGINT NOT NULL,
    "id_usuario_responsable" BIGINT NOT NULL,
    "fecha_produccion" TIMESTAMP(3) NOT NULL,
    "cantidad_objetivo" DECIMAL(18,3) NOT NULL,
    "cantidad_obtenida" DECIMAL(18,3) NOT NULL,
    "estado" "EstadoProduccion" NOT NULL,
    "observaciones" VARCHAR(500),
    "fecha_creacion" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "fecha_finalizacion" TIMESTAMP(3),
    "mermaProducto" DECIMAL(18,3),
    "motivoMermaProducto" VARCHAR(300),
    "razonRechazo" VARCHAR(500),

    CONSTRAINT "produccion_pkey" PRIMARY KEY ("id_produccion")
);

-- CreateTable
CREATE TABLE "operacion_contable" (
    "id" BIGSERIAL NOT NULL,
    "tipo" "TipoOperacionContable" NOT NULL,
    "fecha" DATE NOT NULL,
    "contraparte" VARCHAR(150),
    "concepto" VARCHAR(200) NOT NULL,
    "comprobante" VARCHAR(100),
    "observacion" VARCHAR(500),
    "condicion" VARCHAR(80),
    "subtotal" DECIMAL(18,2) NOT NULL,
    "total" DECIMAL(18,2) NOT NULL,
    "anuladaEn" TIMESTAMP(3),
    "motivoAnulacion" VARCHAR(300),
    "frecuencia" "FrecuenciaEgreso",
    "proximoVencimiento" DATE,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actorId" BIGINT NOT NULL,
    "vinculadaId" BIGINT,

    CONSTRAINT "operacion_contable_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "detalle_operacion" (
    "id" BIGSERIAL NOT NULL,
    "operacionId" BIGINT NOT NULL,
    "itemId" BIGINT,
    "concepto" VARCHAR(200) NOT NULL,
    "cantidad" DECIMAL(18,3) NOT NULL,
    "precio" DECIMAL(18,2) NOT NULL,
    "adicionales" DECIMAL(18,2) NOT NULL,
    "subtotal" DECIMAL(18,2) NOT NULL,

    CONSTRAINT "detalle_operacion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "envio_venta" (
    "operacionId" BIGINT NOT NULL,
    "direccion" VARCHAR(240),
    "cobrado" DECIMAL(18,2) NOT NULL,
    "costo" DECIMAL(18,2) NOT NULL,

    CONSTRAINT "envio_venta_pkey" PRIMARY KEY ("operacionId")
);

-- CreateTable
CREATE TABLE "descuento_venta" (
    "operacionId" BIGINT NOT NULL,
    "tipo" "TipoDescuento" NOT NULL,
    "valor" DECIMAL(18,2) NOT NULL,
    "importe" DECIMAL(18,2) NOT NULL,

    CONSTRAINT "descuento_venta_pkey" PRIMARY KEY ("operacionId")
);

-- CreateTable
CREATE TABLE "categoria_movimiento" (
    "id" SERIAL NOT NULL,
    "codigo" VARCHAR(40) NOT NULL,
    "nombre" VARCHAR(100) NOT NULL,
    "tipo" "TipoMovimientoEconomico" NOT NULL,
    "activa" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "categoria_movimiento_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "movimiento_economico" (
    "id" BIGSERIAL NOT NULL,
    "operacionId" BIGINT NOT NULL,
    "categoriaId" INTEGER NOT NULL,
    "fecha" DATE NOT NULL,
    "tipo" "TipoMovimientoEconomico" NOT NULL,
    "concepto" VARCHAR(200) NOT NULL,
    "importe" DECIMAL(18,2) NOT NULL,
    "medio" "MedioPago" NOT NULL,
    "compensacionDeId" BIGINT,
    "actorId" BIGINT NOT NULL,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "movimiento_economico_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "balance_mensual" (
    "id" BIGSERIAL NOT NULL,
    "periodo" VARCHAR(7) NOT NULL,
    "version" INTEGER NOT NULL,
    "ingresos" DECIMAL(18,2) NOT NULL,
    "egresos" DECIMAL(18,2) NOT NULL,
    "resultado" DECIMAL(18,2) NOT NULL,
    "generadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actorId" BIGINT NOT NULL,

    CONSTRAINT "balance_mensual_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "balance_detalle" (
    "balanceId" BIGINT NOT NULL,
    "movimientoId" BIGINT NOT NULL,

    CONSTRAINT "balance_detalle_pkey" PRIMARY KEY ("balanceId","movimientoId")
);

-- CreateTable
CREATE TABLE "configuracion_contable" (
    "id" INTEGER NOT NULL,
    "patrimonio" DECIMAL(18,2) NOT NULL,

    CONSTRAINT "configuracion_contable_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "consumo_produccion" (
    "produccionId" BIGINT NOT NULL,
    "itemId" BIGINT NOT NULL,
    "estimado" DECIMAL(18,3) NOT NULL,
    "real" DECIMAL(18,3),
    "merma" DECIMAL(18,3),
    "motivo" VARCHAR(300),

    CONSTRAINT "consumo_produccion_pkey" PRIMARY KEY ("produccionId","itemId")
);

-- CreateIndex
CREATE UNIQUE INDEX "usuario_email_key" ON "usuario"("email");

-- CreateIndex
CREATE UNIQUE INDEX "usuario_nombre_usuario_key" ON "usuario"("nombre_usuario");

-- CreateIndex
CREATE UNIQUE INDEX "rol_nombre_key" ON "rol"("nombre");

-- CreateIndex
CREATE UNIQUE INDEX "permiso_codigo_key" ON "permiso"("codigo");

-- CreateIndex
CREATE UNIQUE INDEX "sesion_token_hash_key" ON "sesion"("token_hash");

-- CreateIndex
CREATE INDEX "sesion_id_usuario_activa_idx" ON "sesion"("id_usuario", "activa");

-- CreateIndex
CREATE UNIQUE INDEX "token_usuario_token_hash_key" ON "token_usuario"("token_hash");

-- CreateIndex
CREATE INDEX "token_usuario_id_usuario_tipo_idx" ON "token_usuario"("id_usuario", "tipo");

-- CreateIndex
CREATE INDEX "evento_auditoria_fecha_hora_idx" ON "evento_auditoria"("fecha_hora");

-- CreateIndex
CREATE INDEX "evento_auditoria_id_usuario_fecha_hora_idx" ON "evento_auditoria"("id_usuario", "fecha_hora");

-- CreateIndex
CREATE UNIQUE INDEX "unidad_medida_codigo_key" ON "unidad_medida"("codigo");

-- CreateIndex
CREATE UNIQUE INDEX "item_inventariable_codigo_key" ON "item_inventariable"("codigo");

-- CreateIndex
CREATE UNIQUE INDEX "existencia_stock_id_item_key" ON "existencia_stock"("id_item");

-- CreateIndex
CREATE INDEX "movimiento_stock_id_item_fecha_hora_idx" ON "movimiento_stock"("id_item", "fecha_hora");

-- CreateIndex
CREATE INDEX "movimiento_stock_id_produccion_idx" ON "movimiento_stock"("id_produccion");

-- CreateIndex
CREATE INDEX "movimiento_stock_operacion_id_idx" ON "movimiento_stock"("operacion_id");

-- CreateIndex
CREATE UNIQUE INDEX "receta_id_producto_version_key" ON "receta"("id_producto", "version");

-- CreateIndex
CREATE UNIQUE INDEX "detalle_receta_id_receta_id_materia_prima_key" ON "detalle_receta"("id_receta", "id_materia_prima");

-- CreateIndex
CREATE UNIQUE INDEX "produccion_codigo_lote_key" ON "produccion"("codigo_lote");

-- CreateIndex
CREATE INDEX "operacion_contable_tipo_fecha_idx" ON "operacion_contable"("tipo", "fecha");

-- CreateIndex
CREATE INDEX "detalle_operacion_operacionId_idx" ON "detalle_operacion"("operacionId");

-- CreateIndex
CREATE UNIQUE INDEX "categoria_movimiento_codigo_key" ON "categoria_movimiento"("codigo");

-- CreateIndex
CREATE UNIQUE INDEX "movimiento_economico_compensacionDeId_key" ON "movimiento_economico"("compensacionDeId");

-- CreateIndex
CREATE INDEX "movimiento_economico_fecha_id_idx" ON "movimiento_economico"("fecha", "id");

-- CreateIndex
CREATE INDEX "movimiento_economico_operacionId_idx" ON "movimiento_economico"("operacionId");

-- CreateIndex
CREATE UNIQUE INDEX "balance_mensual_periodo_version_key" ON "balance_mensual"("periodo", "version");

-- AddForeignKey
ALTER TABLE "usuario_permiso" ADD CONSTRAINT "usuario_permiso_id_usuario_fkey" FOREIGN KEY ("id_usuario") REFERENCES "usuario"("id_usuario") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "usuario_permiso" ADD CONSTRAINT "usuario_permiso_id_permiso_fkey" FOREIGN KEY ("id_permiso") REFERENCES "permiso"("id_permiso") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "usuario_rol" ADD CONSTRAINT "usuario_rol_id_usuario_fkey" FOREIGN KEY ("id_usuario") REFERENCES "usuario"("id_usuario") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "usuario_rol" ADD CONSTRAINT "usuario_rol_id_rol_fkey" FOREIGN KEY ("id_rol") REFERENCES "rol"("id_rol") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rol_permiso" ADD CONSTRAINT "rol_permiso_id_rol_fkey" FOREIGN KEY ("id_rol") REFERENCES "rol"("id_rol") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rol_permiso" ADD CONSTRAINT "rol_permiso_id_permiso_fkey" FOREIGN KEY ("id_permiso") REFERENCES "permiso"("id_permiso") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rol_jerarquia" ADD CONSTRAINT "rol_jerarquia_id_rol_padre_fkey" FOREIGN KEY ("id_rol_padre") REFERENCES "rol"("id_rol") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rol_jerarquia" ADD CONSTRAINT "rol_jerarquia_id_rol_hijo_fkey" FOREIGN KEY ("id_rol_hijo") REFERENCES "rol"("id_rol") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sesion" ADD CONSTRAINT "sesion_id_usuario_fkey" FOREIGN KEY ("id_usuario") REFERENCES "usuario"("id_usuario") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "token_usuario" ADD CONSTRAINT "token_usuario_id_usuario_fkey" FOREIGN KEY ("id_usuario") REFERENCES "usuario"("id_usuario") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evento_auditoria" ADD CONSTRAINT "evento_auditoria_id_usuario_fkey" FOREIGN KEY ("id_usuario") REFERENCES "usuario"("id_usuario") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "item_inventariable" ADD CONSTRAINT "item_inventariable_id_unidad_base_fkey" FOREIGN KEY ("id_unidad_base") REFERENCES "unidad_medida"("id_unidad_medida") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "materia_prima" ADD CONSTRAINT "materia_prima_id_item_fkey" FOREIGN KEY ("id_item") REFERENCES "item_inventariable"("id_item") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "producto" ADD CONSTRAINT "producto_id_item_fkey" FOREIGN KEY ("id_item") REFERENCES "item_inventariable"("id_item") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "existencia_stock" ADD CONSTRAINT "existencia_stock_id_item_fkey" FOREIGN KEY ("id_item") REFERENCES "item_inventariable"("id_item") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimiento_stock" ADD CONSTRAINT "movimiento_stock_operacion_id_fkey" FOREIGN KEY ("operacion_id") REFERENCES "operacion_contable"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimiento_stock" ADD CONSTRAINT "movimiento_stock_id_item_fkey" FOREIGN KEY ("id_item") REFERENCES "item_inventariable"("id_item") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimiento_stock" ADD CONSTRAINT "movimiento_stock_id_usuario_fkey" FOREIGN KEY ("id_usuario") REFERENCES "usuario"("id_usuario") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimiento_stock" ADD CONSTRAINT "movimiento_stock_id_produccion_fkey" FOREIGN KEY ("id_produccion") REFERENCES "produccion"("id_produccion") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimiento_stock" ADD CONSTRAINT "movimiento_stock_id_movimiento_relacionado_fkey" FOREIGN KEY ("id_movimiento_relacionado") REFERENCES "movimiento_stock"("id_movimiento_stock") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "receta" ADD CONSTRAINT "receta_id_producto_fkey" FOREIGN KEY ("id_producto") REFERENCES "producto"("id_item") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "receta" ADD CONSTRAINT "receta_id_unidad_rendimiento_fkey" FOREIGN KEY ("id_unidad_rendimiento") REFERENCES "unidad_medida"("id_unidad_medida") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "detalle_receta" ADD CONSTRAINT "detalle_receta_id_receta_fkey" FOREIGN KEY ("id_receta") REFERENCES "receta"("id_receta") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "detalle_receta" ADD CONSTRAINT "detalle_receta_id_materia_prima_fkey" FOREIGN KEY ("id_materia_prima") REFERENCES "item_inventariable"("id_item") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "detalle_receta" ADD CONSTRAINT "detalle_receta_id_unidad_medida_fkey" FOREIGN KEY ("id_unidad_medida") REFERENCES "unidad_medida"("id_unidad_medida") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "produccion" ADD CONSTRAINT "produccion_id_producto_fkey" FOREIGN KEY ("id_producto") REFERENCES "producto"("id_item") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "produccion" ADD CONSTRAINT "produccion_id_receta_fkey" FOREIGN KEY ("id_receta") REFERENCES "receta"("id_receta") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "produccion" ADD CONSTRAINT "produccion_id_usuario_responsable_fkey" FOREIGN KEY ("id_usuario_responsable") REFERENCES "usuario"("id_usuario") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "operacion_contable" ADD CONSTRAINT "operacion_contable_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "usuario"("id_usuario") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "operacion_contable" ADD CONSTRAINT "operacion_contable_vinculadaId_fkey" FOREIGN KEY ("vinculadaId") REFERENCES "operacion_contable"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "detalle_operacion" ADD CONSTRAINT "detalle_operacion_operacionId_fkey" FOREIGN KEY ("operacionId") REFERENCES "operacion_contable"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "detalle_operacion" ADD CONSTRAINT "detalle_operacion_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "item_inventariable"("id_item") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "envio_venta" ADD CONSTRAINT "envio_venta_operacionId_fkey" FOREIGN KEY ("operacionId") REFERENCES "operacion_contable"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "descuento_venta" ADD CONSTRAINT "descuento_venta_operacionId_fkey" FOREIGN KEY ("operacionId") REFERENCES "operacion_contable"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimiento_economico" ADD CONSTRAINT "movimiento_economico_compensacionDeId_fkey" FOREIGN KEY ("compensacionDeId") REFERENCES "movimiento_economico"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimiento_economico" ADD CONSTRAINT "movimiento_economico_operacionId_fkey" FOREIGN KEY ("operacionId") REFERENCES "operacion_contable"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimiento_economico" ADD CONSTRAINT "movimiento_economico_categoriaId_fkey" FOREIGN KEY ("categoriaId") REFERENCES "categoria_movimiento"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimiento_economico" ADD CONSTRAINT "movimiento_economico_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "usuario"("id_usuario") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "balance_mensual" ADD CONSTRAINT "balance_mensual_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "usuario"("id_usuario") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "balance_detalle" ADD CONSTRAINT "balance_detalle_balanceId_fkey" FOREIGN KEY ("balanceId") REFERENCES "balance_mensual"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "balance_detalle" ADD CONSTRAINT "balance_detalle_movimientoId_fkey" FOREIGN KEY ("movimientoId") REFERENCES "movimiento_economico"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "consumo_produccion" ADD CONSTRAINT "consumo_produccion_produccionId_fkey" FOREIGN KEY ("produccionId") REFERENCES "produccion"("id_produccion") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "consumo_produccion" ADD CONSTRAINT "consumo_produccion_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "item_inventariable"("id_item") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Invariantes de inventario y trazabilidad que también protegen escrituras directas.
ALTER TABLE "existencia_stock" ADD CONSTRAINT "existencia_saldo_no_negativo" CHECK ("stock_actual" >= 0 AND "stock_minimo" >= 0);
ALTER TABLE "movimiento_stock" ADD CONSTRAINT "movimiento_cantidad_positiva" CHECK ("cantidad" > 0 AND "saldo_anterior" >= 0 AND "saldo_posterior" >= 0);
ALTER TABLE "consumo_produccion" ADD CONSTRAINT "consumo_merma_incluida" CHECK ("estimado" >= 0 AND ("real" IS NULL OR "real" >= 0) AND ("merma" IS NULL OR ("merma" >= 0 AND "real" IS NOT NULL AND "merma" <= "real")));
CREATE UNIQUE INDEX "receta_vigente_por_producto" ON "receta" ("id_producto") WHERE "activa";
CREATE UNIQUE INDEX "stock_anulacion_unica" ON "movimiento_stock" ("id_movimiento_relacionado") WHERE "tipo_movimiento" = 'ANULACION';

-- Los eventos históricos se consultan como bitácora de solo anexado.
CREATE FUNCTION sig_impedir_cambio_auditoria() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'La bitácora de auditoría es de solo anexado';
END;
$$;
CREATE TRIGGER auditoria_inmutable BEFORE UPDATE OR DELETE ON "evento_auditoria"
FOR EACH ROW EXECUTE FUNCTION sig_impedir_cambio_auditoria();
