ALTER TABLE evento_auditoria ADD COLUMN correlacion uuid NOT NULL DEFAULT gen_random_uuid();
CREATE INDEX evento_auditoria_correlacion_idx ON evento_auditoria(correlacion);
CREATE INDEX evento_auditoria_modulo_accion_fecha_hora_idx ON evento_auditoria(modulo, accion, fecha_hora);

CREATE TABLE cambio_auditoria (
  id bigserial PRIMARY KEY,
  correlacion uuid NOT NULL,
  tabla text NOT NULL,
  antes jsonb,
  despues jsonb
);
CREATE INDEX cambio_auditoria_correlacion_id_idx ON cambio_auditoria(correlacion, id);
CREATE TRIGGER cambio_inmutable BEFORE UPDATE OR DELETE ON cambio_auditoria
FOR EACH ROW EXECUTE FUNCTION sig_impedir_cambio_auditoria();

-- Solo transacciones de la API. La lista permitida excluye secretos y no incorpora futuras columnas.
CREATE FUNCTION sig_capturar_cambio() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  referencia uuid := nullif(current_setting('sig.correlacion', true), '')::uuid;
  previo jsonb;
  nuevo jsonb;
  privados jsonb;
BEGIN
  IF referencia IS NULL THEN RETURN NULL; END IF;
  IF TG_OP <> 'INSERT' THEN
    SELECT jsonb_object_agg(key,value) INTO previo FROM jsonb_each(to_jsonb(OLD)) WHERE key = ANY(TG_ARGV);
  END IF;
  IF TG_OP <> 'DELETE' THEN
    SELECT jsonb_object_agg(key,value) INTO nuevo FROM jsonb_each(to_jsonb(NEW)) WHERE key = ANY(TG_ARGV);
  END IF;
  -- Señalar qué contacto se modificó sin conservar el documento, correo o domicilio.
  IF TG_OP = 'UPDATE' AND TG_TABLE_NAME IN ('cliente', 'usuario') THEN
    SELECT jsonb_agg(key ORDER BY key) INTO privados FROM jsonb_each(to_jsonb(OLD))
    WHERE key IN ('telefono','email','documento','domicilio','observaciones')
      AND value IS DISTINCT FROM (to_jsonb(NEW) -> key);
    IF privados IS NOT NULL THEN
      nuevo := nuevo || jsonb_build_object('campos_privados_modificados', privados);
    END IF;
  END IF;
  IF previo IS DISTINCT FROM nuevo THEN
    INSERT INTO cambio_auditoria(correlacion,tabla,antes,despues) VALUES(referencia,TG_TABLE_NAME,previo,nuevo);
  END IF;
  RETURN NULL;
