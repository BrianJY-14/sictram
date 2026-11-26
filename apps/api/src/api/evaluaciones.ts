import { createHash, createHmac, randomUUID } from "node:crypto";
import { z } from "zod";
import {
  EstadoActaVerificacion, EstadoInformeEvaluacionServicio, EstadoObservacion, EstadoSubsanacion,
} from "../generated/prisma/client.js";
import { actaVerificacion, after, finalizacion, informeEvaluacionServicio, observacion, operacion, senal, subsanacion } from "../dominio/index.js";
import type { ActaParaEvaluacion } from "../dominio/informe-evaluacion-servicio.js";
import {
  ADMIN, CAMPO, codigo, type Contexto, contratoVisible, estadoGuardado, estadoVisible, exigir, existe,
  identificador, nuevoEstado, paso, periodo, type Rutas, texto, vacio,
} from "./comun.js";
import { cargarInspeccion, hechoInspeccion } from "./supervision.js";

export async function cargarEvaluacion(ctx: Contexto, id: string) {
  const evaluacion = existe(await ctx.tx.informeEvaluacionServicio.findUnique({
    where: { id },
    include: { actas: { include: { acta: { include: { inspeccion: { include: { programa: true, obligaciones: true, observaciones: true } } } } } } },
  }), "Evaluación");
  await contratoVisible(ctx, evaluacion.contratoId);
  return evaluacion;
}

export function alcanceEvaluacion(evaluacion: { contratoId: string; periodoEvaluado: string }) {
  return { contratoId: evaluacion.contratoId, periodo: evaluacion.periodoEvaluado };
}

function hechoActa(acta: {
  id: string; estado: EstadoActaVerificacion; firmaDigital: string | null; hashDigital: string | null;
  inspeccion: Parameters<typeof hechoInspeccion>[0];
}): ActaParaEvaluacion {
  const inspeccion = hechoInspeccion(acta.inspeccion);
  return {
    id: acta.id, estado: estadoVisible(actaVerificacion, acta.estado),
    firmaDigital: acta.firmaDigital, hashDigital: acta.hashDigital,
    contratoId: inspeccion.contratoId, periodo: inspeccion.periodo, inspeccion,
  };
}

async function procesarReinspeccion(ctx: Contexto, inspeccion: ActaParaEvaluacion["inspeccion"]) {
  if (!inspeccion.observacionRevisadaId) return;
  const reparo = existe(await ctx.tx.observacion.findUnique({ where: { id: inspeccion.observacionRevisadaId } }), "Observación");
  const alcanceObservado = { observacionId: reparo.id, inspeccionOriginalId: reparo.inspeccionId };
  const relojSubsanacion = { ahora: ctx.ahora, vence: reparo.plazoSubsanacion ?? undefined };
  const conforme = inspeccion.estado === "Registrada conforme";
  const vencida = !!reparo.plazoSubsanacion && reparo.plazoSubsanacion <= ctx.ahora;
  const respuesta = await ctx.tx.subsanacion.findFirst({
    where: { observacionId: reparo.id, estadoValidacion: "enEsperaDeInspeccion", cerradoEn: null },
    orderBy: { fechaPresentacion: "desc" },
  });
  exigir(respuesta, 409, "RN-07: primero revise documentalmente la subsanación.");
  const res = await paso(ctx, subsanacion, respuesta.id, { estado: respuesta.estadoValidacion, cerradoEn: respuesta.cerradoEn },
    operacion(conforme ? "nuevaInspeccionConforme" : "nuevaInspeccionNoConforme"), { alcanceObservado, reinspeccion: inspeccion });
  const identificacion = nuevoEstado(EstadoSubsanacion, respuesta.estadoValidacion, res.siguiente, ctx.ahora);
  await ctx.tx.subsanacion.update({ where: { id: respuesta.id }, data: { estadoValidacion: identificacion.estado, cerradoEn: identificacion.cerradoEn } });
  const cambio = await paso(ctx, observacion, reparo.id, reparo,
    conforme ? operacion("nuevaInspeccionConforme") : vencida ? after("plazoSubsanacion") : operacion("nuevaInspeccionConHallazgos"),
    { alcanceObservado, reinspeccion: inspeccion, relojSubsanacion, incumplimientoPersiste: !conforme });
  await ctx.tx.observacion.update({ where: { id: reparo.id }, data: nuevoEstado(EstadoObservacion, reparo.estado, cambio.siguiente, ctx.ahora) });
}

