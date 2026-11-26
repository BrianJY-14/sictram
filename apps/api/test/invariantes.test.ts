import assert from "node:assert/strict";
import { test } from "node:test";
import {
  actaVerificacion, after, contrato, evidenciaDigital, expedienteValorizacion, finalizacion,
  FIN, INICIO, informeConformidad, informeEvaluacionServicio, inspeccionCampo, observacion,
  operacion, penalidadContractual, programaSupervision, type Estado, type Resultado, senal,
  subsanacion, transicionar,
} from "../src/dominio/index.js";
import { anexarVersion, revisarEvidencia, verificarRnp } from "../src/dominio/evidencia-digital.js";
import type { RegistroProveedoresPort } from "../src/dominio/puertos.js";
import { calcularMonto } from "../src/dominio/montos.js";
import { plazoSubsanacionValido } from "../src/dominio/observacion.js";

const fecha = (iso: string) => new Date(iso);
const alcance = { contratoId: "contrato-demo", periodo: "2026-11" };
const alcanceObservado = { observacionId: "observacion-demo", inspeccionOriginalId: "inspeccion-original" };
const inspeccion = {
  ...alcance, id: "inspeccion-original", estado: "Registrada conforme",
  registradaEn: fecha("2026-11-18T14:00:00Z"),
};
const reinspeccion = {
  ...inspeccion, id: "inspeccion-nueva",
  observacionRevisadaId: alcanceObservado.observacionId,
  registradaEn: fecha("2026-11-24T15:00:00Z"),
};
const acta = { ...alcance, id: "acta-demo", estado: "Registrada", firmaDigital: "firma", hashDigital: "hash", inspeccion };

function llega(resultado: Resultado, esperado: Estado) {
  if (!resultado.aceptado) assert.fail(resultado.motivo);
  assert.equal(resultado.siguiente, esperado);
  return resultado;
}

function rechaza(resultado: Resultado, referencia: RegExp) {
  if (resultado.aceptado) assert.fail("Se aceptó una transición prohibida.");
  assert.match(resultado.motivo, referencia);
  assert.match(resultado.codigo, /^(RNF?-|RF-|ART-|INV-|MODELO-)/);
}

test("1. Programar requiere un programa aprobado y en ejecución", () => {
  const aprobacion = transicionar(programaSupervision, "En revisión", operacion("aprobarPrograma"), {
    cobertura: { programados: ["riesgo", "pendiente"], mayorRiesgo: ["riesgo"], pendientesPeriodoAnterior: ["pendiente"] },
  });
  llega(aprobacion, "Aprobado");
  const evento = operacion("programarInspeccion");
  for (const estadoPrograma of [undefined, "Borrador", "En revisión", "Aprobado", "Reprogramando", "Cerrado"]) {
    rechaza(transicionar(inspeccionCampo, INICIO, evento, { estadoPrograma }), /RN-05/);
  }
  const inicio = llega(transicionar(programaSupervision, "Aprobado", operacion("iniciarPeriodo"), {}), "En ejecución");
  llega(transicionar(inspeccionCampo, INICIO, evento, { estadoPrograma: String(inicio.siguiente) }), "Programada");
});

