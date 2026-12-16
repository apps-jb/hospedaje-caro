/**
 * El Hospedaje de Caro · calendarios, reservas, abonos y dashboard por apartamento
 * Google Apps Script. Se publica solo desde GitHub (ver .github/workflows/apps-script.yml).
 *
 * La app solo LEE los calendarios de Airbnb y Booking (enlaces iCal de exportación).
 * No cambia nada en Airbnb ni en Booking.
 * Los datos se guardan en la hoja "El Hospedaje de Caro · datos", que la app crea sola.
 */

var APP_NOMBRE = 'El Hospedaje de Caro';
var HOJA_NOMBRE = 'El Hospedaje de Caro · datos';
var TABLAS = {
  Apartamentos: ['id', 'nombre', 'dueno', 'telefonoDueno', 'direccion', 'color', 'administracion', 'activo', 'ciudad', 'rnt', 'rntArchivo'],
  Calendarios: ['id', 'aptId', 'plataforma', 'url', 'ultimaLectura', 'ultimoError', 'anuncio'],
  Reservas: ['uid', 'codigo', 'aptId', 'plataforma', 'inicio', 'fin', 'resumen', 'tipo', 'estado',
             'huesped', 'documento', 'telefono', 'correo', 'personas', 'total', 'comision', 'notas',
             'origen', 'calId', 'actualizado', 'comisionPagada'],
  Abonos: ['id', 'uid', 'fecha', 'monto', 'medio', 'referencia', 'creado'],
  Gastos: ['id', 'fecha', 'aptId', 'categoria', 'descripcion', 'monto'],
  Ajustes: ['clave', 'valor'],
  Usuarios: ['correo', 'nombre', 'categoria', 'claveHash', 'apts', 'activo', 'creado'],
  Categorias: ['id', 'nombre', 've', 'permisos'],
  // Documentos guardados en partes (una celda aguanta 50.000 letras). Hoy: el RNT de cada apartamento.
  Archivos: ['id', 'parte', 'tipo', 'nombre', 'fecha', 'datos'],
  // Estrategia: los anuncios de la zona y el anuncio propio de cada apartamento (propio='si'); y las reservas de Airbnb importadas del CSV
  Competidores: ['id', 'aptId', 'nombre', 'propio', 'precio', 'calificacion', 'resenas', 'enlace', 'notas', 'actualizado'],
  Historial: ['codigo', 'aptId', 'anuncio', 'inicio', 'fin', 'noches', 'total', 'importado']
};
var PARTE_ARCHIVO = 45000;
var MAX_ARCHIVO = 4 * 1024 * 1024;   // en letras base64 (unos 3 MB de archivo)

/* Pestañas y lo que se puede hacer en cada una: c=crear, e=editar, b=borrar, a=registrar abonos (solo Reservas). */
var PESTANAS = ['cal', 'res', 'dash', 'gas', 'aju', 'est'];
var CATEGORIAS_DEFECTO = [
  { id: 'asistente', nombre: 'Asistente', ve: 'cal,res,dash,gas', permisos: 'res:ceba;gas:ceb' },
  { id: 'dueno', nombre: 'Dueño', ve: 'cal,res,dash', permisos: '' },
  { id: 'ver', nombre: 'Solo ver', ve: 'cal,res', permisos: '' }
];
var TODO_ADMIN = { cal: 'ceba', res: 'ceba', dash: 'ceba', gas: 'ceba', aju: 'ceba', est: 'ceba' };
var AJUSTES_DEFECTO = {
  comisionBooking: '15',
  comisionAirbnb: '3',
  ivaComision: '19',
  categoriasGasto: 'Aseo,Lavandería,Servicios públicos,Internet y TV,Administración del edificio,Mantenimiento,Insumos,Impuestos,Otros',
  mediosPago: 'Transferencia,Nequi,Daviplata,Efectivo,Tarjeta,Airbnb,Booking,Otro',
  negocioNombre: APP_NOMBRE,
  negocioTelefono: '',
  negocioCorreo: '',
  negocioCiudad: 'Montenegro, Quindío',
  horaEntrada: '3:00 p. m.',
  horaSalida: '11:00 a. m.',
  notaComprobante: 'Gracias por elegirnos. Presenta este comprobante al llegar. Los reembolsos de abonos aplican según las políticas de la plataforma.'
};

/* ---------- Página ---------- */

function doGet(e) {
  var p = (e && e.parameter) || {};
  var t = HtmlService.createTemplateFromFile('Index');
  t.clave = String(p.k || '');
  t.shell = p.s === '1';   // abierta desde la página de GitHub
  return t.evaluate()
    .setTitle(APP_NOMBRE)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, viewport-fit=cover')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/** Correr UNA vez desde el editor (▶ configurar): da los permisos, crea la hoja y la lectura cada hora. */
function configurar() {
  hoja_();
  asegurarDisparador_();
  return 'Listo: hoja creada y calendarios programados cada hora.';
}

/* ---------- Entrada: administradora (solo clave) o usuario (correo y clave) ---------- */

function hash_(s) {
  return Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, 'hc|' + String(s), Utilities.Charset.UTF_8));
}
/**
 * Quién está usando la app. k es la clave de la administradora, o 'u|correo|clave' para un usuario.
 * Devuelve { admin, correo, nombre, categoria, ve:[...], perm:{pestaña:'ceba'}, apts:[...] } o lanza CLAVE_MALA.
 */
function quien_(k, ss) {
  var h = PropertiesService.getScriptProperties().getProperty('CLAVE_HASH');
  if (!h) throw new Error('SIN_CLAVE');
  k = String(k || '');
  if (!k) throw new Error('CLAVE_MALA');
  if (hash_(k) === h) return { admin: true, correo: '', nombre: 'Administradora', categoria: 'admin', ve: PESTANAS.concat(['usu']), perm: TODO_ADMIN, apts: [] };
  var m = /^u\|([^|]+)\|([\s\S]+)$/.exec(k);
  if (!m) throw new Error('CLAVE_MALA');
  ss = ss || hoja_();
  var correo = m[1].trim().toLowerCase(), hk = hash_(correo + '|' + m[2]);
  var u = leer_(ss, 'Usuarios').filter(function (x) { return String(x.correo).toLowerCase() === correo; })[0];
  if (!u || u.activo === 'no' || u.claveHash !== hk) throw new Error('CLAVE_MALA');
  var cat = categorias_(ss).filter(function (c) { return c.id === u.categoria; })[0] || { id: '', nombre: 'Sin categoría', ve: '', permisos: '' };
  var pm = leerPermisos(cat.ve, cat.permisos);
  return { admin: false, correo: correo, nombre: u.nombre || correo, categoria: cat.nombre, ve: pm.ve, perm: pm.perm, apts: aptsDe(u.apts) };
}
function lista_(t) { return String(t || '').split(',').map(function (x) { return x.trim(); }).filter(Boolean); }
function exigir_(yo, tab, letra) {
  if (yo.admin) return;
  if ((yo.perm[tab] || '').indexOf(letra) >= 0) return;
  // las reservas también se crean, editan y borran desde el calendario
  if (tab === 'res' && letra !== 'a' && (yo.perm.cal || '').indexOf(letra) >= 0) return;
  throw new Error('Tu categoría no tiene permiso para hacer esto.');
}
function exigirAdmin_(yo) { if (!yo.admin) throw new Error('Solo la administradora puede hacer esto.'); }
function aptOk_(yo, aptId) {
  if (yo.admin || !yo.apts.length) return true;
  return yo.apts.indexOf(String(aptId || '')) >= 0;
}
function exigirApt_(yo, aptId) { if (!aptOk_(yo, aptId)) throw new Error('No tienes acceso a ese apartamento.'); }