export function instalarEvaluaciones(rutas: Rutas, secreto: string) {
  rutas.post("/contratos/:id/evaluaciones", [ADMIN], z.object({ periodo }), async (ctx, p, body) => {
    const contrato = await contratoVisible(ctx, p.id!);
    exigir(!await ctx.tx.informeEvaluacionServicio.findFirst({
      where: { contratoId: contrato.id, periodoEvaluado: body.periodo, cerradoEn: null },
    }), 409, "El contrato ya tiene una evaluación activa para el periodo.");
    const id = randomUUID();
    const cambio = await paso(ctx, informeEvaluacionServicio, id, null, operacion("crearInforme"), undefined);
    return ctx.tx.informeEvaluacionServicio.create({ data: {
      id, codigoInforme: codigo("EVA"), contratoId: contrato.id, periodoEvaluado: body.periodo,
      estadoInforme: estadoGuardado(EstadoInformeEvaluacionServicio, cambio.siguiente),
    } });
  }, 201);

  for (const accion of ["enviarVerificacion", "verificarDatos", "corregirActa", "firmarActa", "registrarActa", "notificarEvaluacion"]) {
    rutas.post(`/actas/:id/${accion}`, [CAMPO], vacio, async (ctx, p) => {
      const acta = existe(await ctx.tx.actaVerificacion.findUnique({ where: { id: p.id } }), "Acta");
      const inspeccion = await cargarInspeccion(ctx, acta.inspeccionId);
      const datosCompletos = !!inspeccion.fechaHoraReal && !!inspeccion.coordenadaGPS && !!acta.resultado
        && inspeccion.evidencias.some((e) => e.actaId === acta.id && e.estado === "asociadaAInspeccion");
      const cambio = await paso(ctx, actaVerificacion, acta.id, acta, accion === "verificarDatos" ? finalizacion : operacion(accion), {
        datosCompletos, supervisorAutorizado: inspeccion.supervisorId === ctx.actor.supervisorId,
        firmaDigital: acta.firmaDigital, hashDigital: acta.hashDigital,
      });
      const firma = accion === "firmarActa" ? createHash("sha256").update(JSON.stringify({
        acta: acta.id, inspeccion: inspeccion.id, tramo: inspeccion.tramoId, resultado: acta.resultado,
        fecha: inspeccion.fechaHoraReal, coordenadas: inspeccion.coordenadaGPS,
        evidencias: inspeccion.evidencias.filter((e) => e.actaId === acta.id).map((e) => e.id).sort(),
      })).digest("hex") : undefined;
      const documento = await ctx.tx.actaVerificacion.update({ where: { id: acta.id }, data: {
        ...nuevoEstado(EstadoActaVerificacion, acta.estado, cambio.siguiente, ctx.ahora),
        hashDigital: firma,
        firmaDigital: firma ? createHmac("sha256", secreto).update(`acta:${ctx.actor.id}:${firma}`).digest("hex") : undefined,
        fechaEmision: accion === "registrarActa" ? ctx.ahora : undefined,
      } });
      if (accion === "notificarEvaluacion") {
        const alcance = { contratoId: inspeccion.contratoId, periodo: inspeccion.programa.periodoEvaluado };
        const informe = await ctx.tx.informeEvaluacionServicio.findFirst({
          where: { contratoId: alcance.contratoId, periodoEvaluado: alcance.periodo, cerradoEn: null },
        });
        exigir(informe, 409, "Invariante 2: abra la evaluación del periodo antes de notificar el acta.");
        const recibido = hechoActa({ ...documento, inspeccion });
        const resultado = await paso(ctx, informeEvaluacionServicio, informe.id,
          { estado: informe.estadoInforme, cerradoEn: informe.cerradoEn }, senal("actaRegistrada"), {
            alcance, actaRecibida: recibido,
            alcanceObservado: inspeccion.observacionRevisadaId ? {
              observacionId: inspeccion.observacionRevisadaId,
              inspeccionOriginalId: (await ctx.tx.observacion.findUniqueOrThrow({ where: { id: inspeccion.observacionRevisadaId } })).inspeccionId,
            } : undefined,
          });
        await ctx.tx.actaEvaluacion.create({ data: { actaId: documento.id, evaluacionId: informe.id } });
        await ctx.tx.informeEvaluacionServicio.update({ where: { id: informe.id }, data: { estadoInforme: estadoGuardado(EstadoInformeEvaluacionServicio, resultado.siguiente) } });
        await procesarReinspeccion(ctx, recibido.inspeccion);
      }
      return documento;
    });
  }

  const contraste = z.object({
    inspeccionId: identificador, obligacionId: identificador, ejecutado: texto, cumple: z.boolean(),
  });
  for (const accion of ["iniciarEvaluacion", "contrastarObligaciones", "cerrarEvaluacion", "emitirEvaluacion", "archivarInforme"]) {
    rutas.post(`/evaluaciones/:id/${accion}`, [ADMIN], z.object({ contrastes: z.array(contraste).min(1).max(200).optional() }), async (ctx, p, body) => {
      const evaluacion = await cargarEvaluacion(ctx, p.id!);
      const actas = evaluacion.actas.map(({ acta }) => hechoActa(acta));
      const alcance = alcanceEvaluacion(evaluacion);
      const reparos = await ctx.tx.observacion.findMany({ where: { inspeccion: {
        contratoId: alcance.contratoId, programa: { periodoEvaluado: alcance.periodo },
      } } });
      if (accion === "contrastarObligaciones") {
        exigir(body.contrastes, 422, "RN-02: debe registrar el contraste por obligación.");
        const informesPorAlcance = new Map<string, boolean>();
        const exigidos = new Set(evaluacion.actas.flatMap(({ acta }) =>
          acta.inspeccion.obligaciones.map((o) => `${acta.inspeccion.id}:${o.id}`)));
        for (const fila of body.contrastes) {
          const clave = `${fila.inspeccionId}:${fila.obligacionId}`;
          exigir(exigidos.has(clave) && !informesPorAlcance.has(clave), 422, "RN-02: contraste inválido o duplicado.");
          informesPorAlcance.set(clave, fila.cumple);
        }
        exigir(informesPorAlcance.size === exigidos.size, 422, "RN-02: faltan obligaciones del alcance verificado.");
      }
      const abiertas = reparos.filter((r) => r.estado !== "subsanada");
      const hallazgosSubsanados = new Set(reparos.filter((r) => r.estado === "subsanada").map((r) => r.inspeccionId));
      const desfavorable = !!body.contrastes?.some((c) => !c.cumple && !hallazgosSubsanados.has(c.inspeccionId)) || abiertas.length > 0;
      const plazo = abiertas.find((r) => r.plazoSubsanacion && r.plazoSubsanacion > ctx.ahora)?.plazoSubsanacion;
      const cambio = await paso(ctx, informeEvaluacionServicio, evaluacion.id,
        { estado: evaluacion.estadoInforme, cerradoEn: evaluacion.cerradoEn },
        accion === "contrastarObligaciones" ? finalizacion : operacion(accion),
        {
          alcance, actasIncorporadas: actas,
          resultadoContraste: desfavorable ? "hallazgos pendientes" : "cumple obligaciones",
          alcanceSubsanadoYVerificado: !desfavorable, persistenHallazgos: desfavorable,
          relojSubsanacion: { ahora: ctx.ahora, vence: plazo ?? undefined },
          incumplimientoPersistente: abiertas.some((r) => r.estado === "vencidaConIncumplimiento"),
        });
      const estado = nuevoEstado(EstadoInformeEvaluacionServicio, evaluacion.estadoInforme, cambio.siguiente, ctx.ahora);
      const resultadoEvaluacion = estado.estado === "evaluacionFavorable" ? "favorable"
        : estado.estado === "evaluacionDesfavorable" ? "desfavorable" : undefined;
      return ctx.tx.informeEvaluacionServicio.update({ where: { id: evaluacion.id }, data: {
        estadoInforme: estado.estado, cerradoEn: estado.cerradoEn,
        contrastes: accion === "contrastarObligaciones" ? body.contrastes : undefined, resultadoEvaluacion,
        fechaEmision: accion === "emitirEvaluacion" ? ctx.ahora : undefined,
      } });
    });
  }
}
