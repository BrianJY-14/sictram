import { textoPresente, vencido } from "./hechos.js";
import { saldoDelTope, type MontosPenalidades } from "./montos.js";
import { actividad, after, entry, FIN, INICIO, type Guarda, type Maquina, operacion, senal, when } from "./motor.js";

interface PlazoRequerimiento {
  readonly ejecucionVigente: number;
  readonly otorgado: number;
}

export interface ContextoContrato {
  readonly plazoRestante?: number;
  readonly umbral?: number;
  readonly obligacionesConcluidas?: boolean;
  readonly incumplimientoAtribuible?: boolean;
  readonly plazoRequerimiento?: PlazoRequerimiento;
  readonly requerimiento?: { readonly notificadoEn: Date; readonly vence: Date; readonly bajoApercibimiento: boolean };
  readonly ahora?: Date;
  readonly eventoNoAtribuible?: boolean;
  readonly continuaEjecucion?: boolean;
  readonly incumplimientoIrreversibleAcreditado?: boolean;
  readonly causalResolucion?: "a" | "b" | "c";
  readonly sustentoImposibilidad?: string;
  readonly montos?: MontosPenalidades;
}

export const mensajeApercibimiento = "Art. 122.1 lit. a y art. 122.2 del reglamento: el incumplimiento atribuible exige requerimiento previo, salvo tope de penalidad alcanzado o incumplimiento irreversible acreditado.";

export function plazoRequerimientoValido(plazo?: PlazoRequerimiento): boolean {
  if (!plazo || !Number.isSafeInteger(plazo.ejecucionVigente) || !Number.isSafeInteger(plazo.otorgado)
    || plazo.ejecucionVigente <= 0 || plazo.otorgado <= 0) {
    return false;
  }

  if (plazo.ejecucionVigente < 30) {
    return plazo.otorgado === 3;
  }

  const otorgado = BigInt(plazo.otorgado) * 100n;
  const vigente = BigInt(plazo.ejecucionVigente);
  return otorgado >= 10n * vigente && otorgado <= 15n * vigente;
}

const concluidas: Guarda<ContextoContrato> = {
  condicion: "obligaciones concluidas",
  rechazo: "Modelo de estados vigente, Contrato: hay obligaciones de ejecución pendientes.",
  cumple: (c) => c.obligacionesConcluidas === true,
};

const requerir: Guarda<ContextoContrato> = {
  condicion: "incumplimiento atribuible",
  rechazo: "Art. 122.1 lit. a del reglamento: el requerimiento exige incumplimiento atribuible y un plazo válido.",
  cumple: (c) => c.incumplimientoAtribuible === true && plazoRequerimientoValido(c.plazoRequerimiento),
};

