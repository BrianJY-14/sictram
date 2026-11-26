const secciones: Record<string, number> = {
  Contrato: 1, TramoRed: 2, Supervisor: 3, ProgramaSupervision: 4, ExpedienteValorizacion: 5,
  InspeccionCampo: 6, EvidenciaDigital: 7, ActaVerificacion: 8, InformeEvaluacionServicio: 9,
  Observacion: 10, Subsanacion: 11, PenalidadContractual: 12, InformeConformidad: 13,
};

export function codigoRegla(mensaje: string): string | undefined {
  const regla = mensaje.match(/\b(?:RNF?|RF)-\d{2}\b/);
  if (regla) return regla[0];
  const articulo = mensaje.match(/\bart\.\s*(\d+(?:\.\d+)?)(?:\s+lit\.\s*([a-z]))?/i);
  if (articulo) return "ART-" + articulo[1] + (articulo[2] ? "-" + articulo[2].toUpperCase() : "");
  const invariante = mensaje.match(/\binvariante\s+(\d+)/i);
  return invariante ? "INV-" + invariante[1] : undefined;
}

export function reglaDeMaquina(nombre: string): string {
  return "MODELO-" + nombre.replace(/([a-z])([A-Z])/g, "$1-$2").toUpperCase();
}

export function mensajeDeMaquina(nombre: string, evento: string, estado: string, permitidos: readonly string[]): string {
  const regla = permitidos.length ? `${evento} parte de ${permitidos.map((origen) => `«${origen}»`).join(", ")}.`
    : `Este objeto carece de una transición para ${evento}.`;
  return `Modelo de estados vigente, sección ${secciones[nombre]} (${nombre}): ${regla} Estado actual «${estado}».`;
}
