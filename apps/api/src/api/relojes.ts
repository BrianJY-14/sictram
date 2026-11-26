import { z } from "zod";
import { EstadoContrato, EstadoExpedienteValorizacion, EstadoInformeConformidad, EstadoObservacion } from "../generated/prisma/client.js";
import { after, contrato, expedienteValorizacion, informeConformidad, observacion } from "../dominio/index.js";
import { plazoRevision } from "../dominio/expediente-valorizacion.js";
import { ADMIN, AREA, CAMPO, CONTRATISTA, type Contexto, contratoVisible, existe, exigir, identificador, LECTORES, nuevoEstado, type Parametros, paso, type Rutas } from "./comun.js";

const DIA = 86_400_000;
const entidades = ["Contrato", "Observacion", "ExpedienteValorizacion", "InformeConformidad"] as const;
type EntidadReloj = typeof entidades[number];

export function vencimientoRevision(expediente: { fechaRecepcion: Date; requierePruebasOConsultoria: boolean }): Date {
  const lima = 5 * 3_600_000;
  const local = new Date(expediente.fechaRecepcion.getTime() - lima);
  const dias = plazoRevision(expediente.requierePruebasOConsultoria);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + dias + 1) + lima);
}

export async function ahoraDe(ctx: Contexto, entidad: EntidadReloj, entidadId: string): Promise<Date> {
  if (!ctx.relojDemostracion) return ctx.ahora;
  const reloj = await ctx.tx.relojDemostracion.findUnique({ where: { entidad_entidadId: { entidad, entidadId } } });
  return new Date(ctx.ahora.getTime() + Number(reloj?.adelantoMs ?? 0n));
}

async function revisarContrato(ctx: Contexto, id: string) {
  const registro = await ctx.tx.contrato.findUnique({ where: { id } });
  if (!registro || registro.estado !== "requeridoBajoApercibimiento" || registro.cerradoEn
    || !registro.requerimientoNotificadoEn || !registro.requerimientoVenceEn) return;
  const ahora = await ahoraDe(ctx, "Contrato", registro.id);
  if (ahora < registro.requerimientoVenceEn) return;
  const resultado = await paso({ ...ctx, fechaEfectiva: ahora }, contrato, registro.id, registro, after("plazoRequerimiento"), {
    ahora, requerimiento: {
      notificadoEn: registro.requerimientoNotificadoEn, vence: registro.requerimientoVenceEn, bajoApercibimiento: true,
    },
  });
  await ctx.tx.contrato.update({
    where: { id }, data: { ...nuevoEstado(EstadoContrato, registro.estado, resultado.siguiente, ahora), causalResolucion: "b" },
  });
}

async function revisarObservaciones(ctx: Contexto, contratoId: string, periodo?: string) {
  const supervisorId = ctx.actor.rol === CAMPO ? ctx.actor.supervisorId ?? "00000000-0000-0000-0000-000000000000" : undefined;
  const candidatas = await ctx.tx.observacion.findMany({ where: {
    estado: { in: ["enSubsanacion", "pendienteDeReinspeccion"] }, cerradoEn: null, plazoSubsanacion: { not: null },
    inspeccion: { contratoId, supervisorId, programa: { periodoEvaluado: periodo } },
  } });
  for (const registro of candidatas) {
    const ahora = await ahoraDe(ctx, "Observacion", registro.id);
    if (!registro.plazoSubsanacion || ahora < registro.plazoSubsanacion) continue;
    const cambio = await paso({ ...ctx, fechaEfectiva: ahora }, observacion, registro.id, registro, after("plazoSubsanacion"), {
      relojSubsanacion: { ahora, vence: registro.plazoSubsanacion }, incumplimientoPersiste: true,
    });
    await ctx.tx.observacion.update({
      where: { id: registro.id }, data: nuevoEstado(EstadoObservacion, registro.estado, cambio.siguiente, ahora),
    });
  }
}

