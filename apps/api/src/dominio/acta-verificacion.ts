import { textoPresente } from "./hechos.js";
import { actividad, emitir, entry, finalizacion, FIN, INICIO, type Maquina, operacion, senal } from "./motor.js";

export interface ContextoActa {
  readonly datosCompletos?: boolean;
  readonly supervisorAutorizado?: boolean;
  readonly firmaDigital?: string | null;
  readonly hashDigital?: string | null;
}

export const mensajeActa = "Modelo de estados vigente, invariante 2 y RNF-07: el acta debe estar firmada y registrada para alimentar la evaluación.";

function firmada(c: ContextoActa): boolean {
  return textoPresente(c.firmaDigital) && textoPresente(c.hashDigital);
}

export const actaVerificacion: Maquina<ContextoActa> = {
  nombre: "ActaVerificacion",
  estados: {
    Borrador: [entry("registrarResultado")],
    "En verificación": [actividad("comprobarDatos")],
    "Por corregir": [entry("devolverActa")],
    "Pendiente de firma": [entry("solicitarFirma")],
    Firmada: [entry("generarHash")],
    Registrada: [entry("fijarTrazabilidad")],
  },
  transiciones: [
    { desde: INICIO, evento: [operacion("crearActa"), senal("crearActa")], hasta: "Borrador" },
    { desde: "Borrador", evento: operacion("enviarVerificacion"), hasta: "En verificación" },
    { desde: "En verificación", evento: finalizacion, hasta: "Pendiente de firma", guarda: {
      condicion: "datos y resultado completos",
      rechazo: "RF-02: se requiere el resultado de verificación de los datos y de la evidencia del acta.",
      cumple: (c) => c.datosCompletos === true,
    } },
    { desde: "En verificación", evento: finalizacion, hasta: "Por corregir", guarda: {
      condicion: "faltan datos o evidencia",
      rechazo: "RF-02: se requiere comprobar los datos y la evidencia.",
      cumple: (c) => c.datosCompletos === false,
    } },
    { desde: "Por corregir", evento: operacion("corregirActa"), hasta: "Borrador" },
    { desde: "Pendiente de firma", evento: operacion("firmarActa"), hasta: "Firmada", guarda: {
      condicion: "supervisor autorizado",
      rechazo: "RF-02 y RNF-07: solo el supervisor autorizado puede firmar el acta.",
      cumple: (c) => c.supervisorAutorizado === true,
    } },
    { desde: "Firmada", evento: operacion("registrarActa"), hasta: "Registrada", guarda: {
      condicion: "firma y hash registrados",
      rechazo: mensajeActa,
      cumple: firmada,
    } },
    { desde: "Registrada", evento: operacion("notificarEvaluacion"), hasta: FIN, guarda: {
      condicion: "acta firmada y registrada",
      rechazo: mensajeActa,
      cumple: firmada,
    }, efectos: [emitir("InformeEvaluacionServicio", "actaRegistrada")] },
  ],
  rechazo: (_estado, evento) => evento.nombre === "notificarEvaluacion" ? mensajeActa : undefined,
};
