import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
  EstadoActaVerificacion, EstadoEvidenciaDigital, EstadoInspeccionCampo, EstadoObservacion,
  EstadoProgramaSupervision, EstadoSupervisor, type Prisma,
} from "../generated/prisma/client.js";
import {
  actaVerificacion, evidenciaDigital, finalizacion, inspeccionCampo, observacion, operacion,
  programaSupervision, senal, supervisor, type Evento,
} from "../dominio/index.js";
import type { ContextoInspeccion } from "../dominio/inspeccion-campo.js";
import { evaluarVerificacion, type ObligacionProgramada, type ParametrosVerificacion } from "../dominio/verificacion.js";
import {
  ADMIN, CAMPO, asignacionVisible, codigo, type Contexto, contratoVisible, enteroPositivo,
  estadoGuardado, estadoVisible, exigir, existe, identificador, instante, nuevoEstado, paso,
  periodo, type Rutas, texto, vacio,
} from "./comun.js";

const fechaCalendario = z.iso.date();
const datosTramo = z.object({
  tramoId: identificador, supervisorId: identificador, riesgo: texto.optional(), frecuencia: enteroPositivo,
  fechasProgramadas: z.array(fechaCalendario).min(1).max(31).optional(),
  obligacionIds: z.array(identificador).min(1).max(25).optional(),
  ordenTrabajo: texto.optional(), motivoPriorizacion: texto.optional(),
});
const programacion = z.object({
  periodo, tramos: z.array(datosTramo).min(1).max(100),
});
const datosInspeccion = z.object({
  tramoId: identificador, obligacionIds: z.array(identificador).min(1).max(100),
  fechaProgramada: fechaCalendario.optional(), ordenTrabajo: texto.optional(),
});
const captura = z.object({
  fechaHoraReal: instante,
  latitud: z.number().min(-90).max(90),
  longitud: z.number().min(-180).max(180),
  sinConexion: z.boolean().default(false),
  descripcionVerificacion: texto.optional(),
  mediciones: z.array(z.object({
    criterioId: z.string().min(1).max(100), valor: z.union([z.number(), z.boolean()]), nota: z.string().max(2000).optional(),
  })).max(200).optional(),
});
const diaLima = (fecha: Date) => new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Lima" }).format(fecha);
const diaBase = (fecha: Date) => fecha.toISOString().slice(0, 10);

function anterior(periodo: string): string {
  const fecha = new Date(`${periodo}-01T00:00:00Z`);
  fecha.setUTCMonth(fecha.getUTCMonth() - 1);
  return fecha.toISOString().slice(0, 7);
}

async function tramosValidos(
  ctx: Contexto, contrato: Awaited<ReturnType<typeof contratoVisible>>,
  periodoEvaluado: string, tramos: z.infer<typeof datosTramo>[], calendarioObligatorio = false,
) {
  const ids = [...new Set(tramos.map((t) => t.tramoId))];
  const supervisores = [...new Set(tramos.map((t) => t.supervisorId))];
  exigir(ids.length === tramos.length, 422, "RN-05: un programa no duplica tramos.");
  const activos = await ctx.tx.tramoRed.findMany({ where: { id: { in: ids }, contratoId: contrato.id, cerradoEn: null } });
  exigir(activos.length === ids.length, 422, "RN-05: todos los tramos activos deben pertenecer al contrato.");
  exigir(await ctx.tx.supervisor.count({ where: { id: { in: supervisores }, cerradoEn: null } }) === supervisores.length, 422, "Debe seleccionarse un supervisor habilitado.");
  const obligaciones = new Set(tramos.flatMap((tramo) => tramo.obligacionIds ?? []));
  exigir(await ctx.tx.obligacionContractual.count({
    where: { contratoId: contrato.id, id: { in: [...obligaciones] } },
  }) === obligaciones.size, 422, "RN-02: las obligaciones deben pertenecer al contrato.");
  return tramos.map((fila) => {
    const tramo = activos.find((activo) => activo.id === fila.tramoId)!;
    const riesgo = tramo.riesgoCatalogado ?? (tramo.riesgoAlto == null
      ? (ctx.perfil === "demo" ? "alto" : undefined) : tramo.riesgoAlto ? "alto" : "medio");
    exigir(riesgo, 422, "RN-05: falta la clasificación de riesgo del tramo.");
    if (calendarioObligatorio || fila.fechasProgramadas || fila.obligacionIds) {
      const fechas = fila.fechasProgramadas ?? [];
      exigir(fila.obligacionIds?.length && fechas.length === fila.frecuencia && new Set(fechas).size === fechas.length,
        422, "RN-05: seleccione las obligaciones e indique una fecha distinta por inspección.");
      exigir(fechas.every((fecha) => fecha.slice(0, 7) === periodoEvaluado && fecha >= diaBase(contrato.fechaInicio)
        && fecha <= diaBase(contrato.fechaFin)), 422, "RN-05: las fechas deben pertenecer al periodo y a la vigencia del contrato.");
      fila.fechasProgramadas = [...fechas].sort();
      fila.obligacionIds = [...new Set(fila.obligacionIds)].sort();
    }
    return { ...fila, riesgo };
  });
}

