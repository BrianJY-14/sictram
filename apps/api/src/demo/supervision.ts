import type { CriterioVerificacion, ParametrosVerificacion } from "../dominio/verificacion.js";

type Riesgo = "alto" | "medio" | "bajo";
type Estado = "enEjecucion" | "finalizado" | "suscrito";
type DatosContrato = [string, string, string, string, string, string, Estado, string,
  [string, Riesgo, boolean?][], string[]];

const catalogo: DatosContrato[] = [
  ["001", "Mantenimiento de redes de alcantarillado en la Zona Norte", "Mantenimiento de Redes Demo S.A.C.", "Norte",
    "2026-11-01", "2027-01-31", "enEjecucion", "PVC",
    [["Colector secundario A", "alto"], ["Red secundaria B", "medio", true], ["Red secundaria C", "bajo"]],
    ["Limpieza preventiva de colectores", "Reparación de tubería", "Desatoro y verificación de flujo"]],
  ["002", "Mantenimiento de redes de agua potable en la Zona Centro", "AquaServ Demo S.A.C.", "Centro",
    "2026-09-15", "2027-03-14", "enEjecucion", "HDPE",
    [["Red matriz A", "alto"], ["Red secundaria B", "bajo"], ["Red secundaria C", "medio"], ["Red de distribución D", "bajo"], ["Red de distribución E", "bajo"]],
    ["Reparación de fugas", "Mantenimiento de válvulas", "Limpieza de tuberías"]],
  ["003", "Reparación de redes de alcantarillado en la Zona Este", "Servicios Hidráulicos Demo S.A.", "Este",
    "2026-10-01", "2027-09-30", "enEjecucion", "PVC", [["Colector principal A", "medio", true], ["Red secundaria B", "bajo"]],
    ["Reparación de colectores", "Rehabilitación de tuberías"]],
  ["004", "Mantenimiento de redes de distribución de agua potable en la Zona Sur", "Operaciones de Agua Demo S.A.C.", "Sur",
    "2026-07-01", "2027-12-31", "enEjecucion", "HDPE", [["Red de distribución A", "bajo"], ["Red de distribución B", "medio"], ["Red matriz C", "bajo"]],
    ["Mantenimiento de válvulas", "Prueba de funcionamiento", "Reparación de fugas"]],
  ["005", "Mantenimiento preventivo de redes de alcantarillado en la Zona Centro", "Redes Urbanas Demo S.A.C.", "Centro",
    "2026-01-01", "2026-10-31", "finalizado", "PVC", [["Colector A", "bajo"], ["Colector B", "medio"]], ["Limpieza de colectores"]],
  ["006", "Reparación de redes de agua potable en la Zona Norte", "Aguas del Norte Demo S.A.C.", "Norte",
    "2027-02-01", "2027-12-31", "suscrito", "HDPE", [["Red secundaria A", "alto"], ["Red secundaria B", "bajo"]],
    ["Reparación de tubería", "Prueba de estanqueidad"]],
];

function parametros(actividad: string): ParametrosVerificacion {
  const criterio = (id: string, nombre: string, peso: number, critico = false,
    medicion?: CriterioVerificacion["medicion"]): CriterioVerificacion => ({ id, nombre, peso, critico, ...(medicion ? { medicion } : {}) });
  const unidades = { unidad: "unidad(es)", minimo: 1, entero: true };
  const criterios = actividad.toLowerCase().includes("limpieza de colectores") || actividad === "Limpieza preventiva de colectores"
    ? [
      criterio("C1", "Longitud de colector limpiada", 30, true, { unidad: "m", minimo: 100 }),
      criterio("C2", "Sedimentos remanentes", 25, false, { unidad: "%", maximo: 5 }),
      criterio("C3", "Restablecimiento del flujo", 20, true),
      criterio("C4", "Estado final de los buzones", 15),
      criterio("C5", "Condiciones de seguridad", 10, true),
    ]
    : actividad.toLowerCase().includes("válvulas")
      ? [criterio("C1", "Válvulas atendidas", 35, true, unidades), criterio("C2", "Accionamiento", 30, true),
        criterio("C3", "Estanqueidad visible", 20, true), criterio("C4", "Seguridad del trabajo", 15, true)]
      : [criterio("C1", "Intervenciones verificadas", 30, true, unidades), criterio("C2", "Ejecución de la actividad", 30, true),
        criterio("C3", "Resultado funcional", 25, true), criterio("C4", "Condición final y seguridad", 15, true)];
  return { version: "DEMO-1", umbral: 85, criterios };
}

export const contratosDemoSupervision = catalogo.map(([n, objeto, empresa, zona, inicio, fin, estado, material, activos, actividades]) => ({
  numero: `SICTRAM-CTR-${n}`, objeto, empresa, zona, inicio, fin, estado, material,
  ruc: n === "001" ? "20900000002" : `20900001${n}`,
  tramos: activos.map(([nombre, riesgo, pendiente], i) => {
    const latitud = -12.12 - (Number(n) - 1) * 0.01 - i * 0.002;
    return { codigo: `GIS-${n}-${String(i + 1).padStart(2, "0")}`, nombre, riesgo,
      pendiente: !!pendiente, diametro: i % 2 ? 6 : 8, longitud: 110 - i * 12,
      coordenadaInicio: `${latitud.toFixed(5)},-77.02000`,
      coordenadaFin: `${(latitud - 0.001).toFixed(5)},-77.02000` };
  }),
  obligaciones: actividades.map((actividad, i) => ({
    codigo: `OBL-${n}-${i + 1}`, actividad, parametros: parametros(actividad),
  })),
}));