async function revisarExpedientes(ctx: Contexto, contratoId: string, periodo?: string) {
  const expedientes = await ctx.tx.expedienteValorizacion.findMany({ where: {
    evaluacion: { contratoId, periodoEvaluado: periodo }, cerradoEn: null,
    estadoExpediente: { in: ["enRevisionDocumental", "observado"] },
  } });
  for (const registro of expedientes) {
    const ahora = await ahoraDe(ctx, "ExpedienteValorizacion", registro.id);
    const documental = registro.estadoExpediente === "enRevisionDocumental";
    const vence = documental ? vencimientoRevision(registro) : registro.plazoSubsanacionHasta;
    if (!vence || ahora < vence) continue;
    const evento = documental ? "plazoRevision" : "plazoSubsanacion";
    if (documental && await ctx.tx.auditoriaTransicion.findFirst({
      where: { entidad: "ExpedienteValorizacion", entidadId: registro.id, evento }, select: { id: true },
    })) continue;

    const resultado = await paso({ ...ctx, fechaEfectiva: ahora }, expedienteValorizacion, registro.id,
      { estado: registro.estadoExpediente, cerradoEn: registro.cerradoEn }, after(evento), {
        relojRevision: { ahora, vence }, relojSubsanacion: { ahora, vence }, sinSubsanacion: true,
      });
    const estado = nuevoEstado(EstadoExpedienteValorizacion, registro.estadoExpediente, resultado.siguiente, ahora);
    if (!resultado.interna) await ctx.tx.expedienteValorizacion.update({
      where: { id: registro.id }, data: { estadoExpediente: estado.estado, cerradoEn: estado.cerradoEn },
    });
  }
}

async function revisarConformidades(ctx: Contexto, contratoId: string, periodo?: string) {
  const informes = await ctx.tx.informeConformidad.findMany({ where: {
    evaluacion: { contratoId, periodoEvaluado: periodo }, estado: "enGarantia", cerradoEn: null, fechaHoraEmision: { not: null },
  } });
  for (const registro of informes) {
    const ahora = await ahoraDe(ctx, "InformeConformidad", registro.id);
    if (!registro.fechaHoraEmision) continue;
    const minimo = new Date(registro.fechaHoraEmision);
    minimo.setUTCFullYear(minimo.getUTCFullYear() + 1);
    if (ahora < minimo) continue;
    const resultado = await paso({ ...ctx, fechaEfectiva: ahora }, informeConformidad, registro.id, registro, after("plazoResponsabilidad"), {
      ahora, fechaHoraEmision: registro.fechaHoraEmision,
    });
    await ctx.tx.informeConformidad.update({
      where: { id: registro.id }, data: nuevoEstado(EstadoInformeConformidad, registro.estado, resultado.siguiente, ahora),
    });
  }
}

const seleccionEvaluacion = { contratoId: true, periodoEvaluado: true } as const;
const seleccionInspeccion = { contratoId: true, supervisorId: true, programa: { select: { periodoEvaluado: true } } } as const;
type Alcance = { contratoId: string; periodoEvaluado?: string; supervisorId?: string };

async function alcance(ctx: Contexto, recurso: string, id: string): Promise<Alcance | undefined> {
  const desdeInspeccion = (item: { contratoId: string; programa: { periodoEvaluado: string }; supervisorId: string } | null | undefined) =>
    item ? { contratoId: item.contratoId, periodoEvaluado: item.programa.periodoEvaluado, supervisorId: item.supervisorId } : undefined;
  switch (recurso) {
    case "contratos": return { contratoId: id };
    case "programas": return await ctx.tx.programaSupervision.findUnique({ where: { id }, select: seleccionEvaluacion }) ?? undefined;
    case "inspecciones": return desdeInspeccion(await ctx.tx.inspeccionCampo.findUnique({ where: { id }, select: seleccionInspeccion }));
    case "evidencias": return desdeInspeccion((await ctx.tx.evidenciaDigital.findUnique({
      where: { id }, select: { inspeccion: { select: seleccionInspeccion } },
    }))?.inspeccion);
    case "actas": return desdeInspeccion((await ctx.tx.actaVerificacion.findUnique({
      where: { id }, select: { inspeccion: { select: seleccionInspeccion } },
    }))?.inspeccion);
    case "observaciones": return desdeInspeccion((await ctx.tx.observacion.findUnique({
      where: { id }, select: { inspeccion: { select: seleccionInspeccion } },
    }))?.inspeccion);
    case "subsanaciones": return desdeInspeccion((await ctx.tx.subsanacion.findUnique({
      where: { id }, select: { observacion: { select: { inspeccion: { select: seleccionInspeccion } } } },
    }))?.observacion.inspeccion);
    case "evaluaciones": return await ctx.tx.informeEvaluacionServicio.findUnique({ where: { id }, select: seleccionEvaluacion }) ?? undefined;
    case "expedientes": return (await ctx.tx.expedienteValorizacion.findUnique({
      where: { id }, select: { evaluacion: { select: seleccionEvaluacion } },
    }))?.evaluacion;
    case "conformidades": return (await ctx.tx.informeConformidad.findUnique({
      where: { id }, select: { evaluacion: { select: seleccionEvaluacion } },
    }))?.evaluacion;
    case "penalidades": {
      const item = await ctx.tx.penalidadContractual.findUnique({
        where: { id }, select: { contratoId: true, observacion: { select: { inspeccion: { select: seleccionInspeccion } } } },
      });
      return desdeInspeccion(item?.observacion?.inspeccion) ?? (item ? { contratoId: item.contratoId } : undefined);
    }
    default: return undefined;
  }
}