async function cargarPrograma(ctx: Contexto, id: string) {
  const programa = existe(await ctx.tx.programaSupervision.findUnique({ where: { id }, include: { tramos: true } }), "Programa");
  await contratoVisible(ctx, programa.contratoId);
  return programa;
}

export async function coberturaPeriodo(ctx: Contexto, contratoId: string, periodoEvaluado: string) {
  const tramos = await ctx.tx.tramoRed.findMany({ where: { contratoId, cerradoEn: null } });
  const periodoAnterior = anterior(periodoEvaluado);
  const habidoProgramaAnterior = await ctx.tx.programaSupervision.count({
    where: { contratoId, periodoEvaluado: periodoAnterior },
  });
  const yaInspeccionados = await ctx.tx.inspeccionCampo.findMany({
    where: {
      contratoId, programa: { periodoEvaluado: periodoAnterior },
      estado: { in: ["registradaConforme", "registradaConHallazgos"] },
    }, select: { tramoId: true },
  });
  exigir(ctx.perfil === "demo" || tramos.every((tramo) => tramo.riesgoCatalogado || tramo.riesgoAlto !== null),
    409, "RN-05: falta la clasificación de riesgo de uno o más tramos del contrato.");
  const comprobados = new Set(yaInspeccionados.map((item) => item.tramoId));
  return {
    mayorRiesgo: tramos.filter((tramo) => tramo.riesgoCatalogado
      ? tramo.riesgoCatalogado === "alto" : tramo.riesgoAlto ?? ctx.perfil === "demo").map((tramo) => tramo.id),
    pendientesPeriodoAnterior: habidoProgramaAnterior
      ? tramos.filter((tramo) => !comprobados.has(tramo.id)).map((tramo) => tramo.id)
      : tramos.filter((tramo) => ctx.perfil === "demo" && periodoEvaluado === "2026-12" && tramo.pendienteAnteriorDemo).map((tramo) => tramo.id),
  };
}

async function cubrir(ctx: Contexto, programa: Awaited<ReturnType<typeof cargarPrograma>>) {
  return { ...await coberturaPeriodo(ctx, programa.contratoId, programa.periodoEvaluado),
    programados: programa.tramos.map((tramo) => tramo.tramoId) };
}

export async function cargarInspeccion(ctx: Contexto, id: string) {
  const inspeccion = existe(await ctx.tx.inspeccionCampo.findUnique({
    where: { id }, include: { programa: true, obligaciones: true, evidencias: true, observaciones: true },
  }), "Inspección");
  await contratoVisible(ctx, inspeccion.contratoId);
  asignacionVisible(ctx.actor, inspeccion.supervisorId);
  return inspeccion;
}

export function hechoInspeccion(inspeccion: {
  id: string; estado: EstadoInspeccionCampo; contratoId: string; fechaHoraReal: Date | null;
  observacionRevisadaId: string | null; programa: { periodoEvaluado: string };
}) {
  return {
    id: inspeccion.id, estado: estadoVisible(inspeccionCampo, inspeccion.estado),
    contratoId: inspeccion.contratoId, periodo: inspeccion.programa.periodoEvaluado,
    registradaEn: inspeccion.fechaHoraReal ?? undefined, observacionRevisadaId: inspeccion.observacionRevisadaId ?? undefined,
  };
}

