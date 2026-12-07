ALTER TABLE "Contrato" ADD COLUMN "objetoContrato" TEXT, ADD COLUMN "zonaServicio" TEXT;
ALTER TABLE "TramoRed" ADD COLUMN "nombre" TEXT, ADD COLUMN "riesgoCatalogado" TEXT,
    ADD COLUMN "pendienteAnteriorDemo" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "ObligacionContractual" ADD COLUMN "parametrosVerificacion" JSONB;
ALTER TABLE "InspeccionCampo" ADD COLUMN "fechaProgramada" DATE, ADD COLUMN "ordenTrabajo" TEXT,
    ADD COLUMN "criteriosProgramados" JSONB, ADD COLUMN "resultadosVerificacion" JSONB,
    ADD COLUMN "puntajeCumplimiento" DECIMAL(5,2), ADD COLUMN "descripcionVerificacion" TEXT;
ALTER TABLE "TramoProgramaSupervision" ADD COLUMN "fechasProgramadas" JSONB, ADD COLUMN "obligacionIds" JSONB,
    ADD COLUMN "ordenTrabajo" TEXT, ADD COLUMN "motivoPriorizacion" TEXT;
ALTER TABLE "VersionEvidencia" ADD COLUMN "criterioVerificacion" TEXT;
