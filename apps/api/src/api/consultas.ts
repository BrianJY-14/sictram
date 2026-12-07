import { ADMIN, AREA, CAMPO, CONTRATISTA, type Contexto, contratoVisible, LECTORES, type Rutas } from "./comun.js";
import { ahoraDe, vencimientoRevision } from "./relojes.js";
import { consultarPuerto } from "./disponibilidad.js";
import { coberturaPeriodo } from "./supervision.js";

async function periodoVisible(ctx: Contexto, contratoId: string, periodo: string) {
  const contrato = await contratoVisible(ctx, contratoId);
  const supervisorId = ctx.actor.rol === CAMPO ? (ctx.actor.supervisorId ?? "00000000-0000-0000-0000-000000000000") : undefined;
  const delPrograma = { contratoId, periodoEvaluado: periodo };
  const programas = await ctx.tx.programaSupervision.findMany({ where: {
    ...delPrograma, ...(supervisorId ? { tramos: { some: { supervisorId } } } : {}),
  }, include: { tramos: { where: { supervisorId }, include: { tramo: true } } } });
  const inspecciones = await ctx.tx.inspeccionCampo.findMany({
    where: { contratoId, programa: { periodoEvaluado: periodo }, supervisorId },
    include: {
      tramo: { include: { tipoTramo: true } }, obligaciones: true, acta: true,
      evidencias: { include: { versiones: { orderBy: { numeroVersion: "asc" } } } },
      observaciones: { include: { subsanaciones: true } },
    },
  });
  const evaluaciones = ctx.actor.rol === CAMPO ? [] : await ctx.tx.informeEvaluacionServicio.findMany({
    where: delPrograma, include: {
      conformidades: { include: { emisor: { select: { nombre: true } } } },
      expedientes: true, actas: { select: { actaId: true } },
    },
  });
  const penalidades = ctx.actor.rol === CAMPO ? [] : await ctx.tx.penalidadContractual.findMany({
    where: { contratoId, observacion: { inspeccion: { programa: { periodoEvaluado: periodo } } } },
  });
  const evaluacionesConPlazos = [];
  for (const evaluacion of evaluaciones) {
    const expedientes = [];
    for (const expediente of evaluacion.expedientes) {
      const venceRevisionEn = vencimientoRevision(expediente);
      const ahora = await ahoraDe(ctx, "ExpedienteValorizacion", expediente.id);
      const restante = venceRevisionEn.getTime() - ahora.getTime();
      const pendiente = !expediente.conformidadId && !expediente.cerradoEn
        && ["recepcionado", "enRevisionDocumental", "enEvaluacionTecnica"].includes(expediente.estadoExpediente);
      const avisoProximoVencimiento = pendiente && restante > 0
        && !!ctx.avisoConformidadHoras && restante <= ctx.avisoConformidadHoras * 3_600_000;
      expedientes.push({ ...expediente, venceRevisionEn, avisoProximoVencimiento, plazoVencido: pendiente && restante <= 0 });
    }
    evaluacionesConPlazos.push({ ...evaluacion, expedientes });
  }
  const intenciones = await ctx.tx.intencionErpLocal.findMany({ where: { recursoId: { in: [
    ...penalidades.map((penalidad) => penalidad.id),
    ...evaluaciones.flatMap((evaluacion) => evaluacion.expedientes.map((expediente) => expediente.id)),
  ] } } });
  const pladicop = await consultarPuerto("Pladicop", () => ctx.puertos.portalContrataciones.consultarContrato(contrato.numeroContrato));
  const gis = await Promise.all([...new Set(inspecciones.map((inspeccion) => inspeccion.tramo.codigoTramoGIS))]
    .map((codigo) => consultarPuerto("GIS", () => ctx.puertos.geoRed.consultarTramo(codigo))));
  return {
    contrato, periodo, programas, inspecciones, penalidades, evaluaciones: evaluacionesConPlazos,
    cobertura: ctx.actor.rol === ADMIN ? await coberturaPeriodo(ctx, contratoId, periodo) : undefined,
    fuentes: { pladicop, gis, erp: { origen: "ERP", modo: "simulado", estado: "disponible", dato: intenciones } },
  };
}

export function instalarConsultas(rutas: Rutas) {
  rutas.get("/contratos", LECTORES, async (ctx) => ctx.tx.contrato.findMany({
    where: ctx.actor.rol === CONTRATISTA ? { contratistaId: ctx.actor.contratistaId ?? "00000000-0000-0000-0000-000000000000" }
      : ctx.actor.rol === CAMPO ? { programas: { some: { tramos: { some: { supervisorId: ctx.actor.supervisorId ?? "00000000-0000-0000-0000-000000000000" } } } } } : undefined,
    orderBy: { numeroContrato: "asc" },
    include: { contratista: { select: { razonSocial: true } }, _count: { select: { tramos: true } } },
  }));

  rutas.get("/contratos/:id/catalogos", LECTORES, async (ctx, p) => {
    const contrato = await contratoVisible(ctx, p.id!);
    const tramos = await ctx.tx.tramoRed.findMany({ where: { contratoId: contrato.id }, include: { tipoTramo: true } });
    const obligaciones = await ctx.tx.obligacionContractual.findMany({ where: { contratoId: contrato.id } });
    const supervisores = ctx.actor.rol === ADMIN || ctx.actor.rol === AREA ? await ctx.tx.supervisor.findMany({
      where: { cerradoEn: null }, select: { id: true, nombres: true, estadoDisponibilidad: true },
    }) : [];
    const ejecutorTitular = await ctx.tx.contratista.findUniqueOrThrow({
      where: { id: contrato.contratistaId }, select: { ruc: true, razonSocial: true },
    });
    const fuentes = {
      pladicop: await consultarPuerto("Pladicop", () => ctx.puertos.portalContrataciones.consultarContrato(contrato.numeroContrato)),
      rnp: await consultarPuerto("RNP", () => ctx.puertos.registroProveedores.consultar(ejecutorTitular.ruc)),
      gis: await Promise.all(tramos.map((tramo) => consultarPuerto("GIS", () => ctx.puertos.geoRed.consultarTramo(tramo.codigoTramoGIS)))),
    };
    return { contrato, tramos, obligaciones, supervisores, ejecutorTitular, fuentes };
  });

  rutas.get("/contratos/:id/periodos/:periodo", LECTORES, async (ctx, p) => periodoVisible(ctx, p.id!, p.periodo!));
  rutas.get("/contratos/:id/periodos/:periodo/historial", LECTORES, async (ctx, p) => {
    const data = await periodoVisible(ctx, p.id!, p.periodo!);
    const ids: string[] = [
      data.contrato.id,
      ...data.programas.map((p) => p.id),
      ...data.inspecciones.flatMap((i) => [
        i.id, ...(i.acta ? [i.acta.id] : []), ...i.evidencias.map((e) => e.id),
        ...i.observaciones.flatMap((o) => [o.id, ...o.subsanaciones.map((s) => s.id)]),
      ]),
      ...data.evaluaciones.flatMap((e) => [e.id, ...e.expedientes.map((v) => v.id), ...e.conformidades.map((c) => c.id)]),
      ...data.penalidades.map((p) => p.id),
    ];
    const auditoria = await ctx.tx.auditoriaTransicion.findMany({ where: { entidadId: { in: ids } }, orderBy: { orden: "asc" } });
    return auditoria.map(({ orden, ...row }) => ({ ...row, orden: orden.toString() }));
  });
}