async function actualizarInspeccion(
  ctx: Contexto, inspeccion: Awaited<ReturnType<typeof cargarInspeccion>>, evento: Evento,
  hechos?: ContextoInspeccion, datos?: Prisma.InspeccionCampoUncheckedUpdateInput,
) {
  const cambio = await paso(ctx, inspeccionCampo, inspeccion.id, inspeccion, evento, hechos);
  const registro = await ctx.tx.inspeccionCampo.update({
    where: { id: inspeccion.id }, data: { ...datos, ...nuevoEstado(EstadoInspeccionCampo, inspeccion.estado, cambio.siguiente, ctx.ahora) },
  });
  return { registro, efectos: cambio.efectos };
}

export async function crearInspeccion(
  ctx: Contexto, programa: Awaited<ReturnType<typeof cargarPrograma>>,
  datos: z.infer<typeof datosInspeccion>, ids?: { id?: string; anteriorId?: string; observacionId?: string },
) {
  const id = ids?.id ?? randomUUID();
  const cambio = await paso(ctx, inspeccionCampo, id, null, operacion("programarInspeccion"), {
    estadoPrograma: estadoVisible(programaSupervision, programa.estado),
  });
  const asignacion = existe(programa.tramos.find((tramo) => tramo.tramoId === datos.tramoId), "Tramo programado");
  const obligacionIds = [...new Set(datos.obligacionIds)];
  const obligaciones = await ctx.tx.obligacionContractual.findMany({ where: {
    id: { in: obligacionIds }, contratoId: programa.contratoId,
  }, orderBy: { codigoObligacion: "asc" } });
  exigir(obligaciones.length === obligacionIds.length, 422, "RN-02: todas las obligaciones deben pertenecer al contrato.");
  const criteriosProgramados = obligaciones.flatMap((obligacion) => {
    const configuracion = obligacion.parametrosVerificacion as unknown as ParametrosVerificacion | null;
    return configuracion ? [{ ...configuracion, obligacionId: obligacion.id, codigo: obligacion.codigoObligacion }] : [];
  });
  return ctx.tx.inspeccionCampo.create({ data: {
    id, codigoInspeccion: codigo("INS"), estado: estadoGuardado(EstadoInspeccionCampo, cambio.siguiente),
    contratoId: programa.contratoId, programaId: programa.id, tramoId: datos.tramoId,
    supervisorId: asignacion.supervisorId, inspeccionAnteriorId: ids?.anteriorId,
    observacionRevisadaId: ids?.observacionId, obligaciones: { connect: obligacionIds.map((id) => ({ id })) },
    fechaProgramada: datos.fechaProgramada ? new Date(datos.fechaProgramada) : undefined,
    ordenTrabajo: datos.ordenTrabajo, criteriosProgramados: criteriosProgramados.length ? criteriosProgramados : undefined,
  } });
}

type ProgramaCargado = Awaited<ReturnType<typeof cargarPrograma>>;

async function moverPrograma(ctx: Contexto, programa: ProgramaCargado, accion: string) {
  const cobertura = ["aprobarPrograma", "devolverPrograma", "aprobarAjuste"].includes(accion)
    ? await cubrir(ctx, programa) : undefined;
  if (accion === "aprobarAjuste" && cobertura) {
    const programados = new Set(cobertura.programados);
    exigir([...cobertura.mayorRiesgo, ...cobertura.pendientesPeriodoAnterior].every((id) => programados.has(id)),
      409, "RN-05: el ajuste debe conservar la cobertura mínima.");
  }
  if (accion === "iniciarPeriodo" && programa.tramos.some((tramo) => tramo.fechasProgramadas)) {
    exigir(diaLima(ctx.ahora).slice(0, 7) >= programa.periodoEvaluado, 409, "RN-05: el periodo programado aún no ha iniciado.");
  }
  const cambio = await paso(ctx, programaSupervision, programa.id, programa, operacion(accion), { cobertura });
  return ctx.tx.programaSupervision.update({ where: { id: programa.id },
    data: nuevoEstado(EstadoProgramaSupervision, programa.estado, cambio.siguiente, ctx.ahora), include: { tramos: true } });
}

