export interface AlcancePeriodo {
  readonly contratoId: string;
  readonly periodo: string;
}

export function delPeriodo(documento: AlcancePeriodo, alcance?: AlcancePeriodo): boolean {
  return !!alcance && documento.contratoId === alcance.contratoId && documento.periodo === alcance.periodo;
}

export interface InspeccionRegistrada extends AlcancePeriodo {
  readonly id: string;
  readonly estado: string;
  readonly registradaEn?: Date;
  readonly observacionRevisadaId?: string;
}

export function estaRegistrada(inspeccion: InspeccionRegistrada): boolean {
  return (inspeccion.estado === "Registrada conforme" || inspeccion.estado === "Registrada con hallazgos")
    && !!inspeccion.registradaEn && Number.isFinite(inspeccion.registradaEn.getTime());
}

export interface AlcanceObservado {
  readonly observacionId: string;
  readonly inspeccionOriginalId: string;
}

export function reinspeccionDelAlcance(inspeccion?: InspeccionRegistrada, alcance?: AlcanceObservado): boolean {
  return !!inspeccion && !!alcance && estaRegistrada(inspeccion)
    && inspeccion.id !== alcance.inspeccionOriginalId
    && inspeccion.observacionRevisadaId === alcance.observacionId;
}

export interface Reloj {
  readonly ahora?: Date;
  readonly vence?: Date;
}

export function vencido(reloj?: Reloj): boolean {
  return !!reloj?.ahora && !!reloj.vence && reloj.ahora.getTime() >= reloj.vence.getTime();
}

export function vigente(reloj?: Reloj): boolean {
  return !!reloj?.ahora && !!reloj.vence && reloj.ahora.getTime() < reloj.vence.getTime();
}

export function textoPresente(texto?: string | null): boolean {
  return !!texto?.trim();
}
