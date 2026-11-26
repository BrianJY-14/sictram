-- Conserva las transiciones registradas y todas las versiones de evidencia.
CREATE FUNCTION impedir_mutacion_de_trazabilidad() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'RNF-07: % solo admite inserciones.', TG_TABLE_NAME
    USING ERRCODE = '55000';
END;
$$;

CREATE TRIGGER "AuditoriaTransicion_solo_insercion"
BEFORE UPDATE OR DELETE OR TRUNCATE ON "AuditoriaTransicion"
FOR EACH STATEMENT EXECUTE FUNCTION impedir_mutacion_de_trazabilidad();

CREATE TRIGGER "VersionEvidencia_solo_insercion"
BEFORE UPDATE OR DELETE OR TRUNCATE ON "VersionEvidencia"
FOR EACH STATEMENT EXECUTE FUNCTION impedir_mutacion_de_trazabilidad();
