"use client";

import { accion, adjuntarEvidencia, ADMIN, CONTRATISTA, horaLocal, instante, moneda, numero, opcion,
  parrafo, reloj, seleccionar, texto, type Accion } from "../lib/acciones";
import { etiqueta, fecha, mes, soles } from "../lib/modelo";
import { Aviso, Datos, Estado, Ficha, FuenteDato, Panel, Vacio } from "./ui";
import { Botones, type Flujo } from "./flujo-prioritario";

export function Observaciones({ flujo }: { flujo: Flujo }) {
  const { periodo, rol } = flujo;
  const registros = periodo.inspecciones.flatMap((inspeccion) => inspeccion.observaciones.map((o) => ({ o, inspeccion })));
  return <Panel titulo="Observaciones y subsanaciones" extra={<span className="contador">{registros.length}</span>}>
    {!registros.length && <Vacio titulo="Sin observaciones registradas" detalle="Los reparos se registran a partir de inspecciones con hallazgos." />}
    <div className="fichas">{registros.map(({ o, inspeccion }) => {
      const base = `/observaciones/${o.id}`;
      const acciones: Accion[] = [];
      if (rol === ADMIN && !o.cerradoEn) {
        if (o.estado === "registrada") acciones.push(accion("Comunicar al contratista", `${base}/notificarContratista`, [], {
          descripcion: "La comunicación queda registrada por la Dependencia Encargada de las Contrataciones (DEC).",
        }));
        if (o.estado === "notificada") acciones.push(accion("Iniciar plazo de subsanación", `${base}/iniciarPlazo`, [
          instante("vence", "Vencimiento de subsanación", horaLocal(undefined, 2)),
        ]));
        if (o.estado === "pendienteDeReinspeccion" && o.subsanaciones.some((s) => s.estadoValidacion === "enEsperaDeInspeccion")) {
          acciones.push(accion("Programar reinspección", `${base}/reinspecciones`));
        }
        if (o.estado === "vencidaConIncumplimiento") {
          acciones.push(accion("Iniciar penalidad", `${base}/iniciarPenalidad`, [
            seleccionar("tipoPenalidad", "Tipo de penalidad", [opcion("mora", "Por mora"), opcion("otra_pactada", "Otra pactada")]),
          ]), accion("Otorgar periodo adicional", `${base}/otorgarPeriodoAdicional`, [
            instante("vence", "Vencimiento adicional", horaLocal(undefined, 2)),
          ], { descripcion: "Se conserva el inicio del cómputo de mora." }));
        }
        if (o.estado === "subsanada") acciones.push(accion("Archivar observación", `${base}/archivarObservacion`));
        if (flujo.relojDemo && ["enSubsanacion", "pendienteDeReinspeccion"].includes(o.estado)) acciones.push(reloj("Observacion", o.id));
      }
      if (rol === CONTRATISTA && o.estado === "enSubsanacion" && !o.cerradoEn) {
        acciones.push(accion("Presentar subsanación", `${base}/subsanaciones`, [parrafo("descripcionCorreccion", "Descripción de la corrección")]));
      }
      return <Ficha key={o.id} titulo={o.documentoAfectado} codigo={o.codigoObservacion} estado={o.estado}
        cerrado={!!o.cerradoEn} acciones={<Botones acciones={acciones} flujo={flujo} />}>
        <p className="texto-ficha">{o.descripcion}</p>
        <Datos filas={[["Tramo", inspeccion.tramo.codigoTramoGIS], ["Comunicada", fecha(o.fechaComunicacion, true)],
          ["Plazo de subsanación", fecha(o.plazoSubsanacion, true)], ["Dependencia", o.dependenciaComunicante]]} />
        {o.subsanaciones.map((subsanacion) => {
          const enlace = `/subsanaciones/${subsanacion.id}`;
          const pasos: Accion[] = [];
          if (!subsanacion.cerradoEn) {
            if (rol === ADMIN && subsanacion.estadoValidacion === "presentada") pasos.push(accion("Abrir revisión documental", `${enlace}/abrirRevision`));
            if (rol === ADMIN && subsanacion.estadoValidacion === "enRevisionDocumental") pasos.push(accion("Revisar documentación", `${enlace}/revisarDocumentacion`, [],
              { descripcion: "Compruebe que las evidencias complementarias estén validadas." }));
            if (rol === ADMIN && ["validada", "noValidada"].includes(subsanacion.estadoValidacion)) pasos.push(accion("Notificar resultado", `${enlace}/notificarResultado`));
            if (rol === CONTRATISTA && ["presentada", "porCompletar", "enRevisionDocumental"].includes(subsanacion.estadoValidacion)) {
              pasos.push(adjuntarEvidencia(inspeccion, { rol, subsanacionId: subsanacion.id, ruc: flujo.catalogos?.ejecutorTitular.ruc }));
            }
            if (rol === CONTRATISTA && subsanacion.estadoValidacion === "porCompletar") pasos.push(accion("Enviar complemento", `${enlace}/adjuntarComplemento`));
          }
          return <div className="subficha" key={subsanacion.id}>
            <header><strong>Subsanación</strong><Estado valor={subsanacion.estadoValidacion} /></header>
            <p>{subsanacion.descripcionCorreccion}</p>
            <small>{fecha(subsanacion.fechaPresentacion, true)}</small>
            {!!pasos.length && <div className="ficha-acciones"><Botones acciones={pasos} flujo={flujo} /></div>}
          </div>;
        })}
      </Ficha>;
    })}</div>
  </Panel>;
}

