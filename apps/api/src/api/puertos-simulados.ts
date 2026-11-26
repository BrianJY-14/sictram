import type {
  ConsultaExterna, ContratoExterno, ErpPort, GeoRedPort, OrigenExterno,
  PortalContratacionesPort, RegistroProveedor, RegistroProveedoresPort, TramoExterno,
} from "../dominio/puertos.js";

const proveedores = new Map<string, RegistroProveedor>([
  ["20900000002", { ruc: "20900000002", razonSocial: "Mantenimiento de Redes Demo S.A.C.", vigenteDesde: "2020-01-01", vigenteHasta: "2099-12-31", impedido: false }],
  ["20900000013", { ruc: "20900000013", razonSocial: "Subcontratista Demo Vigente", vigenteDesde: "2020-01-01", vigenteHasta: "2099-12-31", impedido: false }],
  ["20900000024", { ruc: "20900000024", razonSocial: "Subcontratista Demo Vencido", vigenteDesde: "2020-01-01", vigenteHasta: "2024-12-31", impedido: false }],
  ["20900000035", { ruc: "20900000035", razonSocial: "Subcontratista Demo Impedido", vigenteDesde: "2020-01-01", vigenteHasta: "2099-12-31", impedido: true }],
]);

const contratos = new Map<string, ContratoExterno>([
  ["SICTRAM-DEMO-001", {
    numero: "SICTRAM-DEMO-001", objeto: "Mantenimiento preventivo de red de demostración", rucContratista: "20900000002",
    fechaInicio: "2026-11-01", fechaFin: "2027-01-31", montoAdjudicado: "120000.00", montoVigente: "120000.00",
    periodos: ["2026-11", "2026-12", "2027-01"],
  }],
  ["SICTRAM-DEMO-002", {
    numero: "SICTRAM-DEMO-002", objeto: "Conservación de red secundaria de demostración", rucContratista: "20900000002",
    fechaInicio: "2026-11-01", fechaFin: "2027-01-31", montoAdjudicado: "24000.00", montoVigente: "24000.00",
    periodos: ["2026-11", "2026-12", "2027-01"],
  }],
]);

const tramos = new Map<string, TramoExterno>([
  ["GIS-DEMO-001", { codigo: "GIS-DEMO-001", coordenadaInicio: "-12.12000,-77.02000", coordenadaFin: "-12.12100,-77.02000" }],
]);

function consultar<T>(origen: OrigenExterno, dato?: T): ConsultaExterna<T> {
  return dato === undefined ? { origen, modo: "simulado", estado: "no_encontrado" }
    : { origen, modo: "simulado", estado: "disponible", dato };
}

export const registroProveedoresSimulado: RegistroProveedoresPort = {
  async consultar(ruc) {
    return consultar("RNP", proveedores.get(ruc));
  },
};

export const portalContratacionesSimulado: PortalContratacionesPort = {
  async consultarContrato(numero) {
    return consultar("Pladicop", contratos.get(numero));
  },
};

export const geoRedSimulado: GeoRedPort = {
  async consultarTramo(codigo, punto) {
    const tramo = tramos.get(codigo);
    if (!tramo || !punto) return consultar("GIS", tramo);
    // Área de comprobación del tramo ficticio. El GIS operativo suministrará su geometría.
    const puntoDentro = punto.latitud >= -12.12102 && punto.latitud <= -12.11998
      && punto.longitud >= -77.02002 && punto.longitud <= -77.01998;
    return consultar("GIS", { ...tramo, puntoDentro });
  },
};

export const erpSimulado: ErpPort = {
  async prepararIntencion(datos) {
    return consultar("ERP", {
      ...datos, estado: "pendiente_de_confirmacion", referencia: `ERP-SIM-${datos.tipo}-${datos.recursoId}`,
    });
  },
};
