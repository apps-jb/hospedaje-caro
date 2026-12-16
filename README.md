# El Hospedaje de Caro

App web para manejar los apartamentos de renta corta: un calendario del mes con las reservas de Airbnb y Booking de todos los apartamentos, las reservas con sus abonos, un dashboard para cada dueño, los gastos y un comprobante en PDF para el huésped.

La app **solo lee** los calendarios de Airbnb y Booking. No cambia nada allá: ni fechas, ni precios, ni disponibilidad.

## Qué hay aquí

- `apps-script/`: la app (Google Apps Script). Guarda todo en una hoja de Google que crea sola.
- `index.html`, `sw.js` y los íconos: la página de GitHub Pages que abre la app a pantalla completa, la deja instalar en el celular y guarda una copia para verla sin internet.
- `.github/workflows/apps-script.yml`: cada cambio en `apps-script/` se sube solo a Apps Script.
- `test/test.js`: pruebas de la lectura de calendarios (`node test/test.js`).

## Instalación paso a paso

Hazlo con la cuenta de Google que va a ser dueña de los datos (la hoja de reservas queda en su Drive), en un computador.

### Paso 1. Encender la API de Apps Script
1. Abre https://script.google.com/home/usersettings
2. Donde dice **API de Google Apps Script**, si está en Desactivado, tócalo y ponlo en **Activado**.

Sale bien si queda en Activado. Si ya usas VMA o Lumina con GitHub, seguramente ya está encendida.

### Paso 2. Crear el proyecto de Apps Script
1. Abre https://script.google.com y toca **Nuevo proyecto** (arriba a la izquierda).
2. Arriba, donde dice **Proyecto sin título**, tócalo, escribe *El Hospedaje de Caro* y toca **Cambiar nombre**.
3. En el menú de la izquierda toca el engranaje **Configuración del proyecto**.
4. En **IDs**, junto a **ID de secuencia de comandos**, toca **Copiar**. Guárdalo en una nota: es el **SCRIPT_ID**.

No pegues código aquí: GitHub lo sube solo en el paso 5.

### Paso 3. Conseguir CLASPRC_JSON
Es el permiso que deja a GitHub subir código a tu Apps Script. Es el mismo valor que ya tiene el repositorio de VMA, pero GitHub no deja ver un secreto guardado. Busca si lo tienes guardado en una nota o en el archivo `.clasprc.json` del computador donde configuraste VMA (en Windows está en `C:\Users\TU_USUARIO\.clasprc.json`; en Mac, en tu carpeta de usuario, y se ve con Cmd + Shift + punto).

