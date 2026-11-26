import { randomUUID } from "node:crypto";
import { z } from "zod";
import { EstadoContrato, EstadoExpedienteValorizacion, EstadoInformeConformidad } from "../generated/prisma/client.js";
import { after, contrato as cicloContrato, expedienteValorizacion, finalizacion, informeConformidad, operacion, senal } from "../dominio/index.js";
import { plazoRevision } from "../dominio/expediente-valorizacion.js";
import {
  ADMIN, AREA, CONTRATISTA, codigo, type Contexto, contratoVisible, dinero, enteroPositivo, estadoGuardado,
  estadoVisible, exigir, existe, identificador, nuevoEstado, paso, type Rutas, texto, vacio,
} from "./comun.js";
import { alcanceEvaluacion, cargarEvaluacion } from "./evaluaciones.js";
import { hechoInspeccion } from "./supervision.js";

export function vencimientoRevision(expediente: { fechaRecepcion: Date; requierePruebasOConsultoria: boolean }): Date {
  const lima = 5 * 3_600_000;
  const local = new Date(expediente.fechaRecepcion.getTime() - lima);
  const dias = plazoRevision(expediente.requierePruebasOConsultoria);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + dias + 1) + lima);
}

async function cargarExpediente(ctx: Contexto, id: string) {
  const registro = existe(await ctx.tx.expedienteValorizacion.findUnique({
    where: { id }, include: { evaluacion: true, conformidad: true },
  }), "Expediente");
  await contratoVisible(ctx, registro.evaluacion.contratoId);
  return registro;
}

const capturarExpediente = z.object({
  evaluacionId: identificador, montoSolicitado: dinero, cantidadFolios: enteroPositivo,
  hashDigital: z.string().regex(/^[a-fA-F0-9]{64}$/),
  plazoEntregableDias: enteroPositivo, requierePruebasOConsultoria: z.boolean(),
});

