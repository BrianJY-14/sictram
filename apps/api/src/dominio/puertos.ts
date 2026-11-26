export type OrigenExterno = "RNP" | "Pladicop" | "GIS" | "ERP" | "Almacén de evidencias";
export type ModoPuerto = "simulado" | "real";

export type ConsultaExterna<T> = Readonly<{
  origen: OrigenExterno;
  modo: ModoPuerto;
}> & (
  | Readonly<{ estado: "disponible"; dato: T }>
  | Readonly<{ estado: "no_encontrado" | "no_disponible" }>
);

export interface RegistroProveedor {
  readonly ruc: string;
  readonly razonSocial: string;
  readonly vigenteDesde: string;
  readonly vigenteHasta: string;
  readonly impedido: boolean;
}

export interface RegistroProveedoresPort {
  consultar(ruc: string): Promise<ConsultaExterna<RegistroProveedor>>;
}

export interface ContratoExterno {
  readonly numero: string;
  readonly objeto: string;
  readonly rucContratista: string;
  readonly fechaInicio: string;
  readonly fechaFin: string;
  readonly montoAdjudicado: string;
  readonly montoVigente: string;
  readonly periodos: readonly string[];
}

export interface PortalContratacionesPort {
  consultarContrato(numero: string): Promise<ConsultaExterna<ContratoExterno>>;
}

export interface PuntoGeo {
  readonly latitud: number;
  readonly longitud: number;
}

export interface TramoExterno {
  readonly codigo: string;
  readonly coordenadaInicio: string;
  readonly coordenadaFin: string;
  readonly puntoDentro?: boolean;
}

export interface GeoRedPort {
  consultarTramo(codigo: string, punto?: PuntoGeo): Promise<ConsultaExterna<TramoExterno>>;
}

export interface IntencionErp {
  readonly recursoId: string;
  readonly tipo: "descuento" | "devengado";
  readonly monto: string;
  readonly referencia: string;
  readonly estado: "pendiente_de_confirmacion";
}

export interface ErpPort {
  prepararIntencion(datos: Omit<IntencionErp, "estado" | "referencia">): Promise<ConsultaExterna<IntencionErp>>;
}

export interface AlmacenEvidenciasPort {
  readonly modo: ModoPuerto;
  guardar(clave: string, contenido: Uint8Array<ArrayBuffer>, mime: string): Promise<void>;
  firmar(clave: string, segundos: number): Promise<string>;
}

export interface PuertosExternos {
  readonly registroProveedores: RegistroProveedoresPort;
  readonly portalContrataciones: PortalContratacionesPort;
  readonly geoRed: GeoRedPort;
  readonly erp: ErpPort;
  readonly almacenEvidencias: AlmacenEvidenciasPort;
}

export function proveedorHabilitado(registro: ConsultaExterna<RegistroProveedor>, fecha: Date): boolean {
  if (registro.estado !== "disponible" || registro.dato.impedido || !Number.isFinite(fecha.getTime())) return false;
  const dia = new Date(fecha.getTime() - 5 * 3_600_000).toISOString().slice(0, 10);
  return dia >= registro.dato.vigenteDesde && dia <= registro.dato.vigenteHasta;
}
