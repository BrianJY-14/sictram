import { type AlcanceObservado, type InspeccionRegistrada, reinspeccionDelAlcance, type Reloj, vencido, vigente } from "./hechos.js";
import { actividad, accion, after, emitir, entry, finalizacion, FIN, INICIO, type Guarda, type Maquina, operacion, senal } from "./motor.js";

export interface ContextoObservacion {
  readonly rol?: string;
  readonly dependenciaComunicante?: string;
  readonly plazoEntregableDias?: number;
  readonly plazoSubsanacionDias?: number;
  readonly relojSubsanacion?: Reloj;
  readonly alcanceObservado?: AlcanceObservado;
  readonly reinspeccion?: InspeccionRegistrada;
  readonly incumplimientoPersiste?: boolean;
}

export const mensajeReinspeccion = "RN-07: una subsanación requiere una nueva inspección registrada sobre el alcance observado para cerrar la observación.";

export function plazoSubsanacionValido(entregable?: number, subsanacion?: number): boolean {
  return entregable !== undefined && subsanacion !== undefined
    && Number.isFinite(entregable) && Number.isFinite(subsanacion)
    && entregable > 0 && subsanacion > 0 && subsanacion * 10 <= entregable * 3;
}

const persistencia: Guarda<ContextoObservacion> = {
  condicion: "persiste",
  rechazo: "RN-08 y art. 144.7 del reglamento: deben constar el vencimiento del plazo y la persistencia del incumplimiento.",
  cumple: (c) => c.incumplimientoPersiste === true && vencido(c.relojSubsanacion),
};

export const observacion: Maquina<ContextoObservacion> = {
  nombre: "Observacion",
  estados: {
    Registrada: [entry("guardarHallazgo")],
    Notificada: [entry("comunicarPlazo")],
    "En subsanación": [actividad("vigilarPlazo")],
    "Pendiente de reinspección": [entry("solicitarVerificacion")],
    Subsanada: [entry("cerrarObservacion")],
    "Vencida con incumplimiento": [entry("registrarVencimiento")],
  },
  transiciones: [
    { desde: INICIO, evento: [operacion("crearObservacion"), senal("crearObservacion")], hasta: "Registrada" },
    { desde: "Registrada", evento: operacion("notificarContratista"), hasta: "Notificada", guarda: {
      condicion: "la comunica la DEC",
      rechazo: "RN-06 y art. 144.4 del reglamento: la administración del contrato debe comunicar la observación por la DEC.",
      cumple: (c) => c.rol === "administracion_contrato" && c.dependenciaComunicante === "DEC",
    } },
    { desde: "Notificada", evento: operacion("iniciarPlazo"), hasta: "En subsanación", guarda: {
      condicion: "plazo ≤ 30% del plazo del entregable",
      rechazo: "Art. 144.4 del reglamento: el plazo de subsanación no puede exceder el 30 % del plazo del entregable.",
      cumple: (c) => plazoSubsanacionValido(c.plazoEntregableDias, c.plazoSubsanacionDias),
    } },
    { desde: "En subsanación", evento: operacion("presentarSubsanacion"), hasta: "Pendiente de reinspección" },
    { desde: "Pendiente de reinspección", evento: operacion("nuevaInspeccionConHallazgos"), hasta: "En subsanación", guarda: {
      condicion: "plazo vigente",
      rechazo: "RN-07 y art. 144.4 del reglamento: se requiere una reinspección con hallazgos y un plazo vigente.",
      cumple: (c) => reinspeccionDelAlcance(c.reinspeccion, c.alcanceObservado)
        && c.reinspeccion?.estado === "Registrada con hallazgos" && vigente(c.relojSubsanacion),
    } },
    { desde: "Pendiente de reinspección", evento: operacion("nuevaInspeccionConforme"), hasta: "Subsanada", guarda: {
      condicion: "nueva inspección conforme del alcance observado",
      rechazo: mensajeReinspeccion,
      cumple: (c) => reinspeccionDelAlcance(c.reinspeccion, c.alcanceObservado)
        && c.reinspeccion?.estado === "Registrada conforme",
    } },
    { desde: "En subsanación", evento: after("plazoSubsanacion"), hasta: "Vencida con incumplimiento", guarda: persistencia },
    { desde: "Pendiente de reinspección", evento: after("plazoSubsanacion"), hasta: "Vencida con incumplimiento", guarda: persistencia },
    { desde: "Vencida con incumplimiento", evento: operacion("otorgarPeriodoAdicional"), hasta: "En subsanación",
      efectos: [accion("otorgarPeriodoAdicional", { conservarInicioMora: true })] },
    { desde: "Vencida con incumplimiento", evento: operacion("iniciarPenalidad"), hasta: FIN, guarda: {
      condicion: "RN-08",
      rechazo: "RN-08: la penalidad requiere incumplimiento persistente y vencimiento del plazo.",
      cumple: persistencia.cumple,
    }, efectos: [emitir("PenalidadContractual", "registrarIncumplimiento")] },
    { desde: "Vencida con incumplimiento", evento: finalizacion, hasta: FIN, guarda: {
      condicion: "incumplimiento persistente",
      rechazo: "RN-08 y art. 122.1 lit. a del reglamento: se requiere incumplimiento persistente para iniciar el requerimiento.",
      cumple: (c) => c.incumplimientoPersiste === true,
    }, efectos: [emitir("Contrato", "requerirCumplimiento")] },
    { desde: "Subsanada", evento: operacion("archivarObservacion"), hasta: FIN },
  ],
  rechazo: (_estado, evento) => ["cerrarObservacion", "archivarObservacion", "nuevaInspeccionConforme"].includes(evento.nombre)
    ? mensajeReinspeccion : undefined,
};
