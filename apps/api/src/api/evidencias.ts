import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { EstadoEvidenciaDigital } from "../generated/prisma/client.js";
import { evidenciaDigital, finalizacion, operacion } from "../dominio/index.js";
import { mensajeRnp, verificarRnp } from "../dominio/evidencia-digital.js";
import {
  ADMIN, CAMPO, CONTRATISTA, codigo, type Contexto, contratoVisible, estadoGuardado,
  ErrorApi, exigir, existe, identificador, instante, LECTORES, nuevoEstado, paso, RechazoPersistido, type Rutas, texto, vacio,
} from "./comun.js";
import { cargarInspeccion } from "./supervision.js";
import { consultarPuerto } from "./disponibilidad.js";
import type { ObligacionProgramada } from "../dominio/verificacion.js";

const archivo = z.object({
  nombreArchivo: texto, tipoEvidencia: texto, fechaCaptura: instante.optional(),
  coordenadaGPS: texto.optional(), actividadEjecutada: texto.optional(), identificacionEjecutor: texto.optional(),
  hashArchivo: z.string().regex(/^[0-9a-f]{64}$/i).transform((v) => v.toLowerCase()).optional(),
  contenidoBase64: z.base64().min(4).max(6_990_508),
  criterioVerificacion: z.string().min(1).max(100).optional(),
});

function validarCriterioEvidencia(criterios: unknown, referencia?: string) {
  if (!referencia) return;
  const asignados = criterios as ObligacionProgramada[] | null;
  exigir(asignados?.some((o) => o.criterios.some((c) => `${o.obligacionId}:${c.id}` === referencia)),
    422, "RN-03: el criterio indicado debe pertenecer a la inspección.");
}

function prepararArchivo(ctx: Contexto, inspeccionId: string, entrada: z.infer<typeof archivo>) {
  const { contenidoBase64, hashArchivo, ...metadatos } = entrada;
  const almacen = ctx.puertos.almacenEvidencias;
  const contenido = Uint8Array.from(Buffer.from(contenidoBase64, "base64"));
  exigir(contenido.length <= 5 * 1024 * 1024, 422, "RN-03: la evidencia supera 5 MiB.");
  const hash = createHash("sha256").update(contenido).digest("hex");
  exigir(!hashArchivo || hashArchivo === hash, 422, "RNF-07: el archivo no coincide con el hash declarado.");
  const clave = `${inspeccionId}/${ctx.solicitudId}/${hash}`;
  const mime = /^(image\/(jpeg|png|webp)|application\/pdf)$/.test(metadatos.tipoEvidencia)
    ? metadatos.tipoEvidencia : "application/octet-stream";
  return {
    datos: { ...metadatos, claveAlmacenamiento: clave, hashArchivo: hash, modoAlmacenamiento: almacen.modo },
    guardar: () => almacen.guardar(clave, contenido, mime),
  };
}

async function cargarEvidencia(ctx: Contexto, id: string) {
  const evidencia = existe(await ctx.tx.evidenciaDigital.findUnique({
    where: { id }, include: { versiones: { orderBy: { numeroVersion: "asc" } } },
  }), "Evidencia");
  const inspeccion = await cargarInspeccion(ctx, evidencia.inspeccionId);
  if (ctx.actor.rol === CONTRATISTA) exigir(evidencia.subsanacionId, 404, "Evidencia no encontrada.");
  return { evidencia, inspeccion };
}

