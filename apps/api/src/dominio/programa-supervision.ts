import { actividad, entry, FIN, INICIO, type Maquina, operacion } from "./motor.js";

interface Cobertura {
  readonly programados: readonly string[];
  readonly mayorRiesgo: readonly string[];
  readonly pendientesPeriodoAnterior: readonly string[];
}

export interface ContextoPrograma {
  readonly cobertura?: Cobertura;
}

export function validarCoberturaMinima(cobertura: Cobertura): boolean {
  const programados = new Set(cobertura.programados);
  return [...cobertura.mayorRiesgo, ...cobertura.pendientesPeriodoAnterior].every(
    (tramo) => programados.has(tramo),
  );
}

export const programaSupervision: Maquina<ContextoPrograma> = {
  nombre: "ProgramaSupervision",
  estados: {
    Borrador: [entry("definirTramos")],
    "En revisión": [actividad("verificarCobertura")],
    Aprobado: [entry("registrarAprobacion")],
    "En ejecución": [actividad("programarInspecciones")],
    Reprogramando: [entry("registrarCambio")],
    Cerrado: [entry("consolidarPeriodo")],
  },
  transiciones: [
    { desde: INICIO, evento: operacion("crearPrograma"), hasta: "Borrador" },
    { desde: "Borrador", evento: operacion("enviarRevision"), hasta: "En revisión" },
    { desde: "En revisión", evento: operacion("devolverPrograma"), hasta: "Borrador", guarda: {
      condicion: "cobertura insuficiente",
      rechazo: "RN-05: la devolución requiere una cobertura evaluada como insuficiente.",
      cumple: ({ cobertura }) => !!cobertura && !validarCoberturaMinima(cobertura),
    } },
    { desde: "En revisión", evento: operacion("aprobarPrograma"), hasta: "Aprobado", guarda: {
      condicion: "RN-05 conforme",
      rechazo: "RN-05: la cobertura debe incluir los tramos de mayor riesgo y los pendientes del periodo anterior.",
      cumple: ({ cobertura }) => !!cobertura && validarCoberturaMinima(cobertura),
    } },
    { desde: "Aprobado", evento: operacion("iniciarPeriodo"), hasta: "En ejecución" },
    { desde: "En ejecución", evento: operacion("solicitarAjuste"), hasta: "Reprogramando" },
    { desde: "Reprogramando", evento: operacion("aprobarAjuste"), hasta: "En ejecución" },
    { desde: "En ejecución", evento: operacion("cerrarPeriodo"), hasta: "Cerrado" },
    { desde: "Cerrado", evento: operacion("archivarPrograma"), hasta: FIN },
  ],
};