Si no lo encuentras, créalo de nuevo (necesitas Node.js, de https://nodejs.org):
1. Abre la Terminal (Mac) o el Símbolo del sistema (Windows).
2. Escribe `npm install -g @google/clasp` y Enter.
3. Escribe `clasp login` y Enter. Se abre Google: elige la misma cuenta del paso 2 y toca **Permitir**.
4. Abre el archivo `.clasprc.json` que se acaba de crear y copia **todo** su contenido, desde la primera `{` hasta la última `}`.

Ojo: si creas uno nuevo, el de VMA puede dejar de servir. En ese caso pon este mismo valor también en el secreto CLASPRC_JSON del repositorio de VMA.

### Paso 4. Guardar los secretos en GitHub
1. Abre https://github.com/apps-jb/hospedaje-caro
2. Toca **Settings** (arriba a la derecha, con un engranaje).
3. En el menú de la izquierda: **Secrets and variables** › **Actions**.
4. Toca **New repository secret**. En **Name** escribe `SCRIPT_ID`, en **Secret** pega el ID del paso 2 y toca **Add secret**.
5. Otra vez **New repository secret**: Name `CLASPRC_JSON`, Secret el contenido del paso 3, **Add secret**.

Sale bien si en la lista ves los dos nombres.

### Paso 5. Subir el código a Apps Script
1. En el repositorio, toca la pestaña **Actions**.
2. A la izquierda toca **Publicar en Apps Script**.
3. A la derecha toca **Run workflow** y luego el botón verde **Run workflow**.
4. Espera uno o dos minutos y recarga la página.

Sale bien si aparece un círculo verde con ✓. Vuelve al proyecto de Apps Script y recarga: deben verse los archivos **Code.gs** e **Index.html**.

Si sale una ✗ roja, tócala y luego toca **publicar** para leer el error:
- *Faltan los secretos*: revisa que los nombres estén escritos igual que en el paso 4.
- *User has not enabled the Apps Script API*: haz el paso 1 y vuelve a correrlo.
- *invalid_grant* o *unauthorized*: el CLASPRC_JSON ya no sirve; haz de nuevo el paso 3 y reemplázalo (toca el secreto › **Update secret**).

### Paso 6. Dar permisos y crear la hoja
1. En el editor de Apps Script, abre **Code.gs**.
2. Arriba, en la lista de funciones (junto a **Depurar**), elige **configurar**.
3. Toca **Ejecutar**.
4. Sale **Se necesita autorización**: toca **Revisar permisos**, elige tu cuenta.
5. Si dice **Google no ha verificado esta aplicación**, toca **Configuración avanzada** y luego **Ir a El Hospedaje de Caro (no seguro)**. Es normal: la app es tuya.
6. Toca **Permitir** (o **Seleccionar todo** y **Continuar**).

Sale bien si abajo, en el **Registro de ejecución**, dice **Ejecución completada**. En tu Drive aparece la hoja *El Hospedaje de Caro · datos*, y en el reloj de la izquierda (**Activadores**) aparece *sincronizarTodo* cada hora (si ya existía uno cada 2 horas, la app lo cambia sola la próxima vez que la abras). Si quieres ver una reserva nueva antes, toca **Sincronizar** en la app.

### Paso 7. Publicar la app
1. Arriba a la derecha toca **Implementar** › **Nueva implementación**.
2. Junto a **Seleccionar tipo** toca el engranaje y elige **Aplicación web**.
3. Descripción: *Hospedaje*. **Ejecutar como**: *Yo (tu correo)*. **Quién tiene acceso**: *Cualquier usuario* (la opción que no dice «con una cuenta de Google»).
4. Toca **Implementar**.
5. Copia el **ID de implementación** (es el DEPLOYMENT_ID) y la **URL** que termina en **/exec**. Toca **Listo**.
6. Abre esa URL /exec **de una vez** y crea la clave de administradora (mínimo 6 caracteres). La primera persona que la abra es la que crea la clave.

### Paso 8. Último secreto
En GitHub, como en el paso 4, crea el secreto `DEPLOYMENT_ID` con el ID del paso 7. Desde ahora, cada cambio que suba se publica solo y el link /exec nunca cambia.

### Paso 9. La página de GitHub (para instalarla en el celular)
1. En el repositorio: **Settings** › **General**, baja hasta el final (**Danger Zone**) › **Change visibility** › **Change to public** y confirma. Solo queda público el código: las reservas, los huéspedes y la clave están en tu hoja de Google, no en GitHub.
2. **Settings** › **Pages**. En **Source** elige **Deploy from a branch**; en **Branch** elige **main** y **/(root)**; toca **Save**.
3. Espera dos minutos y recarga: arriba sale **Your site is live at** https://apps-jb.github.io/hospedaje-caro/
4. Mándame la URL /exec del paso 7 y yo la pongo en esa página. Luego la abres en el celular y la agregas a la pantalla de inicio (en iPhone: Compartir › **Agregar a inicio**; en Android: menú ⋮ › **Instalar app**).

### Paso 10. Empezar a usarla
En **Configuración** (menú lateral), completa cada apartamento (dueño, color, % de administración) y conecta sus calendarios con **+ Nuevo**. En **Datos del comprobante › Por apartamento** pon la dirección, la ciudad, el número de RNT y sube el documento RNT (PDF, JPG o PNG de hasta 3 MB): el comprobante de cada reserva sale con esos datos y con el RNT como segunda hoja. El documento queda guardado en la hoja de datos (pestaña Archivos) y en el celular para usarlo sin conexión.

Enlaces de calendario:
- **Airbnb:** Anuncios › el anuncio › Disponibilidad › Conectar calendarios › Exportar calendario › copiar el enlace.
- **Booking:** Extranet › Tarifas y disponibilidad › Sincronizar calendarios › Exportar calendario › copiar el enlace.

### Plan B, si GitHub no sube el código
Abre los archivos `apps-script/Code.gs` e `apps-script/Index.html` en GitHub, toca el ícono de copiar, y pégalos a mano en el editor de Apps Script (en Index.html: **+** › **HTML**, nombre `Index`). Sigue desde el paso 6.

## Enlaces de calendario

- **Airbnb:** Anuncios › el anuncio › Disponibilidad › Conectar calendarios › Exportar calendario. Copia el enlace.
- **Booking:** Extranet › Tarifas y disponibilidad › Sincronizar calendarios › Exportar calendario. Copia el enlace.

Un apartamento puede tener varios enlaces (por ejemplo, dos anuncios de Airbnb y uno de Booking). Si la misma reserva aparece en Airbnb y como bloqueo en Booking, la app muestra solo la reserva real.

## Cómo se calcula el dashboard

- Los ingresos de una reserva cuentan en el mes en que entra el huésped.
- Comisión: Booking 15 % y Airbnb 3 % por defecto, más el IVA sobre esa comisión (19 % por defecto); los tres se cambian en Configuración. La comisión de cada reserva ya incluye el IVA y se puede corregir a mano.
- Airbnb descuenta su comisión y nos gira el neto: el saldo de una reserva de Airbnb es lo que falta por recibir de Airbnb (total − comisión − lo recibido). En Booking se cobra todo al huésped y la comisión se le paga a Booking: cada reserva de Booking muestra «Por pagar a Booking» hasta que se marque como pagada, y el dashboard suma lo pendiente. La comisión de Booking se paga una vez al mes: en el Dashboard, «Marcar el mes como pagado» marca de una vez todas las reservas de Booking de ese mes (y de ese apartamento, si estás viendo uno).
- Administración: el % de cada apartamento sobre lo neto (ingresos menos comisión).
- **Para el dueño** = ingresos − comisión − gastos del apartamento − administración.
- Ocupación: noches ocupadas del mes sobre las noches del mes.

- En el calendario, cada reserva lleva un sello redondo con el canal: coral = Airbnb, azul = Booking, dorado = directa. Al abrirla sale el **anuncio** por el que llegó. El nombre del anuncio se escribe al conectar o editar cada calendario (si no, sale «Anuncio de Airbnb · apartamento»).

## Estrategia

Pestaña **Estrategia** (menú lateral › Administración). Todo sale de las reservas de la app, del CSV de Airbnb o de lo que tú anotas; si falta un dato, lo avisa en vez de inventarlo.

- **Anuncios de la zona** (hoja `Competidores`): anota el anuncio propio de cada apartamento (marca «Es el anuncio de este apartamento»; sale con `propio = si`, uno por apartamento) y los anuncios de la competencia, con precio por noche, calificación y reseñas.
- **Importar CSV de Airbnb** (hoja `Historial`): en Airbnb, Ganancias › Historial de transacciones › descargar CSV. Se lee en el navegador; solo se usan las filas «Reservación», con fechas MM/DD/AAAA y en COP. Las filas con el mismo código se suman en una reserva y las anuladas o reembolsadas se omiten. Al guardar, cada código reemplaza al anterior: importar el mismo archivo dos veces no duplica. No se guarda el nombre del huésped.
- **Tus números** (últimos 12 meses completos, por apartamento): ocupación por mes, tarifa media por noche, estadía media, ingresos y días sin reservas. Reservas de la app y del CSV se combinan sin contar dos veces una estadía que cae en las mismas fechas (si la reserva no tiene valor, se toma el del CSV). Un mes cuenta solo si hay datos desde antes de que empiece: un mes sin datos sale «–», no como vacío.
- **Frente a la competencia**: mediana de precio, calificación y reseñas de la zona contra tu anuncio.
- **Qué hacer**: reglas con prioridad Alta, Media o Baja, cada una con el dato que la dispara: precio frente a la zona y a tu ocupación, meses flojos (menos de 40 %) y llenos (85 % o más), noches sueltas entre reservas, estadía media baja (menos de 2 noches), calificación o reseñas bajo la zona, días sin reservas y avisos de datos que faltan. Con menos de 3 anuncios de la zona no se recomienda nada sobre precio ni reseñas. Los umbrales están en `UMBRAL` (`Index.html`).
- Todo queda en la copia local, así que se ve sin internet; guardar, importar o borrar necesita conexión. El permiso se da en Usuarios › Categorías (columna Estrategia) y se revisa en el servidor; los dueños solo ven lo de sus apartamentos.

## Usuarios y permisos

- La administradora entra solo con su clave y siempre ve y puede hacer todo. **Configuración** y **Usuarios** están en el menú lateral (botón ☰ arriba a la izquierda); Calendario, Reservas, Dashboard y Gastos van en la barra principal y no se repiten en el menú. Usuarios es solo suya.
- En **Usuarios › Categorías y permisos** cada categoría dice qué pestañas ve (Calendario, Reservas, Dashboard, Gastos, Configuración, Estrategia) y si puede crear, editar o borrar en cada una. Crear, editar y borrar en **Calendario** permite manejar las reservas desde el calendario aunque la categoría no tenga la pestaña Reservas (los abonos siguen dependiendo del permiso de abonos en Reservas). En Reservas también se marca si puede registrar abonos. Vienen tres: Asistente, Dueño y Solo ver; se pueden cambiar o crear más.
- A cada usuario se le eligen los apartamentos que ve (o «Todos»). Un dueño con un solo apartamento ve solo sus reservas, abonos, gastos y su dashboard; los calendarios privados de Airbnb y Booking no se le muestran.
- Al guardar un usuario con clave sale su **link personal** (Copiar o Compartir). Al abrirlo en su celular entra directo con su usuario, sin escribir nada; el link se borra de la barra después de abrir. Funciona como su clave: si lo pierde, cámbiale la clave y mándale el link nuevo.
- Los permisos se revisan en el servidor en cada cambio, así que alguien sin permiso no puede cambiar nada aunque intente desde su pantalla.
- Las claves de los usuarios se guardan cifradas en la hoja; nadie puede leerlas, ni siquiera la administradora. Si alguien la olvida, se le pone una nueva en su usuario.
