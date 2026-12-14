ALTER TABLE "operacion_contable" ADD COLUMN "primerVencimiento" DATE;

INSERT INTO "categoria_movimiento" ("codigo", "nombre", "tipo")
VALUES ('ENVIO_COBRADO', 'Envíos cobrados', 'INGRESO')
ON CONFLICT ("codigo") DO NOTHING;

UPDATE "categoria_movimiento"
SET "nombre" = 'Costos de envío'
WHERE "codigo" = 'ENVIO' AND "nombre" = 'Envíos' AND "tipo" = 'EGRESO';
