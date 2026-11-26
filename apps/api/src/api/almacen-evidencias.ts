import { z } from "zod";
import { ErrorApi, exigir } from "./comun.js";

export interface AlmacenEvidencias {
  guardar(clave: string, contenido: Uint8Array<ArrayBuffer>, mime: string): Promise<void>;
  firmar(clave: string, segundos: number): Promise<string>;
}

export function almacenSupabase(proyecto: string, bucket: string, secreto: string): AlmacenEvidencias {
  const api = new URL("/storage/v1", proyecto);
  const ruta = (clave: string) => [bucket, ...clave.split("/")].map(encodeURIComponent).join("/");
  const headers = { apikey: secreto, Authorization: `Bearer ${secreto}` };

  async function pedir(path: string, opciones: RequestInit) {
    try {
      return await fetch(api.href + path, {
        ...opciones, headers: { ...headers, ...opciones.headers }, redirect: "error",
        signal: AbortSignal.timeout(7_000),
      });
    } catch {
      throw new ErrorApi(503, "El almacenamiento de evidencias no respondió.");
    }
  }

  return {
    async guardar(clave, contenido, mime) {
      const respuesta = await pedir(`/object/${ruta(clave)}`, {
        method: "POST", body: contenido, headers: { "Content-Type": mime, "x-upsert": "false" },
      });
      if (respuesta.ok || respuesta.status === 409) return;
      const error = await respuesta.json().catch(() => undefined);
      // Algunas versiones de Storage representan el objeto duplicado como 400 con statusCode 409.
      if (error?.statusCode === "409" || error?.statusCode === 409 || error?.error === "Duplicate") return;
      throw new ErrorApi(503, "El almacenamiento no pudo guardar la evidencia.");
    },
    async firmar(clave, segundos) {
      const respuesta = await pedir(`/object/sign/${ruta(clave)}`, {
        method: "POST", body: JSON.stringify({ expiresIn: segundos }), headers: { "Content-Type": "application/json" },
      });
      exigir(respuesta.ok, 503, "No se pudo habilitar la descarga de la evidencia.");
      const datos = z.object({ signedURL: z.string().startsWith("/object/sign/") }).safeParse(await respuesta.json());
      exigir(datos.success, 503, "El almacenamiento devolvió una descarga inválida.");
      return api.href + datos.data.signedURL;
    },
  };
}