/** Estado al abrir: si ya hay clave de administradora y si la que trae este aparato sirve. */
function estadoClave(k) {
  var h = PropertiesService.getScriptProperties().getProperty('CLAVE_HASH');
  if (!h) return { hayClave: false, valida: false };
  try { quien_(k); return { hayClave: true, valida: true }; } catch (e) { return { hayClave: true, valida: false }; }
}
function crearClave(nueva) {
  return conBloqueo_(function () {
    var props = PropertiesService.getScriptProperties();
    if (props.getProperty('CLAVE_HASH')) throw new Error('Ya hay una clave. Entra con ella.');
    if (String(nueva || '').length < 6) throw new Error('La clave debe tener al menos 6 caracteres.');
    props.setProperty('CLAVE_HASH', hash_(nueva));
    return obtenerDatos(nueva);
  });
}
/** Cambia la clave de quien está entrando (administradora o usuario). */
function cambiarClave(k, nueva) {
  var yo = quien_(k);
  if (String(nueva || '').length < 6) throw new Error('La clave debe tener al menos 6 caracteres.');
  if (yo.admin) { PropertiesService.getScriptProperties().setProperty('CLAVE_HASH', hash_(nueva)); return true; }
  conBloqueo_(function () {
    var ss = hoja_();
    escribir_(ss, 'Usuarios', leer_(ss, 'Usuarios').map(function (u) {
      if (String(u.correo).toLowerCase() === yo.correo) u.claveHash = hash_(yo.correo + '|' + nueva);
      return u;
    }));
  });
  return true;
}

/* ---------- Usuarios y categorías (solo la administradora) ---------- */

function categorias_(ss) {
  return leer_(ss, 'Categorias');
}
function guardarUsuario(k, u) {
  var yo = quien_(k); exigirAdmin_(yo);
  return conBloqueo_(function () {
    var ss = hoja_();
    var correo = String(u && u.correo || '').trim().toLowerCase();
    if (!/^[^\s@|]+@[^\s@|]+\.[^\s@|]+$/.test(correo)) throw new Error('Escribe un correo válido.');
    if (!String(u.nombre || '').trim()) throw new Error('Escribe el nombre.');
    if (!categorias_(ss).some(function (c) { return c.id === u.categoria; })) throw new Error('Elige la categoría.');
    var aps = lista_(u.apts);
    if (!aps.length) throw new Error('Elige qué apartamentos puede ver.');
    var filas = leer_(ss, 'Usuarios'), viejo = String(u.correoAnterior || '').toLowerCase();
    var actual = filas.filter(function (x) { return String(x.correo).toLowerCase() === (viejo || correo); })[0];
    if (!viejo && actual) throw new Error('Ya hay un usuario con ese correo.');
    if (viejo && viejo !== correo && filas.some(function (x) { return String(x.correo).toLowerCase() === correo; })) throw new Error('Ya hay un usuario con ese correo.');
    var clave = String(u.clave || '');
    if (!actual && clave.length < 6) throw new Error('La clave debe tener al menos 6 caracteres.');
    if (clave && clave.length < 6) throw new Error('La clave debe tener al menos 6 caracteres.');
    if (actual && viejo !== correo && !clave) throw new Error('Si cambias el correo, escribe también una clave nueva.');
    var fila = {
      correo: correo, nombre: String(u.nombre).trim(), categoria: u.categoria, apts: aps.indexOf('*') >= 0 ? '*' : aps.join(','),
      activo: u.activo === 'no' ? 'no' : 'si', creado: actual ? actual.creado : ahora_(),
      claveHash: clave ? hash_(correo + '|' + clave) : actual.claveHash
    };
    filas = filas.filter(function (x) { return String(x.correo).toLowerCase() !== (viejo || correo); });
    filas.push(fila);
    escribir_(ss, 'Usuarios', filas);
    return obtenerDatos(k);
  });
}
function borrarUsuario(k, correo) {
  var yo = quien_(k); exigirAdmin_(yo);
  return conBloqueo_(function () {
    var ss = hoja_(); correo = String(correo || '').toLowerCase();
    escribir_(ss, 'Usuarios', leer_(ss, 'Usuarios').filter(function (x) { return String(x.correo).toLowerCase() !== correo; }));
    return obtenerDatos(k);
  });
}
function guardarCategoria(k, c) {
  var yo = quien_(k); exigirAdmin_(yo);
  return conBloqueo_(function () {
    var ss = hoja_();
    var nombre = String(c && c.nombre || '').trim();
    if (nombre.length < 2) throw new Error('Escribe el nombre de la categoría.');
    var filas = categorias_(ss), id = c.id || nuevoId_('cat');
    if (filas.some(function (x) { return x.id !== id && x.nombre.toLowerCase() === nombre.toLowerCase(); })) throw new Error('Ya hay una categoría con ese nombre.');
    var pm = leerPermisos(c.ve, c.permisos);
    var fila = { id: id, nombre: nombre, ve: pm.ve.join(','), permisos: PESTANAS.map(function (t) { return t + ':' + (pm.perm[t] || ''); }).join(';') };
    var hay = false;
    filas = filas.map(function (x) { if (x.id === id) { hay = true; return fila; } return x; });
    if (!hay) filas.push(fila);
    escribir_(ss, 'Categorias', filas);
    return obtenerDatos(k);
  });
}
function borrarCategoria(k, id) {
  var yo = quien_(k); exigirAdmin_(yo);
  return conBloqueo_(function () {
    var ss = hoja_();
    var n = leer_(ss, 'Usuarios').filter(function (u) { return u.categoria === id; }).length;
    if (n) throw new Error('Hay ' + n + (n === 1 ? ' usuario' : ' usuarios') + ' con esta categoría. Cámbiales la categoría primero.');
    escribir_(ss, 'Categorias', categorias_(ss).filter(function (x) { return x.id !== id; }));
    return obtenerDatos(k);
  });
}

/* ---------- Hoja de datos ---------- */

