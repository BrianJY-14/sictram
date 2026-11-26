import { createHmac, timingSafeEqual } from "node:crypto";
import type { Router } from "express";
import { z } from "zod";
import type { AlmacenEvidenciasPort } from "../dominio/puertos.js";
import type { Prisma, PrismaClient } from "../generated/prisma/client.js";
import { ErrorApi, existe, exigir } from "./comun.js";

const contenidoToken = z.object({ clave: z.string().min(1).max(300), vence: z.number().int() });
const firmarToken = (datos: string, secreto: string) =>
  createHmac("sha256", secreto).update("descarga-simulada.").update(datos).digest();

export function almacenSimulado(tx: Prisma.TransactionClient, secreto: string): AlmacenEvidenciasPort {
  return {
    modo: "simulado",
    async guardar(clave, contenido, mime) {
      await tx.archivoEvidenciaSimulado.create({ data: { clave, contenido, mime } });
    },
    async firmar(clave, segundos) {
      existe(await tx.archivoEvidenciaSimulado.findUnique({ where: { clave }, select: { clave: true } }), "Archivo");
      const datos = Buffer.from(JSON.stringify({ clave, vence: Math.floor(Date.now() / 1000) + segundos })).toString("base64url");
      const firma = firmarToken(datos, secreto).toString("base64url");
      return `/api/v1/archivos-simulados/${datos}.${firma}`;
    },
  };
}

function verificarToken(token: string, secreto: string) {
  if (!/^[A-Za-z0-9_-]{4,700}\.[A-Za-z0-9_-]{43}$/.test(token)) return;
  const [datos, firma] = token.split(".");
  const recibida = Buffer.from(firma, "base64url");
  const esperada = firmarToken(datos, secreto);
  if (recibida.length !== esperada.length || !timingSafeEqual(recibida, esperada)) return;
  try {
    const resultado = contenidoToken.parse(JSON.parse(Buffer.from(datos, "base64url").toString("utf8")));
    return resultado.vence > Math.floor(Date.now() / 1000) ? resultado : undefined;
  } catch {
    return undefined;
  }
}

export function instalarDescargaSimulada(router: Router, db: PrismaClient, secreto: string) {
  router.get("/archivos-simulados/:token", async (solicitud, respuesta) => {
    const datos = verificarToken(solicitud.params.token, secreto);
    if (!datos) throw new ErrorApi(403, "La firma de descarga falta o ha vencido.", "EVIDENCIA-DESCARGA");
    const archivo = await db.archivoEvidenciaSimulado.findUnique({ where: { clave: datos.clave } });
    exigir(archivo, 404, "Archivo no encontrado.");
    respuesta.set({ "Cache-Control": "private, no-store", "Content-Disposition": "attachment", "X-Content-Type-Options": "nosniff" });
    respuesta.type(archivo.mime).send(Buffer.from(archivo.contenido));
  });
}
