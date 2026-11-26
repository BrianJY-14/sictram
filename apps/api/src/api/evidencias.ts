import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { EstadoEvidenciaDigital } from "../generated/prisma/client.js";
import { evidenciaDigital, finalizacion, operacion } from "../dominio/index.js";
import {
  ADMIN, CAMPO, CONTRATISTA, codigo, type Contexto, contratoVisible, estadoGuardado,
  exigir, existe, identificador, instante, LECTORES, nuevoEstado, paso, type Rutas, texto, vacio,
} from "./comun.js";
import { cargarInspeccion } from "./supervision.js";
import type { AlmacenEvidencias } from "./almacen-evidencias.js";

const archivo = z.object({
  nombreArchivo: texto, tipoEvidencia: texto, fechaCaptura: instante.optional(),
  coordenadaGPS: texto.optional(), actividadEjecutada: texto.optional(), identificacionEjecutor: texto.optional(),
  hashArchivo: z.string().regex(/^[0-9a-f]{64}$/i).transform((v) => v.toLowerCase()).optional(),
  claveAlmacenamiento: z.url({ protocol: /^https$/ }).optional(),
  contenidoBase64: z.base64().min(4).max(6_990_508).optional(),
});

function prepararArchivo(
  ctx: Contexto, inspeccionId: string, entrada: z.infer<typeof archivo>, almacen?: AlmacenEvidencias,
) {
  const { contenidoBase64, claveAlmacenamiento, hashArchivo, ...metadatos } = entrada;
  if (contenidoBase64) {
    exigir(almacen, 503, "Configure el almacenamiento privado de evidencias.");
    const contenido = Uint8Array.from(Buffer.from(contenidoBase64, "base64"));
    exigir(contenido.length <= 5 * 1024 * 1024, 422, "La evidencia supera 5 MiB.");
    const hash = createHash("sha256").update(contenido).digest("hex");
    exigir(!hashArchivo || hashArchivo === hash, 422, "RNF-07: el archivo no coincide con el hash declarado.");
    const clave = `${inspeccionId}/${ctx.solicitudId}/${hash}`;
    const mime = /^(image\/(jpeg|png|webp)|application\/pdf)$/.test(metadatos.tipoEvidencia)
      ? metadatos.tipoEvidencia : "application/octet-stream";
    return {
      datos: { ...metadatos, claveAlmacenamiento: clave, hashArchivo: hash },
      guardar: () => almacen.guardar(clave, contenido, mime),
    };
  }
  exigir(ctx.perfil === "demo" && claveAlmacenamiento && hashArchivo,
    422, "Para una evidencia real, envíe el archivo al almacenamiento privado.");
  return { datos: { ...metadatos, claveAlmacenamiento, hashArchivo }, guardar: async () => {} };
}

async function cargarEvidencia(ctx: Contexto, id: string) {
  const evidencia = existe(await ctx.tx.evidenciaDigital.findUnique({
    where: { id }, include: { versiones: { orderBy: { numeroVersion: "asc" } } },
  }), "Evidencia");
  const inspeccion = await cargarInspeccion(ctx, evidencia.inspeccionId);
  if (ctx.actor.rol === CONTRATISTA) exigir(evidencia.subsanacionId, 404, "Evidencia no encontrada.");
  return { evidencia, inspeccion };
}

