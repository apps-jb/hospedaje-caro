# El Hospedaje de Caro

App web para manejar los apartamentos de renta corta: un calendario del mes con las reservas de Airbnb y Booking de todos los apartamentos, las reservas con sus abonos, un dashboard para cada dueño, los gastos y un comprobante en PDF para el huésped.

La app **solo lee** los calendarios de Airbnb y Booking. No cambia nada allá: ni fechas, ni precios, ni disponibilidad.

## Qué hay aquí

- `apps-script/`: la app (Google Apps Script). Guarda todo en una hoja de Google que crea sola.
- `index.html`, `sw.js` y los íconos: la página de GitHub Pages que abre la app a pantalla completa, la deja instalar en el celular y guarda una copia para verla sin internet.
- `.github/workflows/apps-script.yml`: cada cambio en `apps-script/` se sube solo a Apps Script.
- `test/test.js`: pruebas de la lectura de calendarios (`node test/test.js`).

## Instalación (una sola vez)

1. **Proyecto de Apps Script.** En script.google.com, crea un proyecto nuevo llamado *El Hospedaje de Caro*. En Configuración del proyecto copia el **ID de la secuencia de comandos** (SCRIPT_ID).
2. **Secretos del repositorio.** En GitHub, Settings › Secrets and variables › Actions, crea:
   - `CLASPRC_JSON`: el mismo valor que ya usa el repositorio de VMA.
   - `SCRIPT_ID`: el del paso 1.
   - `DEPLOYMENT_ID`: lo creas en el paso 4; mientras tanto, la acción fallará en el último paso, y eso es normal.
3. **Subir el código.** En Actions, corre *Publicar en Apps Script* (o haz cualquier cambio en `apps-script/`). El código queda en el proyecto.
4. **Implementar.** En el editor de Apps Script: Implementar › Nueva implementación › Aplicación web, *Ejecutar como: Yo*, *Quién tiene acceso: Cualquier usuario*. Copia el **ID de implementación** (va en el secreto `DEPLOYMENT_ID`) y el **link que termina en /exec**.
5. **Dar permisos.** En el editor, elige la función `configurar` y dale ▶ Ejecutar. Acepta los permisos. Esto crea la hoja de datos y la lectura de calendarios cada 30 minutos.
6. **Página de GitHub.** En `index.html`, cambia la línea `var APP = 'PEGA_AQUI_EL_LINK_EXEC';` por el link /exec. Para GitHub Pages gratis el repositorio debe ser público: Settings › General › Change visibility, y luego Settings › Pages › Deploy from a branch › `main` / `(root)`. La app queda en `https://apps-jb.github.io/hospedaje-caro/`.
7. **Primera entrada.** Abre la app: pide crear la clave de administradora (mínimo 6 caracteres). Luego, en **Ajustes**, completa cada apartamento (dueño, dirección, color, % de administración) y pega los enlaces de calendario.

La clave y los datos de los huéspedes no están en este repositorio: viven en la hoja de Google y en las propiedades del proyecto de Apps Script.

## Enlaces de calendario

- **Airbnb:** Anuncios › el anuncio › Disponibilidad › Conectar calendarios › Exportar calendario. Copia el enlace.
- **Booking:** Extranet › Tarifas y disponibilidad › Sincronizar calendarios › Exportar calendario. Copia el enlace.

Un apartamento puede tener varios enlaces (por ejemplo, dos anuncios de Airbnb y uno de Booking). Si la misma reserva aparece en Airbnb y como bloqueo en Booking, la app muestra solo la reserva real.

## Cómo se calcula el dashboard

- Los ingresos de una reserva cuentan en el mes en que entra el huésped.
- Comisión: Booking 15 % y Airbnb 3 % por defecto (se cambia en Ajustes); se puede corregir en cada reserva.
- Administración: el % de cada apartamento sobre lo neto (ingresos menos comisión).
- **Para el dueño** = ingresos − comisión − gastos del apartamento − administración.
- Ocupación: noches ocupadas del mes sobre las noches del mes.
