import type { ObligacionProgramada, evaluarVerificacion } from "../../../api/src/dominio/verificacion";

export type Rol = "administracion_contrato" | "supervisor_campo" | "area_usuaria" | "contratista";
export const roles: Record<Rol, string> = {
  administracion_contrato: "Administración del contrato",
  supervisor_campo: "Supervisor de campo",
  area_usuaria: "Área usuaria",
  contratista: "Contratista",
};

export interface Usuario { id: string; nombre: string; rol: Rol; supervisorId?: string | null }
export interface Sesion { token: string; usuario: Usuario }
export interface Fuente {
  origen: string;
  modo: "simulado" | "real";
  estado?: "disponible" | "no_disponible" | "no_encontrado";
  verificado?: boolean;
  dato?: unknown;
}

interface Registro { id: string; cerradoEn?: string | null }
export interface Contrato extends Registro {
  numeroContrato: string;
  estado: string;
  montoVigente: string;
  montoPenalidadesAcumuladas: string;
  fechaInicio: string;
  fechaFin: string;
  objetoContrato?: string | null;
  zonaServicio?: string | null;
  contratista?: { razonSocial: string };
  _count?: { tramos: number };
}
export interface Tramo extends Registro {
  codigoTramoGIS: string;
  estadoOperativo: string;
  longitudMetros: string;
  coordenadaInicio: string;
  coordenadaFin: string;
  riesgoAlto: boolean | null;
  nombre?: string | null;
  riesgoCatalogado?: string | null;
  tipoTramo?: { materialTuberia: string; diametroPulgadas: string };
}
export interface Obligacion extends Registro {
  codigoObligacion: string;
  descripcionObligacion: string;
  hechoVerificable: string;
  criterioAceptacion: string;
}
export interface Supervisor extends Registro { nombres: string; estadoDisponibilidad: string }
export interface Asignacion {
  tramoId: string; supervisorId: string; riesgo: string; frecuencia: number; tramo: Tramo;
  fechasProgramadas?: string[] | null; obligacionIds?: string[] | null; ordenTrabajo?: string | null; motivoPriorizacion?: string | null;
}
export interface Programa extends Registro {
  codigoPrograma: string;
  estado: string;
  periodoEvaluado: string;
  fechaProgramacion: string;
  tramos: Asignacion[];
}
export interface VersionEvidencia extends Registro {
  numeroVersion: number;
  nombreArchivo: string;
  tipoEvidencia: string;
  fechaCaptura?: string | null;
  coordenadaGPS?: string | null;
  actividadEjecutada?: string | null;
  identificacionEjecutor?: string | null;
  hashArchivo: string;
  criterioVerificacion?: string | null;
  modoAlmacenamiento?: "simulado" | "real" | null;
}
export interface Evidencia extends Registro {
  codigoEvidencia: string;
  inspeccionId: string;
  subsanacionId?: string | null;
  estado: string;
  versiones: VersionEvidencia[];
  fuentesRevision?: Fuente[] | null;
}
export interface Acta extends Registro {
  numeroActa: string;
  estado: string;
  resultado?: string | null;
  fechaEmision?: string | null;
  hashDigital?: string | null;
}
export interface Inspeccion extends Registro {
  codigoInspeccion: string;
  programaId: string;
  supervisorId: string;
  estado: string;
  resultadoGlobal?: string | null;
  fechaHoraReal?: string | null;
  fechaProgramada?: string | null;
  ordenTrabajo?: string | null;
  criteriosProgramados?: ObligacionProgramada[] | null;
  resultadosVerificacion?: ReturnType<typeof evaluarVerificacion> | null;
  puntajeCumplimiento?: string | null;
  descripcionVerificacion?: string | null;
  coordenadaGPS?: string | null;
  flagOffline?: boolean;
  observacionRevisadaId?: string | null;
  inspeccionAnteriorId?: string | null;
  tramo: Tramo;
  obligaciones: Obligacion[];
  acta: Acta | null;
  evidencias: Evidencia[];
  observaciones: Observacion[];
}
export interface Subsanacion extends Registro {
  codigoSubsanacion: string;
  descripcionCorreccion: string;
  fechaPresentacion: string;
  estadoValidacion: string;
}
export interface Observacion extends Registro {
  codigoObservacion: string;
  descripcion: string;
  documentoAfectado: string;
  estado: string;
  fechaComunicacion?: string | null;
  plazoSubsanacion?: string | null;
  dependenciaComunicante: string;
  subsanaciones: Subsanacion[];
}
export interface Contraste { inspeccionId: string; obligacionId: string; ejecutado: string; cumple: boolean }
export interface Evaluacion extends Registro {
  codigoInforme: string;
  estadoInforme: string;
  resultadoEvaluacion?: string | null;
  periodoEvaluado: string;
  contrastes?: Contraste[] | null;
  actas?: { actaId: string }[];
  expedientes: Expediente[];
  conformidades: Conformidad[];
}
export interface Expediente extends Registro {
  codigoExpediente: string;
  estadoExpediente: string;
  montoSolicitado: string;
  fechaRecepcion: string;
  venceRevisionEn: string;
  avisoProximoVencimiento: boolean;
  plazoVencido: boolean;
  cantidadFolios: number;
  plazoSubsanacionHasta?: string | null;
}
export interface Conformidad extends Registro {
  codigoInforme: string;
  estado: string;
  fechaHoraEmision?: string | null;
  montoFinalAprobado?: string | null;
  resultado?: string | null;
  emisor?: { nombre: string } | null;
}
export interface Penalidad extends Registro {
  codigoPenalidad: string;
  tipoPenalidad: string;
  estado: string;
  montoCalculado?: string | null;
  montoPenalidad?: string | null;
  sustentoLegal?: string | null;
  fechaAplicacion?: string | null;
}
export interface IntencionErp { recursoId: string; estado: string; referencia: string; tipo: string; monto: string }
export interface Catalogos {
  tramos: Tramo[];
  obligaciones: Obligacion[];
  supervisores: Supervisor[];
  ejecutorTitular: { ruc: string; razonSocial: string };
  fuentes: { pladicop: Fuente; rnp: Fuente; gis: Fuente[] };
}
export interface Periodo {
  contrato: Contrato;
  periodo: string;
  programas: Programa[];
  inspecciones: Inspeccion[];
  evaluaciones: Evaluacion[];
  penalidades: Penalidad[];
  cobertura?: { mayorRiesgo: string[]; pendientesPeriodoAnterior: string[] };
  fuentes: { pladicop: Fuente; gis: Fuente[]; erp: Fuente & { dato: IntencionErp[] } };
}
export interface EventoHistorial {
  orden: string; entidad: string; entidadId: string; evento: string; autor: string; fecha: string;
  fechaEfectiva?: string | null; estadoAnterior?: string | null; estadoSiguiente?: string | null;
}

