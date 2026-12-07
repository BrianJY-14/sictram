import type { Cuerpo } from "./api";
import type { Catalogos, Contrato, Contraste, Inspeccion, Periodo, Rol } from "./modelo";

export const ADMIN: Rol = "administracion_contrato";
export const CAMPO: Rol = "supervisor_campo";
export const AREA: Rol = "area_usuaria";
export const CONTRATISTA: Rol = "contratista";

export type TipoCampo = "text" | "textarea" | "number" | "datetime-local" | "select" | "multi" | "file" | "checkbox";
export interface Opcion { valor: string; etiqueta: string }
export interface Campo {
  nombre: string; etiqueta: string; tipo: TipoCampo;
  valor?: string | number | boolean;
  opciones?: readonly Opcion[];
  min?: number; max?: number; step?: string; patron?: string;
  opcional?: boolean; ayuda?: string;
}

export interface ContrasteEditable extends Contraste { codigo: string; tramo: string; hecho: string; criterio: string }
export interface AsignacionEditable {
  tramoId: string; supervisorId: string; frecuencia: number;
  fechasProgramadas: string[]; obligacionIds: string[]; ordenTrabajo?: string; motivoPriorizacion?: string;
}
export interface Accion {
  titulo: string;
  ruta?: string;
  metodo?: "POST" | "GET";
  descripcion?: string;
  campos?: readonly Campo[];
  fijo?: Cuerpo;
  transformar?: (cuerpo: Cuerpo) => Cuerpo;
  offline?: { inspeccionId: string; estadoLocal?: string };
  programa?: { catalogos: Catalogos; asignaciones: AsignacionEditable[]; contrato: Contrato; periodo: string; cobertura?: Periodo["cobertura"]; existentes?: Inspeccion[] };
  verificacion?: Pick<Inspeccion, "criteriosProgramados" | "resultadosVerificacion" | "descripcionVerificacion">;
  evidenciaAnexa?: Accion;
  contraste?: ContrasteEditable[];
  ubicacion?: boolean;
  descarga?: boolean;
  informe?: { contrato: string; periodo: string; codigo: string; monto: string; fecha: string; emisor: string; resultado: string };
}

export const accion = (titulo: string, ruta: string, campos?: readonly Campo[], opciones: Partial<Accion> = {}): Accion =>
  ({ titulo, ruta, campos, ...opciones });
export const texto = (nombre: string, etiqueta: string, valor?: string): Campo => ({ nombre, etiqueta, tipo: "text", valor });
export const parrafo = (nombre: string, etiqueta: string, valor?: string): Campo => ({ nombre, etiqueta, tipo: "textarea", valor });
export const numero = (nombre: string, etiqueta: string, valor?: number, min = 1): Campo =>
  ({ nombre, etiqueta, tipo: "number", min, valor });
export const moneda = (nombre: string, etiqueta: string, valor?: string): Campo =>
  ({ ...texto(nombre, etiqueta, valor), patron: "[0-9]+([.][0-9]{1,2})?", ayuda: "Importe en soles, por ejemplo 1200.50." });
export const seleccionar = (nombre: string, etiqueta: string, opciones: readonly Opcion[], valor?: string): Campo =>
  ({ nombre, etiqueta, opciones, valor, tipo: "select" });
export const opcion = (valor: string, etiqueta: string): Opcion => ({ valor, etiqueta });

export function horaLocal(valor?: string, dias = 0): string {
  const fecha = valor ? new Date(valor) : new Date();
  fecha.setDate(fecha.getDate() + dias);
  return new Date(fecha.getTime() - fecha.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}
export const instante = (nombre: string, etiqueta: string, valor = horaLocal()): Campo =>
  ({ nombre, etiqueta, valor, tipo: "datetime-local" });

export function capturarCampo(inspeccion: Inspeccion, evidenciaAnexa?: Accion): Accion {
  const [latitud, longitud] = inspeccion.coordenadaGPS?.split(",").map(Number) ?? [];
  const criterios = !!inspeccion.criteriosProgramados?.length;
  return accion(criterios ? "Registrar verificación en campo" : "Registrar trabajo de campo", `/inspecciones/${inspeccion.id}/terminarCaptura`, [
    instante("fechaHoraReal", "Fecha y hora en campo"),
    { ...numero("latitud", "Latitud", latitud, -90), max: 90, step: "any" },
    { ...numero("longitud", "Longitud", longitud, -180), max: 180, step: "any" },
    ...(criterios ? [parrafo("descripcionVerificacion", "Descripción de la visita y hallazgos", inspeccion.descripcionVerificacion ?? undefined)] : []),
  ], {
    ubicacion: true,
    descripcion: "Registra cuándo y dónde se realizó la verificación.",
    fijo: { sinConexion: false },
    verificacion: criterios ? inspeccion : undefined,
    evidenciaAnexa,
    offline: { inspeccionId: inspeccion.id, estadoLocal: "pendienteDeEnvio" },
  });
}

export function adjuntarEvidencia(inspeccion: Inspeccion, opciones: {
  ruc?: string; subsanacionId?: string; evidenciaId?: string; rol: Rol;
}): Accion {
  const { ruc, subsanacionId, evidenciaId, rol } = opciones;
  const criterios = inspeccion.criteriosProgramados?.flatMap((obligacion) => obligacion.criterios.map((criterio) =>
    opcion(`${obligacion.obligacionId}:${criterio.id}`, `${obligacion.codigo} · ${criterio.nombre}`))) ?? [];
  return accion(evidenciaId ? "Adjuntar nueva versión" : "Adjuntar evidencia",
    evidenciaId ? `/evidencias/${evidenciaId}/adjuntarNuevaVersion` : `/inspecciones/${inspeccion.id}/evidencias`,
    [
      { nombre: "archivo", etiqueta: "Archivo de evidencia", tipo: "file", ayuda: "Hasta 5 MiB por archivo." },
      instante("fechaCaptura", "Fecha y hora de captura", horaLocal(inspeccion.fechaHoraReal ?? undefined)),
      texto("coordenadaGPS", "Coordenadas de la evidencia", inspeccion.coordenadaGPS ?? undefined),
      texto("actividadEjecutada", "Actividad ejecutada"),
      texto("identificacionEjecutor", "RUC del ejecutor material", ruc),
      ...(criterios.length ? [{ ...seleccionar("criterioVerificacion", "Criterio respaldado", criterios), opcional: true }] : []),
    ], {
      descripcion: `Tramo ${inspeccion.tramo.codigoTramoGIS}. Identifique al ejecutor que realizó el trabajo.`,
      fijo: subsanacionId ? { subsanacionId } : undefined,
      offline: rol === CAMPO ? { inspeccionId: inspeccion.id } : undefined,
    });
}

export const hallazgo: Campo[] = [
  parrafo("descripcion", "Descripción del hallazgo"),
  texto("documentoAfectado", "Documento afectado"),
];

export const reloj = (entidad: string, entidadId: string): Accion => accion(
  "Adelantar reloj de demostración", "/demostracion/reloj", [numero("dias", "Días a adelantar", 8)], {
    descripcion: "El adelanto se aplica solo a este registro. La siguiente consulta verifica sus vencimientos.",
    fijo: { entidad, entidadId },
  },
);