export function Expedientes({ flujo }: { flujo: Flujo }) {
  const { periodo, rol } = flujo;
  const registros = periodo.evaluaciones.flatMap((evaluacion) => evaluacion.expedientes.map((e) => ({ e, evaluacion })));
  const disponibles = periodo.evaluaciones.filter((evaluacion) => !evaluacion.cerradoEn);
  const nuevo = accion("Recibir expediente", `/contratos/${periodo.contrato.id}/expedientes`, [
    seleccionar("evaluacionId", "Evaluación del periodo", disponibles.map((e) => opcion(e.id, e.codigoInforme)),
      disponibles.length === 1 ? disponibles[0].id : undefined),
    moneda("montoSolicitado", "Monto solicitado"), numero("cantidadFolios", "Cantidad de folios"),
    numero("plazoEntregableDias", "Plazo del entregable en días"),
    { nombre: "documento", etiqueta: "Documento del entregable", tipo: "file", ayuda: "Se registra la huella SHA-256 del documento." },
    { nombre: "requierePruebasOConsultoria", etiqueta: "Requiere pruebas o corresponde a consultoría", tipo: "checkbox" },
  ]);
  return <Panel titulo="Expedientes de valorización" extra={(rol === ADMIN || rol === CONTRATISTA) && disponibles.length > 0 ?
    <Botones acciones={[nuevo]} flujo={flujo} /> : undefined}>
    {!registros.length && <Vacio titulo="Aún no hay expedientes" detalle="Abra la evaluación del periodo antes de registrar el entregable." />}
    <div className="fichas">{registros.map(({ e }) => {
      const base = `/expedientes/${e.id}`;
      const acciones: Accion[] = [];
      if (rol === ADMIN && !e.cerradoEn) {
        if (e.estadoExpediente === "recepcionado") acciones.push(accion("Abrir revisión documental", `${base}/abrirRevision`));
        if (e.estadoExpediente === "enRevisionDocumental") acciones.push(
          accion("Confirmar documentos completos", `${base}/revisarSustento`, [], { fijo: { documentacionCompleta: true } }),
          accion("Observar documentos", `${base}/revisarSustento`, [instante("venceSubsanacion", "Plazo de subsanación", horaLocal(undefined, 2))],
            { fijo: { documentacionCompleta: false } }),
        );
        if (e.estadoExpediente === "enEvaluacionTecnica") acciones.push(accion("Registrar evaluación con hallazgos", `${base}/evaluacionConHallazgos`, [
          instante("venceSubsanacion", "Plazo de subsanación", horaLocal(undefined, 2)),
        ]));
        if (e.estadoExpediente === "aptoParaTramite") acciones.push(accion("Remitir a Finanzas", `${base}/remitirAFinanzas`, [],
          { descripcion: "Se registra una intención de devengado pendiente de confirmación en el ERP." }));
        if (e.estadoExpediente === "remitidoAPago") acciones.push(accion("Registrar derivación", `${base}/registrarDerivacion`));
        if (e.estadoExpediente === "devuelto") acciones.push(accion("Archivar devolución", `${base}/archivarDevolucion`));
        if (flujo.relojDemo && ["enRevisionDocumental", "observado"].includes(e.estadoExpediente)) {
          acciones.push(reloj("ExpedienteValorizacion", e.id));
        }
      }
      if (rol === CONTRATISTA && e.estadoExpediente === "observado") acciones.push(accion("Subsanar documentos", `${base}/subsanarDocumentos`));
      const erp = periodo.fuentes.erp.dato.find((item) => item.recursoId === e.id);
      return <Ficha key={e.id} titulo={`Valorización · ${mes(periodo.periodo)}`} codigo={e.codigoExpediente}
        estado={e.estadoExpediente} cerrado={!!e.cerradoEn} acciones={<Botones acciones={acciones} flujo={flujo} />}>
        <Datos filas={[["Recepción", fecha(e.fechaRecepcion, true)], ["Vence revisión", fecha(e.venceRevisionEn, true)],
          ["Monto solicitado", soles(e.montoSolicitado)], ["Folios", e.cantidadFolios]]} />
        {e.plazoSubsanacionHasta && <p className="texto-ficha">Subsanación hasta {fecha(e.plazoSubsanacionHasta, true)}</p>}
        {e.avisoProximoVencimiento && <Aviso>Se acerca el vencimiento de revisión.</Aviso>}
        {e.plazoVencido && <Aviso tono="error">Venció el plazo de revisión.</Aviso>}
        {erp && <div className="fuentes"><FuenteDato fuente={periodo.fuentes.erp} detalle={etiqueta(erp.estado)} /></div>}
      </Ficha>;
    })}</div>
  </Panel>;
}