const expresiones: Record<string, string> = {
  enEjecucion: "En ejecución", riesgoDeVencimiento: "Riesgo de vencimiento",
  pendienteDeVerificacion: "Pendiente de verificación", operacionRestringida: "Operación restringida",
  enRevision: "En revisión", enValidacion: "En validación", pendienteDeEnvio: "Pendiente de envío",
  pendienteDeCorreccion: "Pendiente de corrección", enVerificacion: "En verificación",
  asociadaAInspeccion: "Asociada a inspección", enElaboracion: "En elaboración", enEvaluacion: "En evaluación",
  enReevaluacion: "En reevaluación", evaluacionFavorable: "Evaluación favorable", evaluacionDesfavorable: "Evaluación desfavorable",
  enRevisionDocumental: "En revisión documental", enEvaluacionTecnica: "En evaluación técnica",
  enSubsanacion: "En subsanación", pendienteDeReinspeccion: "Pendiente de reinspección",
  enEsperaDeInspeccion: "En espera de inspección", enPreparacion: "En preparación", enGarantia: "En garantía",
  registradaEnERP: "Registrada en el ERP", pendiente_de_confirmacion: "Pendiente de confirmación",
  enCalculo: "En cálculo", reabiertoPorVicioOculto: "Reabierto por vicio oculto",
  finalizacion: "Verificar resultado", plazoRevision: "Vencimiento de revisión",
  plazoSubsanacion: "Vencimiento de subsanación", plazoRequerimiento: "Vencimiento de requerimiento",
  plazoResponsabilidad: "Vencimiento de responsabilidad",
};

export function etiqueta(valor?: string | null): string {
  if (!valor) return "—";
  if (expresiones[valor]) return expresiones[valor];
  const texto = valor.replace(/_/g, " ").replace(/([a-záéíóú])([A-ZÁÉÍÓÚ])/g, "$1 $2");
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

export function fecha(valor?: string | null, hora = false): string {
  if (!valor) return "—";
  const dia = new Date(valor);
  if (Number.isNaN(dia.getTime())) return "—";
  const soloDia = /^\d{4}-\d{2}-\d{2}$/.test(valor) || /T00:00:00\.000Z$/.test(valor);
  return new Intl.DateTimeFormat("es-PE", {
    day: "2-digit", month: "short", year: "numeric", timeZone: soloDia ? "UTC" : "America/Lima",
    ...(hora ? { hour: "2-digit", minute: "2-digit" } : {}),
  }).format(dia);
}
export function soles(valor?: string | null): string {
  return valor != null && Number.isFinite(Number(valor))
    ? new Intl.NumberFormat("es-PE", { style: "currency", currency: "PEN" }).format(Number(valor)) : "—";
}
export function mes(iso: string): string {
  const valor = new Date(iso + "-01T12:00:00Z");
  return Number.isNaN(valor.getTime()) ? iso : etiqueta(new Intl.DateTimeFormat("es-PE", {
    month: "long", year: "numeric", timeZone: "UTC",
  }).format(valor));
}
