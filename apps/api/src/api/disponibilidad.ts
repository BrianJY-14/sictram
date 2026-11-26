import type { ConsultaExterna, ModoPuerto, OrigenExterno } from "../dominio/puertos.js";

export async function consultarPuerto<T>(
  origen: OrigenExterno, consultar: () => Promise<ConsultaExterna<T>>, modo: ModoPuerto = "simulado",
): Promise<ConsultaExterna<T>> {
  const faltaRespuesta: ConsultaExterna<T> = { origen, modo, estado: "no_disponible" };
  let temporizador: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      Promise.resolve().then(consultar),
      new Promise<ConsultaExterna<T>>((resolver) => { temporizador = setTimeout(() => resolver(faltaRespuesta), 1500); }),
    ]);
  } catch {
    return faltaRespuesta;
  } finally {
    clearTimeout(temporizador);
  }
}
