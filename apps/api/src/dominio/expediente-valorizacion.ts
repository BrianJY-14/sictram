import { type AlcancePeriodo, delPeriodo, type Reloj, vencido } from "./hechos.js";
import { actividad, accion, after, emitir, entry, finalizacion, FIN, INICIO, type Guarda, type Maquina, operacion, senal } from "./motor.js";

interface ConformidadEmitida extends AlcancePeriodo {
  readonly estado: string;
  readonly fechaHoraEmision?: Date;
}

export interface ContextoExpediente {
  readonly alcance?: AlcancePeriodo;
  readonly conformidad?: ConformidadEmitida;
  readonly documentacionCompleta?: boolean;
  readonly relojRevision?: Reloj;
  readonly relojSubsanacion?: Reloj;
  readonly sinSubsanacion?: boolean;
}

const estadosConEmision = new Set(["Emitido", "Comunicado al expediente", "En garantía", "Reabierto por vicio oculto", "Archivado"]);
const mensajeDerivacion = "Invariante 4 y art. 144.3 del reglamento: la derivación requiere un InformeConformidad emitido del contrato y periodo.";

const conformidadEmitida: Guarda<ContextoExpediente> = {
  condicion: "InformeConformidad emitido para el expediente",
  rechazo: mensajeDerivacion,
  cumple: ({ conformidad, alcance }) => !!conformidad && estadosConEmision.has(conformidad.estado)
    && !!conformidad.fechaHoraEmision && Number.isFinite(conformidad.fechaHoraEmision.getTime())
    && delPeriodo(conformidad, alcance),
};

export function plazoRevision(requierePruebasOConsultoria: boolean): number {
  return requierePruebasOConsultoria ? 20 : 7;
}

export const expedienteValorizacion: Maquina<ContextoExpediente> = {
  nombre: "ExpedienteValorizacion",
  estados: {
    Recepcionado: [entry("registrarFecha")],
    "En revisión documental": [actividad("revisarSustento")],
    "En evaluación técnica": [actividad("esperarResultado")],
    Observado: [entry("comunicarFaltantes")],
    "Apto para trámite": [entry("registrarConformidad")],
    "Remitido a pago": [entry("derivarExpediente")],
    Devuelto: [entry("registrarDevolucion")],
  },
  transiciones: [
    { desde: INICIO, evento: operacion("recibirExpediente"), hasta: "Recepcionado" },
    { desde: "Recepcionado", evento: operacion("abrirRevision"), hasta: "En revisión documental" },
    { desde: "En revisión documental", evento: after("plazoRevision"), hasta: "En revisión documental", interna: true,
      guarda: {
        condicion: "vencimiento del plazo de revisión",
        rechazo: "RN-10 y art. 144.3 del reglamento: aún no vence el plazo de revisión.",
        cumple: (c) => vencido(c.relojRevision),
      }, efectos: [accion("alertarVencimientoPlazo")] },
    { desde: "En revisión documental", evento: finalizacion, hasta: "En evaluación técnica", guarda: {
      condicion: "documentación completa",
      rechazo: "RN-10 y art. 144.3 del reglamento: se requiere el resultado de la revisión documental.",
      cumple: (c) => c.documentacionCompleta === true,
    } },
    { desde: "En revisión documental", evento: finalizacion, hasta: "Observado", guarda: {
      condicion: "documentos incompletos",
      rechazo: "RN-10 y art. 144.3 del reglamento: se requiere el resultado de la revisión documental.",
      cumple: (c) => c.documentacionCompleta === false,
    } },
    { desde: "Observado", evento: operacion("subsanarDocumentos"), hasta: "En revisión documental" },
    { desde: "En evaluación técnica", evento: senal("informeConformidadEmitido"), hasta: "Apto para trámite", guarda: conformidadEmitida },
    { desde: "En evaluación técnica", evento: operacion("evaluacionConHallazgos"), hasta: "Observado" },
    { desde: "Observado", evento: after("plazoSubsanacion"), hasta: "Devuelto", guarda: {
      condicion: "sin subsanación",
      rechazo: "Art. 144.4 del reglamento: el expediente requiere un plazo vencido sin subsanación para la devolución.",
      cumple: (c) => c.sinSubsanacion === true && vencido(c.relojSubsanacion),
    } },
    { desde: "Apto para trámite", evento: operacion("remitirAFinanzas"), hasta: "Remitido a pago", guarda: conformidadEmitida },
    { desde: "Remitido a pago", evento: operacion("registrarDerivacion"), hasta: FIN },
    { desde: "Devuelto", evento: operacion("archivarDevolucion"), hasta: FIN, efectos: [emitir("Contrato", "expedienteDevuelto")] },
  ],
  rechazo: (_estado, evento) => evento.nombre === "remitirAFinanzas" ? mensajeDerivacion : undefined,
};