async function revisarAlcance(ctx: Contexto, contratoId: string, periodo?: string) {
  await revisarContrato(ctx, contratoId);
  await revisarObservaciones(ctx, contratoId, periodo);
  if (ctx.actor.rol !== CAMPO) {
    await revisarExpedientes(ctx, contratoId, periodo);
    await revisarConformidades(ctx, contratoId, periodo);
  }
}

export async function prepararVencimientos(ctx: Contexto, ruta: string, parametros: Parametros) {
  if (ruta === "/contratos") {
    const actor = ctx.actor;
    const ninguno = "00000000-0000-0000-0000-000000000000";
    const contratos = await ctx.tx.contrato.findMany({
      where: actor.rol === CONTRATISTA ? { contratistaId: actor.contratistaId ?? ninguno }
        : actor.rol === CAMPO ? { programas: { some: { tramos: { some: { supervisorId: actor.supervisorId ?? ninguno } } } } } : undefined,
      select: { id: true },
    });
    for (const contrato of contratos) await revisarAlcance(ctx, contrato.id);
    return;
  }
  if (!parametros.id) return;
  const objetivo = await alcance(ctx, ruta.split("/")[1], parametros.id);
  if (!objetivo) return;
  if (ctx.actor.rol === CAMPO && objetivo.supervisorId && objetivo.supervisorId !== ctx.actor.supervisorId) return;
  await contratoVisible(ctx, objetivo.contratoId);
  await revisarAlcance(ctx, objetivo.contratoId, parametros.periodo ?? objetivo.periodoEvaluado);
}

const recursoPorEntidad: Record<EntidadReloj, string> = {
  Contrato: "contratos", Observacion: "observaciones", ExpedienteValorizacion: "expedientes", InformeConformidad: "conformidades",
};

export function instalarRelojes(rutas: Rutas, habilitarDemostracion: boolean) {
  rutas.get("/contratos/:id", LECTORES, (ctx, p) => contratoVisible(ctx, p.id!));
  rutas.get("/observaciones/:id", LECTORES, async (ctx, p) => {
    const objetivo = existe(await alcance(ctx, "observaciones", p.id!), "Observación");
    await contratoVisible(ctx, objetivo.contratoId);
    if (ctx.actor.rol === CAMPO) exigir(objetivo.supervisorId === ctx.actor.supervisorId, 404, "Observación no encontrada.");
    return ctx.tx.observacion.findUniqueOrThrow({ where: { id: p.id } });
  });
  rutas.get("/expedientes/:id", [ADMIN, AREA, CONTRATISTA], async (ctx, p) => {
    const objetivo = existe(await alcance(ctx, "expedientes", p.id!), "Expediente");
    await contratoVisible(ctx, objetivo.contratoId);
    return ctx.tx.expedienteValorizacion.findUniqueOrThrow({ where: { id: p.id } });
  });
  rutas.get("/conformidades/:id", [ADMIN, AREA, CONTRATISTA], async (ctx, p) => {
    const objetivo = existe(await alcance(ctx, "conformidades", p.id!), "Conformidad");
    await contratoVisible(ctx, objetivo.contratoId);
    return ctx.tx.informeConformidad.findUniqueOrThrow({ where: { id: p.id } });
  });
  if (!habilitarDemostracion) return;

  rutas.post("/demostracion/reloj", [ADMIN], z.object({
    entidad: z.enum(entidades), entidadId: identificador, dias: z.number().int().min(1).max(3660),
  }).strict(), async (ctx, _p, datos) => {
    const objetivo = existe(await alcance(ctx, recursoPorEntidad[datos.entidad], datos.entidadId), datos.entidad);
    await contratoVisible(ctx, objetivo.contratoId);
    const { entidad, entidadId, dias } = datos;
    const adelantoMs = BigInt(dias) * BigInt(DIA);
    const registro = await ctx.tx.relojDemostracion.upsert({
      where: { entidad_entidadId: { entidad, entidadId } },
      create: { entidad, entidadId, adelantoMs }, update: { adelantoMs: { increment: adelantoMs } },
    });
    const fechaEfectiva = new Date(ctx.ahora.getTime() + Number(registro.adelantoMs));
    await ctx.tx.auditoriaTransicion.create({ data: {
      entidad, entidadId, autor: ctx.actor.nombre, autorId: ctx.actor.id,
      fecha: ctx.ahora, fechaEfectiva, evento: "adelantarRelojDemostracion",
    } });
    return { entidad, entidadId, fechaEfectiva, modo: "demo" };
  });
}
