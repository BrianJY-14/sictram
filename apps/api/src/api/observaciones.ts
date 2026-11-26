import { randomUUID } from "node:crypto";
import { z } from "zod";
import { EstadoContrato, EstadoObservacion, EstadoPenalidadContractual, EstadoSubsanacion, Prisma } from "../generated/prisma/client.js";
import { after, contrato as cicloContrato, finalizacion, observacion, operacion, penalidadContractual, senal, subsanacion } from "../dominio/index.js";
import { calcularMonto } from "../dominio/montos.js";
import {
  ADMIN, CONTRATISTA, centimos, codigo, type Contexto, contratoVisible, dinero, enteroPositivo, estadoGuardado,
  exigir, existe, importe, instante, nuevoEstado, paso, type Rutas, texto, vacio,
} from "./comun.js";
import { cargarInspeccion } from "./supervision.js";
import { ahoraDe, vencimientoRevision } from "./relojes.js";
import { prepararErp } from "./integraciones.js";

const DIA = 86_400_000;

async function cargarObservacion(ctx: Contexto, id: string) {
  const registro = existe(await ctx.tx.observacion.findUnique({ where: { id } }), "Observación");
  const inspeccion = await cargarInspeccion(ctx, registro.inspeccionId);
  return { registro, inspeccion };
}

