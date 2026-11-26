import { type AlcanceObservado, type InspeccionRegistrada, reinspeccionDelAlcance } from "./hechos.js";
import { actividad, entry, finalizacion, FIN, INICIO, type Maquina, operacion } from "./motor.js";
import { mensajeReinspeccion } from "./observacion.js";

export interface ContextoSubsanacion {
  readonly documentacionSuficiente?: boolean;
  readonly alcanceObservado?: AlcanceObservado;
  readonly reinspeccion?: InspeccionRegistrada;
}

export const subsanacion: Maquina<ContextoSubsanacion> = {
  nombre: "Subsanacion",
  estados: {
    Presentada: [entry("guardarRespuesta")],
    "En revisión documental": [actividad("validarAdjuntos")],
    "Por completar": [entry("pedirComplemento")],
    "En espera de inspección": [entry("solicitarReinspeccion")],
    Validada: [entry("notificarCierreObservacion")],
    "No validada": [entry("registrarPersistencia")],
  },
  transiciones: [
    { desde: INICIO, evento: operacion("presentarSubsanacion"), hasta: "Presentada" },
    { desde: "Presentada", evento: operacion("abrirRevision"), hasta: "En revisión documental" },
    { desde: "En revisión documental", evento: finalizacion, hasta: "Por completar", guarda: {
      condicion: "evidencia incompleta",
      rechazo: "RN-06 y RN-07: se requiere comprobar los adjuntos de subsanación.",
      cumple: (c) => c.documentacionSuficiente === false,
    } },
    { desde: "Por completar", evento: operacion("adjuntarComplemento"), hasta: "En revisión documental" },
    { desde: "En revisión documental", evento: finalizacion, hasta: "En espera de inspección", guarda: {
      condicion: "documentación suficiente",
      rechazo: "RN-07: se requiere comprobar que la documentación es suficiente.",
      cumple: (c) => c.documentacionSuficiente === true,
    } },
    { desde: "En espera de inspección", evento: operacion("nuevaInspeccionConforme"), hasta: "Validada", guarda: {
      condicion: "nueva inspección conforme del alcance observado",
      rechazo: mensajeReinspeccion,
      cumple: (c) => reinspeccionDelAlcance(c.reinspeccion, c.alcanceObservado)
        && c.reinspeccion?.estado === "Registrada conforme",
    } },
    { desde: "En espera de inspección", evento: operacion("nuevaInspeccionNoConforme"), hasta: "No validada", guarda: {
      condicion: "nueva inspección con hallazgos del alcance observado",
      rechazo: "RN-07: para validar el resultado, la nueva inspección con hallazgos debe corresponder al alcance observado.",
      cumple: (c) => reinspeccionDelAlcance(c.reinspeccion, c.alcanceObservado)
        && c.reinspeccion?.estado === "Registrada con hallazgos",
    } },
    { desde: "Validada", evento: operacion("notificarResultado"), hasta: FIN },
    { desde: "No validada", evento: operacion("notificarResultado"), hasta: FIN },
  ],
};
