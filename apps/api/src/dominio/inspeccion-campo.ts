import { actividad, accion, emitir, entry, finalizacion, FIN, INICIO, type Guarda, type Maquina, operacion } from "./motor.js";

export interface ContextoInspeccion {
  readonly estadoPrograma?: string;
  readonly conConexion?: boolean;
  readonly resultadoValidacion?: "evidencia inválida" | "criterios cumplidos" | "hallazgos válidos";
  readonly inspeccionId?: string;
  readonly nuevaInspeccionId?: string;
}

const requierePrograma: Guarda<ContextoInspeccion> = {
  condicion: "programa en ejecución",
  rechazo: "RN-05 e invariante 1: la inspección requiere un programa de supervisión En ejecución.",
  cumple: ({ estadoPrograma }) => estadoPrograma === "En ejecución",
};

const requiereInstanciaNueva = "Modelo de estados vigente, invariante 8: una inspección No verificable requiere programar una instancia nueva.";

function resultadoValidacion(esperado: NonNullable<ContextoInspeccion["resultadoValidacion"]>): Guarda<ContextoInspeccion> {
  return {
    condicion: esperado,
    rechazo: "RN-02 y RN-03: se requiere un resultado de validación de la inspección.",
    cumple: (contexto) => contexto.resultadoValidacion === esperado,
  };
}

export const inspeccionCampo: Maquina<ContextoInspeccion> = {
  nombre: "InspeccionCampo",
  estados: {
    Programada: [entry("asignarTramo")],
    "En campo": [actividad("capturarEvidencia")],
    "Pendiente de envío": [entry("conservarLocal")],
    "No verificable": [entry("documentarMotivo")],
    "En validación": [actividad("validarEvidencia")],
    "Pendiente de corrección": [entry("requerirDatos")],
    "Registrada conforme": [entry("registrarResultado")],
    "Registrada con hallazgos": [entry("registrarHallazgos")],
  },
  transiciones: [
    { desde: INICIO, evento: operacion("programarInspeccion"), hasta: "Programada", guarda: requierePrograma },
    { desde: "Programada", evento: operacion("iniciarInspeccion"), hasta: "En campo" },
    { desde: "En campo", evento: operacion("terminarCaptura"), hasta: "Pendiente de envío", guarda: {
      condicion: "sin conexión", rechazo: "RNF-01: se requiere el estado de conexión de la captura.",
      cumple: (c) => c.conConexion === false,
    } },
    { desde: "En campo", evento: operacion("terminarCaptura"), hasta: "En validación", guarda: {
      condicion: "con conexión", rechazo: "RNF-01: se requiere el estado de conexión de la captura.",
      cumple: (c) => c.conConexion === true,
    } },
    { desde: "En campo", evento: operacion("registrarImpedimento"), hasta: "No verificable" },
    { desde: "Pendiente de envío", evento: operacion("sincronizar"), hasta: "En validación" },
    { desde: "En validación", evento: finalizacion, hasta: "Pendiente de corrección", guarda: resultadoValidacion("evidencia inválida") },
    { desde: "Pendiente de corrección", evento: operacion("completarEvidencia"), hasta: "En validación" },
    { desde: "En validación", evento: finalizacion, hasta: "Registrada conforme", guarda: resultadoValidacion("criterios cumplidos") },
    { desde: "En validación", evento: finalizacion, hasta: "Registrada con hallazgos", guarda: resultadoValidacion("hallazgos válidos") },
    { desde: "Registrada conforme", evento: operacion("emitirActa"), hasta: FIN, efectos: [emitir("ActaVerificacion", "crearActa")] },
    { desde: "Registrada con hallazgos", evento: operacion("emitirActa"), hasta: FIN, efectos: [
      emitir("ActaVerificacion", "crearActa"),
      emitir("Observacion", "crearObservacion"),
    ] },
    { desde: "No verificable", evento: operacion("reprogramarNuevaInspeccion"), hasta: FIN, guarda: {
      condicion: "se crea una instancia nueva con el programa en ejecución",
      rechazo: `${requiereInstanciaNueva} ${requierePrograma.rechazo}`,
      cumple: (c) => requierePrograma.cumple(c) && !!c.inspeccionId && !!c.nuevaInspeccionId
        && c.nuevaInspeccionId !== c.inspeccionId,
    }, efectos: ({ inspeccionId, nuevaInspeccionId }) => [accion("programarInspeccion", { inspeccionId: nuevaInspeccionId, inspeccionAnteriorId: inspeccionId })] },
  ],
  rechazo: (actual, evento) => {
    if (actual === "No verificable") return requiereInstanciaNueva;
    return evento.nombre === "programarInspeccion" ? requierePrograma.rechazo : undefined;
  },
};
