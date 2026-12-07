import "dotenv/config";
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { once } from "node:events";
import { test } from "node:test";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.js";
import { crearAplicacion } from "../src/api/aplicacion.js";
import { portalContratacionesSimulado } from "../src/api/puertos-simulados.js";

type Registro = { id: string; estado: string };
const hash = (valor: string) => createHash("sha256").update(valor).digest("hex");

test("Los diez casos de uso atraviesan HTTP, roles, máquinas, PostgreSQL y auditoría", async () => {
  const connectionString = process.env.SICTRAM_TEST_DATABASE_URL;
  const clave = process.env.DEMO_PASSWORD;
  assert.ok(connectionString && clave, "Configure SICTRAM_TEST_DATABASE_URL y ejecute el seed en esa base desechable.");
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
  const jwtSecret = randomUUID() + randomUUID();
  const app = crearAplicacion(db, {
    jwtSecret, origenWeb: "http://localhost:3000", perfil: "demo",
    avisoConformidadHoras: 24 * 10, relojDemostracion: true,
    adaptadores: {
      portalContrataciones: {
        async consultarContrato(numero) {
          if (numero === "SIN-RESPUESTA") return new Promise(() => {});
          return portalContratacionesSimulado.consultarContrato(numero);
        },
      },
    },
  });
  const servidor = app.listen(Number(process.env.SICTRAM_TEST_PORT ?? 0), "127.0.0.1");
  try {
    await once(servidor, "listening");
    const direccion = servidor.address();
    assert.ok(direccion && typeof direccion === "object");
    const base = `http://127.0.0.1:${direccion.port}/api/v1`;

    async function solicitud<T>(ruta: string, token?: string, datos?: unknown, esperado = 200, claveComando?: string): Promise<T> {
      const headers: Record<string, string> = {};
      if (token) headers.Authorization = `Bearer ${token}`;
      if (datos !== undefined) headers["Content-Type"] = "application/json";
      if (claveComando) headers["Idempotency-Key"] = claveComando;
      const respuesta = await fetch(base + ruta, {
        method: datos === undefined ? "GET" : "POST", headers,
        body: datos === undefined ? undefined : JSON.stringify(datos),
      });
      const resultado = await respuesta.json();
      assert.equal(respuesta.status, esperado, `${ruta} ${JSON.stringify(resultado)}`);
      if (esperado === 403) assert.equal(resultado.codigo, "RNF-03");
      return resultado as T;
    }

    async function login(correo: string) {
      const sesion = await solicitud<{ token: string }>("/auth/login", undefined, { correo: `${correo}@sictram.example`, clave });
      return sesion.token;
    }
    const [admin, campo, area, contratista] = await Promise.all([
      login("administracion"), login("supervision"), login("area.usuaria"), login("contratista"),
    ]);
    await solicitud("/contratos", undefined, undefined, 401);
    const contratos = await solicitud<(Registro & { numeroContrato: string })[]>("/contratos", admin);
    const contrato = contratos.find((c) => c.numeroContrato === "SICTRAM-DEMO-001")!;
    const contratoTitular = (await solicitud<(Registro & { numeroContrato: string })[]>("/contratos", contratista))
      .find((c) => c.numeroContrato === "SICTRAM-DEMO-001")!;
    assert.equal(contrato.id, contratoTitular.id);
    const externo = await solicitud<{ estado: string; origen: string }>("/integraciones/pladicop/contratos/SIN-RESPUESTA", admin);
    assert.equal(externo.estado, "no_disponible");
    assert.equal(externo.origen, "Pladicop");
    const importado = await solicitud<{ contrato: Registro; fuentes: { modo: string }[] }>("/contratos/importarPladicop", admin,
      { numero: "SICTRAM-DEMO-002" }, 201);
    assert.equal(importado.contrato.estado, "suscrito");
    assert.ok(importado.fuentes.every((fuente) => fuente.modo === "simulado"));
    const catalogo = await solicitud<{ tramos: Registro[]; obligaciones: Registro[]; supervisores: (Registro & { nombres: string })[] }>(`/contratos/${contrato.id}/catalogos`, admin);
    const { id: tramoId } = catalogo.tramos[0];
    const { id: supervisorId } = catalogo.supervisores.find((s) => s.nombres === "Supervisor de Campo Demo")!;
    const { id: obligacionId } = catalogo.obligaciones[0];
    const periodo = new Date().toISOString().slice(0, 7);
    const datosPrograma = { periodo, tramos: [{ tramoId, supervisorId, riesgo: "alto", frecuencia: 1 }] };
    const urlContrato = `/contratos/${contrato.id}`;

    const contratoProgramado = contratos.find((c) => c.numeroContrato === "SICTRAM-CTR-001")!;
    const rutaPlan = `/contratos/${contratoProgramado.id}`;
    const insumos = await solicitud<{
      tramos: (Registro & { codigoTramoGIS: string })[];
      obligaciones: (Registro & { codigoObligacion: string })[];
    }>(rutaPlan + "/catalogos", admin);
    const actividad = insumos.obligaciones.find((o) => o.codigoObligacion === "OBL-001-1")!;
    const filas = insumos.tramos.filter((t) => ["GIS-001-01", "GIS-001-02"].includes(t.codigoTramoGIS)).map((t) => ({
      tramoId: t.id, supervisorId, riesgo: "bajo", frecuencia: 1, fechasProgramadas: ["2026-12-08"], obligacionIds: [actividad.id],
    }));
    const urlProgramacion = rutaPlan + "/programacion";
    await solicitud(urlProgramacion, admin, { periodo: "2026-12", tramos: [filas[0]] }, 409);
    await solicitud(urlProgramacion, admin, { periodo: "2026-12", tramos: [{ ...filas[0], fechasProgramadas: ["2026-11-30"] }, filas[1]] }, 422);
    const lote = await solicitud<Registro & { tramos: { riesgo: string }[] }>(urlProgramacion, admin, { periodo: "2026-12", tramos: filas }, 201);
    assert.deepEqual(lote.tramos.map((t) => t.riesgo).sort(), ["alto", "medio"]);
    await solicitud(urlProgramacion, admin, { periodo: "2026-12", tramos: filas }, 409);
    if (lote.estado === "enEjecucion") {
      await solicitud(`/programas/${lote.id}/ajustarProgramacion`, admin, {
        tramos: [{ ...filas[0], frecuencia: 2, fechasProgramadas: ["2026-12-08", "2026-12-19"] }, filas[1]],
      });
      const consulta = await solicitud<{ inspecciones: (Registro & { fechaProgramada: string; tramo: { id: string } })[] }>(
        rutaPlan + "/periodos/2026-12", campo);
      assert.equal(consulta.inspecciones.length, 3);
      const visita = consulta.inspecciones.find((i) => i.tramo.id === filas[0].tramoId && i.fechaProgramada.startsWith("2026-12-08"))!;
      const rutaVisita = `/inspecciones/${visita.id}`;
      await solicitud(rutaVisita + "/iniciarInspeccion", campo, {});
      const datos = { fechaHoraReal: new Date().toISOString(), latitud: -12.12, longitud: -77.02, descripcionVerificacion: "Constancia de prueba" };
      await solicitud(rutaVisita + "/terminarCaptura", campo, datos, 422);
      const criterioVerificacion = `${actividad.id}:C1`;
      const archivo = { nombreArchivo: "longitud.txt", tipoEvidencia: "text/plain", fechaCaptura: datos.fechaHoraReal,
        coordenadaGPS: "-12.12,-77.02", actividadEjecutada: "Limpieza", identificacionEjecutor: "20900000002",
        contenidoBase64: Buffer.from("Medición ficticia").toString("base64") };
      await solicitud(rutaVisita + "/evidencias", campo, { ...archivo, criterioVerificacion: `${actividad.id}:inexistente` }, 422);
      const evidencia = await solicitud<Registro & { versiones: { criterioVerificacion: string }[] }>(
        rutaVisita + "/evidencias", campo, { ...archivo, criterioVerificacion }, 201);
      assert.equal(evidencia.versiones[0].criterioVerificacion, criterioVerificacion);
      const mediciones = [110, 3, true, false, true].map((valor, i) => ({
        criterioId: `${actividad.id}:C${i + 1}`, valor, nota: valor === false ? "Daño observado" : "",
      }));
      const capturada = await solicitud<{ puntajeCumplimiento: string }>(rutaVisita + "/terminarCaptura", campo, { ...datos, mediciones });
      assert.equal(Number(capturada.puntajeCumplimiento), 85);
      await solicitud(`/evidencias/${evidencia.id}/validarEvidencia`, admin, {});
      const revisada = await solicitud<Registro>(rutaVisita + "/validarResultado", admin, { resultado: "conforme" });
      assert.equal(revisada.estado, "registradaConHallazgos");
    }

    await solicitud(`${urlContrato}/programas`, contratista, datosPrograma, 403);
    const programa = await solicitud<Registro>(`${urlContrato}/programas`, admin, datosPrograma, 201);
    const urlPrograma = `/programas/${programa.id}`;
    await solicitud(`${urlPrograma}/enviarRevision`, admin, {});
    await solicitud(`${urlPrograma}/aprobarPrograma`, area, {}, 403);
    await solicitud(`${urlPrograma}/aprobarPrograma`, admin, {});
    const datosInspeccion = { tramoId, obligacionIds: [obligacionId] };
    await solicitud(`${urlPrograma}/programarInspeccion`, admin, datosInspeccion, 409);
    await solicitud(`${urlPrograma}/iniciarPeriodo`, admin, {});
    const evaluacion = await solicitud<Registro>(`${urlContrato}/evaluaciones`, admin, { periodo }, 201);
    const urlEvaluacion = `/evaluaciones/${evaluacion.id}`;
    await solicitud(`${urlEvaluacion}/iniciarEvaluacion`, admin, {}, 409);
    const registro = await solicitud<Registro>(`${urlContrato}/expedientes`, contratista, {
      evaluacionId: evaluacion.id, montoSolicitado: "12000.00", cantidadFolios: 1,
      hashDigital: hash("expediente"), plazoEntregableDias: 30, requierePruebasOConsultoria: false,
    }, 201);
    const expediente = `/expedientes/${registro.id}`;
    const detalle = await solicitud<{ evaluaciones: { expedientes: { avisoProximoVencimiento: boolean }[] }[] }>(
      `${urlContrato}/periodos/${periodo}`, admin,
    );
    assert.equal(detalle.evaluaciones[0].expedientes[0].avisoProximoVencimiento, true);
    await solicitud(`${expediente}/abrirRevision`, admin, {});
    await solicitud(`${expediente}/revisarSustento`, admin, { documentacionCompleta: true });
    await solicitud(`${expediente}/remitirAFinanzas`, admin, {}, 409);

    function archivo(nombre: string, identificacionEjecutor?: string) {
      return {
        nombreArchivo: nombre + ".jpg", tipoEvidencia: "image/jpeg",
        fechaCaptura: new Date(Date.now() - 1000).toISOString(), coordenadaGPS: "-12.12,-77.02",
        actividadEjecutada: "Mantenimiento preventivo",
        identificacionEjecutor, hashArchivo: hash(nombre),
        contenidoBase64: Buffer.from(nombre).toString("base64"),
      };
    }
    const rucDemo = "20900000002";
    const rucVencido = "20900000024";
    const rucVigente = "20900000013";
    for (const identificacion of [rucVencido, rucVigente]) {
      await solicitud(`${urlContrato}/ejecutoresAutorizados`, admin, {
        identificacion, autorizadoDesde: "2020-01-01T00:00:00Z", vigenteHasta: "2099-12-31T00:00:00Z",
        documentoAutorizacion: "Constancia simulada de autorización contractual",
      }, 201);
    }
    async function completarCampo(inspeccion: Registro, resultado: "conforme" | "hallazgos", primera: boolean) {
      const url = `/inspecciones/${inspeccion.id}`;
      await solicitud(`${url}/iniciarInspeccion`, campo, {});
      const captura = {
        fechaHoraReal: new Date(Date.now() - 1000).toISOString(), latitud: -12.12, longitud: -77.02, sinConexion: primera,
      };
      if (primera) {
        const claveComando = randomUUID();
        const guardada = await solicitud<Registro>(`${url}/terminarCaptura`, campo, captura, 200, claveComando);
        assert.deepEqual(await solicitud(`${url}/terminarCaptura`, campo, captura, 200, claveComando), guardada);
        const conflicto = await solicitud<{ codigo: string }>(`${url}/terminarCaptura`, campo, {
          ...captura, latitud: -12.11,
        }, 409, claveComando);
        assert.equal(conflicto.codigo, "RNF-01-COMANDO");
        assert.equal(await db.auditoriaTransicion.count({
          where: { entidadId: inspeccion.id, evento: "terminarCaptura" },
        }), 1);
        await solicitud(`${url}/sincronizar`, campo, {});
      } else {
        await solicitud(`${url}/terminarCaptura`, campo, captura);
      }
      const metadatos = archivo("campo", primera ? rucVencido : rucVigente);
      const claveCarga = randomUUID();
      const evidencia = await solicitud<Registro>(`${url}/evidencias`, campo, metadatos, 201, claveCarga);
      assert.equal((await solicitud<Registro>(`${url}/evidencias`, campo, metadatos, 201, claveCarga)).id, evidencia.id);
      const urlEvidencia = `/evidencias/${evidencia.id}`;
      if (primera) {
        await solicitud(`${urlEvidencia}/validarEvidencia`, campo, {}, 403);
        const verificada = await solicitud<{ codigo: string; mensaje: string; datos: Registro }>(`${urlEvidencia}/validarEvidencia`, admin, {}, 422);
        assert.equal(verificada.codigo, "RN-04");
        assert.match(verificada.mensaje, /29\.2.*22\.2/);
        assert.equal(verificada.datos.estado, "observada");
        const corregida = await solicitud<{ versiones: { numeroVersion: number }[] }>(
          `${urlEvidencia}/adjuntarNuevaVersion`, campo, archivo("campo-corregida", rucDemo), 201,
        );
        assert.deepEqual(corregida.versiones.map((v) => v.numeroVersion), [1, 2]);
        assert.equal((await solicitud<Registro>(`${urlEvidencia}/validarEvidencia`, admin, {})).estado, "validada");
        const descarga = await solicitud<{ url: string; hashArchivo: string }>(`${urlEvidencia}/archivos/1`, campo);
        assert.match(descarga.url, /^\/api\/v1\/archivos-simulados\//);
        assert.equal(descarga.hashArchivo, metadatos.hashArchivo);
        assert.equal(await (await fetch(new URL(descarga.url, base))).text(), "campo");
        const nueva = await solicitud<{ url: string }>(`${urlEvidencia}/archivos/2`, campo);
        assert.equal(await (await fetch(new URL(nueva.url, base))).text(), "campo-corregida");
      } else {
        const verificada = await solicitud<Registro & { fuentes: { origen: string; estado: string }[] }>(
          `${urlEvidencia}/validarEvidencia`, admin, {},
        );
        assert.equal(verificada.estado, "validada");
        assert.ok(verificada.fuentes.some((fuente) => fuente.origen === "RNP" && fuente.estado === "disponible"));
      }
      await solicitud(`${url}/validarResultado`, admin, { resultado });
      const acta = await solicitud<{ actaId: string; observacionId?: string }>(`${url}/emitirActa`, campo,
        primera ? { descripcion: "Falta constancia de limpieza", documentoAfectado: "Entregable simulado" } : {}, 201);
      for (const accion of ["enviarVerificacion", "verificarDatos", "firmarActa", "registrarActa", "notificarEvaluacion"]) {
        await solicitud(`/actas/${acta.actaId}/${accion}`, campo, {});
      }
      return acta;
    }

    const primera = await solicitud<Registro>(`${urlPrograma}/programarInspeccion`, admin, datosInspeccion, 201);
    const { observacionId } = await completarCampo(primera, "hallazgos", true);
    assert.ok(observacionId);
    await solicitud(`${urlEvaluacion}/iniciarEvaluacion`, admin, {});
    const hallazgo = { inspeccionId: primera.id, obligacionId, ejecutado: "Faltó la constancia", cumple: false };
    await solicitud(`${urlEvaluacion}/contrastarObligaciones`, admin, { contrastes: [hallazgo] });
    const observacion = `/observaciones/${observacionId}`;
    await solicitud(`${observacion}/notificarContratista`, admin, {});
    await solicitud(`${observacion}/iniciarPlazo`, admin, { vence: new Date(Date.now() + 2 * 86_400_000).toISOString() });
    const respuesta = await solicitud<Registro>(`${observacion}/subsanaciones`, contratista, { descripcionCorreccion: "Se adjunta constancia" }, 201);
    await solicitud(`${observacion}/reinspecciones`, admin, {}, 409);
    const complemento = await solicitud<Registro>(`/inspecciones/${primera.id}/evidencias`, contratista, {
      ...archivo("constancia", rucDemo), subsanacionId: respuesta.id,
    }, 201);
    await solicitud(`/evidencias/${complemento.id}/validarEvidencia`, admin, {});
    await solicitud(`/subsanaciones/${respuesta.id}/abrirRevision`, admin, {});
    await solicitud(`/subsanaciones/${respuesta.id}/revisarDocumentacion`, admin, {});
    const segunda = await solicitud<Registro>(`${observacion}/reinspecciones`, admin, {}, 201);
    await completarCampo(segunda, "conforme", false);
    const favorable = await solicitud<{ estadoInforme: string }>(`${urlEvaluacion}/contrastarObligaciones`, admin, {
      contrastes: [hallazgo, { inspeccionId: segunda.id, obligacionId, ejecutado: "Constancia verificada en campo", cumple: true }],
    });
    assert.equal(favorable.estadoInforme, "evaluacionFavorable");
    await solicitud(`${urlEvaluacion}/emitirEvaluacion`, admin, {});
    const conformidad = await solicitud<Registro>(`${urlEvaluacion}/conformidades`, admin, {}, 201);
    const urlConformidad = `/conformidades/${conformidad.id}`;
    await solicitud(`${urlConformidad}/verificarSustento`, admin, {});
    await solicitud(`${urlConformidad}/validarSustento`, admin, {});
    await solicitud(`${urlConformidad}/firmarInforme`, admin, { montoFinalAprobado: "12000.00" }, 403);
    await solicitud(`${urlConformidad}/firmarInforme`, area, { montoFinalAprobado: "12000.00" });
    await solicitud(`${urlConformidad}/comunicarConformidad`, admin, { expedienteId: registro.id });
    const derivado = await solicitud<{ erp: { origen: string; dato: { estado: string } } }>(`${expediente}/remitirAFinanzas`, admin, {});
    assert.equal(derivado.erp.origen, "ERP");
    assert.equal(derivado.erp.dato.estado, "pendiente_de_confirmacion");
    await solicitud(`${urlConformidad}/comprobarResponsabilidad`, admin, {}, 409);

    const fechaVencida = new Date(Date.now() - 2 * 86_400_000);
    const crearIncumplimiento = () => db.observacion.create({ data: {
      codigoObservacion: "PRUEBA-PEN-" + randomUUID(), descripcion: "Incumplimiento simulado", documentoAfectado: "Entregable",
      dependenciaComunicante: "DEC", inspeccionId: primera.id, plazoSubsanacion: fechaVencida, plazoInicial: fechaVencida,
      estado: "vencidaConIncumplimiento",
    } });
    const incumplimientoMora = await crearIncumplimiento();
    const mora = await solicitud<Registro>(`/observaciones/${incumplimientoMora.id}/iniciarPenalidad`, admin, { tipoPenalidad: "mora" }, 201);
    const urlMora = `/penalidades/${mora.id}`;
    await solicitud(`${urlMora}/evaluarPenalidad`, admin, {});
    await solicitud(`${urlMora}/validarMontoYSustento`, admin, { sustentoLegal: "TDR de prueba" }, 422);
    const moraSustentada = await solicitud<{ montoCalculado: string }>(`${urlMora}/validarMontoYSustento`, admin, {
      sustentoLegal: "TDR de prueba", baseMora: { monto: "120000.00", plazoDias: 60, diasMora: 2 },
    });
    assert.equal(Number(moraSustentada.montoCalculado), 1000);
    const incumplimiento = await crearIncumplimiento();
    const penalidad = await solicitud<Registro>(`/observaciones/${incumplimiento.id}/iniciarPenalidad`, admin, { tipoPenalidad: "otra_pactada" }, 201);
    const urlPenalidad = `/penalidades/${penalidad.id}`;
    await solicitud(`${urlPenalidad}/evaluarPenalidad`, admin, {});
    await solicitud(`${urlPenalidad}/validarMontoYSustento`, admin, { sustentoLegal: "TDR de prueba", montoPactado: "15000.00" });
    const aplicada = await solicitud<{ montoPenalidad: string }>(`${urlPenalidad}/aprobarAplicacion`, admin, {});
    assert.equal(Number(aplicada.montoPenalidad), 12000);
    const registroERP = await solicitud<Registro & { erp: { dato: { estado: string } } }>(
      `${urlPenalidad}/registrarEnERP`, admin, {},
    );
    assert.equal(registroERP.estado, "aplicada");
    assert.equal(registroERP.erp.dato.estado, "pendiente_de_confirmacion");
    await solicitud(`${urlPenalidad}/conservarHistorial`, admin, {}, 409);

    const adelantar = (entidad: string, entidadId: string, dias: number) =>
      solicitud("/demostracion/reloj", admin, { entidad, entidadId, dias });
    const reparo = await solicitud<Registro>(`/inspecciones/${primera.id}/crearObservaciones`, admin, {
      descripcion: "Observación para la demostración del reloj", documentoAfectado: "Anexo de prueba",
    }, 201);
    await solicitud(`/observaciones/${reparo.id}/notificarContratista`, admin, {});
    await solicitud(`/observaciones/${reparo.id}/iniciarPlazo`, admin, { vence: new Date(Date.now() + 2 * 86_400_000).toISOString() });
    await adelantar("Observacion", reparo.id, 3);
    const plazo = await solicitud<{ codigo: string }>(`/observaciones/${reparo.id}/subsanaciones`, contratista,
      { descripcionCorreccion: "Presentación fuera de plazo" }, 409);
    assert.equal(plazo.codigo, "ART-144.4");
    assert.equal((await solicitud<Registro>(`/observaciones/${reparo.id}`, admin)).estado, "vencidaConIncumplimiento");

    const expedienteExtra = await solicitud<Registro>(`${urlContrato}/expedientes`, contratista, {
      evaluacionId: evaluacion.id, montoSolicitado: "100.00", cantidadFolios: 1,
      hashDigital: hash("documental"), plazoEntregableDias: 30, requierePruebasOConsultoria: false,
    }, 201);
    const documento = `/expedientes/${expedienteExtra.id}`;
    await solicitud(`${documento}/abrirRevision`, admin, {});
    await adelantar("ExpedienteValorizacion", expedienteExtra.id, 8);
    await solicitud(documento, admin);
    await solicitud(documento, admin);
    await solicitud(`${documento}/revisarSustento`, admin, {
      documentacionCompleta: false, venceSubsanacion: new Date(Date.now() + 12 * 86_400_000).toISOString(),
    });
    await adelantar("ExpedienteValorizacion", expedienteExtra.id, 5);
    assert.equal((await solicitud<{ estadoExpediente: string }>(documento, admin)).estadoExpediente, "devuelto");
    await adelantar("InformeConformidad", conformidad.id, 400);
    assert.equal((await solicitud<Registro>(urlConformidad, area)).estado, "archivado");
    await solicitud(`${urlContrato}/requerirCumplimiento`, admin, {
      observacionId: reparo.id, sustento: "Requerimiento simulado comunicado bajo apercibimiento", plazoOtorgadoDias: 10,
    });
    await adelantar("Contrato", contrato.id, 20);
    assert.equal((await solicitud<Registro>(urlContrato, admin)).estado, "resuelto");

    const historia = await solicitud<{ entidad: string; entidadId: string; evento: string; autor: string; orden: string; fechaEfectiva?: string }[]>(
      `${urlContrato}/periodos/${periodo}/historial`, area,
    );
    assert.ok(historia.some((h) => h.evento === "firmarInforme" && h.autor === "Área Usuaria Demo"));
    assert.ok(historia.some((h) => h.entidad === "Contrato" && h.evento === "topePenalidadAlcanzado"));
    for (const [id, evento] of [[reparo.id, "plazoSubsanacion"], [expedienteExtra.id, "plazoRevision"],
      [expedienteExtra.id, "plazoSubsanacion"], [conformidad.id, "plazoResponsabilidad"], [contrato.id, "plazoRequerimiento"]]) {
      const ocurrencias = historia.filter((h) => h.entidadId === id && h.evento === evento);
      assert.equal(ocurrencias.length, 1, evento);
      assert.ok(ocurrencias[0].fechaEfectiva);
    }
    assert.ok(historia.every((h, i) => i === 0 || BigInt(h.orden) > BigInt(historia[i - 1].orden)));

    const sinReloj = crearAplicacion(db, { jwtSecret, origenWeb: "http://localhost:3000", perfil: "demo" })
      .listen(process.env.SICTRAM_TEST_PORT ? Number(process.env.SICTRAM_TEST_PORT) + 1 : 0, "127.0.0.1");
    try {
      await once(sinReloj, "listening");
      const direccion = sinReloj.address();
      assert.ok(direccion && typeof direccion === "object");
      const apagado = await fetch(`http://127.0.0.1:${direccion.port}/api/v1/demostracion/reloj`, {
        method: "POST", headers: { Authorization: `Bearer ${admin}`, "Content-Type": "application/json" },
        body: JSON.stringify({ entidad: "Contrato", entidadId: contrato.id, dias: 1 }),
      });
      assert.equal(apagado.status, 404);
    } finally {
      sinReloj.close();
    }
  } finally {
    servidor.close();
    await db.$disconnect();
  }
});
