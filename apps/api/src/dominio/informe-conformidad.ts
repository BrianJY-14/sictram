import { type AlcancePeriodo, delPeriodo, estaRegistrada, type InspeccionRegistrada } from "./hechos.js";
import { actividad, after, emitir, entry, finalizacion, FIN, INICIO, type Guarda, type Maquina, operacion } from "./motor.js";

export interface ContextoConformidad {
  readonly alcance?: AlcancePeriodo;
  readonly inspecciones?: readonly InspeccionRegistrada[];
  readonly evaluacionFavorable?: boolean;
  readonly rolEmisor?: string;
  readonly plazoConformidadVigente?: boolean;
  readonly observacionesPendientes?: boolean;
  readonly ahora?: Date;
  readonly fechaHoraEmision?: Date;
  readonly fechaFinResponsabilidad?: Date;
  readonly inspeccionPorVicio?: InspeccionRegistrada;
  readonly incumplimientoConfirmado?: boolean;
}

const mensajeVerificacion = "RN-01 — la conformidad requiere verificación en campo registrada del contrato y periodo.";
const mensajeEmisor = "RN-09, RNF-03 y art. 25 de la Ley 32069: solo el área usuaria emite la conformidad.";
const mensajeGarantia = "Art. 69.2 lit. c de la Ley 32069: el informe conserva el plazo de responsabilidad, de al menos un año desde la conformidad.";

function verificacionRegistrada(c: ContextoConformidad): boolean {
  return c.inspecciones?.some((inspeccion) => estaRegistrada(inspeccion) && delPeriodo(inspeccion, c.alcance)) === true;
}

function requisitosEmision(c: ContextoConformidad): boolean {
  return verificacionRegistrada(c) && c.rolEmisor === "area_usuaria"
    && c.plazoConformidadVigente === true && c.observacionesPendientes === false;
}

function finalizoResponsabilidad(c: ContextoConformidad): boolean {
  if (!c.ahora || !c.fechaHoraEmision) {
    return false;
  }

  const fechaMinima = new Date(c.fechaHoraEmision);
  fechaMinima.setUTCFullYear(fechaMinima.getUTCFullYear() + 1);
  const fin = Math.max(fechaMinima.getTime(), c.fechaFinResponsabilidad?.getTime() ?? 0);
  return c.ahora.getTime() >= fin;
}

const plazoResponsabilidad: Guarda<ContextoConformidad> = {
  condicion: "no menor de un año",
  rechazo: mensajeGarantia,
  cumple: finalizoResponsabilidad,
};

const admitirFirma: Guarda<ContextoConformidad> = {
  condicion: "área usuaria",
  rechazo: `${mensajeVerificacion} ${mensajeEmisor} RN-07 y RN-10 exigen la verificación de lo observado y la emisión oportuna.`,
  cumple: requisitosEmision,
  explicarRechazo: (c) => {
    if (c.rolEmisor !== "area_usuaria") return mensajeEmisor;
    if (!verificacionRegistrada(c)) return mensajeVerificacion;
    if (c.observacionesPendientes !== false) return "RN-07 — verifique el alcance observado antes de emitir la conformidad.";
    return "RN-10 — la conformidad debe emitirse dentro del plazo del entregable. Art. 144.3 del reglamento.";
  },
};

export const informeConformidad: Maquina<ContextoConformidad> = {
  nombre: "InformeConformidad",
  estados: {
    "En preparación": [entry("recopilarSustento")],
    "En validación": [actividad("comprobarRequisitosEmision")],
    "Por corregir": [entry("devolverBorrador")],
    "Pendiente de firma": [entry("solicitarFirma")],
    Emitido: [entry("registrarEmision")],
    "Comunicado al expediente": [entry("notificarExpediente")],
    "En garantía": [entry("iniciarPlazoResponsabilidad")],
    "Reabierto por vicio oculto": [entry("registrarVicioOculto"), entry("solicitarNuevaInspeccion")],
    Archivado: [entry("conservarInforme")],
  },
  transiciones: [
    { desde: INICIO, evento: operacion("crearBorrador"), hasta: "En preparación", guarda: {
      condicion: "evaluación favorable",
      rechazo: "Modelo de estados vigente, InformeConformidad: la conformidad requiere una evaluación favorable.",
      cumple: (c) => c.evaluacionFavorable === true,
    } },
    { desde: "En preparación", evento: operacion("verificarSustento"), hasta: "En validación" },
    { desde: "En validación", evento: finalizacion, hasta: "Pendiente de firma", guarda: {
      condicion: "RN-01, RN-09 y RN-10 conformes",
      rechazo: admitirFirma.rechazo,
      cumple: requisitosEmision,
      explicarRechazo: admitirFirma.explicarRechazo,
    } },
    { desde: "En validación", evento: finalizacion, hasta: "Por corregir", guarda: {
      condicion: "faltan pruebas o emisor",
      rechazo: `${mensajeVerificacion} ${mensajeEmisor}`,
      cumple: (c) => !verificacionRegistrada(c) || c.rolEmisor !== "area_usuaria" || c.observacionesPendientes === true,
    } },
    { desde: "Por corregir", evento: operacion("corregirSustento"), hasta: "En preparación" },
    { desde: "Pendiente de firma", evento: operacion("firmarInforme"), hasta: "Emitido", guarda: admitirFirma },
    { desde: "Emitido", evento: operacion("comunicarConformidad"), hasta: "Comunicado al expediente",
      efectos: [emitir("ExpedienteValorizacion", "informeConformidadEmitido")] },
    { desde: "Comunicado al expediente", evento: operacion("registrarDerivacion"), hasta: "En garantía" },
    { desde: "En garantía", evento: operacion("vicioOcultoDetectado"), hasta: "Reabierto por vicio oculto" },
    { desde: "Reabierto por vicio oculto", evento: operacion("nuevaInspeccionConforme"), hasta: "En garantía", guarda: {
      condicion: "nueva inspección conforme por vicio oculto",
      rechazo: "Art. 144.9 del reglamento y modelo de estados vigente: se requiere registrar la inspección conforme del vicio oculto.",
      cumple: ({ inspeccionPorVicio, alcance }) => !!inspeccionPorVicio && !!alcance
        && inspeccionPorVicio.contratoId === alcance.contratoId
        && inspeccionPorVicio.estado === "Registrada conforme" && estaRegistrada(inspeccionPorVicio),
    } },
    { desde: "En garantía", evento: after("plazoResponsabilidad"), hasta: "Archivado", guarda: plazoResponsabilidad },
    { desde: "Reabierto por vicio oculto", evento: finalizacion, hasta: FIN, guarda: {
      condicion: "incumplimiento confirmado",
      rechazo: "Art. 144.9 del reglamento: el incumplimiento asociado al vicio oculto debe confirmarse.",
      cumple: (c) => c.incumplimientoConfirmado === true,
    }, efectos: [emitir("Contrato", "requerirCumplimiento")] },
    { desde: "Archivado", evento: operacion("archivarInforme"), hasta: FIN, guarda: plazoResponsabilidad },
  ],
  rechazo: (_estado, evento) => {
    if (evento.nombre === "archivarInforme") return mensajeGarantia;
    return evento.nombre === "firmarInforme" ? admitirFirma.rechazo : undefined;
  },
};
