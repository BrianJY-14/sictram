import { mensajeActa } from "./acta-verificacion.js";
import { type AlcanceObservado, type AlcancePeriodo, delPeriodo, estaRegistrada, type InspeccionRegistrada, reinspeccionDelAlcance, textoPresente, vigente, type Reloj } from "./hechos.js";
import { actividad, accion, entry, finalizacion, FIN, INICIO, type Maquina, operacion, senal } from "./motor.js";

export interface ActaParaEvaluacion extends AlcancePeriodo {
  readonly id: string;
  readonly estado: string;
  readonly firmaDigital?: string | null;
  readonly hashDigital?: string | null;
  readonly inspeccion: InspeccionRegistrada;
}

export interface ContextoEvaluacion {
  readonly alcance?: AlcancePeriodo;
  readonly actaRecibida?: ActaParaEvaluacion;
  readonly actasIncorporadas?: readonly ActaParaEvaluacion[];
  readonly alcanceObservado?: AlcanceObservado;
  readonly resultadoContraste?: "cumple obligaciones" | "hallazgos pendientes";
  readonly persistenHallazgos?: boolean;
  readonly alcanceSubsanadoYVerificado?: boolean;
  readonly relojSubsanacion?: Reloj;
  readonly incumplimientoPersistente?: boolean;
}

function actaAdmisible(acta?: ActaParaEvaluacion, alcance?: AlcancePeriodo): boolean {
  return !!acta && acta.estado === "Registrada" && textoPresente(acta.firmaDigital)
    && textoPresente(acta.hashDigital) && delPeriodo(acta, alcance)
    && estaRegistrada(acta.inspeccion) && delPeriodo(acta.inspeccion, alcance);
}

export const informeEvaluacionServicio: Maquina<ContextoEvaluacion> = {
  nombre: "InformeEvaluacionServicio",
  estados: {
    "En elaboración": [entry("abrirInforme")],
    "En evaluación": [actividad("contrastarObligaciones")],
    "Con observaciones": [entry("documentarHallazgos")],
    "En reevaluación": [actividad("revisarNuevaInspeccion")],
    "Evaluación favorable": [entry("registrarResultado")],
    "Evaluación desfavorable": [entry("registrarIncumplimiento")],
    Emitido: [entry("firmarEvaluacion")],
  },
  transiciones: [
    { desde: INICIO, evento: operacion("crearInforme"), hasta: "En elaboración" },
    { desde: "En elaboración", evento: senal("actaRegistrada"), hasta: "En elaboración", interna: true, guarda: {
      condicion: "acta firmada y registrada del periodo",
      rechazo: mensajeActa,
      cumple: (c) => actaAdmisible(c.actaRecibida, c.alcance),
    }, efectos: (c) => [accion("incorporarActa", { actaId: c.actaRecibida?.id })] },
    { desde: "En elaboración", evento: operacion("iniciarEvaluacion"), hasta: "En evaluación", guarda: {
      condicion: "al menos un acta registrada del periodo",
      rechazo: `${mensajeActa} Se requiere al menos un acta del contrato y periodo.`,
      cumple: (c) => c.actasIncorporadas?.some((acta) => actaAdmisible(acta, c.alcance)) === true,
    } },
    { desde: "En evaluación", evento: finalizacion, hasta: "Evaluación favorable", guarda: {
      condicion: "cumple obligaciones",
      rechazo: "RN-02: se requiere el resultado del contraste contra las obligaciones.",
      cumple: (c) => c.resultadoContraste === "cumple obligaciones",
    } },
    { desde: "En evaluación", evento: finalizacion, hasta: "Con observaciones", guarda: {
      condicion: "hallazgos pendientes",
      rechazo: "RN-02: se requiere el resultado del contraste contra las obligaciones.",
      cumple: (c) => c.resultadoContraste === "hallazgos pendientes",
    } },
    { desde: "Con observaciones", evento: senal("actaRegistrada"), hasta: "En reevaluación", guarda: {
      condicion: "del alcance observado",
      rechazo: "RN-07 e invariante 2: la reevaluación requiere un acta firmada y registrada de una nueva inspección del alcance observado.",
      cumple: (c) => actaAdmisible(c.actaRecibida, c.alcance)
        && reinspeccionDelAlcance(c.actaRecibida?.inspeccion, c.alcanceObservado),
    } },
    { desde: "En reevaluación", evento: finalizacion, hasta: "Con observaciones", guarda: {
      condicion: "persisten hallazgos y plazo vigente",
      rechazo: "RN-07 y RN-10: se requiere el resultado de la nueva verificación y del plazo.",
      cumple: (c) => c.persistenHallazgos === true && vigente(c.relojSubsanacion),
    } },
    { desde: "En reevaluación", evento: finalizacion, hasta: "Evaluación favorable", guarda: {
      condicion: "alcance subsanado y verificado",
      rechazo: "RN-07: el alcance subsanado debe verificarse nuevamente.",
      cumple: (c) => c.alcanceSubsanadoYVerificado === true,
    } },
    { desde: "Con observaciones", evento: operacion("cerrarEvaluacion"), hasta: "Evaluación desfavorable", guarda: {
      condicion: "incumplimiento persistente",
      rechazo: "RN-08: debe constar que el incumplimiento persiste.",
      cumple: (c) => c.incumplimientoPersistente === true,
    } },
    { desde: "Evaluación favorable", evento: operacion("emitirEvaluacion"), hasta: "Emitido" },
    { desde: "Evaluación desfavorable", evento: operacion("emitirEvaluacion"), hasta: "Emitido" },
    { desde: "Emitido", evento: operacion("archivarInforme"), hasta: FIN },
  ],
};
