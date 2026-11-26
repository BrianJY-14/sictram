const API = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000").replace(/\/$/, "");
const BASE = API.endsWith("/api/v1") ? API : API + "/api/v1";
export type Cuerpo = Record<string, unknown>;

export class ErrorSolicitud extends Error {
  constructor(readonly estado: number, readonly codigo: string, mensaje: string, readonly datos?: unknown) { super(mensaje); }
}

export function enlaceArchivo(url: string): string {
  if (url.startsWith("/api/v1/archivos-simulados/")) return new URL(url, BASE).href;
  const externa = new URL(url);
  if (externa.protocol !== "https:") throw new Error("La descarga requiere una dirección HTTPS.");
  return externa.href;
}

export async function solicitar<T>(ruta: string, opciones: {
  token?: string; cuerpo?: Cuerpo; clave?: string; signal?: AbortSignal;
} = {}): Promise<T> {
  const headers: Record<string, string> = {};
  if (opciones.token) headers.Authorization = `Bearer ${opciones.token}`;
  if (opciones.cuerpo) headers["Content-Type"] = "application/json";
  if (opciones.clave) headers["Idempotency-Key"] = opciones.clave;
  const respuesta = await fetch(BASE + ruta, {
    method: opciones.cuerpo ? "POST" : "GET", headers,
    body: opciones.cuerpo ? JSON.stringify(opciones.cuerpo) : undefined,
    cache: "no-store", signal: opciones.signal,
  });
  const json = await respuesta.json().catch(() => undefined);
  if (!respuesta.ok) throw new ErrorSolicitud(respuesta.status, json?.codigo ?? `HTTP-${respuesta.status}`,
    json?.mensaje ?? (respuesta.status >= 500 ? "El servidor está iniciando o no está disponible." : "La solicitud no pudo completarse."), json?.datos);
  if (json === undefined) throw new ErrorSolicitud(502, "HTTP-502", "El servidor todavía no devolvió datos.");
  return json as T;
}

export async function consultar<T>(ruta: string, token: string, signal?: AbortSignal): Promise<T> {
  const fin = Date.now() + 90_000;
  for (let intento = 0; ; intento++) {
    try {
      const timeout = AbortSignal.timeout(Math.min(Math.max(1, fin - Date.now()), 65_000));
      return await solicitar<T>(ruta, { token, signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
    } catch (error) {
      if (signal?.aborted || !navigator.onLine || Date.now() >= fin || intento >= 3) throw error;
      if (error instanceof ErrorSolicitud && error.estado < 500) throw error;
      await new Promise((resolve) => setTimeout(resolve, 2500 + 1500 * intento));
    }
  }
}
