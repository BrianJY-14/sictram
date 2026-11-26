import { randomUUID } from "node:crypto";
import { z } from "zod";
import { EstadoContrato, Prisma } from "../generated/prisma/client.js";
import { contrato, operacion } from "../dominio/index.js";
import { proveedorHabilitado, type IntencionErp } from "../dominio/puertos.js";
import { ADMIN, type Contexto, ErrorApi, estadoGuardado, exigir, LECTORES, paso, RechazoPersistido, type Rutas, texto } from "./comun.js";
import { consultarPuerto } from "./disponibilidad.js";

export async function prepararErp(ctx: Contexto, datos: Omit<IntencionErp, "estado" | "referencia">) {
  const previa = await ctx.tx.intencionErpLocal.findUnique({
    where: { tipo_recursoId: { tipo: datos.tipo, recursoId: datos.recursoId } },
  });
  if (previa) return { origen: "ERP", modo: "simulado", estado: "disponible", dato: previa } as const;

  const intencion = await consultarPuerto("ERP", () => ctx.puertos.erp.prepararIntencion(datos));
  if (intencion.estado !== "disponible") {
    throw new ErrorApi(503, "RNF-05 — el adaptador del ERP no está disponible para registrar la intención local.", "ERP-NO-DISPONIBLE");
  }
  const registro = await ctx.tx.intencionErpLocal.create({ data: intencion.dato });
  return { ...intencion, dato: registro };
}

export function instalarIntegraciones(rutas: Rutas) {
  rutas.get("/integraciones/rnp/:codigo", LECTORES, (ctx, p) =>
    consultarPuerto("RNP", () => ctx.puertos.registroProveedores.consultar(p.codigo!)));
  rutas.get("/integraciones/pladicop/contratos/:codigo", LECTORES, (ctx, p) =>
    consultarPuerto("Pladicop", () => ctx.puertos.portalContrataciones.consultarContrato(p.codigo!)));
  rutas.get("/integraciones/gis/tramos/:codigo", LECTORES, (ctx, p) =>
    consultarPuerto("GIS", () => ctx.puertos.geoRed.consultarTramo(p.codigo!)));

  rutas.post("/contratos/importarPladicop", [ADMIN], z.object({ numero: texto }), async (ctx, _p, body) => {
    const consulta = await consultarPuerto("Pladicop", () => ctx.puertos.portalContrataciones.consultarContrato(body.numero));
    if (consulta.estado !== "disponible") return new RechazoPersistido(
      new ErrorApi(consulta.estado === "no_disponible" ? 503 : 404, "Art. 41 de la Ley 32069 — la consulta del contrato en Pladicop no devolvió datos.", "PLADICOP-CONTRATO"),
      { fuentes: [consulta] },
    );
    const externo = consulta.dato;
    const rnp = await consultarPuerto("RNP", () => ctx.puertos.registroProveedores.consultar(externo.rucContratista));
    if (rnp.estado === "no_disponible") return new RechazoPersistido(
      new ErrorApi(503, "Art. 29.2 de la Ley 32069 — el RNP no está disponible.", "RNP-NO-DISPONIBLE"), { fuentes: [consulta, rnp] },
    );
    exigir(proveedorHabilitado(rnp, ctx.ahora) && rnp.estado === "disponible", 422,
      "RN-04 — el contratista importado requiere inscripción vigente. Art. 29.2 de la Ley 32069.");
    const existente = await ctx.tx.contrato.findUnique({ where: { numeroContrato: externo.numero } });
    if (existente) return { contrato: existente, fuentes: [consulta, rnp] };
    const contratista = await ctx.tx.contratista.upsert({
      where: { ruc: externo.rucContratista }, update: {},
      create: { ruc: externo.rucContratista, razonSocial: rnp.dato.razonSocial },
    });
    const id = randomUUID();
    const pasoInicial = await paso(ctx, contrato, id, null, operacion("perfeccionarContrato"), undefined);
    const nuevo = await ctx.tx.contrato.create({ data: {
      id, numeroContrato: externo.numero, contratistaId: contratista.id,
      fechaInicio: new Date(externo.fechaInicio), fechaFin: new Date(externo.fechaFin),
      montoTotalAdjudicado: new Prisma.Decimal(externo.montoAdjudicado), montoVigente: new Prisma.Decimal(externo.montoVigente),
      montoDisponible: new Prisma.Decimal(externo.montoVigente), montoComprometido: new Prisma.Decimal(0),
      estado: estadoGuardado(EstadoContrato, pasoInicial.siguiente),
    } });
    return { contrato: nuevo, fuentes: [consulta, rnp] };
  }, 201);
}
