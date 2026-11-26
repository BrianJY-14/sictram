# SICTRAM en cinco minutos

El recorrido sigue una obligación del contrato ficticio `SICTRAM-DEMO-001` desde la programación hasta la conformidad. La firma en la demo queda atribuida al Área usuaria y se puede consultar en el historial del mismo periodo.

## Preparación antes de iniciar el cronómetro

1. Abra la salud de la API y espere a que devuelva `disponible`. Entre en SICTRAM y confirme que el contrato seleccionado es **SICTRAM-DEMO-001** y el periodo es **noviembre de 2026**. [Salud de la API](https://sictram-api.onrender.com/api/v1/salud) · [Aplicación](https://sictram.vercel.app/)
2. Tenga a mano los cuatro perfiles de demostración. Cambie de cuenta con **Cerrar sesión** o utilice perfiles distintos del navegador para tener las sesiones abiertas de antemano. [Cuentas de demostración](../README.md#arranque-local)
3. Descargue los dos archivos para tenerlos listos cuando se abran los formularios. [Evidencia de campo](demo/evidencia-campo.txt) · [Entregable de valorización](demo/entregable-valorizacion.txt)

El entorno publicado ya conserva el ensayo. Para exponerlo desde ese estado, muestre el resultado de cada paso en la sección indicada. Para repetir los registros desde el principio, arranque una instancia con una base PostgreSQL local nueva y ejecute `npm run db:demo`. [Arranque local](../README.md#arranque-local)

## 0:00–0:45 · Programar la supervisión

Como **Administración del contrato**, abra **Programas → Crear programa → Agregar tramo**. Seleccione `GIS-DEMO-001`, **Supervisor de Campo Demo**, riesgo **Alto** y frecuencia `1`. Envíe a revisión, apruebe el programa e inicie el periodo. Ahora use **Programar inspección** y marque la obligación `OBL-DEMO-001`.

En **Evaluaciones**, pulse **Abrir evaluación**. Puede mostrar el rechazo `RNF-07` pulsando **Iniciar evaluación** antes de que se notifique el acta. Cierre el mensaje con **Cancelar**.

## 0:45–1:25 · Registrar la visita

Como **Supervisor de campo**, abra **Inspecciones → Iniciar inspección → Registrar trabajo de campo**. Conserve la fecha y hora de captura y use latitud `-12.12000` y longitud `-77.02000`. Después pulse **Adjuntar evidencia**, cargue `evidencia-campo.txt` y escriba «Mantenimiento preventivo verificado en el tramo GIS-DEMO-001». El RUC ficticio del contratista titular viene precargado.

En **Evidencias** se ve la versión 1 y el origen **Almacén de evidencias · Simulado**.

## 1:25–1:55 · Validar la evidencia y el resultado

Como **Administración del contrato**, pulse **Evidencias → Validar evidencia**. Pase a **Inspecciones → Validar resultado de campo** y seleccione **Conforme**. Muestre el resultado registrado en la ficha del tramo.

## 1:55–2:35 · Registrar el acta

Como **Supervisor de campo**, vuelva a la misma inspección. Pulse **Emitir acta de campo → Enviar acta a verificación → Comprobar datos del acta → Firmar acta → Registrar acta firmada → Notificar a evaluación**. Confirme las acciones en cada diálogo.

El acta queda disponible en la evaluación del periodo. En **Historial**, la operación `notificarEvaluacion` muestra quién la notificó.

## 2:35–3:05 · Presentar el expediente

Como **Contratista**, abra **Expedientes → Recibir expediente**. Use la evaluación del periodo, `1200.50` como monto solicitado, `1` folio y `10` días como plazo del entregable ficticio. Adjunte `entregable-valorizacion.txt` y confirme. Muestre el estado **Recepcionado** y la fecha límite de revisión.

## 3:05–4:20 · Evaluar el servicio y preparar la conformidad

Como **Administración del contrato**, abra la revisión documental del expediente y pulse **Confirmar documentos completos**. En **Evaluaciones**, pulse **Iniciar evaluación → Contrastar obligaciones**. Escriba «Mantenimiento preventivo verificado en campo en el tramo GIS-DEMO-001» y marque **Cumple**. Pulse **Emitir evaluación → Preparar conformidad**.

En **Conformidades**, pulse **Verificar sustento → Validar requisitos** y confirme el expediente asociado. La ficha queda en **Pendiente de firma**.

## 4:20–5:00 · Emitir y mostrar la trazabilidad

Como **Área usuaria**, entre en **Conformidades → Firmar y emitir conformidad**. Confirme el expediente y el importe de S/ 1 200,50. Abra **Ver informe** y muestre el resultado **Conforme** y la responsable **Área Usuaria Demo**.

En **Historial**, busque `firmarInforme` y muestre la transición **Pendiente de firma → Emitido**, con el autor y la fecha. [Captura del informe emitido](demo/conformidad-emitida.jpg) · [Captura de la firma en el historial](demo/historial-firma.jpg)

## Resultado del ensayo publicado

El 26 de noviembre de 2026 se verificó el flujo en la web con los cuatro roles. El informe `CON-798b8e58-fb8c-4d04-8092-3a04a98e1ecb` quedó emitido por **Área Usuaria Demo** por S/ 1 200,50.
