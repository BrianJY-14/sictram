ALTER TABLE "ExpedienteValorizacion" ADD COLUMN "plazoSubsanacionHasta" TIMESTAMPTZ(3);
ALTER TABLE "AuditoriaTransicion" ADD COLUMN "fechaEfectiva" TIMESTAMPTZ(3);
ALTER TABLE "EvidenciaDigital" ADD COLUMN "fuentesRevision" JSONB;
ALTER TABLE "VersionEvidencia" ADD COLUMN "modoAlmacenamiento" TEXT;

CREATE TABLE "ArchivoEvidenciaSimulado" (
  "clave" TEXT PRIMARY KEY,
  "contenido" BYTEA NOT NULL,
  "mime" TEXT NOT NULL,
  "creadoEn" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TRIGGER "ArchivoEvidenciaSimulado_solo_insercion"
BEFORE UPDATE OR DELETE OR TRUNCATE ON "ArchivoEvidenciaSimulado"
FOR EACH STATEMENT EXECUTE FUNCTION impedir_mutacion_de_trazabilidad();

CREATE TABLE "RelojDemostracion" (
  "entidad" TEXT NOT NULL,
  "entidadId" UUID NOT NULL,
  "adelantoMs" BIGINT NOT NULL CHECK ("adelantoMs" >= 0),
  PRIMARY KEY ("entidad", "entidadId")
);

CREATE TABLE "IntencionErpLocal" (
  "tipo" TEXT NOT NULL,
  "recursoId" UUID NOT NULL,
  "referencia" TEXT NOT NULL,
  "monto" DECIMAL(18, 2) NOT NULL,
  "estado" TEXT NOT NULL,
  "creadoEn" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY ("tipo", "recursoId")
);
CREATE UNIQUE INDEX "IntencionErpLocal_referencia_key" ON "IntencionErpLocal"("referencia");
