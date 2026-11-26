-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "Rol" AS ENUM ('administracion_contrato', 'supervisor_campo', 'area_usuaria', 'contratista');

-- CreateEnum
CREATE TYPE "EstadoContrato" AS ENUM ('Suscrito', 'En ejecución', 'Riesgo de vencimiento', 'Requerido bajo apercibimiento', 'Suspendido', 'Finalizado', 'Resuelto');

-- CreateEnum
CREATE TYPE "EstadoTramoRed" AS ENUM ('Operativo', 'En intervención', 'Pendiente de verificación', 'Operación restringida', 'Fuera de servicio');

-- CreateEnum
CREATE TYPE "EstadoSupervisor" AS ENUM ('Registrado', 'Disponible', 'Asignado', 'En campo', 'No disponible', 'Inactivo');

-- CreateEnum
CREATE TYPE "EstadoProgramaSupervision" AS ENUM ('Borrador', 'En revisión', 'Aprobado', 'En ejecución', 'Reprogramando', 'Cerrado');

-- CreateEnum
CREATE TYPE "EstadoExpedienteValorizacion" AS ENUM ('Recepcionado', 'En revisión documental', 'En evaluación técnica', 'Observado', 'Apto para trámite', 'Remitido a pago', 'Devuelto');

-- CreateEnum
CREATE TYPE "EstadoInspeccionCampo" AS ENUM ('Programada', 'En campo', 'Pendiente de envío', 'No verificable', 'En validación', 'Pendiente de corrección', 'Registrada conforme', 'Registrada con hallazgos');

-- CreateEnum
CREATE TYPE "EstadoEvidenciaDigital" AS ENUM ('Capturada', 'Cargada', 'En validación', 'Validada', 'Observada', 'Asociada a inspección');

-- CreateEnum
CREATE TYPE "EstadoActaVerificacion" AS ENUM ('Borrador', 'En verificación', 'Por corregir', 'Pendiente de firma', 'Firmada', 'Registrada');

-- CreateEnum
CREATE TYPE "EstadoInformeEvaluacionServicio" AS ENUM ('En elaboración', 'En evaluación', 'Con observaciones', 'En reevaluación', 'Evaluación favorable', 'Evaluación desfavorable', 'Emitido');

-- CreateEnum
CREATE TYPE "EstadoObservacion" AS ENUM ('Registrada', 'Notificada', 'En subsanación', 'Pendiente de reinspección', 'Subsanada', 'Vencida con incumplimiento');

-- CreateEnum
CREATE TYPE "EstadoSubsanacion" AS ENUM ('Presentada', 'En revisión documental', 'Por completar', 'En espera de inspección', 'Validada', 'No validada');

-- CreateEnum
CREATE TYPE "EstadoPenalidadContractual" AS ENUM ('Propuesta', 'En cálculo', 'Sustentada', 'Aplicada', 'Registrada en el ERP', 'No aplicable');

-- CreateEnum
CREATE TYPE "EstadoInformeConformidad" AS ENUM ('En preparación', 'En validación', 'Por corregir', 'Pendiente de firma', 'Emitido', 'Comunicado al expediente', 'En garantía', 'Reabierto por vicio oculto', 'Archivado');