function hoja_() {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('SHEET_ID');
  var ss = null, nueva = false;
  if (id) { try { ss = SpreadsheetApp.openById(id); } catch (e) { ss = null; } }
  if (!ss) {
    ss = SpreadsheetApp.create(HOJA_NOMBRE);
    props.setProperty('SHEET_ID', ss.getId());
    nueva = true;
  }
  Object.keys(TABLAS).forEach(function (nombre) {
    var cols = TABLAS[nombre];
    var sh = ss.getSheetByName(nombre);
    if (!sh) {
      sh = ss.insertSheet(nombre);
      sh.getRange('A:Z').setNumberFormat('@');
      sh.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight('bold');
      sh.setFrozenRows(1);
      if (nombre === 'Categorias') {
        sh.getRange(2, 1, CATEGORIAS_DEFECTO.length, cols.length).setValues(CATEGORIAS_DEFECTO.map(function (c) { return cols.map(function (k) { return c[k]; }); }));
      }
    } else {
      // columnas nuevas de versiones futuras
      var head = sh.getRange(1, 1, 1, Math.max(1, sh.getLastColumn())).getDisplayValues()[0];
      cols.forEach(function (c) {
        if (head.indexOf(c) < 0) { sh.getRange(1, head.length + 1).setValue(c).setFontWeight('bold'); head.push(c); }
      });
    }
  });
  var h1 = ss.getSheetByName('Hoja 1') || ss.getSheetByName('Sheet1');
  if (h1 && ss.getSheets().length > 1) ss.deleteSheet(h1);
  if (nueva) {
    escribir_(ss, 'Apartamentos', [
      { id: 'apt_guaduales', nombre: 'Guaduales 407B', color: '#8E2469', administracion: '', activo: 'si' },
      { id: 'apt_antawara', nombre: 'Antawara 401', color: '#2F6F7E', administracion: '', activo: 'si' }
    ]);
  }
  return ss;
}

function cabecera_(sh) {
  return sh.getRange(1, 1, 1, Math.max(1, sh.getLastColumn())).getDisplayValues()[0];
}

function leer_(ss, nombre) {
  var sh = ss.getSheetByName(nombre);
  var head = cabecera_(sh);
  var n = sh.getLastRow() - 1;
  if (n <= 0) return [];
  var vals = sh.getRange(2, 1, n, head.length).getDisplayValues();
  return vals.filter(function (r) { return String(r[0]) !== ''; }).map(function (r) {
    var o = {};
    TABLAS[nombre].forEach(function (c) { var i = head.indexOf(c); o[c] = i < 0 ? '' : r[i]; });
    return o;
  });
}

function escribir_(ss, nombre, filas) {
  var sh = ss.getSheetByName(nombre);
  var head = cabecera_(sh);
  var actuales = sh.getLastRow() - 1;
  if (actuales > 0) sh.getRange(2, 1, actuales, head.length).clearContent();
  if (filas.length) {
    sh.getRange(2, 1, filas.length, head.length).setNumberFormat('@').setValues(filas.map(function (o) {
      return head.map(function (c) { return o[c] == null ? '' : String(o[c]); });
    }));
  }
}

function ajustes_(ss) {
  var a = {};
  Object.keys(AJUSTES_DEFECTO).forEach(function (k) { a[k] = AJUSTES_DEFECTO[k]; });
  leer_(ss, 'Ajustes').forEach(function (f) { if (f.clave in AJUSTES_DEFECTO) a[f.clave] = f.valor; });
  a.notaComprobante = notaPoliticas(a.notaComprobante);
  return a;
}

function nuevoId_(pref) { return pref + '_' + Utilities.getUuid().replace(/-/g, '').slice(0, 10); }
function ahora_() { return Utilities.formatDate(new Date(), 'America/Bogota', "yyyy-MM-dd'T'HH:mm:ss"); }
function hoy_() { return Utilities.formatDate(new Date(), 'America/Bogota', 'yyyy-MM-dd'); }
function conBloqueo_(fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try { return fn(); } finally { lock.releaseLock(); }
}
function guardarFila_(ss, tabla, campoId, fila) {
  var filas = leer_(ss, tabla), hay = false;
  filas = filas.map(function (f) { if (f[campoId] === fila[campoId]) { hay = true; return Object.assign({}, f, fila); } return f; });
  if (!hay) filas.push(fila);
  escribir_(ss, tabla, filas);
}

/* ---------- API para la página (todas piden la clave) ---------- */

function obtenerDatos(k) {
  var ss = hoja_();
  var yo = quien_(k, ss);
  try { asegurarDisparador_(); } catch (e) {}
  var datos = {
    apartamentos: leer_(ss, 'Apartamentos'),
    calendarios: leer_(ss, 'Calendarios'),
    reservas: leer_(ss, 'Reservas'),
    abonos: leer_(ss, 'Abonos'),
    gastos: leer_(ss, 'Gastos'),
    competidores: leer_(ss, 'Competidores'),
    historial: leer_(ss, 'Historial'),
    ajustes: ajustes_(ss),
    ultimaSincronizacion: PropertiesService.getScriptProperties().getProperty('ULTIMA_SYNC') || ''
  };
  return paraUsuario(datos, yo, {
    hojaUrl: ss.getUrl(),
    usuarios: leer_(ss, 'Usuarios'),
    categorias: categorias_(ss)
  });
}

function guardarApartamento(k, apt) {
  var yo = quien_(k);
  exigir_(yo, 'aju', apt && apt.id ? 'e' : 'c');
  if (apt && apt.id) exigirApt_(yo, apt.id); else if (yo.apts.length) throw new Error('No tienes permiso para crear apartamentos.');
  return conBloqueo_(function () {
    if (!apt || !String(apt.nombre || '').trim()) throw new Error('Escribe el nombre del apartamento.');
    var ss = hoja_();
    apt.id = apt.id || nuevoId_('apt');
    apt.activo = apt.activo === 'no' ? 'no' : 'si';
    guardarFila_(ss, 'Apartamentos', 'id', limpiar_(apt, TABLAS.Apartamentos));
    return obtenerDatos(k);
  });
}

/* ---------- Datos del comprobante por apartamento y documento RNT ---------- */

/** Guarda dirección, ciudad y número de RNT de un apartamento (sale en su comprobante). */
function guardarComprobanteApt(k, d) {
  var yo = quien_(k); exigir_(yo, 'aju', 'e');
  d = d || {}; exigirApt_(yo, d.id);
  return conBloqueo_(function () {
    var ss = hoja_();
    if (!leer_(ss, 'Apartamentos').some(function (a) { return a.id === d.id; })) throw new Error('No encontré ese apartamento.');
    guardarFila_(ss, 'Apartamentos', 'id', {
      id: d.id,
      direccion: String(d.direccion || '').trim().slice(0, 200),
      ciudad: String(d.ciudad || '').trim().slice(0, 80),
      rnt: String(d.rnt || '').trim().slice(0, 40)
    });
    return obtenerDatos(k);
  });
}