export function instalarValorizaciones(rutas: Rutas) {
  rutas.post("/contratos/:id/expedientes", [ADMIN, CONTRATISTA], capturarExpediente, async (ctx, p, body) => {
    const contrato = await contratoVisible(ctx, p.id!);
    const informe = await cargarEvaluacion(ctx, body.evaluacionId);
    exigir(informe.contratoId === contrato.id, 404, "Evaluación no encontrada para el contrato.");
    const id = randomUUID();
    const cambio = await paso(ctx, expedienteValorizacion, id, null, operacion("recibirExpediente"), undefined);
    const expediente = await ctx.tx.expedienteValorizacion.create({ data: {
      ...body, id, codigoExpediente: codigo("EXP"), fechaRecepcion: ctx.ahora, estadoExpediente: estadoGuardado(EstadoExpedienteValorizacion, cambio.siguiente),
    } });
    return { ...expediente, venceRevisionEn: vencimientoRevision(expediente) };
  }, 201);

  for (const accion of ["abrirRevision", "revisarSustento", "subsanarDocumentos", "evaluacionConHallazgos",
    "comprobarPlazoRevision", "comprobarSubsanacion", "remitirAFinanzas", "registrarDerivacion", "archivarDevolucion"]) {
    rutas.post(`/expedientes/:id/${accion}`, accion === "subsanarDocumentos" ? [CONTRATISTA] : [ADMIN], z.object({
      documentacionCompleta: z.boolean().optional(),
    }), async (ctx, p, body) => {
      const registro = await cargarExpediente(ctx, p.id!);
      if (accion === "comprobarPlazoRevision" && await ctx.tx.auditoriaTransicion.findFirst({
        where: { entidad: "ExpedienteValorizacion", entidadId: registro.id, evento: "plazoRevision" },
        select: { id: true },
      })) return registro;
      const alcance = alcanceEvaluacion(registro.evaluacion);
      const emision = registro.conformidad;
      const evento = accion === "revisarSustento" ? finalizacion
        : accion === "comprobarPlazoRevision" ? after("plazoRevision")
        : accion === "comprobarSubsanacion" ? after("plazoSubsanacion") : operacion(accion);
      const reparo = await ctx.tx.observacion.findFirst({
        where: { inspeccion: { contratoId: alcance.contratoId, programa: { periodoEvaluado: alcance.periodo } }, plazoSubsanacion: { not: null } },
        orderBy: { fechaComunicacion: "desc" },
      });
      const cambio = await paso(ctx, expedienteValorizacion, registro.id, { estado: registro.estadoExpediente, cerradoEn: registro.cerradoEn }, evento, {
        alcance, documentacionCompleta: body.documentacionCompleta,
        relojRevision: { ahora: ctx.ahora, vence: vencimientoRevision(registro) },
        relojSubsanacion: { ahora: ctx.ahora, vence: reparo?.plazoSubsanacion ?? undefined },
        sinSubsanacion: reparo?.estado === "vencidaConIncumplimiento",
        conformidad: emision ? {
          ...alcance, estado: estadoVisible(informeConformidad, emision.estado), fechaHoraEmision: emision.fechaHoraEmision ?? undefined,
        } : undefined,
      });
      if (accion === "remitirAFinanzas" && emision) {
        const garantia = await paso(ctx, informeConformidad, emision.id, emision, operacion("registrarDerivacion"), undefined);
        await ctx.tx.informeConformidad.update({ where: { id: emision.id }, data: nuevoEstado(EstadoInformeConformidad, emision.estado, garantia.siguiente, ctx.ahora) });
      }
      if (accion === "archivarDevolucion") {
        const contrato = await contratoVisible(ctx, alcance.contratoId);
        const recibido = await paso(ctx, cicloContrato, contrato.id, contrato, senal("expedienteDevuelto"), undefined);
        await ctx.tx.contrato.update({ where: { id: contrato.id }, data: nuevoEstado(EstadoContrato, contrato.estado, recibido.siguiente, ctx.ahora) });
      }
      const estado = nuevoEstado(EstadoExpedienteValorizacion, registro.estadoExpediente, cambio.siguiente, ctx.ahora);
      return ctx.tx.expedienteValorizacion.update({ where: { id: registro.id }, data: { estadoExpediente: estado.estado, cerradoEn: estado.cerradoEn } });
    });
  }

  rutas.post("/evaluaciones/:id/conformidades", [ADMIN], vacio, async (ctx, p) => {
    const evaluacion = await cargarEvaluacion(ctx, p.id!);
    exigir(!await ctx.tx.informeConformidad.findFirst({ where: { evaluacionId: evaluacion.id, cerradoEn: null } }),
      409, "Ya existe un informe de conformidad activo para la evaluación.");
    const id = randomUUID();
    const cambio = await paso(ctx, informeConformidad, id, null, operacion("crearBorrador"), {
      evaluacionFavorable: evaluacion.resultadoEvaluacion === "favorable",
    });
    return ctx.tx.informeConformidad.create({ data: {
      id, codigoInforme: codigo("CON"), evaluacionId: evaluacion.id, estado: estadoGuardado(EstadoInformeConformidad, cambio.siguiente),
    } });
  }, 201);

  for (const accion of ["verificarSustento", "validarSustento", "corregirSustento", "firmarInforme",
    "comunicarConformidad", "vicioOcultoDetectado", "nuevaInspeccionConforme", "comprobarResponsabilidad", "archivarInforme"]) {
    rutas.post(`/conformidades/:id/${accion}`, accion === "firmarInforme" ? [AREA] : [ADMIN], z.object({
      montoFinalAprobado: dinero.optional(), expedienteId: identificador.optional(), inspeccionId: identificador.optional(),
    }), async (ctx, p, body) => {
      const informe = existe(await ctx.tx.informeConformidad.findUnique({ where: { id: p.id } }), "Conformidad");
      const evaluacion = await cargarEvaluacion(ctx, informe.evaluacionId);
      const alcance = alcanceEvaluacion(evaluacion);
      const expediente = body.expedienteId ? await cargarExpediente(ctx, body.expedienteId)
        : await ctx.tx.expedienteValorizacion.findFirst({ where: { evaluacionId: evaluacion.id, cerradoEn: null }, orderBy: { fechaRecepcion: "desc" } });
      exigir(!expediente || expediente.evaluacionId === evaluacion.id, 409, "Invariante 4: el expediente debe corresponder a la evaluación.");
      const pendientes = await ctx.tx.observacion.count({
        where: { estado: { not: "subsanada" }, inspeccion: { contratoId: alcance.contratoId, programa: { periodoEvaluado: alcance.periodo } } },
      });
      if (accion === "firmarInforme") exigir(body.montoFinalAprobado !== undefined, 422, "RF-10: indique el monto final aprobado.");
      const inspeccionPorVicio = body.inspeccionId ? await ctx.tx.inspeccionCampo.findUnique({
        where: { id: body.inspeccionId, contratoId: alcance.contratoId }, include: { programa: true },
      }) : null;
      const evento = accion === "validarSustento" ? finalizacion
        : accion === "comprobarResponsabilidad" ? after("plazoResponsabilidad") : operacion(accion);
      const cambio = await paso(ctx, informeConformidad, informe.id, informe, evento, {
        alcance, inspecciones: evaluacion.actas.map(({ acta }) => hechoInspeccion(acta.inspeccion)),
        rolEmisor: accion === "firmarInforme" ? ctx.actor.rol : AREA,
        plazoConformidadVigente: !!expediente && ctx.ahora < vencimientoRevision(expediente),
        observacionesPendientes: pendientes > 0, ahora: ctx.ahora,
        fechaHoraEmision: informe.fechaHoraEmision ?? undefined,
        inspeccionPorVicio: inspeccionPorVicio ? hechoInspeccion(inspeccionPorVicio) : undefined,
      });
      const resultado = await ctx.tx.informeConformidad.update({ where: { id: informe.id }, data: {
        ...nuevoEstado(EstadoInformeConformidad, informe.estado, cambio.siguiente, ctx.ahora),
        montoFinalAprobado: accion === "firmarInforme" ? body.montoFinalAprobado : undefined,
        fechaHoraEmision: accion === "firmarInforme" ? ctx.ahora : undefined,
        emisorId: accion === "firmarInforme" ? ctx.actor.id : undefined,
        resultado: accion === "firmarInforme" ? "conforme" : undefined,
      } });
      if (accion === "comunicarConformidad") {
        exigir(expediente, 409, "Invariante 4: no hay expediente asociado para comunicar la conformidad.");
        const recibido = await paso(ctx, expedienteValorizacion, expediente.id,
          { estado: expediente.estadoExpediente, cerradoEn: expediente.cerradoEn }, senal("informeConformidadEmitido"), {
            alcance, conformidad: {
              ...alcance, estado: estadoVisible(informeConformidad, resultado.estado), fechaHoraEmision: resultado.fechaHoraEmision ?? undefined,
            },
          });
        await ctx.tx.expedienteValorizacion.update({ where: { id: expediente.id }, data: {
          estadoExpediente: estadoGuardado(EstadoExpedienteValorizacion, recibido.siguiente), conformidadId: informe.id,
        } });
      }
      return resultado;
    });
  }
}
