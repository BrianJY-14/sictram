import { actividad, entry, FIN, INICIO, type Maquina, operacion } from "./motor.js";

export const tramoRed: Maquina<object> = {
  nombre: "TramoRed",
  estados: {
    Operativo: [entry("registrarEstado")],
    "En intervención": [actividad("registrarTrabajos")],
    "Pendiente de verificación": [entry("solicitarInspeccion")],
    "Operación restringida": [entry("registrarRestriccion")],
    "Fuera de servicio": [entry("registrarBaja")],
  },
  transiciones: [
    { desde: INICIO, evento: operacion("registrarTramo"), hasta: "Operativo" },
    { desde: "Operativo", evento: operacion("iniciarMantenimiento"), hasta: "En intervención" },
    { desde: "En intervención", evento: operacion("finalizarTrabajos"), hasta: "Pendiente de verificación" },
    { desde: "Pendiente de verificación", evento: operacion("inspeccionConforme"), hasta: "Operativo" },
    { desde: "Pendiente de verificación", evento: operacion("inspeccionConHallazgos"), hasta: "Operación restringida" },
    { desde: "Operación restringida", evento: operacion("programarCorreccion"), hasta: "En intervención" },
    { desde: "Operativo", evento: operacion("retirarDeServicio"), hasta: "Fuera de servicio" },
    { desde: "Operación restringida", evento: operacion("retirarDeServicio"), hasta: "Fuera de servicio" },
    { desde: "Fuera de servicio", evento: operacion("archivarFicha"), hasta: FIN },
  ],
};
