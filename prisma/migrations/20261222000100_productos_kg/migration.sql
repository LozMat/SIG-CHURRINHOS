-- Cambio de unidad, sin entradas/salidas de inventario ni cambios de importe.
-- Mantener las versiones y los identificadores de lote. Los documentos JSON de
-- revisiones anteriores y la auditoría conservan las unidades originales.
BEGIN;
LOCK TABLE item_inventariable, producto, receta, produccion, existencia_stock,
  movimiento_stock, detalle_operacion IN SHARE ROW EXCLUSIVE MODE;
DO $$
DECLARE
  kg integer := (SELECT id_unidad_medida FROM unidad_medida WHERE codigo = 'kg');
  articulo record;
  factor numeric;
  evento uuid;
BEGIN
  FOR articulo IN
    SELECT p.id_item, p.peso_unitario, i.codigo, u.codigo AS unidad
    FROM producto p JOIN item_inventariable i USING (id_item)
    JOIN unidad_medida u ON u.id_unidad_medida = i.id_unidad_base
    WHERE u.codigo <> 'kg'
  LOOP
    factor := articulo.peso_unitario;
    IF kg IS NULL OR articulo.unidad <> 'u' OR factor <= 0 THEN
      RAISE EXCEPTION 'Verificá unidad y peso por unidad de % antes de migrar a kg', articulo.codigo;
    END IF;
    -- Ninguna cantidad puede perder precisión al pasar a milésimas de kg.
    IF EXISTS (
      SELECT FROM (
        SELECT unnest(ARRAY[cantidad, saldo_anterior, saldo_posterior]) n FROM movimiento_stock WHERE id_item = articulo.id_item
        UNION ALL SELECT unnest(ARRAY[stock_actual, stock_minimo]) FROM existencia_stock WHERE id_item = articulo.id_item
        UNION ALL SELECT stock_minimo FROM item_inventariable WHERE id_item = articulo.id_item
        UNION ALL SELECT rendimiento_esperado FROM receta WHERE id_producto = articulo.id_item
        UNION ALL SELECT unnest(ARRAY[cantidad_objetivo, cantidad_obtenida, estimacion, "mermaProducto"]) FROM produccion WHERE id_producto = articulo.id_item
        UNION ALL SELECT cantidad FROM detalle_operacion WHERE "itemId" = articulo.id_item
      ) cantidades WHERE n * factor <> round(n * factor, 3)
    ) THEN
      RAISE EXCEPTION 'Conversión a kg inexacta para %', articulo.codigo;
    END IF;
    evento := gen_random_uuid();
    PERFORM set_config('sig.correlacion', evento::text, true);
    UPDATE item_inventariable SET id_unidad_base = kg, stock_minimo = stock_minimo * factor,
      costo_referencia = costo_referencia / factor, precio_venta = precio_venta / factor
      WHERE id_item = articulo.id_item;
    UPDATE producto SET presentacion = 'kg' WHERE id_item = articulo.id_item;
    UPDATE existencia_stock SET stock_actual = stock_actual * factor, stock_minimo = stock_minimo * factor
      WHERE id_item = articulo.id_item;
    UPDATE movimiento_stock SET cantidad = cantidad * factor, saldo_anterior = saldo_anterior * factor,
      saldo_posterior = saldo_posterior * factor WHERE id_item = articulo.id_item;
    UPDATE receta SET rendimiento_esperado = rendimiento_esperado * factor, id_unidad_rendimiento = kg
      WHERE id_producto = articulo.id_item;
    UPDATE produccion SET cantidad_objetivo = cantidad_objetivo * factor, cantidad_obtenida = cantidad_obtenida * factor,
      estimacion = estimacion * factor, "mermaProducto" = "mermaProducto" * factor, "costoBase" = "costoBase" / factor
      WHERE id_producto = articulo.id_item;
    UPDATE detalle_operacion SET cantidad = cantidad * factor, precio = precio / factor
      WHERE "itemId" = articulo.id_item;
    INSERT INTO evento_auditoria (accion, modulo, entidad_afectada, id_entidad_afectada, resultado, detalle, ip_origen, correlacion)
      VALUES ('CONVERTIR_PRODUCTO_KG', 'STOCK', 'ItemInventariable', articulo.id_item, 'OK',
        format('Migración de unidades a kg · %s kg por unidad',factor), 'local', evento);
  END LOOP;
END $$;
COMMIT;
