-- El resultado referencia al evento de preparación y se acepta una sola vez.
CREATE UNIQUE INDEX evento_auditoria_resultado_informe
ON evento_auditoria (id_entidad_afectada)
WHERE modulo = 'INFORMES' AND accion IN ('EXPORTAR_PDF', 'EXPORTAR_CSV');
