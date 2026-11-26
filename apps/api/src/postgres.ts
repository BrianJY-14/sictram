import { fileURLToPath } from "node:url";

export function conexionPostgres(cadenaConexion: string): string {
  if (!URL.canParse(cadenaConexion)) return cadenaConexion;

  const url = new URL(cadenaConexion);
  if (!url.hostname.endsWith(".pooler.supabase.com")) return cadenaConexion;

  const certificado = fileURLToPath(new URL("../certificados/supabase-ca.crt", import.meta.url));
  url.searchParams.set("sslmode", "verify-full");
  url.searchParams.set("sslrootcert", certificado);
  return url.toString();
}