/** Sube (o cambia) el documento RNT: archivo = { nombre, tipo: 'application/pdf'|'image/jpeg'|'image/png', datos: base64 }. */
function guardarRnt(k, aptId, archivo) {
  var yo = quien_(k); exigir_(yo, 'aju', 'e'); exigirApt_(yo, aptId);
  archivo = archivo || {};
  var tipo = String(archivo.tipo || ''), datos = String(archivo.datos || '').replace(/\s+/g, '');
  if (['application/pdf', 'image/jpeg', 'image/png'].indexOf(tipo) < 0) throw new Error('El RNT debe ser PDF, JPG o PNG.');
  if (!datos || !/^[A-Za-z0-9+\/=]+$/.test(datos)) throw new Error('No pude leer el archivo.');
  if (datos.length > MAX_ARCHIVO) throw new Error('El archivo es muy pesado. Usa uno de menos de 3 MB.');
  var nombre = String(archivo.nombre || 'RNT').replace(/[\\\/:*?"<>|]/g, '').slice(0, 80) || 'RNT';
  return conBloqueo_(function () {
    var ss = hoja_(), id = 'rnt_' + aptId, fecha = Utilities.formatDate(new Date(), 'America/Bogota', "yyyy-MM-dd'T'HH:mm:ss");
    if (!leer_(ss, 'Apartamentos').some(function (a) { return a.id === aptId; })) throw new Error('No encontré ese apartamento.');
    quitarArchivo_(ss, id);
    var partes = [];
    partirArchivo_(datos).forEach(function (p, i) { partes.push([id, String(i), tipo, nombre, fecha, p]); });
    var sh = ss.getSheetByName('Archivos'), fila = sh.getLastRow() + 1;
    sh.getRange(fila, 1, partes.length, 6).setNumberFormat('@').setValues(partes);
    guardarFila_(ss, 'Apartamentos', 'id', { id: aptId, rntArchivo: [nombre, tipo, fecha].join('|') });
    return obtenerDatos(k);
  });
}

function borrarRnt(k, aptId) {
  var yo = quien_(k); exigir_(yo, 'aju', 'e'); exigirApt_(yo, aptId);
  return conBloqueo_(function () {
    var ss = hoja_();
    quitarArchivo_(ss, 'rnt_' + aptId);
    guardarFila_(ss, 'Apartamentos', 'id', { id: aptId, rntArchivo: '' });
    return obtenerDatos(k);
  });
}

/** Devuelve el RNT de un apartamento para unirlo al comprobante: { nombre, tipo, fecha, datos } o null. */
function leerRnt(k, aptId) {
  var yo = quien_(k); exigirApt_(yo, aptId);
  var sh = hoja_().getSheetByName('Archivos'), n = sh.getLastRow() - 1;
  if (n <= 0) return null;
  var filas = sh.getRange(2, 1, n, 6).getValues().filter(function (r) { return String(r[0]) === 'rnt_' + aptId; });
  if (!filas.length) return null;
  filas.sort(function (a, b) { return Number(a[1]) - Number(b[1]); });
  return { nombre: String(filas[0][3]), tipo: String(filas[0][2]), fecha: String(filas[0][4]), datos: filas.map(function (r) { return String(r[5]); }).join('') };
}

/** Parte el base64 en trozos para las celdas. Ningún trozo empieza con "=" (la hoja lo tomaría como fórmula). */
function partirArchivo_(datos) {
  var partes = [];
  for (var i = 0, j; i < datos.length; i = j) {
    j = Math.min(datos.length, i + PARTE_ARCHIVO);
    while (j < datos.length && datos.charAt(j) === '=') j++;
    partes.push(datos.slice(i, j));
  }
  return partes;
}

function quitarArchivo_(ss, id) {
  var sh = ss.getSheetByName('Archivos'), n = sh.getLastRow() - 1;
  if (n <= 0) return;
  var ids = sh.getRange(2, 1, n, 1).getValues();
  for (var i = ids.length - 1; i >= 0; i--) if (String(ids[i][0]) === id) sh.deleteRow(i + 2);
}

function borrarApartamento(k, id) {
  var yo = quien_(k); exigir_(yo, 'aju', 'b'); exigirApt_(yo, id);
  return conBloqueo_(function () {
    var ss = hoja_();
    var conReservas = leer_(ss, 'Reservas').some(function (r) { return r.aptId === id && (r.total || r.huesped); });
    var conHistorial = leer_(ss, 'Historial').some(function (h) { return h.aptId === id; });
    if (conReservas || conHistorial) throw new Error('Tiene reservas con datos. Ocúltalo en vez de borrarlo.');
    escribir_(ss, 'Apartamentos', leer_(ss, 'Apartamentos').filter(function (f) { return f.id !== id; }));
    escribir_(ss, 'Calendarios', leer_(ss, 'Calendarios').filter(function (f) { return f.aptId !== id; }));
    escribir_(ss, 'Reservas', leer_(ss, 'Reservas').filter(function (r) { return r.aptId !== id; }));
    escribir_(ss, 'Competidores', leer_(ss, 'Competidores').filter(function (f) { return f.aptId !== id; }));
    quitarArchivo_(ss, 'rnt_' + id);
    return obtenerDatos(k);
  });
}

function guardarCalendario(k, cal) {
  var yo = quien_(k); exigir_(yo, 'aju', cal && cal.id ? 'e' : 'c'); exigirApt_(yo, cal && cal.aptId);
  conBloqueo_(function () {
    if (!cal || !cal.aptId) throw new Error('Elige el apartamento.');
    if (!cal.plataforma) throw new Error('Elige la plataforma.');
    cal.url = String(cal.url || '').trim();
    if (!/^https:\/\//i.test(cal.url)) throw new Error('Pega el enlace completo, que empieza con https://');
    var ss = hoja_();
    if (cal.id) { var viejo = leer_(ss, 'Calendarios').filter(function (c) { return c.id === cal.id; })[0]; if (viejo) exigirApt_(yo, viejo.aptId); }
    cal.id = cal.id || nuevoId_('cal');
    cal.anuncio = String(cal.anuncio || '').trim().slice(0, 80);
    guardarFila_(ss, 'Calendarios', 'id', limpiar_(cal, ['id', 'aptId', 'plataforma', 'url', 'anuncio']));
  });
  return sincronizarAhora(k);
}

function borrarCalendario(k, id) {
  var yo = quien_(k); exigir_(yo, 'aju', 'b');
  return conBloqueo_(function () {
    var ss = hoja_();
    var cal = leer_(ss, 'Calendarios').filter(function (c) { return c.id === id; })[0];
    if (cal) exigirApt_(yo, cal.aptId);
    var abonadas = {};
    leer_(ss, 'Abonos').forEach(function (a) { abonadas[a.uid] = true; });
    escribir_(ss, 'Calendarios', leer_(ss, 'Calendarios').filter(function (f) { return f.id !== id; }));
    escribir_(ss, 'Reservas', leer_(ss, 'Reservas').filter(function (r) {
      return r.calId !== id || r.total || r.huesped || r.notas || abonadas[r.uid];
    }));
    return obtenerDatos(k);
  });
}

function guardarReserva(k, res) {
  var yo = quien_(k);
  exigir_(yo, 'res', res && res.uid ? 'e' : 'c');
  return conBloqueo_(function () {
    if (!res || !res.aptId) throw new Error('Elige el apartamento.');
    exigirApt_(yo, res.aptId);
    if (!res.inicio || !res.fin) throw new Error('Pon la fecha de entrada y de salida.');
    if (res.fin <= res.inicio) throw new Error('La salida debe ser después de la entrada.');
    var ss = hoja_();
    var filas = leer_(ss, 'Reservas');
    var marca = ahora_();
    var DATOS = ['huesped', 'documento', 'telefono', 'correo', 'personas', 'total', 'comision', 'notas', 'tipo', 'comisionPagada'];
    if (!res.uid) {
      var nueva = limpiar_(res, TABLAS.Reservas);
      nueva.uid = nuevoId_('dir');
      nueva.origen = 'manual';
      nueva.estado = 'activa';
      nueva.tipo = res.tipo || 'reserva';
      nueva.plataforma = res.plataforma || 'Directa';
      nueva.actualizado = marca;
      filas.push(nueva);
    } else {
      filas = filas.map(function (f) {
        if (f.uid !== res.uid) return f;
        exigirApt_(yo, f.aptId);
        var n = Object.assign({}, f);
        var editables = f.origen === 'ical' ? DATOS : DATOS.concat(['aptId', 'plataforma', 'inicio', 'fin', 'estado']);
        editables.forEach(function (c) { if (c in res) n[c] = res[c] == null ? '' : String(res[c]); });
        n.actualizado = marca;
        return n;
      });
    }
    escribir_(ss, 'Reservas', asignarCodigos(filas));
    return obtenerDatos(k);
  });
}

// Pago mensual de la comisión de Booking: marca (o desmarca) todas las reservas de Booking que entran en ese mes
function pagarComisionBooking(k, mes, aptId, fecha) {
  var yo = quien_(k); exigir_(yo, 'res', 'e');
  return conBloqueo_(function () {
    var ss = hoja_(), marca = ahora_();
    var filas = leer_(ss, 'Reservas').map(function (f) {
      if (f.plataforma !== 'Booking' || f.tipo !== 'reserva' || f.estado !== 'activa' || !(Number(f.comision) > 0)) return f;
      if (String(f.inicio).slice(0, 7) !== mes || (aptId && f.aptId !== aptId) || !aptOk_(yo, f.aptId)) return f;
      var n = Object.assign({}, f);
      n.comisionPagada = fecha ? String(fecha) : '';
      n.actualizado = marca;
      return n;
    });
    escribir_(ss, 'Reservas', filas);
    return obtenerDatos(k);
  });
}

function borrarReserva(k, uid) {
  var yo = quien_(k); exigir_(yo, 'res', 'b');
  return conBloqueo_(function () {
    var ss = hoja_();
    var r = leer_(ss, 'Reservas').filter(function (x) { return x.uid === uid; })[0];
    if (!r) return obtenerDatos(k);
    exigirApt_(yo, r.aptId);
    if (r.origen === 'ical' && r.estado !== 'cancelada') throw new Error('Esta reserva viene del calendario: se quita sola si la cancelan allá.');
    escribir_(ss, 'Reservas', leer_(ss, 'Reservas').filter(function (x) { return x.uid !== uid; }));
    escribir_(ss, 'Abonos', leer_(ss, 'Abonos').filter(function (a) { return a.uid !== uid; }));
    return obtenerDatos(k);
  });
}

function guardarAbono(k, ab) {
  var yo = quien_(k); exigir_(yo, 'res', 'a');
  return conBloqueo_(function () {
    if (!ab || !ab.uid) throw new Error('Falta la reserva.');
    var ss0 = hoja_(), rr = leer_(ss0, 'Reservas').filter(function (x) { return x.uid === ab.uid; })[0];
    if (!rr) throw new Error('No encontré la reserva.');
    exigirApt_(yo, rr.aptId);
    if (!ab.fecha) throw new Error('Pon la fecha del abono.');
    if (!(Number(ab.monto) > 0)) throw new Error('Escribe el valor del abono.');
    if (!ab.medio) throw new Error('Elige el medio de pago.');
    var ss = hoja_();
    ab.id = ab.id || nuevoId_('abo');
    ab.creado = ab.creado || ahora_();
    guardarFila_(ss, 'Abonos', 'id', limpiar_(ab, TABLAS.Abonos));
    escribir_(ss, 'Reservas', asignarCodigos(leer_(ss, 'Reservas')));
    return obtenerDatos(k);
  });
}

function borrarAbono(k, id) {
  var yo = quien_(k); exigir_(yo, 'res', 'a');
  return conBloqueo_(function () {
    var ss = hoja_();
    if (yo.apts.length) {
      var ab = leer_(ss, 'Abonos').filter(function (a) { return a.id === id; })[0];
      var rr = ab && leer_(ss, 'Reservas').filter(function (x) { return x.uid === ab.uid; })[0];
      exigirApt_(yo, rr && rr.aptId);
    }
    escribir_(ss, 'Abonos', leer_(ss, 'Abonos').filter(function (a) { return a.id !== id; }));
    return obtenerDatos(k);
  });
}

function guardarGasto(k, g) {
  var yo = quien_(k); exigir_(yo, 'gas', g && g.id ? 'e' : 'c');
  if (yo.apts.length && !(g && g.aptId)) throw new Error('Elige uno de tus apartamentos.');
  exigirApt_(yo, g && g.aptId);
  return conBloqueo_(function () {
    if (!g || !g.fecha) throw new Error('Pon la fecha del gasto.');
    if (!g.categoria) throw new Error('Elige la categoría.');
    if (!(Number(g.monto) > 0)) throw new Error('Escribe el valor del gasto.');
    var ss = hoja_();
    if (g.id && yo.apts.length) { var g0 = leer_(ss, 'Gastos').filter(function (x) { return x.id === g.id; })[0]; if (g0) exigirApt_(yo, g0.aptId); }
    g.id = g.id || nuevoId_('gas');
    guardarFila_(ss, 'Gastos', 'id', limpiar_(g, TABLAS.Gastos));
    return obtenerDatos(k);
  });
}

function borrarGasto(k, id) {
  var yo = quien_(k); exigir_(yo, 'gas', 'b');
  return conBloqueo_(function () {
    var ss = hoja_();
    var g0 = leer_(ss, 'Gastos').filter(function (f) { return f.id === id; })[0];
    if (g0 && yo.apts.length) exigirApt_(yo, g0.aptId);
    escribir_(ss, 'Gastos', leer_(ss, 'Gastos').filter(function (f) { return f.id !== id; }));
    return obtenerDatos(k);
  });
}

function guardarAjustes(k, a) {
  var yo = quien_(k); exigir_(yo, 'aju', 'e');
  return conBloqueo_(function () {
    var ss = hoja_();
    var actual = ajustes_(ss);
    Object.keys(a || {}).forEach(function (c) { if (c in AJUSTES_DEFECTO) actual[c] = String(a[c]); });
    escribir_(ss, 'Ajustes', Object.keys(actual).map(function (c) { return { clave: c, valor: actual[c] }; }));
    return obtenerDatos(k);
  });
}

function limpiar_(o, campos) {
  var r = {};
  campos.forEach(function (c) { if (c in o) r[c] = o[c] == null ? '' : String(o[c]); });
  return r;
}

/* ---------- Estrategia: anuncios de la zona y historial de Airbnb ---------- */

/** Valida y normaliza un anuncio (propio o de la competencia). Precio en pesos por noche, calificación de 1 a 5. */
function limpiarCompetidor_(c) {
  c = c || {};
  var nombre = String(c.nombre || '').trim().slice(0, 120);
  if (!nombre) throw new Error('Escribe el nombre del anuncio.');
  var precio = String(c.precio == null ? '' : c.precio).trim();
  if (precio && !/^\d{1,9}$/.test(precio)) throw new Error('El precio por noche debe ser un número.');
  var cal = String(c.calificacion == null ? '' : c.calificacion).trim().replace(',', '.');
  if (cal) {
    if (!/^\d(\.\d{1,2})?$/.test(cal) || Number(cal) < 1 || Number(cal) > 5) throw new Error('La calificación va de 1 a 5.');
    cal = String(Number(cal));
  }
  var res = String(c.resenas == null ? '' : c.resenas).trim();
  if (res && !/^\d{1,6}$/.test(res)) throw new Error('Las reseñas son un número entero.');
  var enlace = String(c.enlace || '').trim().slice(0, 300);
  if (enlace && !/^https:\/\//i.test(enlace)) throw new Error('El enlace debe empezar con https://');
  return { nombre: nombre, precio: precio, calificacion: cal, resenas: res, enlace: enlace, notas: String(c.notas || '').trim().slice(0, 300) };
}

function guardarCompetidor(k, c) {
  var yo = quien_(k); c = c || {};
  exigir_(yo, 'est', c.id ? 'e' : 'c');
  return conBloqueo_(function () {
    var ss = hoja_(), filas = leer_(ss, 'Competidores');
    var viejo = c.id ? filas.filter(function (f) { return f.id === c.id; })[0] : null;
    if (c.id && !viejo) throw new Error('No encontré ese anuncio.');
    var aptId = viejo ? viejo.aptId : String(c.aptId || '');
    if (!leer_(ss, 'Apartamentos').some(function (a) { return a.id === aptId; })) throw new Error('Elige el apartamento.');
    exigirApt_(yo, aptId);
    var propio = viejo ? viejo.propio : (c.propio === 'si' ? 'si' : '');
    var miId = viejo ? viejo.id : '';
    if (propio === 'si' && filas.some(function (f) { return f.aptId === aptId && f.propio === 'si' && f.id !== miId; })) throw new Error('Este apartamento ya tiene su anuncio. Edítalo en vez de crear otro.');
    var fila = limpiarCompetidor_(c);
    fila.id = miId || nuevoId_('com'); fila.aptId = aptId; fila.propio = propio; fila.actualizado = ahora_();
    guardarFila_(ss, 'Competidores', 'id', fila);
    return obtenerDatos(k);
  });
}

function borrarCompetidor(k, id) {
  var yo = quien_(k); exigir_(yo, 'est', 'b');
  return conBloqueo_(function () {
    var ss = hoja_();
    var c0 = leer_(ss, 'Competidores').filter(function (f) { return f.id === id; })[0];
    if (c0) exigirApt_(yo, c0.aptId);
    escribir_(ss, 'Competidores', leer_(ss, 'Competidores').filter(function (f) { return f.id !== id; }));
    return obtenerDatos(k);
  });
}

function fechaValida_(f) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(f || ''));
  if (!m) return false;
  var d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}
function filaHistorial_(n, i, marca) {
  var donde = 'Fila ' + i + ': ';
  var codigo = String(n && n.codigo || '').trim();
  if (!/^[A-Za-z0-9_-]{4,40}$/.test(codigo)) throw new Error(donde + 'el código de confirmación no es válido.');
  var inicio = String(n.inicio || ''), fin = String(n.fin || '');
  if (!fechaValida_(inicio) || !fechaValida_(fin)) throw new Error(donde + 'las fechas no son válidas.');
  var noches = Math.round((Date.parse(fin) - Date.parse(inicio)) / 864e5);
  if (noches < 1 || noches > 400) throw new Error(donde + 'la salida debe ser después de la entrada.');
  var total = String(n.total == null ? '' : n.total).trim() || '0';
  if (!/^\d{1,10}$/.test(total)) throw new Error(donde + 'el valor no es válido.');
  return { codigo: codigo, aptId: String(n.aptId || ''), anuncio: String(n.anuncio || '').trim().slice(0, 120), inicio: inicio, fin: fin, noches: String(noches), total: total, importado: marca };
}

/** Junta lo importado con lo guardado: el mismo código reemplaza a la fila anterior, nunca se duplica. */
function mezclarHistorial(actuales, nuevas, marca) {
  var por = {}, orden = [], vistos = {}, agregadas = 0, reemplazadas = 0;
  (actuales || []).forEach(function (f) { por['c|' + f.codigo] = f; orden.push('c|' + f.codigo); });
  (nuevas || []).forEach(function (n, i) {
    var f = filaHistorial_(n, i + 1, marca), key = 'c|' + f.codigo;
    if (!vistos[key]) {
      vistos[key] = 1;
      if (por[key]) reemplazadas++; else { agregadas++; orden.push(key); }
    }
    por[key] = f;
  });
  return { filas: orden.map(function (key) { return por[key]; }), agregadas: agregadas, reemplazadas: reemplazadas };
}

/** Recibe las reservas "Reservación" del CSV de Airbnb ya leídas en el navegador: [{codigo, aptId, anuncio, inicio, fin, total}]. */
function importarHistorial(k, filas) {
  var yo = quien_(k); exigir_(yo, 'est', 'c');
  if (!Array.isArray(filas) || !filas.length) throw new Error('No hay reservas para importar.');
  if (filas.length > 5000) throw new Error('Son demasiadas reservas de una vez. Importa el archivo en partes.');
  return conBloqueo_(function () {
    var ss = hoja_(), actuales = leer_(ss, 'Historial'), viejos = {}, aptsOk = {};
    actuales.forEach(function (f) { viejos['c|' + f.codigo] = f; });
    leer_(ss, 'Apartamentos').forEach(function (a) { aptsOk[a.id] = 1; });
    filas.forEach(function (n, i) {
      if (!n || !aptsOk[String(n.aptId || '')]) throw new Error('Fila ' + (i + 1) + ': elige el apartamento de cada anuncio.');
      exigirApt_(yo, n.aptId);
      var v = viejos['c|' + String(n.codigo || '').trim()];
      if (v) exigirApt_(yo, v.aptId);
    });
    var r = mezclarHistorial(actuales, filas, ahora_());
    if (r.reemplazadas) exigir_(yo, 'est', 'e');
    escribir_(ss, 'Historial', r.filas);
    return obtenerDatos(k);
  });
}

function borrarHistorial(k, codigo) {
  var yo = quien_(k); exigir_(yo, 'est', 'b');
  return conBloqueo_(function () {
    var ss = hoja_();
    var h0 = leer_(ss, 'Historial').filter(function (f) { return f.codigo === codigo; })[0];
    if (h0) exigirApt_(yo, h0.aptId);
    escribir_(ss, 'Historial', leer_(ss, 'Historial').filter(function (f) { return f.codigo !== codigo; }));
    return obtenerDatos(k);
  });
}

/* ---------- Lectura de calendarios ---------- */

function sincronizarAhora(k) {
  quien_(k);
  asegurarDisparador_();
  sincronizarTodo();
  return obtenerDatos(k);
}

/** La corre el disparador cada hora. */
function sincronizarTodo() {
  return conBloqueo_(function () {
    var ss = hoja_();
    var cals = leer_(ss, 'Calendarios');
    var lecturas = {};
    cals.forEach(function (cal) {
      try {
        var resp = UrlFetchApp.fetch(cal.url, {
          muteHttpExceptions: true, followRedirects: true,
          headers: { 'User-Agent': 'Mozilla/5.0 (calendario hospedaje)' }
        });
        var code = resp.getResponseCode(), texto = resp.getContentText('UTF-8');
        if (code !== 200 || texto.indexOf('BEGIN:VCALENDAR') === -1) throw new Error('La plataforma respondió ' + code + ' y no devolvió un calendario.');
        lecturas[cal.id] = parseIcs(texto);
        cal.ultimaLectura = ahora_();
        cal.ultimoError = '';
      } catch (e) {
        cal.ultimoError = String(e.message || e).slice(0, 200);
      }
    });
    var abonadas = {};
    leer_(ss, 'Abonos').forEach(function (a) { abonadas[a.uid] = true; });
    var reservas = combinarReservas(leer_(ss, 'Reservas'), cals, lecturas, hoy_(), ahora_(), abonadas);
    escribir_(ss, 'Calendarios', cals);
    escribir_(ss, 'Reservas', asignarCodigos(reservas));
    PropertiesService.getScriptProperties().setProperty('ULTIMA_SYNC', ahora_());
    return true;
  });
}

/** Deja un solo disparador de sincronizarTodo, cada hora. Solo lo rehace si cambió la frecuencia o no existe. */
var FRECUENCIA_SYNC = '1h';
function asegurarDisparador_() {
  var props = PropertiesService.getScriptProperties();
  var hay = ScriptApp.getProjectTriggers().filter(function (t) { return t.getHandlerFunction() === 'sincronizarTodo'; });
  if (hay.length === 1 && props.getProperty('FRECUENCIA_SYNC') === FRECUENCIA_SYNC) return;
  hay.forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('sincronizarTodo').timeBased().everyHours(1).create();
  props.setProperty('FRECUENCIA_SYNC', FRECUENCIA_SYNC);
}

/* ---------- Lógica pura (se prueba con node test/test.js) ---------- */

/** ve='cal,res' y permisos='res:ceb;gas:c' → { ve:['cal','res'], perm:{cal:'',res:'ceb',...} }. Sin "ve" no hay permisos. */
function leerPermisos(ve, permisos) {
  var v = String(ve || '').split(',').map(function (x) { return x.trim(); }).filter(function (x) { return PESTANAS.indexOf(x) >= 0; });
  var perm = {};
  PESTANAS.forEach(function (t) { perm[t] = ''; });
  String(permisos || '').split(';').forEach(function (p) {
    var kv = p.split(':'), t = String(kv[0] || '').trim();
    if (PESTANAS.indexOf(t) < 0 || v.indexOf(t) < 0) return;
    var l = String(kv[1] || '').replace(t === 'res' ? /[^ceba]/g : /[^ceb]/g, '');
    perm[t] = ['c', 'e', 'b', 'a'].filter(function (x) { return l.indexOf(x) >= 0; }).join('');
  });
  return { ve: PESTANAS.filter(function (t) { return v.indexOf(t) >= 0; }), perm: perm };
}

/** Deja en los datos solo lo que esta persona puede ver. extra = cosas solo para la administradora. */
/** Apartamentos de un usuario: "*" (o vacío, de antes) es todos = lista vacía. */
function aptsDe(t) {
  var l = String(t || '').split(',').map(function (x) { return x.trim(); }).filter(Boolean);
  return l.indexOf('*') >= 0 ? [] : l;
}

/** La nota vieja decía que los abonos no se devuelven; ahora va según las políticas de la plataforma. */
function notaPoliticas(n) {
  return String(n == null ? '' : n).replace(/Los abonos no son reembolsables[^.]*\.?/i, 'Los reembolsos de abonos aplican según las políticas de la plataforma.');
}

function paraUsuario(datos, yo, extra) {
  var d = {}; Object.keys(datos).forEach(function (k) { d[k] = datos[k]; });
  d.yo = { admin: !!yo.admin, nombre: yo.nombre, correo: yo.correo, categoria: yo.categoria, ve: yo.ve, perm: yo.perm, apts: yo.apts };
  if (yo.admin) {
    d.hojaUrl = extra.hojaUrl;
    d.usuarios = (extra.usuarios || []).map(function (u) { return { correo: u.correo, nombre: u.nombre, categoria: u.categoria, apts: u.apts, activo: u.activo, creado: u.creado }; });
    d.categorias = extra.categorias || [];
    return d;
  }
  if (yo.apts.length) {
    var ok = function (id) { return yo.apts.indexOf(String(id || '')) >= 0; };
    d.apartamentos = d.apartamentos.filter(function (a) { return ok(a.id); });
    d.reservas = d.reservas.filter(function (r) { return ok(r.aptId); });
    var uids = {}; d.reservas.forEach(function (r) { uids[r.uid] = 1; });
    d.abonos = d.abonos.filter(function (a) { return uids[a.uid]; });
    d.gastos = d.gastos.filter(function (g) { return ok(g.aptId); });
    d.calendarios = d.calendarios.filter(function (c) { return ok(c.aptId); });
  }
  // Estrategia: sin la pestaña no se manda nada; con apartamentos asignados, solo los suyos
  d.competidores = d.competidores || []; d.historial = d.historial || [];
  if (yo.ve.indexOf('est') < 0) { d.competidores = []; d.historial = []; }
  else if (yo.apts.length) {
    var okE = function (id) { return yo.apts.indexOf(String(id || '')) >= 0; };
    d.competidores = d.competidores.filter(function (c) { return okE(c.aptId); });
    d.historial = d.historial.filter(function (h) { return okE(h.aptId); });
  }
  // los enlaces de calendario funcionan como una clave: solo los ve quien entra a Ajustes
  if (yo.ve.indexOf('aju') < 0) d.calendarios = d.calendarios.map(function (c) { return { id: c.id, aptId: c.aptId, plataforma: c.plataforma, anuncio: c.anuncio, url: '', ultimaLectura: c.ultimaLectura, ultimoError: c.ultimoError }; });
  return d;
}

/** Lee un iCal y devuelve [{uid, inicio, fin, resumen}] con fechas yyyy-MM-dd. */
function parseIcs(texto) {
  var lineas = String(texto).replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n'), unidas = [];
  lineas.forEach(function (l) {
    if ((l.charAt(0) === ' ' || l.charAt(0) === '\t') && unidas.length) unidas[unidas.length - 1] += l.slice(1);
    else unidas.push(l);
  });
  var eventos = [], ev = null;
  unidas.forEach(function (l) {
    if (l === 'BEGIN:VEVENT') { ev = {}; return; }
    if (l === 'END:VEVENT') { if (ev && ev.inicio) eventos.push(ev); ev = null; return; }
    if (!ev) return;
    var i = l.indexOf(':');
    if (i < 0) return;
    var nombre = l.slice(0, i).split(';')[0].toUpperCase(), valor = l.slice(i + 1);
    if (nombre === 'UID') ev.uid = valor.trim();
    else if (nombre === 'DTSTART') ev.inicio = fechaIcs_(valor);
    else if (nombre === 'DTEND') ev.fin = fechaIcs_(valor);
    else if (nombre === 'SUMMARY') ev.resumen = desescapar_(valor);
  });
  eventos.forEach(function (e) {
    if (!e.fin || e.fin <= e.inicio) e.fin = sumarDias(e.inicio, 1);
    if (!e.uid) e.uid = e.inicio + '_' + e.fin + '_' + (e.resumen || '');
  });
  return eventos;
}
function fechaIcs_(v) { var m = String(v).trim().match(/^(\d{4})(\d{2})(\d{2})/); return m ? m[1] + '-' + m[2] + '-' + m[3] : ''; }
function desescapar_(v) { return String(v).replace(/\\n/gi, ' ').replace(/\\,/g, ',').replace(/\\;/g, ';').replace(/\\\\/g, '\\').trim(); }
function sumarDias(fecha, n) {
  var p = fecha.split('-').map(Number);
  return new Date(Date.UTC(p[0], p[1] - 1, p[2] + n)).toISOString().slice(0, 10);
}

/** Reserva o bloqueo según el título que pone cada plataforma. Booking marca todo igual, también sus reservas. */
function clasificar(plataforma, resumen) {
  var s = String(resumen || '').toLowerCase();
  if (/not available|no disponible|blocked|bloquead/.test(s)) return /booking/i.test(plataforma) ? 'reserva' : 'bloqueo';
  return 'reserva';
}

/**
 * Junta lo leído de cada calendario con lo guardado.
 * - Conserva los datos de cada reserva (huésped, valores, notas, abonos).
 * - Si una reserva futura desaparece del calendario queda "cancelada" (si tenía datos) o se quita.
 * - Un evento con las mismas fechas que una reserva de otra plataforma en el mismo apartamento
 *   (calendarios sincronizados entre sí) queda como "espejo" y no cuenta dos veces.
 */
function combinarReservas(guardadas, cals, lecturas, hoy, marca, abonadas) {
  abonadas = abonadas || {};
  var porUid = {}, calPorId = {};
  guardadas.forEach(function (r) { porUid[r.uid] = r; });
  cals.forEach(function (c) { calPorId[c.id] = c; });

  Object.keys(lecturas).forEach(function (calId) {
    var cal = calPorId[calId];
    if (!cal) return;
    var vistos = {};
    lecturas[calId].forEach(function (ev) {
      var uid = calId + '|' + ev.uid, tipoAuto = clasificar(cal.plataforma, ev.resumen);
      vistos[uid] = true;
      var r = porUid[uid];
      if (!r) r = porUid[uid] = { uid: uid, origen: 'ical', calId: calId, tipo: tipoAuto, codigo: '' };
      r.aptId = cal.aptId; r.plataforma = cal.plataforma;
      r.inicio = ev.inicio; r.fin = ev.fin; r.resumen = ev.resumen || '';
      r.estado = 'activa';
      if (!r.tipo || r.tipo === 'espejo') r.tipo = tipoAuto;
      r.actualizado = marca;
    });
    Object.keys(porUid).forEach(function (uid) {
      var r = porUid[uid];
      if (r.calId !== calId || vistos[uid] || r.estado === 'cancelada') return;
      if (r.fin > hoy) {
        if (r.total || r.huesped || r.notas || abonadas[uid] || r.tipo === 'reserva') r.estado = 'cancelada';
        else delete porUid[uid];
      }
    });
  });

  var lista = Object.keys(porUid).map(function (u) { return porUid[u]; });
  lista.forEach(function (r) { if (r.origen === 'ical' && r.estado === 'activa' && r.tipo === 'espejo') r.tipo = clasificar(r.plataforma, r.resumen); });
  lista.forEach(function (r) {
    if (r.origen !== 'ical' || r.estado !== 'activa' || (r.tipo === 'reserva' && esSegura_(r, abonadas))) return;
    var gemela = lista.some(function (o) {
      return o !== r && o.estado === 'activa' && o.aptId === r.aptId && o.plataforma !== r.plataforma &&
        o.inicio === r.inicio && o.fin === r.fin && o.tipo === 'reserva' && esSegura_(o, abonadas);
    });
    if (gemela) r.tipo = 'espejo';
  });
  return lista;
}
function esSegura_(r, abonadas) {
  if (r.origen === 'manual' || r.total || r.huesped || abonadas[r.uid]) return true;
  return /reserved|reservad/i.test(r.resumen || '');
}

/** Pone un código HC-0001, HC-0002… a cada reserva que aún no tiene. */
function asignarCodigos(reservas) {
  var max = 0;
  reservas.forEach(function (r) { var m = String(r.codigo || '').match(/^HC-(\d+)$/); if (m) max = Math.max(max, Number(m[1])); });
  reservas.slice().sort(function (a, b) { return (a.inicio || '') < (b.inicio || '') ? -1 : 1; }).forEach(function (r) {
    if (!r.codigo && r.tipo === 'reserva') { max++; r.codigo = 'HC-' + ('000' + max).slice(-4); }
  });
  return reservas;
}

if (typeof module !== 'undefined') {
  module.exports = { partirArchivo_: partirArchivo_, exigir_: exigir_, aptsDe: aptsDe, notaPoliticas: notaPoliticas, leerPermisos: leerPermisos, paraUsuario: paraUsuario, PESTANAS: PESTANAS, parseIcs: parseIcs, clasificar: clasificar, combinarReservas: combinarReservas, sumarDias: sumarDias, asignarCodigos: asignarCodigos, limpiarCompetidor_: limpiarCompetidor_, mezclarHistorial: mezclarHistorial };
}