export function instalarEvidencias(rutas: Rutas, almacen?: AlmacenEvidencias) {
  rutas.post("/inspecciones/:id/evidencias", [CAMPO, CONTRATISTA], archivo.extend({ subsanacionId: identificador.optional() }), async (ctx, p, body) => {
    const inspeccion = await cargarInspeccion(ctx, p.id!);
    const { subsanacionId, ...archivoNuevo } = body;
    if (ctx.actor.rol === CONTRATISTA || subsanacionId) {
      const complemento = existe(await ctx.tx.subsanacion.findUnique({ where: { id: subsanacionId ?? "00000000-0000-0000-0000-000000000000" }, include: { observacion: true } }), "Subsanación");
      exigir(ctx.actor.rol === CONTRATISTA && complemento.observacion.inspeccionId === inspeccion.id
        && ["presentada", "porCompletar", "enRevisionDocumental"].includes(complemento.estadoValidacion) && !complemento.cerradoEn,
        409, "RN-07: la evidencia complementaria debe corresponder a la subsanación que se está revisando.");
    } else {
      exigir(!inspeccion.cerradoEn && ["enCampo", "pendienteDeEnvio", "enValidacion", "pendienteDeCorreccion"].includes(inspeccion.estado),
        409, "RN-03: la inspección debe estar capturando o revisando su evidencia.");
    }
    const { datos: version, guardar } = prepararArchivo(ctx, inspeccion.id, archivoNuevo, almacen);
    exigir(!version.fechaCaptura || version.fechaCaptura <= ctx.ahora, 422, "RNF-02: fecha de captura futura.");
    const id = randomUUID();
    const capturada = await paso(ctx, evidenciaDigital, id, null, operacion("capturarArchivo"), undefined);
    const estado = estadoGuardado(EstadoEvidenciaDigital, capturada.siguiente);
    const cargada = await paso(ctx, evidenciaDigital, id, { estado, cerradoEn: null }, operacion("adjuntarArchivo"), undefined);
    await guardar();
    return ctx.tx.evidenciaDigital.create({ data: {
      id, codigoEvidencia: codigo("EVI"), inspeccionId: inspeccion.id, subsanacionId,
      estado: estadoGuardado(EstadoEvidenciaDigital, cargada.siguiente),
      versiones: { create: { ...version, numeroVersion: 1 } },
    }, include: { versiones: true } });
  }, 201);

  rutas.post("/evidencias/:id/adjuntarNuevaVersion", [CAMPO, CONTRATISTA], archivo, async (ctx, p, body) => {
    const { evidencia } = await cargarEvidencia(ctx, p.id!);
    exigir(ctx.actor.rol === CONTRATISTA ? !!evidencia.subsanacionId : !evidencia.subsanacionId,
      403, "RNF-03: el rol autenticado no puede reemplazar esta evidencia.");
    exigir(!body.fechaCaptura || body.fechaCaptura <= ctx.ahora, 422, "RNF-02: fecha de captura futura.");
    const { datos, guardar } = prepararArchivo(ctx, evidencia.inspeccionId, body, almacen);
    const nuevaVersion = { ...datos, evidenciaId: evidencia.id, numeroVersion: (evidencia.versiones.at(-1)?.numeroVersion ?? 0) + 1 };
    const cambio = await paso(ctx, evidenciaDigital, evidencia.id, evidencia, operacion("adjuntarNuevaVersion"), {
      evidenciaId: evidencia.id, versiones: evidencia.versiones, nuevaVersion,
    });
    await guardar();
    await ctx.tx.versionEvidencia.create({ data: nuevaVersion });
    return ctx.tx.evidenciaDigital.update({
      where: { id: evidencia.id }, data: nuevoEstado(EstadoEvidenciaDigital, evidencia.estado, cambio.siguiente, ctx.ahora),
      include: { versiones: { orderBy: { numeroVersion: "asc" } } },
    });
  }, 201);

  rutas.post("/evidencias/:id/validarEvidencia", [ADMIN], vacio, async (ctx, p) => {
    const { evidencia, inspeccion } = await cargarEvidencia(ctx, p.id!);
    const version = existe(evidencia.versiones.at(-1), "Versión de evidencia");
    const contrato = await contratoVisible(ctx, inspeccion.contratoId);
    const titular = await ctx.tx.contratista.findUniqueOrThrow({ where: { id: contrato.contratistaId }, select: { ruc: true } });
    const registro = version.identificacionEjecutor && version.fechaCaptura && await ctx.tx.ejecutorAutorizado.findFirst({
      where: {
        contratoId: contrato.id, identificacion: version.identificacionEjecutor,
        autorizadoDesde: { lte: version.fechaCaptura }, vigenteHasta: { gte: version.fechaCaptura },
      },
    });
    const inicial = await paso(ctx, evidenciaDigital, evidencia.id, evidencia, operacion("validarEvidencia"), undefined);
    const intermedio = estadoGuardado(EstadoEvidenciaDigital, inicial.siguiente);
    const resultado = await paso(ctx, evidenciaDigital, evidencia.id, { estado: intermedio, cerradoEn: null }, finalizacion, {
      fechaCaptura: version.fechaCaptura ?? undefined, tramoId: inspeccion.tramoId,
      actividadEjecutada: version.actividadEjecutada ?? undefined, identificacionEjecutor: version.identificacionEjecutor ?? undefined,
      ejecutor: version.identificacionEjecutor === titular.ruc ? { tipo: "contratista" }
        : { tipo: "subcontratista", autorizado: !!registro, vigente: !!registro },
    });
    return ctx.tx.evidenciaDigital.update({
      where: { id: evidencia.id }, data: { estado: estadoGuardado(EstadoEvidenciaDigital, resultado.siguiente) },
      include: { versiones: { orderBy: { numeroVersion: "asc" } } },
    });
  });

  rutas.get("/evidencias/:id/archivos/:version", LECTORES, async (ctx, p) => {
    const { evidencia } = await cargarEvidencia(ctx, p.id!);
    const version = existe(evidencia.versiones.find((archivo) => archivo.numeroVersion === p.version), "Versión de evidencia");
    if (ctx.perfil === "demo" && version.claveAlmacenamiento.startsWith("https://")) {
      return { url: version.claveAlmacenamiento, hashArchivo: version.hashArchivo };
    }
    exigir(almacen, 503, "Configure el almacenamiento privado de evidencias.");
    return { url: await almacen.firmar(version.claveAlmacenamiento, 120), hashArchivo: version.hashArchivo, expiraEn: 120 };
  });

  rutas.post("/contratos/:id/ejecutoresAutorizados", [ADMIN], z.object({
    identificacion: texto, autorizadoDesde: instante, vigenteHasta: instante, documentoAutorizacion: texto,
  }), async (ctx, p, body) => {
    const contrato = await contratoVisible(ctx, p.id!);
    exigir(body.autorizadoDesde < body.vigenteHasta, 422, "RN-04: vigencia del ejecutor inválida.");
    return ctx.tx.ejecutorAutorizado.create({ data: { ...body, contratoId: contrato.id } });
  }, 201);
}