export function instalarEvidencias(rutas: Rutas) {
  rutas.post("/inspecciones/:id/evidencias", [CAMPO, CONTRATISTA], archivo.extend({ subsanacionId: identificador.optional() }), async (ctx, p, body) => {
    const inspeccion = await cargarInspeccion(ctx, p.id!);
    const { subsanacionId, ...archivoNuevo } = body;
    validarCriterioEvidencia(inspeccion.criteriosProgramados, body.criterioVerificacion);
    if (ctx.actor.rol === CONTRATISTA || subsanacionId) {
      const complemento = existe(await ctx.tx.subsanacion.findUnique({ where: { id: subsanacionId ?? "00000000-0000-0000-0000-000000000000" }, include: { observacion: true } }), "Subsanación");
      exigir(ctx.actor.rol === CONTRATISTA && complemento.observacion.inspeccionId === inspeccion.id
        && ["presentada", "porCompletar", "enRevisionDocumental"].includes(complemento.estadoValidacion) && !complemento.cerradoEn,
        409, "RN-07: la evidencia complementaria debe corresponder a la subsanación que se está revisando.");
    } else {
      exigir(!inspeccion.cerradoEn && ["enCampo", "pendienteDeEnvio", "enValidacion", "pendienteDeCorreccion"].includes(inspeccion.estado),
        409, "RN-03: la inspección debe estar capturando o revisando su evidencia.");
    }
    const { datos: version, guardar } = prepararArchivo(ctx, inspeccion.id, archivoNuevo);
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
    const { evidencia, inspeccion } = await cargarEvidencia(ctx, p.id!);
    exigir(ctx.actor.rol === CONTRATISTA ? !!evidencia.subsanacionId : !evidencia.subsanacionId,
      403, "RNF-03: el rol autenticado no puede reemplazar esta evidencia.");
    exigir(!body.fechaCaptura || body.fechaCaptura <= ctx.ahora, 422, "RNF-02: fecha de captura futura.");
    const criterioVerificacion = body.criterioVerificacion ?? evidencia.versiones.at(-1)?.criterioVerificacion ?? undefined;
    validarCriterioEvidencia(inspeccion.criteriosProgramados, criterioVerificacion);
    const { datos, guardar } = prepararArchivo(ctx, evidencia.inspeccionId, { ...body, criterioVerificacion });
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
    const esSubcontratista = !!version.identificacionEjecutor && version.identificacionEjecutor !== titular.ruc;
    const autorizacion = esSubcontratista && version.identificacionEjecutor && version.fechaCaptura && await ctx.tx.ejecutorAutorizado.findFirst({
      where: {
        contratoId: contrato.id, identificacion: version.identificacionEjecutor,
        autorizadoDesde: { lte: version.fechaCaptura }, vigenteHasta: { gte: version.fechaCaptura },
      },
    });
    const ruc = version.identificacionEjecutor;
    const rnp = esSubcontratista && ruc && version.fechaCaptura ? await verificarRnp({
      consultar: (ruc) => consultarPuerto("RNP", () => ctx.puertos.registroProveedores.consultar(ruc)),
    }, ruc, version.fechaCaptura, ctx.ahora) : undefined;
    const tramo = await ctx.tx.tramoRed.findUniqueOrThrow({ where: { id: inspeccion.tramoId }, select: { codigoTramoGIS: true } });
    const coordenadas = (version.coordenadaGPS ?? inspeccion.coordenadaGPS ?? "").split(",");
    const [latitud, longitud] = coordenadas.map(Number);
    const punto = coordenadas.length === 2 && coordenadas.every((v) => v.trim().length > 0)
      && Number.isFinite(latitud) && Number.isFinite(longitud) ? { latitud, longitud } : undefined;
    const gis = await consultarPuerto("GIS", () => ctx.puertos.geoRed.consultarTramo(tramo.codigoTramoGIS, punto));
    const fuentes = rnp ? [gis, rnp.registro] : [gis];
    if (rnp?.registro.estado === "no_disponible") return new RechazoPersistido(
      new ErrorApi(503, "RN-04 — no se pudo consultar el RNP. La evidencia queda pendiente de validación.", "RNP-NO-DISPONIBLE"), { fuentes },
    );
    if (gis.estado === "no_disponible") return new RechazoPersistido(
      new ErrorApi(503, "RN-03 y RNF-04 — el GIS no está disponible. La evidencia queda pendiente de validación.", "GIS-NO-DISPONIBLE"), { fuentes },
    );
    const ubicacionVerificada = gis.estado === "disponible" && gis.dato.puntoDentro === true;
    const fuentesRevision = [
      { origen: gis.origen, modo: gis.modo, estado: gis.estado, verificado: ubicacionVerificada },
      ...(rnp ? [{
        origen: rnp.registro.origen, modo: rnp.registro.modo, estado: rnp.registro.estado, verificado: rnp.vigente,
      }] : []),
    ];
    const inicial = await paso(ctx, evidenciaDigital, evidencia.id, evidencia, operacion("validarEvidencia"), undefined);
    const intermedio = estadoGuardado(EstadoEvidenciaDigital, inicial.siguiente);
    const resultado = await paso(ctx, evidenciaDigital, evidencia.id, { estado: intermedio, cerradoEn: null }, finalizacion, {
      fechaCaptura: version.fechaCaptura ?? undefined, tramoId: inspeccion.tramoId,
      actividadEjecutada: version.actividadEjecutada ?? undefined, identificacionEjecutor: version.identificacionEjecutor ?? undefined,
      ubicacionVerificada,
      ejecutor: version.identificacionEjecutor === titular.ruc ? { tipo: "contratista" }
        : { tipo: "subcontratista", autorizado: !!autorizacion, vigente: rnp?.vigente === true },
    });
    const registro = await ctx.tx.evidenciaDigital.update({
      where: { id: evidencia.id }, data: { estado: estadoGuardado(EstadoEvidenciaDigital, resultado.siguiente), fuentesRevision },
      include: { versiones: { orderBy: { numeroVersion: "asc" } } },
    });
    if (registro.estado === "observada") {
      const mensaje = esSubcontratista && (!rnp?.vigente || !autorizacion) ? mensajeRnp
        : "RN-03 — la evidencia requiere fecha, actividad, ejecutor material y una ubicación verificada dentro del tramo.";
      return new RechazoPersistido(new ErrorApi(422, mensaje), { ...registro, fuentes });
    }
    return { ...registro, fuentes };
  });

  rutas.get("/evidencias/:id/archivos/:version", LECTORES, async (ctx, p) => {
    const { evidencia } = await cargarEvidencia(ctx, p.id!);
    const version = existe(evidencia.versiones.find((archivo) => archivo.numeroVersion === p.version), "Versión de evidencia");
    exigir(!version.claveAlmacenamiento.startsWith("https://"), 409,
      "RNF-07 — esta versión histórica conserva la referencia y el hash. La descarga requiere un archivo en el almacén registrado.");
    const almacen = ctx.puertos.almacenEvidencias;
    exigir(!version.modoAlmacenamiento || version.modoAlmacenamiento === almacen.modo,
      503, "RNF-07 — la versión requiere su almacén de origen.");
    return { url: await almacen.firmar(version.claveAlmacenamiento, 120), hashArchivo: version.hashArchivo, expiraEn: 120,
      fuente: { origen: "Almacén de evidencias", modo: almacen.modo } };
  });

  rutas.post("/contratos/:id/ejecutoresAutorizados", [ADMIN], z.object({
    identificacion: texto, autorizadoDesde: instante, vigenteHasta: instante, documentoAutorizacion: texto,
  }), async (ctx, p, body) => {
    const contrato = await contratoVisible(ctx, p.id!);
    exigir(body.autorizadoDesde < body.vigenteHasta, 422, "RN-04: vigencia del ejecutor inválida.");
    return ctx.tx.ejecutorAutorizado.create({ data: { ...body, contratoId: contrato.id } });
  }, 201);
}
