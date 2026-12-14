-- El seed anterior agregó PRD_LOTES_VER al catálogo, pero conservó los roles existentes.
-- Completa la matriz original solo cuando la composición de Auditor coincide con esa versión.
WITH legacy_auditor AS (
    SELECT auditor.id_rol
    FROM rol AS auditor
    JOIN rol_jerarquia AS inheritance ON inheritance.id_rol_hijo = auditor.id_rol
    JOIN rol AS admin ON admin.id_rol = inheritance.id_rol_padre
    WHERE auditor.nombre = 'Auditor'
      AND auditor.descripcion = 'Consulta auditoría y trazabilidad sin modificar configuraciones.'
      AND auditor.activo
      AND admin.nombre = 'Administrador'
      AND admin.activo
      AND NOT EXISTS (
          SELECT 1 FROM rol_jerarquia WHERE id_rol_padre = auditor.id_rol
      )
      AND (
          SELECT array_agg(permission.codigo::text ORDER BY permission.codigo COLLATE "C")
          FROM rol_permiso AS assignment
          JOIN permiso AS permission USING (id_permiso)
          WHERE assignment.id_rol = auditor.id_rol
      ) = ARRAY[
          'CON_BALANCES_VER', 'CON_MOVIMIENTOS_VER', 'SEG_AUDITORIA_VER',
          'SEG_USUARIOS_VER', 'STK_ITEMS_VER', 'STK_TRAZABILIDAD_VER'
      ]
      AND NOT EXISTS (
          SELECT 1
          FROM evento_auditoria AS event
          WHERE event.entidad_afectada = 'Rol'
            AND event.id_entidad_afectada IN (auditor.id_rol, admin.id_rol)
            AND event.accion IN ('CREAR_ROL', 'ACTUALIZAR_ROL')
      )
), restored AS (
    INSERT INTO rol_permiso (id_rol, id_permiso)
    SELECT legacy.id_rol, permission.id_permiso
    FROM legacy_auditor AS legacy
    JOIN permiso AS permission ON permission.codigo = 'PRD_LOTES_VER'
    ON CONFLICT DO NOTHING
    RETURNING id_rol
)
INSERT INTO evento_auditoria (accion, modulo, entidad_afectada, id_entidad_afectada, resultado, detalle, ip_origen)
SELECT 'RECONCILIAR_PERMISO_INICIAL', 'SEGURIDAD', 'Rol', id_rol, 'OK',
       'Se agregó PRD_LOTES_VER al rol Auditor de la matriz inicial.', 'sistema'
FROM restored;
