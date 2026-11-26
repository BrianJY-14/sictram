import { ADMIN, AREA, CAMPO, CONTRATISTA, type Contexto, contratoVisible, LECTORES, type Rutas } from "./comun.js";
import { vencimientoRevision } from "./valorizaciones.js";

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
      tramo: true, obligaciones: true, acta: true,
      evidencias: { include: { versiones: { orderBy: { numeroVersion: "asc" } } } },
      observaciones: { include: { subsanaciones: true } },
    },
  });
  const evaluaciones = ctx.actor.rol === CAMPO ? [] : await ctx.tx.informeEvaluacionServicio.findMany({
    where: delPrograma, include: { conformidades: true, expedientes: true },
  });
  const penalidades = ctx.actor.rol === CAMPO ? [] : await ctx.tx.penalidadContractual.findMany({
    where: { contratoId, observacion: { inspeccion: { programa: { periodoEvaluado: periodo } } } },
  });
  return { contrato, periodo, programas, inspecciones, penalidades, evaluaciones: evaluaciones.map((evaluacion) => ({
    ...evaluacion, expedientes: evaluacion.expedientes.map((expediente) => {
      const venceRevisionEn = vencimientoRevision(expediente);
      const restante = venceRevisionEn.getTime() - ctx.ahora.getTime();
      const pendiente = !expediente.conformidadId && !expediente.cerradoEn
        && ["recepcionado", "enRevisionDocumental", "enEvaluacionTecnica"].includes(expediente.estadoExpediente);
      const avisoProximoVencimiento = pendiente && restante > 0
        && !!ctx.avisoConformidadHoras && restante <= ctx.avisoConformidadHoras * 3_600_000;
      return { ...expediente, venceRevisionEn, avisoProximoVencimiento, plazoVencido: pendiente && restante <= 0 };
    }),
  })) };
}

export function instalarConsultas(rutas: Rutas) {
  rutas.get("/contratos", LECTORES, async (ctx) => ctx.tx.contrato.findMany({
    where: ctx.actor.rol === CONTRATISTA ? { contratistaId: ctx.actor.contratistaId ?? "00000000-0000-0000-0000-000000000000" }
      : ctx.actor.rol === CAMPO ? { programas: { some: { tramos: { some: { supervisorId: ctx.actor.supervisorId ?? "00000000-0000-0000-0000-000000000000" } } } } } : undefined,
    orderBy: { numeroContrato: "asc" },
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
    return { contrato, tramos, obligaciones, supervisores, ejecutorTitular };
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
