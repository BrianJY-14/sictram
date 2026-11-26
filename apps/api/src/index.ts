import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { z } from "zod";
import { PrismaClient } from "./generated/prisma/client.js";
import { crearAplicacion } from "./api/aplicacion.js";
import { almacenSupabase } from "./api/almacen-evidencias.js";
import { erpSimulado, geoRedSimulado, portalContratacionesSimulado, registroProveedoresSimulado } from "./api/puertos-simulados.js";
import { conexionPostgres } from "./postgres.js";

const entorno = Object.fromEntries(Object.entries(process.env).filter(([, valor]) => valor !== ""));

const config = z.object({
  DATABASE_URL: z.url(),
  JWT_SECRET: z.string().min(32),
  WEB_ORIGIN: z.url().default("http://localhost:3000"),
  SICTRAM_PERFIL: z.enum(["demo", "real"]).default("demo"),
  REGISTRO_PROVEEDORES_ADAPTADOR: z.literal("simulado").default("simulado"),
  PORTAL_CONTRATACIONES_ADAPTADOR: z.literal("simulado").default("simulado"),
  GEO_RED_ADAPTADOR: z.literal("simulado").default("simulado"),
  ERP_ADAPTADOR: z.literal("simulado").default("simulado"),
  ALMACEN_EVIDENCIAS_ADAPTADOR: z.enum(["simulado", "supabase"]).default("simulado"),
  RELOJ_DEMOSTRACION: z.enum(["true", "false"]).default("false"),
  SUPABASE_URL: z.url({ protocol: /^https$/ }).optional(),
  SUPABASE_STORAGE_BUCKET: z.string().optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().optional(),
  AVISO_CONFORMIDAD_HORAS: z.preprocess((v) => v === "" ? undefined : v, z.coerce.number().int().positive().optional()),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
}).parse(entorno, { reportInput: false });

const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: conexionPostgres(config.DATABASE_URL) }) });
let almacen;
if (config.ALMACEN_EVIDENCIAS_ADAPTADOR === "supabase") {
  const { SUPABASE_URL, SUPABASE_STORAGE_BUCKET, SUPABASE_SERVICE_ROLE_KEY } = config;
  if (!SUPABASE_URL || !SUPABASE_STORAGE_BUCKET || !SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error("Configure el proyecto, bucket privado y credencial del almacén Supabase.");
  }
  almacen = almacenSupabase(SUPABASE_URL, SUPABASE_STORAGE_BUCKET, SUPABASE_SERVICE_ROLE_KEY);
}
const app = crearAplicacion(db, {
  jwtSecret: config.JWT_SECRET, origenWeb: config.WEB_ORIGIN, perfil: config.SICTRAM_PERFIL, almacen,
  avisoConformidadHoras: config.AVISO_CONFORMIDAD_HORAS,
  relojDemostracion: config.RELOJ_DEMOSTRACION === "true",
  adaptadores: {
    registroProveedores: { simulado: registroProveedoresSimulado }[config.REGISTRO_PROVEEDORES_ADAPTADOR],
    portalContrataciones: { simulado: portalContratacionesSimulado }[config.PORTAL_CONTRATACIONES_ADAPTADOR],
    geoRed: { simulado: geoRedSimulado }[config.GEO_RED_ADAPTADOR],
    erp: { simulado: erpSimulado }[config.ERP_ADAPTADOR],
  },
});

const servidor = app.listen(config.PORT, () => {
  console.log(`API de SICTRAM disponible en el puerto ${config.PORT}`);
});

for (const evento of ["SIGTERM", "SIGINT"] as const) {
  process.once(evento, () => { servidor.close(() => { void db.$disconnect(); }); });
}
