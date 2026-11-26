import { codigoRegla, mensajeDeMaquina, reglaDeMaquina } from "./rechazos.js";

export const INICIO = Symbol("Inicio");
export const FIN = Symbol("Fin");

export type Estado = string | typeof INICIO | typeof FIN;

type TipoEvento = "operacion" | "senal" | "finalizacion" | "tiempo" | "cambio";
export type Evento = Readonly<{ tipo: TipoEvento; nombre: string }>;

export const operacion = (nombre: string): Evento => ({ tipo: "operacion", nombre });
export const senal = (nombre: string): Evento => ({ tipo: "senal", nombre });
export const after = (plazo: string): Evento => ({ tipo: "tiempo", nombre: plazo });
export const when = (condicion: string): Evento => ({ tipo: "cambio", nombre: condicion });
export const finalizacion: Evento = { tipo: "finalizacion", nombre: "" };

export type Efecto =
  | Readonly<{ tipo: "entry" | "do" | "accion"; nombre: string; datos?: Readonly<Record<string, unknown>> }>
  | Readonly<{ tipo: "senal"; destino: string; nombre: string }>;

export const entry = (nombre: string, datos?: Readonly<Record<string, unknown>>): Efecto =>
  datos ? { tipo: "entry", nombre, datos } : { tipo: "entry", nombre };
export const actividad = (nombre: string): Efecto => ({ tipo: "do", nombre });
export const accion = (nombre: string, datos?: Readonly<Record<string, unknown>>): Efecto => ({
  tipo: "accion", nombre, datos,
});
export const emitir = (destino: string, nombre: string): Efecto => ({ tipo: "senal", destino, nombre });

export interface Guarda<C> {
  readonly condicion: string;
  readonly rechazo: string;
  readonly explicarRechazo?: (contexto: Readonly<C>) => string;
  readonly cumple: (contexto: Readonly<C>) => boolean;
}

type Efectos<C> = readonly Efecto[] | ((contexto: Readonly<C>) => readonly Efecto[]);

export interface Transicion<C> {
  readonly desde: Estado;
  readonly evento: Evento | readonly Evento[];
  readonly hasta: Estado;
  readonly interna?: true;
  readonly guarda?: Guarda<C>;
  readonly efectos?: Efectos<C>;
}

export interface Maquina<C> {
  readonly nombre: string;
  readonly estados: Readonly<Record<string, Efectos<C>>>;
  readonly transiciones: readonly Transicion<C>[];
  readonly internas?: readonly Omit<Transicion<C>, "desde" | "hasta" | "interna">[];
  readonly rechazo?: (estado: Estado, evento: Evento) => string | undefined;
}

export type Resultado =
  | Readonly<{ aceptado: true; siguiente: Estado; efectos: readonly Efecto[]; interna: boolean }>
  | Readonly<{ aceptado: false; codigo: string; motivo: string }>;

function contiene(eventos: Evento | readonly Evento[], solicitado: Evento): boolean {
  const opciones: readonly Evento[] = "tipo" in eventos ? [eventos] : eventos;
  return opciones.some(({ tipo, nombre }) => tipo === solicitado.tipo && nombre === solicitado.nombre);
}

function efectosDe<C>(efectos: Efectos<C> | undefined, contexto: Readonly<C>): readonly Efecto[] {
  return typeof efectos === "function" ? efectos(contexto) : (efectos ?? []);
}

export function transicionar<C>(
  maquina: Maquina<C>, actual: Estado, evento: Evento, contexto: Readonly<C>,
): Resultado {
  const recibidas = typeof actual === "string" && Object.hasOwn(maquina.estados, actual)
    ? (maquina.internas ?? []).map((interna): Transicion<C> => ({
        ...interna, desde: actual, hasta: actual, interna: true,
      }))
    : [];
  const candidatas = [...maquina.transiciones, ...recibidas].filter(
    (fila) => fila.desde === actual && contiene(fila.evento, evento),
  );
  const fila = candidatas.find(({ guarda }) => !guarda || guarda.cumple(contexto));

  if (!fila) {
    const guarda = candidatas[0]?.guarda;
    const nombrar = (estado: Estado) => typeof estado === "symbol" ? estado.description ?? "" : estado;
    const permitidos = [...new Set(maquina.transiciones.filter((fila) => contiene(fila.evento, evento)).map((fila) => nombrar(fila.desde)))];
    const motivo = guarda?.explicarRechazo?.(contexto) ?? guarda?.rechazo ?? maquina.rechazo?.(actual, evento)
      ?? mensajeDeMaquina(maquina.nombre, evento.nombre || "finalización", nombrar(actual), permitidos);
    return {
      aceptado: false,
      codigo: codigoRegla(motivo) ?? reglaDeMaquina(maquina.nombre),
      motivo,
    };
  }

  const alEntrar = !fila.interna && typeof fila.hasta === "string" ? maquina.estados[fila.hasta] : undefined;
  return {
    aceptado: true,
    siguiente: fila.hasta,
    efectos: [...efectosDe(fila.efectos, contexto), ...efectosDe(alEntrar, contexto)],
    interna: fila.interna === true,
  };
}
