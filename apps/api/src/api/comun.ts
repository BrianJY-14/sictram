import { randomUUID } from "node:crypto";
import type { Request, Response, Router } from "express";
import { z } from "zod";
import { Prisma, type PrismaClient, type Rol } from "../generated/prisma/client.js";
import { FIN, INICIO, type Estado, type Evento, type Maquina, transicionar } from "../dominio/index.js";

export class ErrorApi extends Error {
  constructor(readonly estado: number, mensaje: string) {
    super(mensaje);
  }
}

export const ADMIN = "administracion_contrato";
export const CAMPO = "supervisor_campo";
export const AREA = "area_usuaria";
export const CONTRATISTA = "contratista";
export const LECTORES: readonly Rol[] = [ADMIN, CAMPO, AREA, CONTRATISTA];

export const identificador = z.uuid();
export const texto = z.string().trim().min(1).max(4000);
export const periodo = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
export const instante = z.iso.datetime({ offset: true }).transform((valor) => new Date(valor));
export const dinero = z.string().regex(/^\d{1,16}(?:\.\d{1,2})?$/);
export const enteroPositivo = z.number().int().positive();
export const vacio = z.object({}).strict();

export interface Actor {
  readonly id: string;
  readonly nombre: string;
  readonly rol: Rol;
  readonly contratistaId: string | null;
  readonly supervisorId: string | null;
}

export interface Contexto {
  readonly tx: Prisma.TransactionClient;
  readonly actor: Actor;
  readonly ahora: Date;
  readonly perfil: "demo" | "real";
  readonly solicitudId: string;
  readonly avisoConformidadHoras?: number;
}

export function exigir(condicion: unknown, estado: number, mensaje: string): asserts condicion {
  if (!condicion) throw new ErrorApi(estado, mensaje);
}

export function existe<T>(registro: T | null | undefined, nombre: string): T {
  exigir(registro, 404, `${nombre} no encontrado.`);
  return registro;
}

export function codigo(prefijo: string): string {
  return `${prefijo}-${randomUUID()}`;
}

export function importe(centimos: bigint): string {
  return `${centimos / 100n}.${(centimos % 100n).toString().padStart(2, "0")}`;
}

export function centimos(valor: Prisma.Decimal): bigint {
  return BigInt(valor.mul(100).toFixed(0));
}

function claveEstado(estado: string): string {
  if (estado === "Registrada en el ERP") return "registradaEnERP";
  return estado.normalize("NFD").replace(/\p{Diacritic}/gu, "")
    .replace(/^[A-Z]/, (letra) => letra.toLowerCase())
    .replace(/\s+(\S)/g, (_espacio, letra: string) => letra.toUpperCase());
}

export function estadoVisible<C>(maquina: Maquina<C>, guardado: string): string {
  const estado = Object.keys(maquina.estados).find((nombre) => claveEstado(nombre) === guardado);
  exigir(estado, 500, "Estado persistido fuera del modelo de SICTRAM.");
  return estado;
}

export function estadoGuardado<E extends string>(opciones: Record<E, E>, siguiente: Estado): E {
  const clave = typeof siguiente === "string" ? claveEstado(siguiente) : "";
  exigir(Object.hasOwn(opciones, clave), 500, "Estado de destino fuera del modelo de SICTRAM.");
  return opciones[clave as E];
}

export async function paso<C>(
  contexto: Contexto, maquina: Maquina<C>, id: string,
  previo: { estado: string; cerradoEn: Date | null } | null,
  evento: Evento, hechos: Readonly<C> | undefined,
) {
  const anterior = previo
    ? (previo.cerradoEn ? FIN : estadoVisible(maquina, previo.estado))
    : INICIO;
  const resultado = transicionar(maquina, anterior, evento, hechos ?? {} as Readonly<C>);
  if (!resultado.aceptado) throw new ErrorApi(409, resultado.motivo);

  await contexto.tx.auditoriaTransicion.create({ data: {
    entidad: maquina.nombre, entidadId: id,
    autor: contexto.actor.nombre, autorId: contexto.actor.id,
    estadoAnterior: typeof anterior === "string" ? anterior : null,
    estadoSiguiente: typeof resultado.siguiente === "string" ? resultado.siguiente : null,
    evento: evento.nombre || "finalizacion", fecha: contexto.ahora,
  } });
  return resultado;
}

