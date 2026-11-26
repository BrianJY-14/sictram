import type { Cuerpo } from "./api";

export interface ComandoLocal {
  clave: string; usuarioId: string; ruta: string; cuerpo: Cuerpo; titulo: string; creado: number;
  inspeccionId?: string; estadoLocal?: string;
}

let apertura: Promise<IDBDatabase> | undefined;
function abrir() {
  if (!apertura) {
    apertura = new Promise<IDBDatabase>((resolver, rechazar) => {
      if (!globalThis.indexedDB) { rechazar(new Error("El navegador no ofrece almacenamiento sin conexión.")); return; }
      const solicitud = indexedDB.open("sictram-campo", 1);
      solicitud.onupgradeneeded = () => {
        const comandos = solicitud.result.createObjectStore("comandos", { keyPath: "clave" });
        comandos.createIndex("usuarioId", "usuarioId");
        solicitud.result.createObjectStore("periodos", { keyPath: "clave" });
      };
      solicitud.onsuccess = () => resolver(solicitud.result);
      solicitud.onerror = () => rechazar(solicitud.error ?? new Error("No se pudo abrir el almacenamiento local."));
    });
    apertura.catch(() => { apertura = undefined; });
  }
  return apertura;
}

async function ejecutar<T>(
  tabla: "comandos" | "periodos", modo: IDBTransactionMode, operacion: (tabla: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const base = await abrir();
  return new Promise((resolver, rechazar) => {
    const tx = base.transaction(tabla, modo);
    const resultado = operacion(tx.objectStore(tabla));
    tx.oncomplete = () => resolver(resultado.result);
    tx.onabort = () => rechazar(tx.error ?? resultado.error ?? new Error("No se pudo conservar el registro sin conexión."));
  });
}

export async function pendiente(comando: ComandoLocal) {
  await ejecutar("comandos", "readwrite", (tabla) => tabla.put(comando));
}

export async function pendientes(usuarioId: string): Promise<ComandoLocal[]> {
  const registros = await ejecutar<ComandoLocal[]>("comandos", "readonly", (tabla) => tabla.index("usuarioId").getAll(usuarioId));
  return registros.sort((a, b) => a.creado - b.creado || a.clave.localeCompare(b.clave));
}

export async function enviado(clave: string) {
  await ejecutar("comandos", "readwrite", (tabla) => tabla.delete(clave));
}

export async function guardarInstantanea<T>(clave: string, valor: T) {
  await ejecutar("periodos", "readwrite", (tabla) => tabla.put({ clave, valor }));
}

export async function leerInstantanea<T>(clave: string): Promise<T | undefined> {
  const registro = await ejecutar<{ valor: T } | undefined>("periodos", "readonly", (tabla) => tabla.get(clave));
  return registro?.valor;
}

export async function conBloqueoDeEnvio<T>(usuarioId: string, ejecutar: () => Promise<T>): Promise<T> {
  if (navigator.locks) return navigator.locks.request("sictram:envio:" + usuarioId, ejecutar);
  return ejecutar();
}
