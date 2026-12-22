ALTER TABLE evento_auditoria ADD COLUMN id_sesion BIGINT;
CREATE INDEX evento_auditoria_id_sesion_fecha_hora_idx ON evento_auditoria(id_sesion, fecha_hora);
