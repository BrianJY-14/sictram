# SICTRAM en cinco minutos

Use `SICTRAM-CTR-001` para mostrar los formularios de diciembre. Para enseñar el recorrido completo con una conformidad ya emitida, seleccione `SICTRAM-DEMO-001` y **noviembre de 2026**. La firma del Área usuaria queda en el historial del periodo.

## Preparación antes de iniciar el cronómetro

1. Abra la salud de la API y espere a que devuelva `disponible`. Entre en SICTRAM y seleccione el contrato y periodo del escenario que va a mostrar. [Salud de la API](https://sictram-api.onrender.com/api/v1/salud) · [Aplicación](https://sictram.vercel.app/)
2. Tenga a mano los cuatro perfiles de demostración. Cambie de cuenta con **Cerrar sesión** o utilice perfiles distintos del navegador para tener las sesiones abiertas de antemano. [Cuentas de demostración](../README.md#arranque-local)
3. Descargue los dos archivos para tenerlos listos cuando se abran los formularios. [Evidencia de campo](demo/evidencia-campo.txt) · [Entregable de valorización](demo/entregable-valorizacion.txt)

El ensayo de noviembre conserva el resultado final. Para crear registros durante la exposición sin afectar un ensayo compartido, arranque una instancia con una base PostgreSQL local nueva y ejecute `npm run db:demo`. [Arranque local](../README.md#arranque-local)

## 0:00–0:45 · Programar la supervisión

Como **Administración del contrato**, seleccione **diciembre de 2026**, el contrato `SICTRAM-CTR-001` y **Programas → Programar supervisión**. Agregue los tramos requeridos según **Cobertura mínima (RN-05)**, asigne supervisor y seleccione las obligaciones y fechas de visita. Por ejemplo, programe `GIS-001-01` para el 8 y el 19 de diciembre. Explique que el riesgo viene del contrato y que el sistema genera las visitas cuando el programa entra en ejecución.

En **Evaluaciones**, pulse **Abrir evaluación**. Puede mostrar el rechazo `RNF-07` pulsando **Iniciar evaluación** antes de que se notifique el acta. Cierre el mensaje con **Cancelar**.

## 0:45–1:25 · Registrar la visita

Como **Supervisor de campo**, abra una visita asignada de `GIS-001-01` e iníciela. En **Registrar verificación en campo**, ingrese 110 m de longitud, 3 % de sedimentos y **Cumple** en los otros tres criterios. Complete la visita con las coordenadas ficticias `-12.12000, -77.02000`. Use **Adjuntar evidencia** para cargar `evidencia-campo.txt` y asociarla al criterio **Longitud de colector limpiada**. Compruebe que al volver se conservan las mediciones, muestre el puntaje preliminar y envíe el resultado a Administración.

En **Evidencias** se ve la versión 1 y el origen **Almacén de evidencias · Simulado**.

## 1:25–1:55 · Validar la evidencia y el resultado

Como **Administración del contrato**, pulse **Evidencias → Validar evidencia**. Pase a **Inspecciones → Validar resultado de campo** y confirme el resultado. Muestre el estado definitivo y cómo consultar el acta. Si repite con un criterio incumplido, muestre también la observación.

## 1:55–2:35 · Registrar el acta

Como **Supervisor de campo**, vuelva a la misma inspección. Pulse **Emitir acta de campo → Enviar acta a verificación → Comprobar datos del acta → Firmar acta → Registrar acta firmada → Notificar a evaluación**. Confirme las acciones en cada diálogo.

El acta queda disponible en la evaluación del periodo. En **Historial**, la operación `notificarEvaluacion` muestra quién la notificó.

## 2:35–3:05 · Presentar el expediente

Como **Contratista**, abra **Expedientes → Recibir expediente**. Use la evaluación del periodo, `1200.50` como monto solicitado, `1` folio y `10` días como plazo del entregable ficticio. Adjunte `entregable-valorizacion.txt` y confirme. Muestre el estado **Recepcionado** y la fecha límite de revisión.

## 3:05–4:20 · Evaluar el servicio y preparar la conformidad

Como **Administración del contrato**, abra la revisión documental del expediente y pulse **Confirmar documentos completos**. En **Evaluaciones**, pulse **Iniciar evaluación → Contrastar obligaciones**. Describa brevemente el hecho verificado en el tramo evaluado y marque **Cumple** si corresponde. Pulse **Emitir evaluación → Preparar conformidad**.

En **Conformidades**, pulse **Verificar sustento → Validar requisitos** y confirme el expediente asociado. La ficha queda en **Pendiente de firma**.

## 4:20–5:00 · Emitir y mostrar la trazabilidad

Como **Área usuaria**, entre en **Conformidades → Firmar y emitir conformidad**. Confirme el expediente y el importe de S/ 1 200,50. Abra **Ver informe** y muestre el resultado **Conforme** y la responsable **Área Usuaria Demo**.

En **Historial**, busque `firmarInforme` y muestre la transición **Pendiente de firma → Emitido**, con el autor y la fecha. [Captura del informe emitido](demo/conformidad-emitida.jpg) · [Captura de la firma en el historial](demo/historial-firma.jpg)

## Resultado del ensayo publicado

El 26 de noviembre de 2026 se verificó el flujo en la web con los cuatro roles. El informe `CON-798b8e58-fb8c-4d04-8092-3a04a98e1ecb` quedó emitido por **Área Usuaria Demo** por S/ 1 200,50.
