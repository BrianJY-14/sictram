export type CriterioVerificacion = {
  id: string;
  nombre: string;
  peso: number;
  critico: boolean;
  medicion?: { unidad: string; minimo?: number; maximo?: number; entero?: boolean };
};

export type ParametrosVerificacion = {
  version: string;
  umbral: number;
  criterios: CriterioVerificacion[];
};

export type ObligacionProgramada = ParametrosVerificacion & {
  obligacionId: string;
  codigo: string;
};

export interface MedicionCampo {
  criterioId: string;
  valor: number | boolean;
  nota?: string;
}

export function evaluarVerificacion(parametros: ObligacionProgramada[], mediciones: MedicionCampo[]) {
  const respuestas = new Map(mediciones.map((item) => [item.criterioId, item]));
  const obligaciones = parametros.map((obligacion) => {
    const criterios = obligacion.criterios.map((criterio) => {
      const criterioId = `${obligacion.obligacionId}:${criterio.id}`;
      const respuesta = respuestas.get(criterioId);
      const valor = respuesta?.valor;
      const medicion = criterio.medicion;
      const valido = medicion
        ? typeof valor === "number" && Number.isFinite(valor) && valor >= 0 &&
          (!medicion.entero || Number.isInteger(valor)) && (medicion.unidad !== "%" || valor <= 100)
        : typeof valor === "boolean";
      const cumple = valido && (medicion && typeof valor === "number"
        ? (medicion.minimo === undefined || valor >= medicion.minimo) && (medicion.maximo === undefined || valor <= medicion.maximo)
        : valor === true);
      return { ...criterio, criterioId, valor: valor ?? null, nota: respuesta?.nota ?? "", valido, cumple };
    });
    const puntaje = criterios.reduce((total, criterio) => total + (criterio.cumple ? criterio.peso : 0), 0);
    return { obligacionId: obligacion.obligacionId, codigo: obligacion.codigo, version: obligacion.version,
      umbral: obligacion.umbral, puntaje, criterios };
  });
  const criterios = obligaciones.flatMap((item) => item.criterios);
  const completa = criterios.length === mediciones.length && criterios.every((criterio) => criterio.valido);
  const puntaje = obligaciones.length
    ? Number((obligaciones.reduce((total, item) => total + item.puntaje, 0) / obligaciones.length).toFixed(2))
    : 0;
  return { obligaciones, completa, puntaje, hallazgos: criterios.some((criterio) => !criterio.cumple),
    critico: criterios.some((criterio) => criterio.valido && !criterio.cumple && criterio.critico),
    faltaNota: criterios.some((criterio) => criterio.valido && !criterio.cumple && !criterio.nota.trim()) };
}
