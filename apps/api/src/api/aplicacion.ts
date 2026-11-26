import express, { Router, type ErrorRequestHandler } from "express";
import { z } from "zod";
import { Prisma, type PrismaClient } from "../generated/prisma/client.js";
import type { AlmacenEvidenciasPort, PuertosExternos } from "../dominio/puertos.js";
import { almacenSimulado, instalarDescargaSimulada } from "./almacen-simulado.js";
import { instalarAutenticacion } from "./autenticacion.js";
import { crearRutas, ErrorApi, type Contexto } from "./comun.js";
import { instalarConsultas } from "./consultas.js";
import { instalarEvaluaciones } from "./evaluaciones.js";
import { instalarEvidencias } from "./evidencias.js";
import { instalarIntegraciones } from "./integraciones.js";
import { instalarObservaciones } from "./observaciones.js";
import { instalarSupervision } from "./supervision.js";
import { instalarValorizaciones } from "./valorizaciones.js";
import { erpSimulado, geoRedSimulado, portalContratacionesSimulado, registroProveedoresSimulado } from "./puertos-simulados.js";
import { instalarRelojes, prepararVencimientos } from "./relojes.js";

interface Configuracion {
  readonly jwtSecret: string;
  readonly origenWeb: string;
  readonly perfil: Contexto["perfil"];
  readonly almacen?: AlmacenEvidenciasPort;
  readonly avisoConformidadHoras?: number;
  readonly relojDemostracion?: boolean;
  readonly adaptadores?: Partial<Omit<PuertosExternos, "almacenEvidencias">>;
}

export function crearAplicacion(db: PrismaClient, config: Configuracion) {
  const app = express();
  const api = Router();
  app.disable("x-powered-by");

  app.use((solicitud, respuesta, siguiente) => {
    if (solicitud.headers.origin === config.origenWeb) {
      respuesta.set("Access-Control-Allow-Origin", config.origenWeb);
      respuesta.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
      respuesta.set("Access-Control-Allow-Headers", "Authorization, Content-Type, Idempotency-Key");
      respuesta.vary("Origin");
    }
    if (solicitud.method === "OPTIONS") {
      respuesta.sendStatus(204);
      return;
    }
    siguiente();
  });
  app.use(express.json({ limit: "8mb" }));

  api.get("/salud", (_solicitud, respuesta) => respuesta.json({ servicio: "SICTRAM", estado: "disponible" }));

  instalarDescargaSimulada(api, db, config.jwtSecret);
  instalarAutenticacion(api, db, config.jwtSecret);
  const relojDemostracion = config.perfil === "demo" && config.relojDemostracion === true;
  const rutas = crearRutas(api, db, {
    perfil: config.perfil, avisoConformidadHoras: config.avisoConformidadHoras, relojDemostracion,
    preparar: prepararVencimientos,
    puertos: (tx) => ({
      registroProveedores: registroProveedoresSimulado, portalContrataciones: portalContratacionesSimulado,
      geoRed: geoRedSimulado, erp: erpSimulado, ...config.adaptadores,
      almacenEvidencias: config.almacen ?? almacenSimulado(tx, config.jwtSecret),
    }),
  });
  rutas.get("/capacidades", ["administracion_contrato", "supervisor_campo", "area_usuaria", "contratista"],
    async () => ({ relojDemostracion, perfil: config.perfil }));
  instalarConsultas(rutas);
  instalarIntegraciones(rutas);
  instalarRelojes(rutas, relojDemostracion);
  instalarSupervision(rutas);
  instalarEvidencias(rutas);
  instalarEvaluaciones(rutas, config.jwtSecret);
  instalarObservaciones(rutas);
  instalarValorizaciones(rutas);
  app.use("/api/v1", api);
  app.use((_solicitud, respuesta) => { respuesta.status(404).json({ mensaje: "Ruta no encontrada." }); });

  const errores: ErrorRequestHandler = (error, _solicitud, respuesta, siguiente) => {
    if (respuesta.headersSent) {
      siguiente(error);
      return;
    }
    if (error instanceof ErrorApi) {
      respuesta.status(error.estado).json({ codigo: error.codigo, mensaje: error.message });
      return;
    }
    if (error instanceof z.ZodError) {
      respuesta.status(422).json({
        codigo: "DATOS-INVALIDOS",
        mensaje: "Revise los datos enviados.",
        campos: error.issues.map(({ path, message }) => ({ campo: path.join("."), mensaje: message })),
      });
      return;
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (["P2002", "P2003", "P2034"].includes(error.code)) {
        respuesta.status(409).json({ codigo: "DATOS-CONFLICTO", mensaje: "Conflicto entre los datos de la operación y el registro actual." });
        return;
      }
      if (error.code === "P2025") {
        respuesta.status(404).json({ mensaje: "Registro no encontrado." });
        return;
      }
    }
    if (error?.type === "entity.parse.failed" || error?.type === "entity.too.large") {
      respuesta.status(error.status).json({ mensaje: "El cuerpo de la solicitud es inválido o excede el tamaño permitido." });
      return;
    }
    console.error(error instanceof Error ? error.name : "Error desconocido");
    respuesta.status(500).json({ mensaje: "La operación no pudo completarse." });
  };
  app.use(errores);
  return app;
}