export function nuevoEstado<E extends string>(
  opciones: Record<E, E>,
  anterior: E,
  siguiente: Estado,
  ahora: Date,
) {
  return siguiente === FIN ? { estado: anterior, cerradoEn: ahora } : { estado: estadoGuardado(opciones, siguiente) };
}

export async function contratoVisible(contexto: Contexto, id: string) {
  const contrato = existe(await contexto.tx.contrato.findUnique({ where: { id } }), "Contrato");
  const actor = contexto.actor;
  if (actor.rol === CONTRATISTA) exigir(actor.contratistaId && actor.contratistaId === contrato.contratistaId, 404, "Contrato no encontrado.");
  if (actor.rol === CAMPO) {
    exigir(actor.supervisorId && await contexto.tx.tramoProgramaSupervision.findFirst({
      where: { supervisorId: actor.supervisorId, programa: { contratoId: id } }, select: { tramoId: true },
    }), 404, "Contrato no encontrado.");
  }
  return contrato;
}

export function asignacionVisible(actor: Actor, supervisorId: string) {
  if (actor.rol === CAMPO) exigir(actor.supervisorId && actor.supervisorId === supervisorId, 404, "Inspección no encontrada.");
}

function conParametros(solicitud: Request) {
  return {
    id: solicitud.params.id === undefined ? undefined : identificador.parse(solicitud.params.id),
    periodo: solicitud.params.periodo === undefined ? undefined : periodo.parse(solicitud.params.periodo),
    version: solicitud.params.version === undefined ? undefined : z.coerce.number().int().positive().parse(solicitud.params.version),
  };
}

type Parametros = ReturnType<typeof conParametros>;

async function transaccion<T>(db: PrismaClient, ejecutar: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
  for (let intento = 0; ; intento++) {
    try {
      return await db.$transaction(ejecutar, { isolationLevel: "Serializable", timeout: 12_000 });
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2034" || intento >= 2) throw error;
    }
  }
}

export function crearRutas(router: Router, db: PrismaClient, perfil: Contexto["perfil"], avisoConformidadHoras?: number) {
  function actor(solicitud: Request, respuesta: Response, roles: readonly Rol[]) {
    const cuenta = respuesta.locals.actor as Actor | undefined;
    exigir(cuenta && roles.includes(cuenta.rol), 403, "RNF-03: el rol autenticado no tiene permiso para esta operación.");
    return { cuenta, parametros: conParametros(solicitud) };
  }
  return {
    post<B>(
      ruta: string, roles: readonly Rol[], esquema: z.ZodType<B>,
      ejecutar: (ctx: Contexto, p: Parametros, body: B) => Promise<unknown>, estado = 200,
    ) {
      router.post(ruta, async (solicitud, respuesta) => {
        const { cuenta, parametros } = actor(solicitud, respuesta, roles);
        const body = esquema.parse(solicitud.body ?? {});
        const ahora = new Date();
        const solicitudId = randomUUID();
        const resultado = await transaccion(db, (tx) => ejecutar({ tx, actor: cuenta, ahora, perfil, solicitudId, avisoConformidadHoras }, parametros, body));
        respuesta.status(estado).json(resultado);
      });
    },
    get(ruta: string, roles: readonly Rol[], ejecutar: (ctx: Contexto, p: Parametros) => Promise<unknown>) {
      router.get(ruta, async (solicitud, respuesta) => {
        const { cuenta, parametros } = actor(solicitud, respuesta, roles);
        const solicitudId = randomUUID();
        const ahora = new Date();
        const resultado = await transaccion(db, (tx) => ejecutar({ tx, actor: cuenta, ahora, perfil, solicitudId, avisoConformidadHoras }, parametros));
        respuesta.json(resultado);
      });
    },
  };
}

export type Rutas = ReturnType<typeof crearRutas>;
