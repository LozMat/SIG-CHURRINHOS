-- Solo extender perfiles iniciales identificables. Un rol personalizado sigue bajo control de Seguridad.
WITH catalogo(codigo, nombre, modulo) AS (VALUES
  ('CLI_VER', 'Consultar clientes y solicitar reasignaciones', 'CLIENTES'),
  ('CLI_CREAR', 'Crear clientes', 'CLIENTES'),
  ('CLI_EDITAR', 'Editar clientes', 'CLIENTES'),
  ('CLI_INACTIVAR', 'Inactivar clientes', 'CLIENTES'),
  ('CLI_APROBAR', 'Decidir reasignaciones como Auditor o Administrador', 'CLIENTES'),
  ('VAR_VER', 'Consultar variables', 'VARIABLES'),
  ('VAR_EDITAR', 'Modificar parámetros', 'VARIABLES'),
  ('VAR_IMPORTAR', 'Importar parámetros', 'VARIABLES'),
  ('VAR_EXPORTAR', 'Exportar parámetros', 'VARIABLES'),
  ('VAR_RESTAURAR', 'Restaurar parámetros', 'VARIABLES'),
  ('PRD_APROBAR', 'Aprobar inicio de producción', 'PRODUCCION'),
  ('PRD_CONSUMOS', 'Ajustar consumos reales', 'PRODUCCION'),
  ('CON_CORREGIR', 'Corregir ventas finalizadas', 'CONTABILIDAD')
), nuevos AS (
  INSERT INTO permiso (codigo,nombre,descripcion,modulo)
  SELECT codigo,nombre,nombre,modulo::"ModuloPermiso" FROM catalogo
  WHERE EXISTS (SELECT FROM rol)
  ON CONFLICT (codigo) DO NOTHING RETURNING id_permiso,codigo
), matriz(nombre, anterior, agregar) AS (VALUES
  ('Administrador','CON_DESCUENTOS_AUTORIZAR,SEG_ROLES_GESTIONAR,SEG_USUARIOS_GESTIONAR','*'),
  ('Auditor','CON_BALANCES_VER,CON_MOVIMIENTOS_VER,PRD_LOTES_VER,SEG_AUDITORIA_VER,SEG_USUARIOS_VER,STK_ITEMS_VER,STK_TRAZABILIDAD_VER','CLI_VER,CLI_APROBAR'),
  ('Vendedor','CON_VENTAS_REGISTRAR,STK_ITEMS_VER','CLI_VER,CLI_CREAR'),
  ('Contable','CON_BALANCES_GENERAR,CON_BALANCES_VER,CON_COMPRAS_REGISTRAR,CON_MOVIMIENTOS_REGISTRAR,CON_MOVIMIENTOS_VER,CON_VENTAS_REGISTRAR','CLI_VER'),
  ('Responsable de Producción','PRD_LOTES_GESTIONAR,PRD_RECETAS_GESTIONAR,STK_ITEMS_VER,STK_TRAZABILIDAD_VER','PRD_CONSUMOS')
), perfiles AS (
  SELECT r.id_rol,m.agregar FROM rol r JOIN matriz m USING(nombre)
  WHERE r.activo AND NOT EXISTS (
    SELECT FROM evento_auditoria WHERE entidad_afectada='Rol' AND id_entidad_afectada=r.id_rol
      AND accion IN ('CREAR_ROL','ACTUALIZAR_ROL') AND resultado='OK'
  ) AND (SELECT string_agg(p.codigo,',' ORDER BY p.codigo COLLATE "C")
         FROM rol_permiso rp JOIN permiso p USING(id_permiso) WHERE rp.id_rol=r.id_rol)=m.anterior
), asignaciones AS (
  INSERT INTO rol_permiso(id_rol,id_permiso)
  SELECT r.id_rol,n.id_permiso FROM perfiles r CROSS JOIN nuevos n
  WHERE r.agregar='*' OR n.codigo=ANY(string_to_array(r.agregar,','))
  RETURNING id_rol,id_permiso
)
INSERT INTO evento_auditoria(accion,modulo,entidad_afectada,id_entidad_afectada,resultado,detalle,ip_origen)
SELECT 'AMPLIAR_PERFIL_INICIAL','SEGURIDAD','Rol',a.id_rol,'OK',string_agg(n.codigo,', ' ORDER BY n.codigo),'sistema'
FROM asignaciones a JOIN nuevos n USING(id_permiso) GROUP BY a.id_rol;
