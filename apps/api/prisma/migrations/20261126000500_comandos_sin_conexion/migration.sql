CREATE TABLE "ComandoSinConexion" (
  "actorId" UUID NOT NULL,
  "clave" UUID NOT NULL,
  "huella" TEXT NOT NULL,
  "respuesta" JSONB NOT NULL,
  "registradoEn" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY ("actorId", "clave")
);
