import { type Reloj, textoPresente, vencido, vigente } from "./hechos.js";
import { type MontosPenalidades, montoAplicable, saldoDelTope } from "./montos.js";
import { actividad, emitir, entry, finalizacion, FIN, INICIO, type Maquina, operacion, senal } from "./motor.js";

export interface ContextoPenalidad {
  readonly incumplimientoPersiste?: boolean;
  readonly relojSubsanacion?: Reloj;
  readonly montos?: MontosPenalidades;
  readonly sustentoLegal?: string;
}

const mensajeCondiciones = "RN-08: se requiere incumplimiento persistente al vencimiento del plazo de subsanación.";
const mensajeTope = "Art. 119.2 del reglamento: la suma aplicada no puede superar el 10 % del monto vigente del contrato o ítem.";

function incumplimientoVencido(c: ContextoPenalidad): boolean {
  return c.incumplimientoPersiste === true && vencido(c.relojSubsanacion);
}

export const penalidadContractual: Maquina<ContextoPenalidad> = {
  nombre: "PenalidadContractual",
  estados: {
    Propuesta: [entry("registrarIncumplimiento")],
    "En cálculo": [actividad("calcularMonto")],
    Sustentada: [entry("adjuntarSustento")],
    Aplicada: (c) => [entry("registrarAplicacion", { montoAplicadoCentimos: montoAplicable(c.montos) })],
    "Registrada en el ERP": [entry("comunicarDescuento")],
    "No aplicable": [entry("registrarMotivo")],
  },
  transiciones: [
    { desde: INICIO, evento: [operacion("registrarIncumplimiento"), senal("registrarIncumplimiento")], hasta: "Propuesta", guarda: {
      condicion: "RN-08", rechazo: mensajeCondiciones, cumple: incumplimientoVencido,
    } },
    { desde: "Propuesta", evento: operacion("evaluarPenalidad"), hasta: "En cálculo", guarda: {
      condicion: "persiste y plazo vencido", rechazo: mensajeCondiciones, cumple: incumplimientoVencido,
    } },
    { desde: "Propuesta", evento: finalizacion, hasta: "No aplicable", guarda: {
      condicion: "no concurren condiciones", rechazo: mensajeCondiciones,
      cumple: (c) => c.incumplimientoPersiste === false
        || (c.incumplimientoPersiste === true && vigente(c.relojSubsanacion)),
    } },
    { desde: "En cálculo", evento: finalizacion, hasta: "No aplicable", guarda: {
      condicion: "acumulado aplicado = tope", rechazo: mensajeTope,
      cumple: (c) => saldoDelTope(c.montos) === 0n,
    }, efectos: [emitir("Contrato", "topePenalidadAlcanzado")] },
    { desde: "En cálculo", evento: operacion("validarMontoYSustento"), hasta: "Sustentada", guarda: {
      condicion: "acumulado aplicado < tope",
      rechazo: `${mensajeTope} Se requiere margen, cálculo y sustento.`,
      cumple: (c) => montoAplicable(c.montos) !== undefined && textoPresente(c.sustentoLegal),
    } },
    { desde: "Sustentada", evento: operacion("aprobarAplicacion"), hasta: "Aplicada", guarda: {
      condicion: "queda margen para aplicar una penalidad topada",
      rechazo: mensajeTope,
      cumple: (c) => montoAplicable(c.montos) !== undefined,
    } },
    { desde: "Aplicada", evento: operacion("registrarEnERP"), hasta: "Registrada en el ERP" },
    { desde: "Registrada en el ERP", evento: operacion("conservarHistorial"), hasta: FIN, guarda: {
      condicion: "acumulado aplicado < tope", rechazo: mensajeTope,
      cumple: (c) => (saldoDelTope(c.montos) ?? 0n) > 0n,
    } },
    { desde: "Registrada en el ERP", evento: operacion("conservarHistorial"), hasta: FIN, guarda: {
      condicion: "acumulado aplicado = tope", rechazo: mensajeTope,
      cumple: (c) => saldoDelTope(c.montos) === 0n,
    }, efectos: [emitir("Contrato", "topePenalidadAlcanzado")] },
    { desde: "No aplicable", evento: operacion("archivarDecision"), hasta: FIN },
  ],
  rechazo: (_estado, evento) => evento.nombre === "aprobarAplicacion" ? mensajeTope : undefined,
};