async function generarLoteInspecciones(ctx: Contexto, programa: ProgramaCargado) {
  const existentes = await ctx.tx.inspeccionCampo.findMany({ where: {
    programaId: programa.id, fechaProgramada: { not: null }, inspeccionAnteriorId: null, observacionRevisadaId: null,
  },
    include: { obligaciones: { select: { id: true } } } });
  for (const existente of existentes) {
    const tramo = programa.tramos.find((fila) => fila.tramoId === existente.tramoId);
    const fechas = tramo?.fechasProgramadas as string[] | undefined;
    exigir(tramo && fechas?.includes(diaBase(existente.fechaProgramada!)) && tramo.supervisorId === existente.supervisorId
      && tramo.ordenTrabajo === existente.ordenTrabajo
      && JSON.stringify(tramo.obligacionIds) === JSON.stringify(existente.obligaciones.map((o) => o.id).sort()),
    409, "RN-05: conserve los datos y fechas de las inspecciones que ya fueron generadas.");
  }
  for (const tramo of programa.tramos) {
    for (const fecha of (tramo.fechasProgramadas as string[] | null) ?? []) {
      if (existentes.some((i) => i.tramoId === tramo.tramoId && diaBase(i.fechaProgramada!) === fecha)) continue;
      await crearInspeccion(ctx, programa, { tramoId: tramo.tramoId, fechaProgramada: fecha,
        obligacionIds: tramo.obligacionIds as string[], ordenTrabajo: tramo.ordenTrabajo ?? undefined });
    }
  }
}

async function crearPrograma(ctx: Contexto, contratoId: string, body: z.infer<typeof programacion>, directo: boolean) {
  const contrato = await contratoVisible(ctx, contratoId);
  if (directo) {
    exigir(contrato.estado === "enEjecucion" && !contrato.cerradoEn, 409, "RN-05: el contrato debe estar en ejecución.");
    exigir(!await ctx.tx.programaSupervision.findFirst({ where: { contratoId, periodoEvaluado: body.periodo } }),
      409, "RN-05: ya existe un programa para este contrato y periodo.");
  }
  const tramos = await tramosValidos(ctx, contrato, body.periodo, body.tramos, directo);
  const id = randomUUID();
  const cambio = await paso(ctx, programaSupervision, id, null, operacion("crearPrograma"), undefined);
  const programa = await ctx.tx.programaSupervision.create({ data: {
    id, codigoPrograma: codigo("PRO"), contratoId, fechaProgramacion: ctx.ahora, periodoEvaluado: body.periodo,
    estado: estadoGuardado(EstadoProgramaSupervision, cambio.siguiente), tramos: { createMany: { data: tramos } },
  }, include: { tramos: true } });
  if (!directo) return programa;
  const revision = await moverPrograma(ctx, programa, "enviarRevision");
  const aprobado = await moverPrograma(ctx, revision, "aprobarPrograma");
  if (diaLima(ctx.ahora).slice(0, 7) < body.periodo) return aprobado;
  const iniciado = await moverPrograma(ctx, aprobado, "iniciarPeriodo");
  await generarLoteInspecciones(ctx, iniciado);
  return iniciado;
}

async function moverSupervisor(ctx: Contexto, id: string, evento: string) {
  const registro = existe(await ctx.tx.supervisor.findUnique({ where: { id } }), "Supervisor");
  const cambio = await paso(ctx, supervisor, id, { estado: registro.estadoDisponibilidad, cerradoEn: registro.cerradoEn }, operacion(evento), undefined);
  return ctx.tx.supervisor.update({ where: { id }, data: { estadoDisponibilidad: estadoGuardado(EstadoSupervisor, cambio.siguiente) } });
}

