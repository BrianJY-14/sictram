import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { z } from "zod";
import { PrismaClient } from "./generated/prisma/client.js";
import { crearAplicacion } from "./api/aplicacion.js";
import { almacenSupabase } from "./api/almacen-evidencias.js";

const config = z.object({
  DATABASE_URL: z.url(),
  JWT_SECRET: z.string().min(32),
  WEB_ORIGIN: z.url().default("http://localhost:3000"),
  SICTRAM_PERFIL: z.enum(["demo", "real"]).default("real"),
  SUPABASE_URL: z.union([z.url({ protocol: /^https$/ }), z.literal("")]).optional(),
  SUPABASE_STORAGE_BUCKET: z.string().optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().optional(),
  AVISO_CONFORMIDAD_HORAS: z.preprocess((v) => v === "" ? undefined : v, z.coerce.number().int().positive().optional()),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
}).parse(process.env, { reportInput: false });

const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: config.DATABASE_URL }) });
const almacen = config.SUPABASE_URL && config.SUPABASE_STORAGE_BUCKET && config.SUPABASE_SERVICE_ROLE_KEY
  ? almacenSupabase(config.SUPABASE_URL, config.SUPABASE_STORAGE_BUCKET, config.SUPABASE_SERVICE_ROLE_KEY) : undefined;
const app = crearAplicacion(db, {
  jwtSecret: config.JWT_SECRET, origenWeb: config.WEB_ORIGIN, perfil: config.SICTRAM_PERFIL, almacen,
  avisoConformidadHoras: config.AVISO_CONFORMIDAD_HORAS,
});

const servidor = app.listen(config.PORT, () => {
  console.log(`API de SICTRAM disponible en el puerto ${config.PORT}`);
});

for (const evento of ["SIGTERM", "SIGINT"] as const) {
  process.once(evento, () => { servidor.close(() => { void db.$disconnect(); }); });
}
