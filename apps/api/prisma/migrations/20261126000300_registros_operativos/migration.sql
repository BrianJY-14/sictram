ALTER TABLE "Contrato"
  ADD COLUMN "requerimientoNotificadoEn" TIMESTAMPTZ(3),
  ADD COLUMN "requerimientoVenceEn" TIMESTAMPTZ(3),
  ADD COLUMN "causalResolucion" TEXT,
  ADD COLUMN "sustentoResolucion" TEXT;
ALTER TABLE "TramoRed" ADD COLUMN "riesgoAlto" BOOLEAN;
ALTER TABLE "Observacion" ADD COLUMN "plazoInicial" TIMESTAMPTZ(3);
ALTER TABLE "PenalidadContractual" ADD COLUMN "referenciaERP" TEXT;
ALTER TABLE "InformeEvaluacionServicio" ADD COLUMN "contrastes" JSONB;
ALTER TABLE "ExpedienteValorizacion"
  ADD COLUMN "plazoEntregableDias" INTEGER,
  ADD COLUMN "requierePruebasOConsultoria" BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE "AuditoriaTransicion" ADD COLUMN "orden" BIGSERIAL NOT NULL;
CREATE UNIQUE INDEX "AuditoriaTransicion_orden_key" ON "AuditoriaTransicion"("orden");

CREATE TABLE "EjecutorAutorizado" (
  "id" UUID NOT NULL,
  "contratoId" UUID NOT NULL,
  "identificacion" TEXT NOT NULL,
  "autorizadoDesde" TIMESTAMPTZ(3) NOT NULL,
  "vigenteHasta" TIMESTAMPTZ(3) NOT NULL,
  "documentoAutorizacion" TEXT NOT NULL,
  CONSTRAINT "EjecutorAutorizado_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "EjecutorAutorizado_contratoId_fkey"
    FOREIGN KEY ("contratoId") REFERENCES "Contrato"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "EjecutorAutorizado_contratoId_identificacion_idx" ON "EjecutorAutorizado"("contratoId", "identificacion");