END;
$$;
CREATE TRIGGER auditar_usuario AFTER INSERT OR UPDATE OR DELETE ON usuario
FOR EACH ROW EXECUTE FUNCTION sig_capturar_cambio('id_usuario', 'nombre_usuario', 'nombre', 'estado', 'clave_temporal', 'intentos_fallidos', 'bloqueado_hasta', 'email_verificado_en');
CREATE TRIGGER auditar_sesion AFTER INSERT OR UPDATE OR DELETE ON sesion
FOR EACH ROW EXECUTE FUNCTION sig_capturar_cambio('id_sesion', 'id_usuario', 'activa', 'fecha_inicio', 'fecha_cierre', 'fecha_expiracion');
CREATE TRIGGER auditar_token_usuario AFTER INSERT OR UPDATE OR DELETE ON token_usuario
FOR EACH ROW EXECUTE FUNCTION sig_capturar_cambio('id_token', 'tipo', 'id_usuario', 'expira_en', 'usado_en');
CREATE TRIGGER auditar_rol AFTER INSERT OR UPDATE OR DELETE ON rol
FOR EACH ROW EXECUTE FUNCTION sig_capturar_cambio('id_rol', 'nombre', 'activo', 'descripcion');
CREATE TRIGGER auditar_usuario_rol AFTER INSERT OR UPDATE OR DELETE ON usuario_rol
FOR EACH ROW EXECUTE FUNCTION sig_capturar_cambio('id_rol', 'id_usuario');
CREATE TRIGGER auditar_usuario_permiso AFTER INSERT OR UPDATE OR DELETE ON usuario_permiso
FOR EACH ROW EXECUTE FUNCTION sig_capturar_cambio('id_usuario', 'id_permiso');
CREATE TRIGGER auditar_rol_permiso AFTER INSERT OR UPDATE OR DELETE ON rol_permiso
FOR EACH ROW EXECUTE FUNCTION sig_capturar_cambio('id_rol', 'id_permiso');
CREATE TRIGGER auditar_rol_jerarquia AFTER INSERT OR UPDATE OR DELETE ON rol_jerarquia
FOR EACH ROW EXECUTE FUNCTION sig_capturar_cambio('id_rol_padre', 'id_rol_hijo');
CREATE TRIGGER auditar_politica_seguridad AFTER INSERT OR UPDATE OR DELETE ON politica_seguridad
FOR EACH ROW EXECUTE FUNCTION sig_capturar_cambio('id', 'longitud_minima', 'intentos_permitidos', 'minutos_bloqueo', 'horas_sesion');
CREATE TRIGGER auditar_politica_comercial AFTER INSERT OR UPDATE OR DELETE ON politica_comercial
FOR EACH ROW EXECUTE FUNCTION sig_capturar_cambio('id', 'version', 'datos');
CREATE TRIGGER auditar_cliente AFTER INSERT OR UPDATE OR DELETE ON cliente
FOR EACH ROW EXECUTE FUNCTION sig_capturar_cambio('id', 'nombre', 'activo', 'final', 'revendedor', 'puntoVenta');
CREATE TRIGGER auditar_reasignacion AFTER INSERT OR UPDATE OR DELETE ON reasignacion
FOR EACH ROW EXECUTE FUNCTION sig_capturar_cambio('id', 'operacionId', 'anterior', 'clienteId', 'solicitante', 'aprobada', 'decididaPor');
CREATE TRIGGER auditar_item_inventariable AFTER INSERT OR UPDATE OR DELETE ON item_inventariable
FOR EACH ROW EXECUTE FUNCTION sig_capturar_cambio('id_item', 'codigo', 'tipo_item', 'nombre', 'activo', 'id_unidad_base', 'stock_minimo', 'costo_referencia', 'precio_venta');
CREATE TRIGGER auditar_producto AFTER INSERT OR UPDATE OR DELETE ON producto
FOR EACH ROW EXECUTE FUNCTION sig_capturar_cambio('id_item', 'sabor', 'presentacion', 'peso_unitario');
CREATE TRIGGER auditar_materia_prima AFTER INSERT OR UPDATE OR DELETE ON materia_prima
FOR EACH ROW EXECUTE FUNCTION sig_capturar_cambio('id_item', 'proveedor_habitual', 'perecedero');
CREATE TRIGGER auditar_receta AFTER INSERT OR UPDATE OR DELETE ON receta
FOR EACH ROW EXECUTE FUNCTION sig_capturar_cambio('id_receta', 'id_producto', 'activa', 'version', 'rendimiento_esperado');
CREATE TRIGGER auditar_detalle_receta AFTER INSERT OR UPDATE OR DELETE ON detalle_receta
FOR EACH ROW EXECUTE FUNCTION sig_capturar_cambio('id_detalle_receta', 'id_receta', 'cantidad_requerida', 'id_materia_prima', 'id_unidad_medida');
CREATE TRIGGER auditar_produccion AFTER INSERT OR UPDATE OR DELETE ON produccion
FOR EACH ROW EXECUTE FUNCTION sig_capturar_cambio('id_produccion', 'id_producto', 'id_receta', 'codigo_lote', 'estado', 'aprobadoPor', 'cantidad_objetivo', 'cantidad_obtenida', 'estimacion', 'mermaProducto', 'extraordinaria', 'desvio', 'revision', 'costoBase');
CREATE TRIGGER auditar_consumo_produccion AFTER INSERT OR UPDATE OR DELETE ON consumo_produccion
FOR EACH ROW EXECUTE FUNCTION sig_capturar_cambio('itemId', 'produccionId', 'estimado', 'real', 'merma');
CREATE TRIGGER auditar_movimiento_stock AFTER INSERT OR UPDATE OR DELETE ON movimiento_stock
FOR EACH ROW EXECUTE FUNCTION sig_capturar_cambio('id_movimiento_stock', 'tipo_movimiento', 'direccion', 'cantidad', 'id_item', 'id_produccion', 'operacion_id', 'id_movimiento_relacionado', 'saldo_anterior', 'saldo_posterior');
CREATE TRIGGER auditar_operacion_contable AFTER INSERT OR UPDATE OR DELETE ON operacion_contable
FOR EACH ROW EXECUTE FUNCTION sig_capturar_cambio('id', 'tipo', 'fecha', 'condicion', 'clienteId', 'revision', 'anuladaEn', 'subtotal', 'total', 'vinculadaId', 'proximoVencimiento');
CREATE TRIGGER auditar_detalle_operacion AFTER INSERT OR UPDATE OR DELETE ON detalle_operacion
FOR EACH ROW EXECUTE FUNCTION sig_capturar_cambio('id', 'itemId', 'operacionId', 'cantidad', 'precio', 'adicionales', 'subtotal');
CREATE TRIGGER auditar_movimiento_economico AFTER INSERT OR UPDATE OR DELETE ON movimiento_economico
FOR EACH ROW EXECUTE FUNCTION sig_capturar_cambio('id', 'operacionId', 'categoriaId', 'tipo', 'fecha', 'medio', 'importe', 'compensacionDeId');
CREATE TRIGGER auditar_descuento_venta AFTER INSERT OR UPDATE OR DELETE ON descuento_venta
FOR EACH ROW EXECUTE FUNCTION sig_capturar_cambio('operacionId', 'tipo', 'valor', 'importe');
CREATE TRIGGER auditar_envio_venta AFTER INSERT OR UPDATE OR DELETE ON envio_venta
FOR EACH ROW EXECUTE FUNCTION sig_capturar_cambio('operacionId', 'cobrado', 'costo');
CREATE TRIGGER auditar_balance_mensual AFTER INSERT OR UPDATE OR DELETE ON balance_mensual
FOR EACH ROW EXECUTE FUNCTION sig_capturar_cambio('id', 'periodo', 'version', 'ingresos', 'egresos', 'resultado');
CREATE TRIGGER auditar_configuracion_contable AFTER INSERT OR UPDATE OR DELETE ON configuracion_contable
FOR EACH ROW EXECUTE FUNCTION sig_capturar_cambio('id', 'patrimonio');
CREATE TRIGGER auditar_existencia_stock AFTER INSERT OR UPDATE OR DELETE ON existencia_stock
FOR EACH ROW EXECUTE FUNCTION sig_capturar_cambio('id_item', 'stock_actual', 'stock_minimo');
CREATE TRIGGER auditar_revision_produccion AFTER INSERT OR UPDATE OR DELETE ON revision_produccion
FOR EACH ROW EXECUTE FUNCTION sig_capturar_cambio('loteId', 'revision', 'actorId', 'fecha');
CREATE TRIGGER auditar_correccion_venta AFTER INSERT OR UPDATE OR DELETE ON correccion_venta
FOR EACH ROW EXECUTE FUNCTION sig_capturar_cambio('operacionId', 'revision', 'actorId', 'fecha');