test("2. Sólo un acta firmada, registrada y del periodo alimenta e inicia la evaluación", () => {
  const emision = llega(transicionar(inspeccionCampo, "Registrada con hallazgos", operacion("emitirActa"), {}), FIN);
  assert.deepEqual(emision.efectos, [
    { tipo: "senal", destino: "ActaVerificacion", nombre: "crearActa" },
    { tipo: "senal", destino: "Observacion", nombre: "crearObservacion" },
  ]);
  rechaza(transicionar(actaVerificacion, "Firmada", operacion("notificarEvaluacion"), {
    firmaDigital: "firma", hashDigital: "hash",
  }), /invariante 2/);
  const evento = senal("actaRegistrada");
  const casosInvalidos = [
    { ...acta, estado: "Firmada" },
    { ...acta, firmaDigital: " " },
    { ...acta, periodo: "2026-10" },
    { ...acta, contratoId: "otro-contrato" },
  ];
  for (const actaRecibida of casosInvalidos) {
    rechaza(transicionar(informeEvaluacionServicio, "En elaboración", evento, { alcance, actaRecibida }), /invariante 2/);
  }
  for (const actasIncorporadas of [[], casosInvalidos]) {
    rechaza(transicionar(informeEvaluacionServicio, "En elaboración", operacion("iniciarEvaluacion"), {
      alcance, actasIncorporadas,
    }), /invariante 2/);
  }
  const aviso = llega(transicionar(actaVerificacion, "Registrada", operacion("notificarEvaluacion"), acta), FIN);
  assert.deepEqual(aviso.efectos, [{ tipo: "senal", destino: "InformeEvaluacionServicio", nombre: "actaRegistrada" }]);
  const incorporacion = llega(transicionar(informeEvaluacionServicio, "En elaboración", evento, {
    alcance, actaRecibida: acta,
  }), "En elaboración");
  assert.equal(incorporacion.interna, true);
  assert.deepEqual(incorporacion.efectos, [{ tipo: "accion", nombre: "incorporarActa", datos: { actaId: acta.id } }]);
  llega(transicionar(informeEvaluacionServicio, "En elaboración", operacion("iniciarEvaluacion"), {
    alcance, actasIncorporadas: [acta],
  }), "En evaluación");
  rechaza(transicionar(informeEvaluacionServicio, "Con observaciones", evento, {
    alcance, alcanceObservado, actaRecibida: acta,
  }), /RN-07/);
  llega(transicionar(informeEvaluacionServicio, "Con observaciones", evento, {
    alcance, alcanceObservado, actaRecibida: { ...acta, inspeccion: reinspeccion },
  }), "En reevaluación");
});

test("3. La conformidad exige verificación registrada en campo y al área usuaria", () => {
  const firma = operacion("firmarInforme");
  const contexto = { alcance, rolEmisor: "area_usuaria", plazoConformidadVigente: true, observacionesPendientes: false };
  const inspeccionesInvalidas = [[], [{ ...inspeccion, periodo: "2026-10" }], [{ ...inspeccion, estado: "Programada" }]];
  for (const inspecciones of inspeccionesInvalidas) {
    rechaza(transicionar(informeConformidad, "Pendiente de firma", firma, { ...contexto, inspecciones }), /RN-01/);
  }
  const verificado = { ...contexto, inspecciones: [inspeccion] };
  rechaza(transicionar(informeConformidad, "Pendiente de firma", firma, {
    ...verificado, rolEmisor: "administracion_contrato",
  }), /RNF-03/);
  rechaza(transicionar(informeConformidad, "Pendiente de firma", firma, {
    ...verificado, observacionesPendientes: true,
  }), /RN-07/);
  llega(transicionar(informeConformidad, "En validación", finalizacion, verificado), "Pendiente de firma");
  llega(transicionar(informeConformidad, "Pendiente de firma", firma, verificado), "Emitido");
});

test("4. Un expediente requiere conformidad emitida del mismo contrato y periodo para ir a pago", () => {
  const remitir = operacion("remitirAFinanzas");
  const conformidad = { ...alcance, estado: "Emitido", fechaHoraEmision: fecha("2026-11-25T18:00:00Z") };
  for (const informe of [undefined, { ...conformidad, estado: "Pendiente de firma" }, { ...conformidad, periodo: "2026-10" }]) {
    rechaza(transicionar(expedienteValorizacion, "Apto para trámite", remitir, { alcance, conformidad: informe }), /144\.3/);
  }
  rechaza(transicionar(expedienteValorizacion, "En evaluación técnica", remitir, { alcance, conformidad }), /144\.3/);
  llega(transicionar(expedienteValorizacion, "En evaluación técnica", senal("informeConformidadEmitido"), {
    alcance, conformidad,
  }), "Apto para trámite");
  llega(transicionar(expedienteValorizacion, "Apto para trámite", remitir, { alcance, conformidad }), "Remitido a pago");
});