export function instalarSupervision(rutas: Rutas) {
  rutas.post("/contratos/:id/programas", [ADMIN], programacion, (ctx, p, body) => crearPrograma(ctx, p.id!, body, false), 201);
  rutas.post("/contratos/:id/programacion", [ADMIN], programacion, (ctx, p, body) => crearPrograma(ctx, p.id!, body, true), 201);

  rutas.post("/programas/:id/ajustarProgramacion", [ADMIN], z.object({ tramos: programacion.shape.tramos }), async (ctx, p, body) => {
    const programa = await cargarPrograma(ctx, p.id!);
    const contrato = await contratoVisible(ctx, programa.contratoId);
    const tramos = await tramosValidos(ctx, contrato, programa.periodoEvaluado, body.tramos, true);
    const ajuste = await moverPrograma(ctx, programa, "solicitarAjuste");
    await ctx.tx.tramoProgramaSupervision.deleteMany({ where: { programaId: programa.id } });
    await ctx.tx.tramoProgramaSupervision.createMany({ data: tramos.map((fila) => ({ ...fila, programaId: programa.id })) });
    const aprobado = await moverPrograma(ctx, { ...ajuste, tramos: (await cargarPrograma(ctx, programa.id)).tramos }, "aprobarAjuste");
    await generarLoteInspecciones(ctx, aprobado);
    return aprobado;
  });

  for (const accion of ["enviarRevision", "devolverPrograma", "aprobarPrograma", "iniciarPeriodo", "solicitarAjuste", "aprobarAjuste", "cerrarPeriodo", "archivarPrograma"]) {
    rutas.post(`/programas/:id/${accion}`, [ADMIN], z.object({ tramos: z.array(datosTramo).min(1).max(100).optional() }), async (ctx, p, body) => {
      let programa = await cargarPrograma(ctx, p.id!);
      if (body.tramos) {
        exigir(programa.estado === "borrador" || programa.estado === "reprogramando", 409, "El programa admite cambios en Borrador o Reprogramando.");
        const contrato = await contratoVisible(ctx, programa.contratoId);
        const tramos = await tramosValidos(ctx, contrato, programa.periodoEvaluado, body.tramos);
        await ctx.tx.tramoProgramaSupervision.deleteMany({ where: { programaId: programa.id } });
        await ctx.tx.tramoProgramaSupervision.createMany({ data: tramos.map((tramo) => ({ ...tramo, programaId: programa.id })) });
        programa = await cargarPrograma(ctx, programa.id);
      }
      const actualizado = await moverPrograma(ctx, programa, accion);
      if (["iniciarPeriodo", "aprobarAjuste"].includes(accion)) await generarLoteInspecciones(ctx, actualizado);
      return actualizado;
    });
  }

  rutas.post("/programas/:id/programarInspeccion", [ADMIN], datosInspeccion,
    async (ctx, p, body) => crearInspeccion(ctx, await cargarPrograma(ctx, p.id!), body), 201);

  rutas.post("/inspecciones/:id/iniciarInspeccion", [CAMPO], vacio, async (ctx, p) => {
    const inspeccion = await cargarInspeccion(ctx, p.id!);
    exigir(inspeccion.programa.estado === "enEjecucion", 409, "RN-05: la inspección requiere un programa en ejecución.");
    const resultado = await actualizarInspeccion(ctx, inspeccion, operacion("iniciarInspeccion"));
    await moverSupervisor(ctx, inspeccion.supervisorId, "asignarInspeccion");
    await moverSupervisor(ctx, inspeccion.supervisorId, "iniciarInspeccion");
    return resultado.registro;
  });

  rutas.post("/inspecciones/:id/terminarCaptura", [CAMPO], captura, async (ctx, p, body) => {
    const inspeccion = await cargarInspeccion(ctx, p.id!);
    exigir(body.fechaHoraReal <= ctx.ahora, 422, "RNF-02: la fecha de captura no puede ser futura.");
    const criterios = inspeccion.criteriosProgramados as unknown as ObligacionProgramada[] | null;
    const evaluacion = criterios?.length ? evaluarVerificacion(criterios, body.mediciones ?? []) : undefined;
    if (evaluacion) {
      exigir(evaluacion.completa && !evaluacion.faltaNota && body.descripcionVerificacion,
        422, "RN-02: complete las mediciones, describa la visita y justifique cada criterio incumplido.");
      exigir(inspeccion.evidencias.length, 422, "RN-03: registre al menos una evidencia antes de enviar la visita.");
    }
    const esCorreccion = inspeccion.estado === "pendienteDeCorreccion";
    const resultado = await actualizarInspeccion(ctx, inspeccion, operacion(esCorreccion ? "completarEvidencia" : "terminarCaptura"),
      { conConexion: !body.sinConexion }, {
        fechaHoraReal: body.fechaHoraReal, coordenadaGPS: `${body.latitud},${body.longitud}`, flagOffline: body.sinConexion,
        descripcionVerificacion: body.descripcionVerificacion, resultadosVerificacion: evaluacion,
        puntajeCumplimiento: evaluacion?.puntaje,
      });
    if (!esCorreccion) await moverSupervisor(ctx, inspeccion.supervisorId, "registrarInspeccion");
    return resultado.registro;
  });

  rutas.post("/inspecciones/:id/sincronizar", [CAMPO], vacio, async (ctx, p) => {
    const inspeccion = await cargarInspeccion(ctx, p.id!);
    if (inspeccion.flagOffline && inspeccion.estado === "enValidacion" && !inspeccion.cerradoEn) return inspeccion;
    return (await actualizarInspeccion(ctx, inspeccion, operacion("sincronizar"))).registro;
  });

  rutas.post("/inspecciones/:id/registrarImpedimento", [CAMPO], z.object({ motivo: texto }), async (ctx, p, body) => {
    const inspeccion = await cargarInspeccion(ctx, p.id!);
    const resultado = await actualizarInspeccion(ctx, inspeccion, operacion("registrarImpedimento"), {}, { resultadoGlobal: body.motivo });
    await moverSupervisor(ctx, inspeccion.supervisorId, "registrarInspeccion");
    return resultado.registro;
  });

  rutas.post("/inspecciones/:id/reprogramarNuevaInspeccion", [ADMIN], vacio, async (ctx, p) => {
    const inspeccion = await cargarInspeccion(ctx, p.id!);
    const programa = await cargarPrograma(ctx, inspeccion.programaId);
    const id = randomUUID();
    await actualizarInspeccion(ctx, inspeccion, operacion("reprogramarNuevaInspeccion"), {
      inspeccionId: inspeccion.id, nuevaInspeccionId: id, estadoPrograma: estadoVisible(programaSupervision, programa.estado),
    });
    return crearInspeccion(ctx, programa, { tramoId: inspeccion.tramoId, obligacionIds: inspeccion.obligaciones.map((o) => o.id) },
      { id, anteriorId: inspeccion.id, observacionId: inspeccion.observacionRevisadaId ?? undefined });
  }, 201);

  rutas.post("/inspecciones/:id/completarEvidencia", [CAMPO], vacio, async (ctx, p) => {
    const inspeccion = await cargarInspeccion(ctx, p.id!);
    return (await actualizarInspeccion(ctx, inspeccion, operacion("completarEvidencia"))).registro;
  });

  rutas.post("/inspecciones/:id/validarResultado", [ADMIN], z.object({ resultado: z.enum(["conforme", "hallazgos"]).optional() }), async (ctx, p, body) => {
    const inspeccion = await cargarInspeccion(ctx, p.id!);
    const valida = !!inspeccion.fechaHoraReal && !!inspeccion.coordenadaGPS && inspeccion.evidencias.length > 0
      && inspeccion.evidencias.every((e) => e.estado === "validada" || e.estado === "asociadaAInspeccion");
    const mediciones = inspeccion.resultadosVerificacion as { hallazgos?: boolean } | null;
    const resultado = mediciones ? mediciones.hallazgos ? "hallazgos" : "conforme" : body.resultado;
    exigir(resultado, 422, "RN-02: indique el resultado de la inspección sin criterios parametrizados.");
    const resultadoValidacion = !valida ? "evidencia inválida" : resultado === "conforme" ? "criterios cumplidos" : "hallazgos válidos";
    return (await actualizarInspeccion(ctx, inspeccion, finalizacion, { resultadoValidacion },
      { resultadoGlobal: valida ? resultado : undefined })).registro;
  });

  rutas.post("/inspecciones/:id/emitirActa", [CAMPO], z.object({ descripcion: texto.optional(), documentoAfectado: texto.optional() }), async (ctx, p, body) => {
    const inspeccion = await cargarInspeccion(ctx, p.id!);
    const cambio = await actualizarInspeccion(ctx, inspeccion, operacion("emitirActa"));
    const id = randomUUID();
    const acta = await paso(ctx, actaVerificacion, id, null, senal("crearActa"), undefined);
    await ctx.tx.actaVerificacion.create({ data: {
      id, numeroActa: codigo("ACT"), inspeccionId: inspeccion.id,
      resultado: inspeccion.resultadoGlobal, estado: estadoGuardado(EstadoActaVerificacion, acta.siguiente),
    } });
    for (const evidencia of inspeccion.evidencias.filter((registro) => registro.estado === "validada")) {
      const salida = await paso(ctx, evidenciaDigital, evidencia.id, evidencia, operacion("vincularInspeccion"), undefined);
      await ctx.tx.evidenciaDigital.update({ where: { id: evidencia.id }, data: {
        estado: estadoGuardado(EstadoEvidenciaDigital, salida.siguiente), actaId: id,
      } });
    }
    let observacionId: string | undefined;
    if (!inspeccion.observacionRevisadaId && cambio.efectos.some((e) => e.tipo === "senal" && e.nombre === "crearObservacion")) {
      exigir(body.descripcion && body.documentoAfectado, 422, "RN-06: indique el hallazgo y el documento afectado.");
      observacionId = randomUUID();
      const creada = await paso(ctx, observacion, observacionId, null, senal("crearObservacion"), undefined);
      await ctx.tx.observacion.create({ data: {
        id: observacionId, codigoObservacion: codigo("OBS"), inspeccionId: inspeccion.id,
        descripcion: body.descripcion, documentoAfectado: body.documentoAfectado,
        dependenciaComunicante: "DEC", estado: estadoGuardado(EstadoObservacion, creada.siguiente),
      } });
    }
    return { inspeccion: cambio.registro, actaId: id, observacionId };
  }, 201);

  rutas.post("/inspecciones/:id/crearObservaciones", [ADMIN], z.object({
    descripcion: texto, documentoAfectado: texto,
  }), async (ctx, p, body) => {
    const inspeccion = await cargarInspeccion(ctx, p.id!);
    exigir(inspeccion.estado === "registradaConHallazgos" && !inspeccion.observacionRevisadaId, 409,
      "RN-06: la observación requiere un hallazgo registrado en la inspección original.");
    exigir(!inspeccion.observaciones.some((o) => o.descripcion === body.descripcion
      && o.documentoAfectado === body.documentoAfectado), 409, "RN-06: el hallazgo ya fue registrado.");
    const id = randomUUID();
    const cambio = await paso(ctx, observacion, id, null, operacion("crearObservacion"), undefined);
    return ctx.tx.observacion.create({ data: {
      ...body, id, codigoObservacion: codigo("OBS"), inspeccionId: inspeccion.id,
      dependenciaComunicante: "DEC", estado: estadoGuardado(EstadoObservacion, cambio.siguiente),
    } });
  }, 201);

  rutas.post("/observaciones/:id/reinspecciones", [ADMIN], vacio, async (ctx, p) => {
    const reparo = existe(await ctx.tx.observacion.findUnique({ where: { id: p.id } }), "Observación");
    const inspeccion = await cargarInspeccion(ctx, reparo.inspeccionId);
    exigir(reparo.estado === "pendienteDeReinspeccion" && !reparo.cerradoEn, 409, "RN-07: la observación debe estar pendiente de reinspección.");
    exigir(await ctx.tx.subsanacion.findFirst({ where: {
      observacionId: reparo.id, estadoValidacion: "enEsperaDeInspeccion", cerradoEn: null,
    } }), 409, "RN-07: revise primero la documentación de la subsanación.");
    const programa = await cargarPrograma(ctx, inspeccion.programaId);
    return crearInspeccion(ctx, programa, { tramoId: inspeccion.tramoId, obligacionIds: inspeccion.obligaciones.map((o) => o.id) },
      { observacionId: reparo.id });
  }, 201);
}
