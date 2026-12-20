-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "ModuloPermiso" ADD VALUE 'CLIENTES';
ALTER TYPE "ModuloPermiso" ADD VALUE 'VARIABLES';

-- AlterTable
ALTER TABLE "item_inventariable" ADD COLUMN     "precio_venta" DECIMAL(18,2),
ALTER COLUMN "costo_referencia" DROP NOT NULL;

-- AlterTable
ALTER TABLE "operacion_contable" ADD COLUMN     "clienteId" INTEGER,
ADD COLUMN     "revision" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "produccion" ADD COLUMN     "aprobadoPor" BIGINT,
ADD COLUMN     "costoBase" DECIMAL(18,2),
ADD COLUMN     "desvio" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "estimacion" DECIMAL(18,3),
ADD COLUMN     "extraordinaria" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "politica" JSONB,
ADD COLUMN     "revision" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "politica_comercial" (
    "id" INTEGER NOT NULL,
    "version" INTEGER NOT NULL,
    "datos" JSONB NOT NULL,

    CONSTRAINT "politica_comercial_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cliente" (
    "id" SERIAL NOT NULL,
    "nombre" VARCHAR(150) NOT NULL,
    "telefono" TEXT,
    "email" TEXT,
    "documento" TEXT,
    "domicilio" TEXT,
    "observaciones" TEXT,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "revendedor" BOOLEAN NOT NULL DEFAULT false,
    "puntoVenta" BOOLEAN NOT NULL DEFAULT false,
    "final" BOOLEAN NOT NULL DEFAULT false,
    "alta" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cliente_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reasignacion" (
    "id" SERIAL NOT NULL,
    "operacionId" BIGINT NOT NULL,
    "anterior" INTEGER,
    "clienteId" INTEGER,
    "solicitante" BIGINT NOT NULL,
    "fecha" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "aprobada" BOOLEAN,
    "decididaPor" BIGINT,

    CONSTRAINT "reasignacion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "correccion_venta" (
    "operacionId" BIGINT NOT NULL,
    "revision" INTEGER NOT NULL,
    "actorId" BIGINT NOT NULL,
    "fecha" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "motivo" TEXT NOT NULL,
    "antes" JSONB NOT NULL,
    "despues" JSONB NOT NULL,

    CONSTRAINT "correccion_venta_pkey" PRIMARY KEY ("operacionId","revision")
);

-- CreateTable
CREATE TABLE "revision_produccion" (
    "loteId" BIGINT NOT NULL,
    "revision" INTEGER NOT NULL,
    "actorId" BIGINT NOT NULL,
    "fecha" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "motivo" TEXT NOT NULL,
    "antes" JSONB NOT NULL,

    CONSTRAINT "revision_produccion_pkey" PRIMARY KEY ("loteId","revision")
);

-- CreateIndex
CREATE UNIQUE INDEX "cliente_documento_key" ON "cliente"("documento");

-- CreateIndex
CREATE INDEX "operacion_contable_clienteId_fecha_idx" ON "operacion_contable"("clienteId", "fecha");

-- AddForeignKey
ALTER TABLE "operacion_contable" ADD CONSTRAINT "operacion_contable_clienteId_fkey" FOREIGN KEY ("clienteId") REFERENCES "cliente"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reasignacion" ADD CONSTRAINT "reasignacion_operacionId_fkey" FOREIGN KEY ("operacionId") REFERENCES "operacion_contable"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reasignacion" ADD CONSTRAINT "reasignacion_clienteId_fkey" FOREIGN KEY ("clienteId") REFERENCES "cliente"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "correccion_venta" ADD CONSTRAINT "correccion_venta_operacionId_fkey" FOREIGN KEY ("operacionId") REFERENCES "operacion_contable"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "revision_produccion" ADD CONSTRAINT "revision_produccion_loteId_fkey" FOREIGN KEY ("loteId") REFERENCES "produccion"("id_produccion") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE EXTENSION IF NOT EXISTS unaccent;
ALTER TABLE existencia_stock DROP CONSTRAINT existencia_saldo_no_negativo,
 ADD CONSTRAINT minimo_no_negativo CHECK (stock_minimo >= 0);
ALTER TABLE movimiento_stock DROP CONSTRAINT movimiento_cantidad_positiva,
 ADD CONSTRAINT movimiento_cantidad_positiva CHECK (cantidad > 0 AND saldo_posterior =
   saldo_anterior + CASE WHEN direccion = 'ENTRADA' THEN cantidad ELSE -cantidad END);