test("5. La subsanación requiere una nueva inspección conforme del alcance observado", () => {
  assert.equal(plazoSubsanacionValido(3, 0.9), true);
  assert.equal(plazoSubsanacionValido(3, 0.91), false);
  llega(transicionar(observacion, "En subsanación", operacion("presentarSubsanacion"), {}), "Pendiente de reinspección");
  llega(transicionar(subsanacion, "En revisión documental", finalizacion, {
    documentacionSuficiente: true,
  }), "En espera de inspección");
  const cierre = operacion("nuevaInspeccionConforme");
  rechaza(transicionar(observacion, "Pendiente de reinspección", operacion("cerrarObservacion"), {}), /RN-07/);
  for (const inspeccionInvalida of [undefined, { ...inspeccion, observacionRevisadaId: alcanceObservado.observacionId },
    { ...reinspeccion, observacionRevisadaId: "otra-observacion" }]) {
    rechaza(transicionar(observacion, "Pendiente de reinspección", cierre, {
      alcanceObservado, reinspeccion: inspeccionInvalida,
    }), /RN-07/);
    rechaza(transicionar(subsanacion, "En espera de inspección", cierre, {
      alcanceObservado, reinspeccion: inspeccionInvalida,
    }), /RN-07/);
  }
  llega(transicionar(observacion, "Pendiente de reinspección", cierre, { alcanceObservado, reinspeccion }), "Subsanada");
  llega(transicionar(subsanacion, "En espera de inspección", cierre, { alcanceObservado, reinspeccion }), "Validada");
});

test("6. La penalidad se registra topada al 10 % y la propuesta por sí sola no activa el tope", () => {
  const montos = { montoVigente: 100_000n, acumuladoAplicado: 9_500n, montoCalculado: 800n };
  assert.deepEqual(calcularMonto(100_000n, 20n), { numerador: 100_000n, denominador: 80n });
  const propuestaSustentada = llega(transicionar(penalidadContractual, "En cálculo", operacion("validarMontoYSustento"), {
    montos, sustentoLegal: "Art. 120.1",
  }), "Sustentada");
  assert.equal(propuestaSustentada.efectos.some((efecto) => efecto.tipo === "senal"), false);
  const aplicada = llega(transicionar(penalidadContractual, "Sustentada", operacion("aprobarAplicacion"), { montos }), "Aplicada");
  assert.deepEqual(aplicada.efectos, [
    { tipo: "entry", nombre: "registrarAplicacion", datos: { montoAplicadoCentimos: 500n } },
  ]);
  const tope = { ...montos, acumuladoAplicado: montos.acumuladoAplicado + 500n };
  rechaza(transicionar(penalidadContractual, "Sustentada", operacion("aprobarAplicacion"), { montos: tope }), /119\.2/);
  rechaza(transicionar(penalidadContractual, "En cálculo", finalizacion, { montos }), /119\.2/);
  const noAplicable = llega(transicionar(penalidadContractual, "En cálculo", finalizacion, { montos: tope }), "No aplicable");
  assert.deepEqual(noAplicable.efectos[0], { tipo: "senal", destino: "Contrato", nombre: "topePenalidadAlcanzado" });
  const historial = llega(transicionar(penalidadContractual, "Registrada en el ERP", operacion("conservarHistorial"), { montos: tope }), FIN);
  assert.deepEqual(historial.efectos, [{ tipo: "senal", destino: "Contrato", nombre: "topePenalidadAlcanzado" }]);
  const recibido = llega(transicionar(contrato, "En ejecución", senal("topePenalidadAlcanzado"), { montos: tope }), "En ejecución");
  assert.equal(recibido.interna, true);
});

