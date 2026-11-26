export interface MontosPenalidades {
  readonly montoVigente: bigint;
  readonly acumuladoAplicado: bigint;
  readonly montoCalculado?: bigint;
}

export function saldoDelTope(montos?: MontosPenalidades): bigint | undefined {
  if (!montos || montos.montoVigente < 0n || montos.acumuladoAplicado < 0n) {
    return undefined;
  }

  // Los enteros representan céntimos. Se toma el mayor importe que cabe bajo el 10 %.
  const tope = montos.montoVigente / 10n;
  return montos.acumuladoAplicado <= tope ? tope - montos.acumuladoAplicado : undefined;
}

export function montoAplicable(montos?: MontosPenalidades): bigint | undefined {
  const saldo = saldoDelTope(montos);
  const calculado = montos?.montoCalculado;
  if (saldo === undefined || saldo <= 0n || calculado === undefined || calculado <= 0n) {
    return undefined;
  }

  return calculado < saldo ? calculado : saldo;
}

export function calcularMonto(montoBase: bigint, plazo: bigint) {
  if (montoBase < 0n || plazo <= 0n) {
    throw new RangeError("Art. 120.1 del reglamento: monto y plazo de cálculo inválidos.");
  }

  // 0.10 × monto / (0.40 × plazo). La fracción conserva precisión para el cálculo.
  return { numerador: montoBase, denominador: 4n * plazo };
}