export function instalarObservaciones(rutas: Rutas) {
  for (const accion of ["notificarContratista", "iniciarPlazo", "comprobarVencimiento", "otorgarPeriodoAdicional", "archivarObservacion"]) {
    rutas.post(`/observaciones/:id/${accion}`, [ADMIN], z.object({ vence: instante.optional() }), async (ctx, p, datos) => {
      const { registro, inspeccion } = await cargarObservacion(ctx, p.id!);
      if (accion === "comprobarVencimiento" && registro.estado === "vencidaConIncumplimiento") return registro;
      const ahoraObservacion = await ahoraDe(ctx, "Observacion", registro.id);
      const expediente = await ctx.tx.expedienteValorizacion.findFirst({
        where: { evaluacion: { contratoId: inspeccion.contratoId, periodoEvaluado: inspeccion.programa.periodoEvaluado } },
        orderBy: { fechaRecepcion: "desc" },
      });
      const ahoraExpediente = expediente ? await ahoraDe(ctx, "ExpedienteValorizacion", expediente.id) : ctx.ahora;
      if (accion === "notificarContratista") exigir(expediente && ahoraExpediente < vencimientoRevision(expediente),
        409, "RN-10 y art. 144.3 del reglamento: la observación requiere recepción y plazo vigente.");
      if (accion === "otorgarPeriodoAdicional") exigir(datos.vence && datos.vence > ahoraObservacion,
        422, "Art. 144.7 del reglamento: indique el nuevo vencimiento. La mora conserva su cómputo inicial.");
      if (accion === "iniciarPlazo") exigir(datos.vence && datos.vence > ahoraObservacion,
        422, "Art. 144.4 del reglamento: el vencimiento debe ser posterior al inicio del plazo.");
      const cambio = await paso(ctx, observacion, registro.id, registro,
        accion === "comprobarVencimiento" ? after("plazoSubsanacion") : operacion(accion),
        {
          rol: ctx.actor.rol, dependenciaComunicante: registro.dependenciaComunicante,
          plazoEntregableDias: expediente?.plazoEntregableDias ?? undefined,
          plazoSubsanacionDias: datos.vence && registro.fechaComunicacion
            ? (datos.vence.getTime() - registro.fechaComunicacion.getTime()) / DIA : undefined,
          relojSubsanacion: { ahora: ahoraObservacion, vence: registro.plazoSubsanacion ?? undefined },
          incumplimientoPersiste: registro.estado !== "subsanada",
        });
      const modificaPlazo = accion === "iniciarPlazo" || accion === "otorgarPeriodoAdicional";
      return ctx.tx.observacion.update({ where: { id: registro.id }, data: {
        ...nuevoEstado(EstadoObservacion, registro.estado, cambio.siguiente, ctx.ahora),
        fechaComunicacion: accion === "notificarContratista" ? ctx.ahora : undefined,
        plazoSubsanacion: modificaPlazo ? datos.vence : undefined,
        plazoInicial: accion === "iniciarPlazo" ? datos.vence : undefined,
      } });
    });
  }

  rutas.post("/observaciones/:id/subsanaciones", [CONTRATISTA], z.object({ descripcionCorreccion: texto }), async (ctx, p, body) => {
    const { registro } = await cargarObservacion(ctx, p.id!);
    const ahora = await ahoraDe(ctx, "Observacion", registro.id);
    exigir(registro.plazoSubsanacion && ahora < registro.plazoSubsanacion, 409, "Art. 144.4 del reglamento — el plazo de subsanación venció.");
    const cambio = await paso(ctx, observacion, registro.id, registro, operacion("presentarSubsanacion"), undefined);
    const id = randomUUID();
    const nueva = await paso(ctx, subsanacion, id, null, operacion("presentarSubsanacion"), undefined);
    await ctx.tx.observacion.update({ where: { id: registro.id }, data: nuevoEstado(EstadoObservacion, registro.estado, cambio.siguiente, ctx.ahora) });
    return ctx.tx.subsanacion.create({ data: {
      id, codigoSubsanacion: codigo("SUB"), fechaPresentacion: ctx.ahora, descripcionCorreccion: body.descripcionCorreccion,
      observacionId: registro.id, estadoValidacion: estadoGuardado(EstadoSubsanacion, nueva.siguiente),
    } });
  }, 201);

  for (const accion of ["abrirRevision", "revisarDocumentacion", "adjuntarComplemento", "notificarResultado"]) {
    rutas.post(`/subsanaciones/:id/${accion}`, accion === "adjuntarComplemento" ? [CONTRATISTA] : [ADMIN], vacio, async (ctx, p) => {
      const respuesta = existe(await ctx.tx.subsanacion.findUnique({ where: { id: p.id }, include: { evidencias: true } }), "Subsanación");
      await cargarObservacion(ctx, respuesta.observacionId);
      const cambio = await paso(ctx, subsanacion, respuesta.id, { estado: respuesta.estadoValidacion, cerradoEn: respuesta.cerradoEn },
        accion === "revisarDocumentacion" ? finalizacion : operacion(accion), {
          documentacionSuficiente: respuesta.evidencias.length > 0 && respuesta.evidencias.every((e) => e.estado === "validada" || e.estado === "asociadaAInspeccion"),
        });
      const estado = nuevoEstado(EstadoSubsanacion, respuesta.estadoValidacion, cambio.siguiente, ctx.ahora);
      return ctx.tx.subsanacion.update({ where: { id: respuesta.id }, data: { estadoValidacion: estado.estado, cerradoEn: estado.cerradoEn } });
    });
  }

  rutas.post("/observaciones/:id/iniciarPenalidad", [ADMIN], z.object({ tipoPenalidad: z.enum(["mora", "otra_pactada"]) }), async (ctx, p, body) => {
    const { registro, inspeccion } = await cargarObservacion(ctx, p.id!);
    const relojSubsanacion = { ahora: await ahoraDe(ctx, "Observacion", registro.id), vence: registro.plazoSubsanacion ?? undefined };
    const hechos = { incumplimientoPersiste: registro.estado === "vencidaConIncumplimiento", relojSubsanacion };
    const cierre = await paso(ctx, observacion, registro.id, registro, operacion("iniciarPenalidad"), hechos);
    await ctx.tx.observacion.update({ where: { id: registro.id }, data: nuevoEstado(EstadoObservacion, registro.estado, cierre.siguiente, ctx.ahora) });
    const id = randomUUID();
    const cambio = await paso(ctx, penalidadContractual, id, null, senal("registrarIncumplimiento"), hechos);
    return ctx.tx.penalidadContractual.create({ data: {
      id, codigoPenalidad: codigo("PEN"), contratoId: inspeccion.contratoId, observacionId: registro.id,
      tipoPenalidad: body.tipoPenalidad, estado: estadoGuardado(EstadoPenalidadContractual, cambio.siguiente),
    } });
  }, 201);

  const calculo = z.object({
    sustentoLegal: texto.optional(), montoPactado: dinero.optional(), referenciaERP: texto.optional(),
    baseMora: z.object({ monto: dinero, plazoDias: enteroPositivo, diasMora: enteroPositivo }).optional(),
  });
  for (const accion of ["evaluarPenalidad", "validarMontoYSustento", "aprobarAplicacion", "registrarEnERP", "conservarHistorial", "archivarDecision"]) {
    rutas.post(`/penalidades/:id/${accion}`, [ADMIN], calculo, async (ctx, p, body) => {
      const penalidad = existe(await ctx.tx.penalidadContractual.findUnique({ where: { id: p.id }, include: { observacion: true } }), "Penalidad");
      const contrato = await contratoVisible(ctx, penalidad.contratoId);
      const ahoraObservacion = penalidad.observacion ? await ahoraDe(ctx, "Observacion", penalidad.observacion.id) : ctx.ahora;
      if (accion === "registrarEnERP") {
        exigir(penalidad.estado === "aplicada" && penalidad.montoPenalidad && !penalidad.cerradoEn, 409,
          "RNF-05 — el descuento requiere una penalidad aplicada.");
        const erp = await prepararErp(ctx, { tipo: "descuento", recursoId: penalidad.id, monto: penalidad.montoPenalidad.toFixed(2) });
        return { ...penalidad, erp };
      }
      if (accion === "conservarHistorial" && penalidad.estado === "aplicada") {
        exigir(false, 409, "RNF-05 — el descuento sigue pendiente de confirmación del ERP.");
      }
      const montoVigente = centimos(contrato.montoVigente);
      const acumuladoAplicado = centimos(contrato.montoPenalidadesAcumuladas);
      const sinSaldo = accion === "validarMontoYSustento" && acumuladoAplicado === montoVigente / 10n;
      let montoCalculado = penalidad.montoCalculado ? centimos(penalidad.montoCalculado) : undefined;
      let sustento: string | undefined;
      if (accion === "validarMontoYSustento" && !sinSaldo) {
        exigir(body.sustentoLegal, 422, "RN-08: adjunte el sustento de la penalidad pactada.");
        sustento = body.sustentoLegal;
        if (penalidad.tipoPenalidad === "mora") {
          const inicioMora = penalidad.observacion?.plazoInicial ?? penalidad.observacion?.plazoSubsanacion;
          exigir(inicioMora && inicioMora < ahoraObservacion, 409, "Art. 120.1 del reglamento: no consta un plazo vencido.");
          exigir(body.baseMora, 422, "Art. 120.1 del reglamento: indique el monto base, el plazo y los días de mora del sustento.");
          const base = body.baseMora;
          const { numerador, denominador } = calcularMonto(centimos(new Prisma.Decimal(base.monto)), BigInt(base.plazoDias));
          montoCalculado = (numerador * BigInt(base.diasMora)) / denominador;
          exigir(montoCalculado <= 999_999_999_999_999_999n, 422, "Art. 120.1 del reglamento: el cálculo excede el rango monetario admitido.");
          sustento += `\nMonto base ${base.monto}, plazo de ${base.plazoDias} días y ${base.diasMora} días de mora desde ${inicioMora.toISOString()}.`;
        } else {
          exigir(body.montoPactado, 422, "RN-08: indique el importe sustentado en el contrato.");
          montoCalculado = centimos(new Prisma.Decimal(body.montoPactado));
        }
      }
      const montos = { montoVigente, acumuladoAplicado, montoCalculado };
      const cambio = await paso(ctx, penalidadContractual, penalidad.id, penalidad, sinSaldo ? finalizacion : operacion(accion), {
        montos, sustentoLegal: sustento ?? penalidad.sustentoLegal ?? undefined,
        incumplimientoPersiste: penalidad.observacion?.estado === "vencidaConIncumplimiento",
        relojSubsanacion: { ahora: ahoraObservacion, vence: penalidad.observacion?.plazoSubsanacion ?? undefined },
      });
      const aplicar = cambio.efectos.find((efecto) => efecto.tipo === "entry" && efecto.nombre === "registrarAplicacion");
      const monto = aplicar?.tipo === "entry" && typeof aplicar.datos?.montoAplicadoCentimos === "bigint" ? aplicar.datos.montoAplicadoCentimos : undefined;
      const acumuladoNuevo = monto === undefined ? acumuladoAplicado : acumuladoAplicado + monto;
      if (monto !== undefined) await ctx.tx.contrato.update({ where: { id: contrato.id }, data: { montoPenalidadesAcumuladas: { increment: importe(monto) } } });
      const llegoAlTope = monto !== undefined && acumuladoNuevo === montoVigente / 10n;
      if (llegoAlTope || cambio.efectos.some((e) => e.tipo === "senal" && e.nombre === "topePenalidadAlcanzado")) {
        const yaNotificado = await ctx.tx.auditoriaTransicion.findFirst({
          where: { entidad: "Contrato", entidadId: contrato.id, evento: "topePenalidadAlcanzado" }, select: { id: true },
        });
        if (!yaNotificado) await paso(ctx, cicloContrato, contrato.id, contrato, senal("topePenalidadAlcanzado"), {
          montos: { ...montos, acumuladoAplicado: acumuladoNuevo },
        });
      }
      return ctx.tx.penalidadContractual.update({ where: { id: penalidad.id }, data: {
        ...nuevoEstado(EstadoPenalidadContractual, penalidad.estado, cambio.siguiente, ctx.ahora),
        montoCalculado: montoCalculado === undefined ? undefined : importe(montoCalculado), sustentoLegal: sustento,
        montoPenalidad: monto === undefined ? undefined : importe(monto), fechaAplicacion: monto === undefined ? undefined : ctx.ahora,
      } });
    });
  }

  const causal = z.object({
    causal: z.enum(["a", "b", "c"]).optional(), sustento: texto.optional(), plazoOtorgadoDias: enteroPositivo.optional(),
    observacionId: z.uuid().optional(), irreversible: z.boolean().optional(), continua: z.boolean().optional(),
  });
  for (const accion of ["iniciarVigencia", "requerirCumplimiento", "subsanarRequerimiento", "comprobarRequerimiento", "resolverContrato", "disponerSuspension", "levantarSuspension"]) {
    rutas.post(`/contratos/:id/${accion}`, [ADMIN], causal, async (ctx, p, body) => {
      const contrato = await contratoVisible(ctx, p.id!);
      if (accion === "comprobarRequerimiento" && contrato.estado === "resuelto" && contrato.causalResolucion === "b") return contrato;
      const reparo = body.observacionId ? await ctx.tx.observacion.findFirst({
        where: { id: body.observacionId, inspeccion: { contratoId: contrato.id } },
      }) : null;
      if (accion === "requerirCumplimiento") exigir(reparo?.estado === "vencidaConIncumplimiento" && body.sustento,
        409, "Art. 122.1 lit. a del reglamento: documente el incumplimiento atribuible.");
      const plazo = Math.floor((contrato.fechaFin.getTime() - contrato.fechaInicio.getTime()) / DIA) + 1;
      const cambio = await paso(ctx, cicloContrato, contrato.id, contrato,
        accion === "comprobarRequerimiento" ? after("plazoRequerimiento") : operacion(accion), {
          ahora: ctx.ahora, causalResolucion: body.causal,
          sustentoImposibilidad: body.sustento, incumplimientoAtribuible: reparo?.estado === "vencidaConIncumplimiento",
          incumplimientoIrreversibleAcreditado: body.irreversible === true && !!body.sustento,
          eventoNoAtribuible: !!body.sustento, continuaEjecucion: body.continua,
          montos: { montoVigente: centimos(contrato.montoVigente), acumuladoAplicado: centimos(contrato.montoPenalidadesAcumuladas) },
          requerimiento: contrato.requerimientoNotificadoEn && contrato.requerimientoVenceEn ? {
            notificadoEn: contrato.requerimientoNotificadoEn, vence: contrato.requerimientoVenceEn, bajoApercibimiento: true,
          } : undefined,
          plazoRequerimiento: body.plazoOtorgadoDias ? { ejecucionVigente: plazo, otorgado: body.plazoOtorgadoDias } : undefined,
        });
      const requiere = accion === "requerirCumplimiento";
      if (requiere && reparo && !reparo.cerradoEn) {
        const cierre = await paso(ctx, observacion, reparo.id, reparo, finalizacion, { incumplimientoPersiste: true });
        await ctx.tx.observacion.update({ where: { id: reparo.id }, data: nuevoEstado(EstadoObservacion, reparo.estado, cierre.siguiente, ctx.ahora) });
      }
      return ctx.tx.contrato.update({ where: { id: contrato.id }, data: {
        ...nuevoEstado(EstadoContrato, contrato.estado, cambio.siguiente, ctx.ahora),
        causalResolucion: body.causal ?? (accion === "comprobarRequerimiento" ? "b" : undefined), sustentoResolucion: body.sustento,
        requerimientoNotificadoEn: requiere ? ctx.ahora : undefined,
        requerimientoVenceEn: requiere && body.plazoOtorgadoDias ? new Date(ctx.ahora.getTime() + DIA * body.plazoOtorgadoDias) : undefined,
      } });
    });
  }
}
