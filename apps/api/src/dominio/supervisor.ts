import { actividad, entry, FIN, INICIO, type Maquina, operacion } from "./motor.js";

export const supervisor: Maquina<object> = {
  nombre: "Supervisor",
  estados: {
    Registrado: [entry("validarIdentidad")],
    Disponible: [entry("habilitarAsignacion")],
    Asignado: [entry("vincularInspeccion")],
    "En campo": [actividad("realizarInspeccion")],
    "No disponible": [entry("registrarMotivo")],
    Inactivo: [entry("cerrarHabilitacion")],
  },
  transiciones: [
    { desde: INICIO, evento: operacion("registrarSupervisor"), hasta: "Registrado" },
    { desde: "Registrado", evento: operacion("habilitarSupervisor"), hasta: "Disponible" },
    { desde: "Disponible", evento: operacion("asignarInspeccion"), hasta: "Asignado" },
    { desde: "Asignado", evento: operacion("iniciarInspeccion"), hasta: "En campo" },
    { desde: "En campo", evento: operacion("registrarInspeccion"), hasta: "Disponible" },
    { desde: "Disponible", evento: operacion("reportarIndisponibilidad"), hasta: "No disponible" },
    { desde: "No disponible", evento: operacion("restablecerDisponibilidad"), hasta: "Disponible" },
    { desde: "Disponible", evento: operacion("darDeBaja"), hasta: "Inactivo" },
    { desde: "Inactivo", evento: operacion("archivarRegistro"), hasta: FIN },
  ],
};
