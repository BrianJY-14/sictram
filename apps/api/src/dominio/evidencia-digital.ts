import { textoPresente } from "./hechos.js";
import { actividad, accion, entry, finalizacion, FIN, INICIO, type Maquina, operacion } from "./motor.js";
import { proveedorHabilitado, type RegistroProveedoresPort } from "./puertos.js";

export interface VersionEvidencia {
  readonly evidenciaId: string;
  readonly numeroVersion: number;
  readonly claveAlmacenamiento: string;
  readonly hashArchivo: string;
}

export interface ContextoEvidencia {
  readonly evidenciaId?: string;
  readonly versiones?: readonly VersionEvidencia[];
  readonly nuevaVersion?: VersionEvidencia;
  readonly fechaCaptura?: Date;
  readonly tramoId?: string;
  readonly actividadEjecutada?: string;
  readonly identificacionEjecutor?: string;
  readonly ubicacionVerificada?: boolean;
  readonly ejecutor?: Readonly<{ tipo: "contratista" }>
    | Readonly<{ tipo: "subcontratista"; autorizado: boolean; vigente: boolean }>;
}

export const mensajeVersion = "RNF-07 e invariante 7: toda corrección debe anexar una versión nueva y conservar los archivos y hashes anteriores.";
export const mensajeRnp = "RN-04 — el subcontratista requiere autorización e inscripción vigente y habilitada en el RNP. Art. 29.2 de la Ley 32069 y art. 22.2 del reglamento.";

export async function verificarRnp(
  puerto: RegistroProveedoresPort, ruc: string, fechaCaptura: Date, fechaValidacion = fechaCaptura,
) {
  const registro = await puerto.consultar(ruc);
  return { registro, vigente: proveedorHabilitado(registro, fechaCaptura) && proveedorHabilitado(registro, fechaValidacion) };
}

export function anexarVersion(
  evidenciaId: string, anteriores: readonly VersionEvidencia[], nueva: VersionEvidencia,
): readonly VersionEvidencia[] | undefined {
  const mayor = anteriores.reduce((max, version) => Math.max(max, version.numeroVersion), 0);
  if (nueva.evidenciaId !== evidenciaId || nueva.numeroVersion !== mayor + 1
    || !textoPresente(nueva.claveAlmacenamiento) || !textoPresente(nueva.hashArchivo)
    || anteriores.some((version) => version.evidenciaId !== evidenciaId
      || version.claveAlmacenamiento === nueva.claveAlmacenamiento)) {
    return undefined;
  }
  return [...anteriores, nueva];
}

export function revisarEvidencia(c: Readonly<ContextoEvidencia>): boolean {
  const ejecutor = c.ejecutor;
  return !!c.fechaCaptura && Number.isFinite(c.fechaCaptura.getTime())
    && textoPresente(c.tramoId) && textoPresente(c.actividadEjecutada)
    && c.ubicacionVerificada !== false
    && textoPresente(c.identificacionEjecutor)
    && !!ejecutor
    && (ejecutor.tipo === "contratista" || (ejecutor.autorizado && ejecutor.vigente));
}

export const evidenciaDigital: Maquina<ContextoEvidencia> = {
  nombre: "EvidenciaDigital",
  estados: {
    Capturada: [entry("registrarMetadatos")],
    Cargada: [entry("guardarArchivo")],
    "En validación": [actividad("revisarEvidencia")],
    Validada: [entry("sellarHash")],
    Observada: [entry("registrarDeficiencia")],
    "Asociada a inspección": [entry("vincularActa")],
  },
  transiciones: [
    { desde: INICIO, evento: operacion("capturarArchivo"), hasta: "Capturada" },
    { desde: "Capturada", evento: operacion("adjuntarArchivo"), hasta: "Cargada" },
    { desde: "Cargada", evento: operacion("validarEvidencia"), hasta: "En validación" },
    { desde: "En validación", evento: finalizacion, hasta: "Validada", guarda: {
      condicion: "RN-03 y RN-04 conformes",
      rechazo: "RN-03 y RN-04: la evidencia requiere fecha, tramo, actividad y ejecutor habilitado.",
      cumple: revisarEvidencia,
    } },
    { desde: "En validación", evento: finalizacion, hasta: "Observada", guarda: {
      condicion: "datos incompletos o ejecutor inválido",
      rechazo: "RN-03 y RN-04: no se encontraron deficiencias de evidencia.",
      cumple: (c) => !revisarEvidencia(c),
    } },
    { desde: "Observada", evento: operacion("adjuntarNuevaVersion"), hasta: "Cargada", guarda: {
      condicion: "conserva la versión anterior",
      rechazo: mensajeVersion,
      cumple: ({ evidenciaId, versiones, nuevaVersion }) => !!evidenciaId && !!versiones?.length
        && !!nuevaVersion && !!anexarVersion(evidenciaId, versiones, nuevaVersion),
    }, efectos: ({ nuevaVersion }) => [accion("adjuntarNuevaVersion", { version: nuevaVersion })] },
    { desde: "Validada", evento: operacion("vincularInspeccion"), hasta: "Asociada a inspección" },
    { desde: "Asociada a inspección", evento: operacion("conservarTrazabilidad"), hasta: FIN },
  ],
  rechazo: (_estado, evento) => evento.nombre === "adjuntarNuevaVersion" ? mensajeVersion : undefined,
};