-- CreateTable
CREATE TABLE "Contratista" (
    "id" UUID NOT NULL,
    "ruc" TEXT NOT NULL,
    "razonSocial" TEXT NOT NULL,
    "totalEntregasConMora" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "Contratista_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Contrato" (
    "id" UUID NOT NULL,
    "numeroContrato" TEXT NOT NULL,
    "numeroContratoPadre" TEXT,
    "fechaInicio" DATE NOT NULL,
    "fechaFin" DATE NOT NULL,
    "montoTotalAdjudicado" DECIMAL(18,2) NOT NULL,
    "montoVigente" DECIMAL(18,2) NOT NULL,
    "montoDisponible" DECIMAL(18,2) NOT NULL,
    "montoComprometido" DECIMAL(18,2) NOT NULL,
    "montoPenalidadesAcumuladas" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "estado" "EstadoContrato" NOT NULL,
    "cerradoEn" TIMESTAMPTZ(3),
    "contratistaId" UUID NOT NULL,

    CONSTRAINT "Contrato_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TipoTramoRed" (
    "id" UUID NOT NULL,
    "codigoTipoTramo" TEXT NOT NULL,
    "materialTuberia" TEXT NOT NULL,
    "diametroPulgadas" DECIMAL(8,2) NOT NULL,
    "frecuenciaMantenimiento" INTEGER NOT NULL,

    CONSTRAINT "TipoTramoRed_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TramoRed" (
    "id" UUID NOT NULL,
    "codigoTramoGIS" TEXT NOT NULL,
    "coordenadaInicio" TEXT NOT NULL,
    "coordenadaFin" TEXT NOT NULL,
    "longitudMetros" DECIMAL(12,2) NOT NULL,
    "estadoOperativo" "EstadoTramoRed" NOT NULL,
    "fechaUltimaInspeccion" DATE,
    "cerradoEn" TIMESTAMPTZ(3),
    "contratoId" UUID NOT NULL,
    "tipoTramoId" UUID NOT NULL,

    CONSTRAINT "TramoRed_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProgramaSupervision" (
    "id" UUID NOT NULL,
    "codigoPrograma" TEXT NOT NULL,
    "fechaProgramacion" DATE NOT NULL,
    "periodoEvaluado" TEXT NOT NULL,
    "estado" "EstadoProgramaSupervision" NOT NULL,
    "cerradoEn" TIMESTAMPTZ(3),
    "contratoId" UUID NOT NULL,

    CONSTRAINT "ProgramaSupervision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Supervisor" (
    "id" UUID NOT NULL,
    "dni" TEXT NOT NULL,
    "nombres" TEXT NOT NULL,
    "cipColegiatura" TEXT NOT NULL,
    "estadoDisponibilidad" "EstadoSupervisor" NOT NULL,
    "cerradoEn" TIMESTAMPTZ(3),

    CONSTRAINT "Supervisor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ObligacionContractual" (
    "id" UUID NOT NULL,
    "codigoObligacion" TEXT NOT NULL,
    "descripcionObligacion" TEXT NOT NULL,
    "hechoVerificable" TEXT NOT NULL,
    "criterioAceptacion" TEXT NOT NULL,
    "contratoId" UUID NOT NULL,

    CONSTRAINT "ObligacionContractual_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InspeccionCampo" (
    "id" UUID NOT NULL,
    "codigoInspeccion" TEXT NOT NULL,
    "fechaHoraReal" TIMESTAMPTZ(3),
    "coordenadaGPS" TEXT,
    "resultadoGlobal" TEXT,
    "flagOffline" BOOLEAN NOT NULL DEFAULT false,
    "estado" "EstadoInspeccionCampo" NOT NULL,
    "cerradoEn" TIMESTAMPTZ(3),
    "contratoId" UUID NOT NULL,
    "programaId" UUID NOT NULL,
    "tramoId" UUID NOT NULL,
    "supervisorId" UUID NOT NULL,
    "observacionRevisadaId" UUID,
    "inspeccionAnteriorId" UUID,
    "conformidadId" UUID,

    CONSTRAINT "InspeccionCampo_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ActaVerificacion" (
    "id" UUID NOT NULL,
    "numeroActa" TEXT NOT NULL,
    "fechaEmision" TIMESTAMPTZ(3),
    "resultado" TEXT,
    "firmaDigital" TEXT,
    "hashDigital" TEXT,
    "estado" "EstadoActaVerificacion" NOT NULL,
    "cerradoEn" TIMESTAMPTZ(3),
    "inspeccionId" UUID NOT NULL,

    CONSTRAINT "ActaVerificacion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EvidenciaDigital" (
    "id" UUID NOT NULL,
    "codigoEvidencia" TEXT NOT NULL,
    "estado" "EstadoEvidenciaDigital" NOT NULL,
    "cerradoEn" TIMESTAMPTZ(3),
    "inspeccionId" UUID NOT NULL,
    "actaId" UUID,
    "subsanacionId" UUID,

    CONSTRAINT "EvidenciaDigital_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Observacion" (
    "id" UUID NOT NULL,
    "codigoObservacion" TEXT NOT NULL,
    "descripcion" TEXT NOT NULL,
    "documentoAfectado" TEXT NOT NULL,
    "dependenciaComunicante" TEXT NOT NULL,
    "fechaComunicacion" TIMESTAMPTZ(3),
    "plazoSubsanacion" TIMESTAMPTZ(3),
    "estado" "EstadoObservacion" NOT NULL,
    "cerradoEn" TIMESTAMPTZ(3),
    "inspeccionId" UUID NOT NULL,

    CONSTRAINT "Observacion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Subsanacion" (
    "id" UUID NOT NULL,
    "codigoSubsanacion" TEXT NOT NULL,
    "fechaPresentacion" TIMESTAMPTZ(3) NOT NULL,
    "descripcionCorreccion" TEXT NOT NULL,
    "estadoValidacion" "EstadoSubsanacion" NOT NULL,
    "cerradoEn" TIMESTAMPTZ(3),
    "observacionId" UUID NOT NULL,

    CONSTRAINT "Subsanacion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PenalidadContractual" (
    "id" UUID NOT NULL,
    "codigoPenalidad" TEXT NOT NULL,
    "tipoPenalidad" TEXT NOT NULL,
    "montoCalculado" DECIMAL(18,2),
    "montoPenalidad" DECIMAL(18,2),
    "sustentoLegal" TEXT,
    "fechaAplicacion" TIMESTAMPTZ(3),
    "estado" "EstadoPenalidadContractual" NOT NULL,
    "cerradoEn" TIMESTAMPTZ(3),
    "contratoId" UUID NOT NULL,
    "observacionId" UUID,
    "conformidadId" UUID,

    CONSTRAINT "PenalidadContractual_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InformeEvaluacionServicio" (
    "id" UUID NOT NULL,
    "codigoInforme" TEXT NOT NULL,
    "fechaEmision" TIMESTAMPTZ(3),
    "periodoEvaluado" TEXT NOT NULL,
    "resultadoEvaluacion" TEXT,
    "estadoInforme" "EstadoInformeEvaluacionServicio" NOT NULL,
    "cerradoEn" TIMESTAMPTZ(3),
    "contratoId" UUID NOT NULL,

    CONSTRAINT "InformeEvaluacionServicio_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InformeConformidad" (
    "id" UUID NOT NULL,
    "codigoInforme" TEXT NOT NULL,
    "fechaHoraEmision" TIMESTAMPTZ(3),
    "montoFinalAprobado" DECIMAL(18,2),
    "resultado" TEXT,
    "estado" "EstadoInformeConformidad" NOT NULL,
    "cerradoEn" TIMESTAMPTZ(3),
    "evaluacionId" UUID NOT NULL,
    "emisorId" UUID,

    CONSTRAINT "InformeConformidad_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExpedienteValorizacion" (
    "id" UUID NOT NULL,
    "codigoExpediente" TEXT NOT NULL,
    "fechaRecepcion" TIMESTAMPTZ(3) NOT NULL,
    "montoSolicitado" DECIMAL(18,2) NOT NULL,
    "cantidadFolios" INTEGER NOT NULL,
    "hashDigital" TEXT NOT NULL,
    "estadoExpediente" "EstadoExpedienteValorizacion" NOT NULL,
    "cerradoEn" TIMESTAMPTZ(3),
    "evaluacionId" UUID NOT NULL,
    "conformidadId" UUID,

    CONSTRAINT "ExpedienteValorizacion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Usuario" (
    "id" UUID NOT NULL,
    "correo" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "claveHash" TEXT NOT NULL,
    "rol" "Rol" NOT NULL,
    "supervisorId" UUID,
    "contratistaId" UUID,

    CONSTRAINT "Usuario_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TramoProgramaSupervision" (
    "programaId" UUID NOT NULL,
    "tramoId" UUID NOT NULL,
    "supervisorId" UUID NOT NULL,
    "riesgo" TEXT NOT NULL,
    "frecuencia" INTEGER NOT NULL,

    CONSTRAINT "TramoProgramaSupervision_pkey" PRIMARY KEY ("programaId","tramoId")
);

-- CreateTable
CREATE TABLE "ActaEvaluacion" (
    "evaluacionId" UUID NOT NULL,
    "actaId" UUID NOT NULL,
    "incorporadaEn" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ActaEvaluacion_pkey" PRIMARY KEY ("evaluacionId","actaId")
);

-- CreateTable
CREATE TABLE "VersionEvidencia" (
    "id" UUID NOT NULL,
    "evidenciaId" UUID NOT NULL,
    "numeroVersion" INTEGER NOT NULL,
    "nombreArchivo" TEXT NOT NULL,
    "tipoEvidencia" TEXT NOT NULL,
    "fechaCaptura" TIMESTAMPTZ(3),
    "coordenadaGPS" TEXT,
    "actividadEjecutada" TEXT,
    "identificacionEjecutor" TEXT,
    "hashArchivo" TEXT NOT NULL,
    "claveAlmacenamiento" TEXT NOT NULL,
    "registradaEn" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VersionEvidencia_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditoriaTransicion" (
    "id" UUID NOT NULL,
    "entidad" TEXT NOT NULL,
    "entidadId" UUID NOT NULL,
    "autor" TEXT NOT NULL,
    "autorId" UUID,
    "fecha" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "evento" TEXT NOT NULL,
    "estadoAnterior" TEXT,
    "estadoSiguiente" TEXT,

    CONSTRAINT "AuditoriaTransicion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "_InspeccionCampoToObligacionContractual" (
    "A" UUID NOT NULL,
    "B" UUID NOT NULL,

    CONSTRAINT "_InspeccionCampoToObligacionContractual_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateIndex
CREATE UNIQUE INDEX "Contratista_ruc_key" ON "Contratista"("ruc");

-- CreateIndex
CREATE UNIQUE INDEX "Contrato_numeroContrato_key" ON "Contrato"("numeroContrato");

-- CreateIndex
CREATE INDEX "Contrato_contratistaId_idx" ON "Contrato"("contratistaId");

-- CreateIndex
CREATE UNIQUE INDEX "TipoTramoRed_codigoTipoTramo_key" ON "TipoTramoRed"("codigoTipoTramo");

-- CreateIndex
CREATE UNIQUE INDEX "TramoRed_codigoTramoGIS_key" ON "TramoRed"("codigoTramoGIS");

-- CreateIndex
CREATE INDEX "TramoRed_contratoId_idx" ON "TramoRed"("contratoId");

-- CreateIndex
CREATE UNIQUE INDEX "ProgramaSupervision_codigoPrograma_key" ON "ProgramaSupervision"("codigoPrograma");

-- CreateIndex
CREATE INDEX "ProgramaSupervision_contratoId_periodoEvaluado_idx" ON "ProgramaSupervision"("contratoId", "periodoEvaluado");

-- CreateIndex
CREATE UNIQUE INDEX "Supervisor_dni_key" ON "Supervisor"("dni");

-- CreateIndex
CREATE UNIQUE INDEX "ObligacionContractual_contratoId_codigoObligacion_key" ON "ObligacionContractual"("contratoId", "codigoObligacion");

-- CreateIndex
CREATE UNIQUE INDEX "InspeccionCampo_codigoInspeccion_key" ON "InspeccionCampo"("codigoInspeccion");

-- CreateIndex
CREATE INDEX "InspeccionCampo_contratoId_programaId_idx" ON "InspeccionCampo"("contratoId", "programaId");

-- CreateIndex
CREATE INDEX "InspeccionCampo_programaId_tramoId_idx" ON "InspeccionCampo"("programaId", "tramoId");

-- CreateIndex
CREATE INDEX "InspeccionCampo_supervisorId_idx" ON "InspeccionCampo"("supervisorId");

-- CreateIndex
CREATE INDEX "InspeccionCampo_observacionRevisadaId_idx" ON "InspeccionCampo"("observacionRevisadaId");

-- CreateIndex
CREATE UNIQUE INDEX "ActaVerificacion_numeroActa_key" ON "ActaVerificacion"("numeroActa");

-- CreateIndex
CREATE UNIQUE INDEX "ActaVerificacion_inspeccionId_key" ON "ActaVerificacion"("inspeccionId");

-- CreateIndex
CREATE UNIQUE INDEX "EvidenciaDigital_codigoEvidencia_key" ON "EvidenciaDigital"("codigoEvidencia");

-- CreateIndex
CREATE INDEX "EvidenciaDigital_inspeccionId_idx" ON "EvidenciaDigital"("inspeccionId");

-- CreateIndex
CREATE INDEX "EvidenciaDigital_actaId_idx" ON "EvidenciaDigital"("actaId");

-- CreateIndex
CREATE INDEX "EvidenciaDigital_subsanacionId_idx" ON "EvidenciaDigital"("subsanacionId");

-- CreateIndex
CREATE UNIQUE INDEX "Observacion_codigoObservacion_key" ON "Observacion"("codigoObservacion");

-- CreateIndex
CREATE INDEX "Observacion_inspeccionId_idx" ON "Observacion"("inspeccionId");

-- CreateIndex
CREATE UNIQUE INDEX "Subsanacion_codigoSubsanacion_key" ON "Subsanacion"("codigoSubsanacion");

-- CreateIndex
CREATE INDEX "Subsanacion_observacionId_idx" ON "Subsanacion"("observacionId");

-- CreateIndex
CREATE UNIQUE INDEX "PenalidadContractual_codigoPenalidad_key" ON "PenalidadContractual"("codigoPenalidad");

-- CreateIndex
CREATE INDEX "PenalidadContractual_contratoId_idx" ON "PenalidadContractual"("contratoId");

-- CreateIndex
CREATE INDEX "PenalidadContractual_observacionId_idx" ON "PenalidadContractual"("observacionId");

-- CreateIndex
CREATE UNIQUE INDEX "InformeEvaluacionServicio_codigoInforme_key" ON "InformeEvaluacionServicio"("codigoInforme");

-- CreateIndex
CREATE INDEX "InformeEvaluacionServicio_contratoId_periodoEvaluado_idx" ON "InformeEvaluacionServicio"("contratoId", "periodoEvaluado");

-- CreateIndex
CREATE UNIQUE INDEX "InformeConformidad_codigoInforme_key" ON "InformeConformidad"("codigoInforme");

-- CreateIndex
CREATE INDEX "InformeConformidad_evaluacionId_idx" ON "InformeConformidad"("evaluacionId");

-- CreateIndex
CREATE UNIQUE INDEX "ExpedienteValorizacion_codigoExpediente_key" ON "ExpedienteValorizacion"("codigoExpediente");

-- CreateIndex
CREATE INDEX "ExpedienteValorizacion_evaluacionId_idx" ON "ExpedienteValorizacion"("evaluacionId");

-- CreateIndex
CREATE INDEX "ExpedienteValorizacion_conformidadId_idx" ON "ExpedienteValorizacion"("conformidadId");

-- CreateIndex
CREATE UNIQUE INDEX "Usuario_correo_key" ON "Usuario"("correo");

-- CreateIndex
CREATE UNIQUE INDEX "Usuario_supervisorId_key" ON "Usuario"("supervisorId");

-- CreateIndex
CREATE INDEX "ActaEvaluacion_actaId_idx" ON "ActaEvaluacion"("actaId");

-- CreateIndex
CREATE UNIQUE INDEX "VersionEvidencia_claveAlmacenamiento_key" ON "VersionEvidencia"("claveAlmacenamiento");

-- CreateIndex
CREATE UNIQUE INDEX "VersionEvidencia_evidenciaId_numeroVersion_key" ON "VersionEvidencia"("evidenciaId", "numeroVersion");

-- CreateIndex
CREATE INDEX "AuditoriaTransicion_entidad_entidadId_fecha_idx" ON "AuditoriaTransicion"("entidad", "entidadId", "fecha");

-- CreateIndex
CREATE INDEX "_InspeccionCampoToObligacionContractual_B_index" ON "_InspeccionCampoToObligacionContractual"("B");

-- AddForeignKey
ALTER TABLE "Contrato" ADD CONSTRAINT "Contrato_contratistaId_fkey" FOREIGN KEY ("contratistaId") REFERENCES "Contratista"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TramoRed" ADD CONSTRAINT "TramoRed_contratoId_fkey" FOREIGN KEY ("contratoId") REFERENCES "Contrato"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TramoRed" ADD CONSTRAINT "TramoRed_tipoTramoId_fkey" FOREIGN KEY ("tipoTramoId") REFERENCES "TipoTramoRed"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProgramaSupervision" ADD CONSTRAINT "ProgramaSupervision_contratoId_fkey" FOREIGN KEY ("contratoId") REFERENCES "Contrato"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ObligacionContractual" ADD CONSTRAINT "ObligacionContractual_contratoId_fkey" FOREIGN KEY ("contratoId") REFERENCES "Contrato"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InspeccionCampo" ADD CONSTRAINT "InspeccionCampo_contratoId_fkey" FOREIGN KEY ("contratoId") REFERENCES "Contrato"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InspeccionCampo" ADD CONSTRAINT "InspeccionCampo_programaId_fkey" FOREIGN KEY ("programaId") REFERENCES "ProgramaSupervision"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InspeccionCampo" ADD CONSTRAINT "InspeccionCampo_tramoId_fkey" FOREIGN KEY ("tramoId") REFERENCES "TramoRed"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InspeccionCampo" ADD CONSTRAINT "InspeccionCampo_supervisorId_fkey" FOREIGN KEY ("supervisorId") REFERENCES "Supervisor"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InspeccionCampo" ADD CONSTRAINT "InspeccionCampo_observacionRevisadaId_fkey" FOREIGN KEY ("observacionRevisadaId") REFERENCES "Observacion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InspeccionCampo" ADD CONSTRAINT "InspeccionCampo_inspeccionAnteriorId_fkey" FOREIGN KEY ("inspeccionAnteriorId") REFERENCES "InspeccionCampo"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InspeccionCampo" ADD CONSTRAINT "InspeccionCampo_conformidadId_fkey" FOREIGN KEY ("conformidadId") REFERENCES "InformeConformidad"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActaVerificacion" ADD CONSTRAINT "ActaVerificacion_inspeccionId_fkey" FOREIGN KEY ("inspeccionId") REFERENCES "InspeccionCampo"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EvidenciaDigital" ADD CONSTRAINT "EvidenciaDigital_inspeccionId_fkey" FOREIGN KEY ("inspeccionId") REFERENCES "InspeccionCampo"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EvidenciaDigital" ADD CONSTRAINT "EvidenciaDigital_actaId_fkey" FOREIGN KEY ("actaId") REFERENCES "ActaVerificacion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EvidenciaDigital" ADD CONSTRAINT "EvidenciaDigital_subsanacionId_fkey" FOREIGN KEY ("subsanacionId") REFERENCES "Subsanacion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Observacion" ADD CONSTRAINT "Observacion_inspeccionId_fkey" FOREIGN KEY ("inspeccionId") REFERENCES "InspeccionCampo"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Subsanacion" ADD CONSTRAINT "Subsanacion_observacionId_fkey" FOREIGN KEY ("observacionId") REFERENCES "Observacion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PenalidadContractual" ADD CONSTRAINT "PenalidadContractual_contratoId_fkey" FOREIGN KEY ("contratoId") REFERENCES "Contrato"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PenalidadContractual" ADD CONSTRAINT "PenalidadContractual_observacionId_fkey" FOREIGN KEY ("observacionId") REFERENCES "Observacion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PenalidadContractual" ADD CONSTRAINT "PenalidadContractual_conformidadId_fkey" FOREIGN KEY ("conformidadId") REFERENCES "InformeConformidad"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InformeEvaluacionServicio" ADD CONSTRAINT "InformeEvaluacionServicio_contratoId_fkey" FOREIGN KEY ("contratoId") REFERENCES "Contrato"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InformeConformidad" ADD CONSTRAINT "InformeConformidad_evaluacionId_fkey" FOREIGN KEY ("evaluacionId") REFERENCES "InformeEvaluacionServicio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InformeConformidad" ADD CONSTRAINT "InformeConformidad_emisorId_fkey" FOREIGN KEY ("emisorId") REFERENCES "Usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExpedienteValorizacion" ADD CONSTRAINT "ExpedienteValorizacion_evaluacionId_fkey" FOREIGN KEY ("evaluacionId") REFERENCES "InformeEvaluacionServicio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExpedienteValorizacion" ADD CONSTRAINT "ExpedienteValorizacion_conformidadId_fkey" FOREIGN KEY ("conformidadId") REFERENCES "InformeConformidad"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Usuario" ADD CONSTRAINT "Usuario_supervisorId_fkey" FOREIGN KEY ("supervisorId") REFERENCES "Supervisor"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Usuario" ADD CONSTRAINT "Usuario_contratistaId_fkey" FOREIGN KEY ("contratistaId") REFERENCES "Contratista"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TramoProgramaSupervision" ADD CONSTRAINT "TramoProgramaSupervision_programaId_fkey" FOREIGN KEY ("programaId") REFERENCES "ProgramaSupervision"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TramoProgramaSupervision" ADD CONSTRAINT "TramoProgramaSupervision_tramoId_fkey" FOREIGN KEY ("tramoId") REFERENCES "TramoRed"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TramoProgramaSupervision" ADD CONSTRAINT "TramoProgramaSupervision_supervisorId_fkey" FOREIGN KEY ("supervisorId") REFERENCES "Supervisor"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActaEvaluacion" ADD CONSTRAINT "ActaEvaluacion_evaluacionId_fkey" FOREIGN KEY ("evaluacionId") REFERENCES "InformeEvaluacionServicio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActaEvaluacion" ADD CONSTRAINT "ActaEvaluacion_actaId_fkey" FOREIGN KEY ("actaId") REFERENCES "ActaVerificacion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VersionEvidencia" ADD CONSTRAINT "VersionEvidencia_evidenciaId_fkey" FOREIGN KEY ("evidenciaId") REFERENCES "EvidenciaDigital"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditoriaTransicion" ADD CONSTRAINT "AuditoriaTransicion_autorId_fkey" FOREIGN KEY ("autorId") REFERENCES "Usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_InspeccionCampoToObligacionContractual" ADD CONSTRAINT "_InspeccionCampoToObligacionContractual_A_fkey" FOREIGN KEY ("A") REFERENCES "InspeccionCampo"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_InspeccionCampoToObligacionContractual" ADD CONSTRAINT "_InspeccionCampoToObligacionContractual_B_fkey" FOREIGN KEY ("B") REFERENCES "ObligacionContractual"("id") ON DELETE CASCADE ON UPDATE CASCADE;