test("7. Corregir evidencia anexa una versión y preserva la anterior", () => {
  const anterior = Object.freeze({ evidenciaId: "evidencia", numeroVersion: 1, claveAlmacenamiento: "evidencia/v1", hashArchivo: "hash-v1" });
  const versiones = Object.freeze([anterior]);
  const evento = operacion("adjuntarNuevaVersion");
  const nuevaVersion = Object.freeze({ ...anterior, numeroVersion: 2, claveAlmacenamiento: "evidencia/v2", hashArchivo: "hash-v2" });
  const contexto = { evidenciaId: anterior.evidenciaId, versiones, nuevaVersion };
  rechaza(transicionar(evidenciaDigital, "Observada", evento, { ...contexto, versiones: [] }), /invariante 7/);
  rechaza(transicionar(evidenciaDigital, "Observada", evento, {
    ...contexto, nuevaVersion: { ...nuevaVersion, claveAlmacenamiento: anterior.claveAlmacenamiento },
  }), /invariante 7/);
  rechaza(transicionar(evidenciaDigital, "Observada", evento, {
    ...contexto, nuevaVersion: { ...nuevaVersion, numeroVersion: anterior.numeroVersion },
  }), /invariante 7/);
  const correccion = llega(transicionar(evidenciaDigital, "Observada", evento, contexto), "Cargada");
  assert.deepEqual(correccion.efectos[0], { tipo: "accion", nombre: "adjuntarNuevaVersion", datos: { version: nuevaVersion } });
  const historial = anexarVersion(anterior.evidenciaId, versiones, nuevaVersion);
  assert.deepEqual(historial, [anterior, nuevaVersion]);
  assert.deepEqual(versiones, [anterior]);
});

test("8. Una inspección no verificable queda cerrada y sólo se reprograma en otra instancia", () => {
  const contexto = { estadoPrograma: "En ejecución", inspeccionId: "original", nuevaInspeccionId: "original" };
  rechaza(transicionar(inspeccionCampo, "No verificable", operacion("iniciarInspeccion"), contexto), /invariante 8/);
  rechaza(transicionar(inspeccionCampo, "No verificable", operacion("reprogramarNuevaInspeccion"), contexto), /invariante 8/);
  const nuevaInspeccionId = "nueva";
  const cierre = llega(transicionar(inspeccionCampo, "No verificable", operacion("reprogramarNuevaInspeccion"), {
    ...contexto, nuevaInspeccionId,
  }), FIN);
  assert.deepEqual(cierre.efectos, [
    { tipo: "accion", nombre: "programarInspeccion", datos: { inspeccionId: "nueva", inspeccionAnteriorId: "original" } },
  ]);
  rechaza(transicionar(inspeccionCampo, FIN, operacion("iniciarInspeccion"), contexto), /Modelo de estados vigente, sección 6/);
  llega(transicionar(inspeccionCampo, INICIO, operacion("programarInspeccion"), contexto), "Programada");
});

test("9. La resolución por incumplimiento exige apercibimiento vencido o una excepción acreditada", () => {
  const evento = operacion("resolverContrato");
  rechaza(transicionar(contrato, "En ejecución", evento, { causalResolucion: "b" }), /122\.1 lit\. a/);
  const contexto = { incumplimientoAtribuible: true, plazoRequerimiento: { ejecucionVigente: 25, otorgado: 3 } };
  llega(transicionar(contrato, "En ejecución", operacion("requerirCumplimiento"), contexto), "Requerido bajo apercibimiento");
  const requerimiento = {
    notificadoEn: fecha("2026-11-20T15:00:00Z"),
    vence: fecha("2026-11-23T15:00:00Z"),
    bajoApercibimiento: true,
  };
  const vencimiento = after("plazoRequerimiento");
  rechaza(transicionar(contrato, "Requerido bajo apercibimiento", vencimiento, {
    requerimiento, ahora: fecha("2026-11-22T15:00:00Z"),
  }), /122\.1 lit\. a/);
  llega(transicionar(contrato, "Requerido bajo apercibimiento", vencimiento, {
    requerimiento, ahora: fecha("2026-11-23T15:00:00Z"),
  }), "Resuelto");
  llega(transicionar(contrato, "En ejecución", evento, {
    causalResolucion: "b", montos: { montoVigente: 100_000n, acumuladoAplicado: 10_000n },
  }), "Resuelto");
  llega(transicionar(contrato, "En ejecución", evento, {
    causalResolucion: "b", incumplimientoIrreversibleAcreditado: true,
  }), "Resuelto");
  rechaza(transicionar(contrato, "Suspendido", evento, { causalResolucion: "a" }), /122\.3/);
  llega(transicionar(contrato, "Suspendido", evento, {
    causalResolucion: "c", sustentoImposibilidad: "Acreditación de imposibilidad de continuar",
  }), "Resuelto");
});

