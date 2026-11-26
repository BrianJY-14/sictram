import { createHmac, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import type { Router } from "express";
import { z } from "zod";
import type { PrismaClient } from "../generated/prisma/client.js";
import { ErrorApi, exigir, type Actor } from "./comun.js";

const derivar = promisify(scrypt);
const encabezado = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
const credenciales = z.object({ correo: z.email().transform((v) => v.toLowerCase()), clave: z.string().min(1).max(256) });
const contenido = z.object({
  sub: z.uuid(), rol: z.enum(["administracion_contrato", "supervisor_campo", "area_usuaria", "contratista"]),
  iss: z.literal("sictram"), exp: z.number().int(),
});

function firma(texto: string, secreto: string): Buffer {
  return createHmac("sha256", secreto).update(texto).digest();
}

function emitirJwt(actor: Actor, secreto: string): string {
  const body = Buffer.from(JSON.stringify({
    sub: actor.id, rol: actor.rol, iss: "sictram", exp: Math.floor(Date.now() / 1000) + 3600,
  })).toString("base64url");
  const texto = `${encabezado}.${body}`;
  return `${texto}.${firma(texto, secreto).toString("base64url")}`;
}

function verificarJwt(token: string, secreto: string) {
  try {
    const [cabecera, body, digest, extra] = token.split(".");
    if (cabecera !== encabezado || !body || !digest || extra !== undefined || token.length > 2048) return;
    const dado = Buffer.from(digest, "base64url");
    const esperado = firma(`${cabecera}.${body}`, secreto);
    if (dado.length !== esperado.length || !timingSafeEqual(dado, esperado)) return;
    const data = contenido.parse(JSON.parse(Buffer.from(body, "base64url").toString("utf8")));
    if (data.exp > Math.floor(Date.now() / 1000)) return data;
  } catch {
    return undefined;
  }
}

async function claveValida(clave: string, hash?: string): Promise<boolean> {
  const [, sal, esperado] = (hash ?? "").split(":");
  const derivada = (await derivar(clave, sal ?? "0".repeat(32), 64)) as Buffer;
  const guardado = Buffer.from(esperado ?? "", "hex");
  return guardado.length === derivada.length && timingSafeEqual(guardado, derivada);
}

const seleccionActor = { id: true, nombre: true, rol: true, contratistaId: true, supervisorId: true } as const;

export function instalarAutenticacion(router: Router, db: PrismaClient, secreto: string) {
  router.post("/auth/login", async (solicitud, respuesta) => {
    const { correo, clave } = credenciales.parse(solicitud.body);
    const cuenta = await db.usuario.findUnique({ where: { correo }, select: { ...seleccionActor, claveHash: true } });
    const valida = await claveValida(clave, cuenta?.claveHash);
    if (!cuenta || !valida) throw new ErrorApi(401, "Credenciales inválidas.");

    const { claveHash: _hash, ...actor } = cuenta;
    respuesta.set("Cache-Control", "no-store");
    respuesta.json({ token: emitirJwt(actor, secreto), usuario: actor, expiraEn: 3600 });
  });

  router.use(async (solicitud, respuesta, siguiente) => {
    const valor = solicitud.headers.authorization;
    const datos = valor?.startsWith("Bearer ") ? verificarJwt(valor.slice(7), secreto) : undefined;
    exigir(datos, 401, "Se requiere una sesión válida.");
    const actor = await db.usuario.findUnique({ where: { id: datos.sub }, select: seleccionActor });
    exigir(actor && actor.rol === datos.rol, 401, "La sesión ya no está vigente.");
    respuesta.locals.actor = actor;
    respuesta.set("Cache-Control", "no-store");
    siguiente();
  });
}