export const contrato: Maquina<ContextoContrato> = {
  nombre: "Contrato",
  estados: {
    Suscrito: [entry("registrarVigencia")],
    "En ejecución": [actividad("controlarPlazo")],
    "Riesgo de vencimiento": [entry("generarAlerta")],
    "Requerido bajo apercibimiento": [entry("notificarRequerimiento"), entry("iniciarPlazoRequerimiento")],
    Suspendido: [entry("registrarSuspension")],
    Finalizado: [entry("registrarFin")],
    Resuelto: [entry("registrarCausal")],
  },
  transiciones: [
    { desde: INICIO, evento: operacion("perfeccionarContrato"), hasta: "Suscrito" },
    { desde: "Suscrito", evento: operacion("iniciarVigencia"), hasta: "En ejecución" },
    { desde: "En ejecución", evento: when("plazoRestante ≤ umbral"), hasta: "Riesgo de vencimiento", guarda: {
      condicion: "plazoRestante ≤ umbral",
      rechazo: "Modelo de estados vigente, Contrato: el plazo restante no alcanzó el umbral.",
      cumple: ({ plazoRestante, umbral }) =>
        plazoRestante !== undefined && umbral !== undefined && plazoRestante <= umbral,
    } },
    { desde: "Riesgo de vencimiento", evento: operacion("ampliarPlazo"), hasta: "En ejecución" },
    { desde: "En ejecución", evento: operacion("terminarEjecucion"), hasta: "Finalizado", guarda: concluidas },
    { desde: "Riesgo de vencimiento", evento: operacion("terminarEjecucion"), hasta: "Finalizado", guarda: concluidas },
    { desde: "En ejecución", evento: [operacion("requerirCumplimiento"), senal("requerirCumplimiento")], hasta: "Requerido bajo apercibimiento", guarda: requerir },
    { desde: "Riesgo de vencimiento", evento: [operacion("requerirCumplimiento"), senal("requerirCumplimiento")], hasta: "Requerido bajo apercibimiento", guarda: requerir },
    { desde: "Requerido bajo apercibimiento", evento: operacion("subsanarRequerimiento"), hasta: "En ejecución" },
    { desde: "Requerido bajo apercibimiento", evento: after("plazoRequerimiento"), hasta: "Resuelto", guarda: {
      condicion: "vencimiento del requerimiento notificado bajo apercibimiento",
      rechazo: "Art. 122.1 lit. a del reglamento: debe haber vencido el requerimiento notificado bajo apercibimiento.",
      cumple: ({ ahora, requerimiento }) => !!requerimiento?.bajoApercibimiento
        && requerimiento.notificadoEn.getTime() < requerimiento.vence.getTime()
        && vencido({ ahora, vence: requerimiento.vence }),
    } },
    { desde: "En ejecución", evento: operacion("disponerSuspension"), hasta: "Suspendido", guarda: {
      condicion: "evento no atribuible a las partes",
      rechazo: "Art. 107.1 del reglamento: la suspensión requiere un evento no atribuible a las partes.",
      cumple: (c) => c.eventoNoAtribuible === true,
    } },
    { desde: "Suspendido", evento: operacion("levantarSuspension"), hasta: "En ejecución", guarda: {
      condicion: "continúa ejecución",
      rechazo: "Modelo de estados vigente, Contrato: debe constar que la ejecución puede continuar.",
      cumple: (c) => c.continuaEjecucion === true,
    } },
    { desde: "En ejecución", evento: operacion("resolverContrato"), hasta: "Resuelto", guarda: {
      condicion: "tope de penalidad alcanzado o incumplimiento irreversible",
      rechazo: mensajeApercibimiento,
      cumple: (c) => c.causalResolucion === "b"
        && (saldoDelTope(c.montos) === 0n || c.incumplimientoIrreversibleAcreditado === true),
    } },
    { desde: "Suspendido", evento: operacion("resolverContrato"), hasta: "Resuelto", guarda: {
      condicion: "imposibilidad de continuar acreditada (art. 68.1 lit. a o c)",
      rechazo: "Art. 68.1 lits. a y c de la Ley 32069 y art. 122.3 del reglamento: debe acreditarse la imposibilidad de continuar por una de esas causales.",
      cumple: (c) => (c.causalResolucion === "a" || c.causalResolucion === "c") && textoPresente(c.sustentoImposibilidad),
    } },
    { desde: "Finalizado", evento: operacion("liquidarContrato"), hasta: FIN },
    { desde: "Resuelto", evento: operacion("cerrarExpediente"), hasta: FIN },
  ],
  // Recepciones sin cambio de estado identificadas en la tabla de señales.
  internas: [
    { evento: senal("expedienteDevuelto") },
    { evento: senal("topePenalidadAlcanzado"), guarda: {
      condicion: "acumulado aplicado = tope",
      rechazo: "Art. 119.2 del reglamento: el acumulado aplicado todavía no acredita el tope.",
      cumple: (c) => saldoDelTope(c.montos) === 0n,
    } },
  ],
  rechazo: (_estado, evento) => evento.nombre === "resolverContrato" ? mensajeApercibimiento : undefined,
};