test("10. El informe no se archiva antes de un año ni antes de un plazo de responsabilidad mayor", () => {
  const fechaHoraEmision = fecha("2026-11-26T18:00:00Z");
  const evento = after("plazoResponsabilidad");
  const antes = fecha("2027-11-26T17:59:59.999Z");
  const cumpleMinimo = fecha("2027-11-26T18:00:00Z");
  rechaza(transicionar(informeConformidad, "En garantía", evento, { fechaHoraEmision, ahora: antes }), /69\.2 lit\. c/);
  rechaza(transicionar(informeConformidad, "Archivado", operacion("archivarInforme"), {
    fechaHoraEmision, ahora: antes,
  }), /69\.2 lit\. c/);
  rechaza(transicionar(informeConformidad, "En garantía", evento, {
    fechaHoraEmision, ahora: cumpleMinimo, fechaFinResponsabilidad: fecha("2028-11-26T18:00:00Z"),
  }), /69\.2 lit\. c/);
  llega(transicionar(informeConformidad, "En garantía", evento, { fechaHoraEmision, ahora: cumpleMinimo }), "Archivado");
  llega(transicionar(informeConformidad, "Archivado", operacion("archivarInforme"), {
    fechaHoraEmision, ahora: cumpleMinimo,
  }), FIN);
});

test("11. RN-04 impide validar evidencia de un subcontratista sin RNP vigente", async () => {
  const fechaCaptura = fecha("2026-11-18T14:00:00Z");
  const ruc = "20900000024";
  const ficha = {
    ruc, razonSocial: "Subcontratista simulado", vigenteDesde: "2020-01-01", vigenteHasta: "2024-12-31", impedido: false,
  };
  let consultas = 0;
  const rnp: RegistroProveedoresPort = {
    async consultar(solicitado) {
      assert.equal(solicitado, ruc);
      consultas++;
      return { origen: "RNP", modo: "simulado", estado: "disponible", dato: ficha };
    },
  };
  const vencido = await verificarRnp(rnp, ruc, fechaCaptura);
  const c = { fechaCaptura, tramoId: "tramo", actividadEjecutada: "Mantenimiento", identificacionEjecutor: ruc,
    ubicacionVerificada: true, ejecutor: { tipo: "subcontratista" as const, autorizado: true, vigente: vencido.vigente } };
  assert.equal(consultas, 1);
  assert.equal(revisarEvidencia(c), false);
  llega(transicionar(evidenciaDigital, "En validación", finalizacion, c), "Observada");
  const vencidoAlRevisar = await verificarRnp(rnp, ruc, fecha("2024-12-15T15:00:00Z"), fechaCaptura);
  assert.equal(vencidoAlRevisar.vigente, false);

  const vigente = await verificarRnp({
    async consultar() {
      return { origen: "RNP", modo: "simulado", estado: "disponible", dato: { ...ficha, vigenteHasta: "2099-12-31" } };
    },
  }, ruc, fechaCaptura);
  llega(transicionar(evidenciaDigital, "En validación", finalizacion, {
    ...c, ejecutor: { ...c.ejecutor, vigente: vigente.vigente },
  }), "Validada");
});
