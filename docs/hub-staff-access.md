# Acceso docente desde HUB

Bitácoras usa `musicala-docentes-hub/teacherDirectory` y `hubUsers` como fuente del directorio docente. `hubUsers` prevalece sobre la copia pública y se comprueban `enabled` y `accessExpiresAt`.

- `resolveHubStaffAccess`: callable autenticado; verifica correo autenticado y confirmado, consulta HUB y actualiza únicamente el perfil técnico del mismo correo en Bitácoras. No toma un correo arbitrario del navegador ni permite asignar administradores.
- `syncHubStaffAccess`: sincronización cada minuto; incorpora docentes, aplica bajas/vencimientos y desactiva perfiles docentes que ya no están en el HUB. La primera inicialización del servicio de Scheduler puede demorar; comprobar una ejecución real antes de darla por verificada.
- El servicio tiene lectura en HUB (`roles/datastore.viewer`); no escribe en el HUB. Los perfiles locales siguen respaldando las reglas actuales. No se cambian reglas ni se habilita escritura pública en Firestore.
- Las funciones pertenecen a la nueva codebase `staff-access`. Publicar con `firebase deploy --only functions:staff-access --project bitacoras-de-clase`; no usar un deploy general.
- El callable es invocable públicamente a nivel HTTP para permitir el protocolo Firebase, pero exige Firebase Auth y correo verificado dentro del manejador. El sincronizador programado requiere al invocador de servicio de Scheduler.
- Los administradores existentes conservan su rol y alcance. Los perfiles de estudiante/acudiente y roles desconocidos nunca se convierten automáticamente; sus conflictos requieren revisar la identidad con coordinación.
- La configuración ya no permite agregar, importar o quitar docentes. Se conserva el catálogo anterior almacenado para auditoría; no se usa como fuente de acceso ni se vuelve a guardar desde esta pantalla.
- Guardar categorías/componentes no cambia docentes ni perfiles. Los selectores toman el directorio verificado del HUB.
- Una caída del HUB no aplica una lista vacía ni desactiva perfiles en masa. El acceso docente falla de forma cerrada; no usa un perfil antiguo como autorización de respaldo.
- Una sesión docente ya abierta deja de poder operar cuando se sincroniza su baja en el perfil local. La pantalla puede requerir recarga para reflejar el mensaje.

Pruebas: `node --test functions-staff/test/*.test.cjs`, `node tests/hub-staff-access.test.mjs`, `node tests/hub-staff-catalogs.test.mjs`. Los respaldos y lecturas de verificación viven en `output/` local y no se publican ni se agregan a Git.
