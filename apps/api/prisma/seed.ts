import "dotenv/config";
import { randomBytes, scryptSync } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { z } from "zod";
import { PrismaClient } from "../src/generated/prisma/client.js";
import { conexionPostgres } from "../src/postgres.js";
import { contratosDemoSupervision } from "../src/demo/supervision.js";

const { DATABASE_URL, DEMO_PASSWORD } = z.object({
  DATABASE_URL: z.url(),
  DEMO_PASSWORD: z.string().min(12),
}).parse(process.env, { reportInput: false });

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: conexionPostgres(DATABASE_URL) }) });
const numeroContrato = "SICTRAM-DEMO-001";

function protegerClave(clave: string): string {
  const sal = randomBytes(16).toString("hex");
  const derivada = scryptSync(clave, sal, 64).toString("hex");
  return `scrypt:${sal}:${derivada}`;
}

async function sembrarDemo() {
  const cuentas = [
    { correo: "administracion@sictram.example", nombre: "Administración Demo", rol: "administracion_contrato" },
    { correo: "supervision@sictram.example", nombre: "Supervisión Demo", rol: "supervisor_campo" },
    { correo: "area.usuaria@sictram.example", nombre: "Área Usuaria Demo", rol: "area_usuaria" },
    { correo: "contratista@sictram.example", nombre: "Contratista Demo", rol: "contratista" },
  ] as const;

  const cuentasProtegidas = cuentas.map((cuenta) => ({ ...cuenta, claveHash: protegerClave(DEMO_PASSWORD) }));

  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 AS bloqueo FROM pg_advisory_xact_lock(604001)`;

    const contratista = await tx.contratista.upsert({
      where: { ruc: "20900000002" },
      update: {},
      create: { ruc: "20900000002", razonSocial: "Mantenimiento de Redes Demo S.A.C." },
    });
    const tipoTramo = await tx.tipoTramoRed.upsert({
      where: { codigoTipoTramo: "DEMO-PVC-08" },
      update: {},
      create: {
        codigoTipoTramo: "DEMO-PVC-08",
        materialTuberia: "PVC",
        diametroPulgadas: "8.00",
        frecuenciaMantenimiento: 1,
      },
    });
    const estadoPrevio = await tx.supervisor.findUnique({ where: { dni: "00000001" } });
    const supervisor = await tx.supervisor.upsert({
      where: { dni: "00000001" },
      update: {},
      create: {
        dni: "00000001",
        nombres: "Supervisor de Campo Demo",
        cipColegiatura: "CIP-DEMO-001",
        estadoDisponibilidad: "disponible",
      },
    });

    await tx.usuario.createMany({
      data: cuentasProtegidas.map((cuenta) => ({
        ...cuenta,
        supervisorId: cuenta.rol === "supervisor_campo" ? supervisor.id : undefined,
        contratistaId: cuenta.rol === "contratista" ? contratista.id : undefined,
      })),
      skipDuplicates: true,
    });

    const autor = await tx.usuario.findUniqueOrThrow({
      where: { correo: cuentas[0].correo },
      select: { id: true, nombre: true },
    });
    const actor = { autorId: autor.id, autor: autor.nombre };

    if (!estadoPrevio) {
      await tx.auditoriaTransicion.createMany({
        data: [
          { ...actor, entidad: "Supervisor", entidadId: supervisor.id, evento: "registrarSupervisor", estadoSiguiente: "Registrado" },
          { ...actor, entidad: "Supervisor", entidadId: supervisor.id, evento: "habilitarSupervisor", estadoAnterior: "Registrado", estadoSiguiente: "Disponible" },
        ],
      });
    }

    const contratoExistente = await tx.contrato.findUnique({ where: { numeroContrato } });
    const contrato = await tx.contrato.upsert({
      where: { numeroContrato },
      update: {},
      create: {
        numeroContrato,
        contratistaId: contratista.id,
        fechaInicio: new Date("2026-11-01T00:00:00Z"),
        fechaFin: new Date("2027-01-31T00:00:00Z"),
        montoTotalAdjudicado: "120000.00",
        montoVigente: "120000.00",
        montoDisponible: "120000.00",
        montoComprometido: "0.00",
        estado: "enEjecucion",
      },
    });

    if (!contratoExistente) {
      await tx.auditoriaTransicion.createMany({
        data: [
          { ...actor, entidad: "Contrato", entidadId: contrato.id, evento: "perfeccionarContrato", estadoSiguiente: "Suscrito" },
          { ...actor, entidad: "Contrato", entidadId: contrato.id, evento: "iniciarVigencia", estadoAnterior: "Suscrito", estadoSiguiente: "En ejecución" },
        ],
      });
    }

    const codigoTramoGIS = "GIS-DEMO-001";
    const tramoExistente = await tx.tramoRed.findUnique({ where: { codigoTramoGIS } });
    if (!tramoExistente) {
      const tramo = await tx.tramoRed.create({
        data: {
          codigoTramoGIS,
          coordenadaInicio: "-12.12000,-77.02000",
          coordenadaFin: "-12.12100,-77.02000",
          longitudMetros: "110.00",
          estadoOperativo: "operativo",
          riesgoAlto: true,
          tipoTramoId: tipoTramo.id,
          contratoId: contrato.id,
        },
      });

      await tx.auditoriaTransicion.create({
        data: { ...actor, entidad: "TramoRed", entidadId: tramo.id, evento: "registrarTramo", estadoSiguiente: "Operativo" },
      });
    }

    const codigoObligacion = "OBL-DEMO-001";
    await tx.obligacionContractual.upsert({
      where: { contratoId_codigoObligacion: { contratoId: contrato.id, codigoObligacion } },
      update: {},
      create: {
        contratoId: contrato.id,
        codigoObligacion,
        descripcionObligacion: "Ejecutar el mantenimiento preventivo del tramo de demostración.",
        hechoVerificable: "Mantenimiento preventivo ejecutado en el tramo GIS-DEMO-001.",
        criterioAceptacion: "Actividad y tramo coinciden con el entregable simulado.",
      },
    });

    for (const [indice, letra] of ["B", "C", "D"].entries()) {
      const dni = String(indice + 2).padStart(8, "0");
      const nombre = `Supervisor Demo ${letra}`;
      const adicional = await tx.supervisor.upsert({ where: { dni }, update: {},
        create: { dni, nombres: nombre, cipColegiatura: `CIP-DEMO-${letra}`, estadoDisponibilidad: "disponible" } });
      const correo = `supervision.${letra.toLowerCase()}@sictram.example`;
      await tx.usuario.upsert({ where: { correo }, update: {},
        create: { correo, nombre, rol: "supervisor_campo", supervisorId: adicional.id, claveHash: protegerClave(DEMO_PASSWORD) } });
    }

    for (const datos of contratosDemoSupervision) {
      if (await tx.contrato.findUnique({ where: { numeroContrato: datos.numero }, select: { id: true } })) continue;
      const empresa = await tx.contratista.upsert({ where: { ruc: datos.ruc }, update: {},
        create: { ruc: datos.ruc, razonSocial: datos.empresa } });
      const nuevo = await tx.contrato.create({ data: {
        numeroContrato: datos.numero, objetoContrato: datos.objeto, zonaServicio: datos.zona,
        contratistaId: empresa.id, fechaInicio: new Date(datos.inicio), fechaFin: new Date(datos.fin), estado: datos.estado,
        montoTotalAdjudicado: "120000.00", montoVigente: "120000.00", montoDisponible: "120000.00", montoComprometido: "0.00",
        obligaciones: { create: datos.obligaciones.map((o) => ({
          codigoObligacion: o.codigo, descripcionObligacion: o.actividad, hechoVerificable: `${o.actividad} en el tramo asignado.`,
          criterioAceptacion: "Verificar los parámetros pactados de la obligación.", parametrosVerificacion: { ...o.parametros },
        })) },
      } });
      await tx.auditoriaTransicion.create({ data: {
        ...actor, entidad: "Contrato", entidadId: nuevo.id, evento: "sembrarCatalogoDemostracion",
        estadoSiguiente: { enEjecucion: "En ejecución", finalizado: "Finalizado", suscrito: "Suscrito" }[datos.estado],
      } });
      for (const tramo of datos.tramos) {
        const codigoTipoTramo = `DEMO-${datos.material}-${String(tramo.diametro).padStart(2, "0")}`;
        const tipo = await tx.tipoTramoRed.upsert({ where: { codigoTipoTramo }, update: {},
          create: { codigoTipoTramo, materialTuberia: datos.material, diametroPulgadas: tramo.diametro, frecuenciaMantenimiento: 1 } });
        await tx.tramoRed.create({ data: {
          codigoTramoGIS: tramo.codigo, nombre: tramo.nombre, riesgoCatalogado: tramo.riesgo,
          riesgoAlto: tramo.riesgo === "alto", pendienteAnteriorDemo: tramo.pendiente,
          coordenadaInicio: tramo.coordenadaInicio, coordenadaFin: tramo.coordenadaFin, longitudMetros: tramo.longitud,
          estadoOperativo: "operativo", tipoTramoId: tipo.id, contratoId: nuevo.id,
        } });
      }
    }
  }, { timeout: 70_000 });

  console.log(`Datos ficticios disponibles para el contrato ${numeroContrato}.`);
}

try {
  await sembrarDemo();
} finally {
  await prisma.$disconnect();
}