export function Penalidades({ flujo }: { flujo: Flujo }) {
  const { periodo, rol } = flujo;
  return <Panel titulo="Penalidades contractuales" extra={<span className="contador">{periodo.penalidades.length}</span>}>
    {!periodo.penalidades.length && <Vacio titulo="Sin penalidades registradas"
      detalle="La administración puede iniciar una penalidad cuando una observación vence con incumplimiento." />}
    <div className="fichas">{periodo.penalidades.map((p) => {
      const base = `/penalidades/${p.id}`;
      const acciones: Accion[] = [];
      const erp = periodo.fuentes.erp.dato.find((item) => item.recursoId === p.id);
      if (rol === ADMIN && !p.cerradoEn) {
        if (p.estado === "propuesta") acciones.push(accion("Evaluar penalidad", `${base}/evaluarPenalidad`));
        if (p.estado === "enCalculo") {
          const esMora = p.tipoPenalidad === "mora";
          acciones.push(accion("Sustentar cálculo", `${base}/validarMontoYSustento`, [
            parrafo("sustentoLegal", "Sustento de la penalidad"),
            ...(esMora ? [moneda("montoBase", "Monto base"), numero("plazoDias", "Plazo base en días"), numero("diasMora", "Días de mora")]
              : [moneda("montoPactado", "Monto pactado")]),
          ], esMora ? { transformar: ({ montoBase, plazoDias, diasMora, ...resto }) => ({ ...resto, baseMora: { monto: montoBase, plazoDias, diasMora } }) } : {}));
        }
        if (p.estado === "sustentada") acciones.push(accion("Aprobar aplicación", `${base}/aprobarAplicacion`, [],
          { descripcion: "La aplicación respeta el saldo disponible bajo el tope acumulado del 10 %." }));
        if (p.estado === "aplicada" && !erp) acciones.push(accion("Registrar intención de descuento", `${base}/registrarEnERP`, [],
          { descripcion: "La intención queda pendiente de confirmación del ERP." }));
        if (p.estado === "noAplicable") acciones.push(accion("Archivar decisión", `${base}/archivarDecision`));
        if (p.estado === "registradaEnERP") acciones.push(accion("Conservar historial", `${base}/conservarHistorial`));
      }
      return <Ficha key={p.id} titulo={p.tipoPenalidad === "mora" ? "Penalidad por mora" : "Penalidad pactada"}
        codigo={p.codigoPenalidad} estado={p.estado} acciones={<Botones acciones={acciones} flujo={flujo} />}>
        <Datos filas={[["Monto calculado", soles(p.montoCalculado)], ["Monto aplicado", soles(p.montoPenalidad)],
          ["Fecha de aplicación", fecha(p.fechaAplicacion, true)]]} />
        {p.sustentoLegal && <details><summary>Ver sustento</summary><p className="sustento">{p.sustentoLegal}</p></details>}
        {erp && <div className="fuentes"><FuenteDato fuente={periodo.fuentes.erp} detalle={etiqueta(erp.estado)} /></div>}
      </Ficha>;
    })}</div>
  </Panel>;
}
