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
  Apartamentos: ['id', 'nombre', 'dueno', 'telefonoDueno', 'direccion', 'color', 'administracion', 'activo'],
  Calendarios: ['id', 'aptId', 'plataforma', 'url', 'ultimaLectura', 'ultimoError'],
  Reservas: ['uid', 'codigo', 'aptId', 'plataforma', 'inicio', 'fin', 'resumen', 'tipo', 'estado',
             'huesped', 'documento', 'telefono', 'correo', 'personas', 'total', 'comision', 'notas',
             'origen', 'calId', 'actualizado'],
  Abonos: ['id', 'uid', 'fecha', 'monto', 'medio', 'referencia', 'creado'],
  Gastos: ['id', 'fecha', 'aptId', 'categoria', 'descripcion', 'monto'],
  Ajustes: ['clave', 'valor']
};
var AJUSTES_DEFECTO = {
  comisionBooking: '15',
  comisionAirbnb: '3',
  categoriasGasto: 'Aseo,Lavandería,Servicios públicos,Internet y TV,Administración del edificio,Mantenimiento,Insumos,Impuestos,Otros',
  mediosPago: 'Transferencia,Nequi,Daviplata,Efectivo,Tarjeta,Airbnb,Booking,Otro',
  negocioNombre: APP_NOMBRE,
  negocioTelefono: '',
  negocioCorreo: '',
  negocioCiudad: 'Montenegro, Quindío',
  horaEntrada: '3:00 p. m.',
  horaSalida: '11:00 a. m.',
  notaComprobante: 'Gracias por elegirnos. Presenta este comprobante al llegar. Los abonos no son reembolsables salvo acuerdo previo.'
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

/** Correr UNA vez desde el editor (▶ configurar): da los permisos, crea la hoja y la lectura cada 2 horas. */
function configurar() {
  hoja_();
  asegurarDisparador_();
  return 'Listo: hoja creada y calendarios programados cada 2 horas.';
}

/* ---------- Clave de administradora ---------- */

function hash_(s) {
  return Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, 'hc|' + String(s), Utilities.Charset.UTF_8));
}
function verificar_(k) {
  var h = PropertiesService.getScriptProperties().getProperty('CLAVE_HASH');
  if (!h) throw new Error('SIN_CLAVE');
  if (!k || hash_(k) !== h) throw new Error('CLAVE_MALA');
}
/** Estado al abrir: si ya hay clave y si la que trae este aparato sirve. */
function estadoClave(k) {
  var h = PropertiesService.getScriptProperties().getProperty('CLAVE_HASH');
  return { hayClave: !!h, valida: !!(h && k && hash_(k) === h) };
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
function cambiarClave(k, nueva) {
  verificar_(k);
  if (String(nueva || '').length < 6) throw new Error('La clave debe tener al menos 6 caracteres.');
  PropertiesService.getScriptProperties().setProperty('CLAVE_HASH', hash_(nueva));
  return true;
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
  verificar_(k);
  var ss = hoja_();
  return {
    apartamentos: leer_(ss, 'Apartamentos'),
    calendarios: leer_(ss, 'Calendarios'),
    reservas: leer_(ss, 'Reservas'),
    abonos: leer_(ss, 'Abonos'),
    gastos: leer_(ss, 'Gastos'),
    ajustes: ajustes_(ss),
    ultimaSincronizacion: PropertiesService.getScriptProperties().getProperty('ULTIMA_SYNC') || '',
    hojaUrl: ss.getUrl()
  };
}

function guardarApartamento(k, apt) {
  verificar_(k);
  return conBloqueo_(function () {
    if (!apt || !String(apt.nombre || '').trim()) throw new Error('Escribe el nombre del apartamento.');
    var ss = hoja_();
    apt.id = apt.id || nuevoId_('apt');
    apt.activo = apt.activo === 'no' ? 'no' : 'si';
    guardarFila_(ss, 'Apartamentos', 'id', limpiar_(apt, TABLAS.Apartamentos));
    return obtenerDatos(k);
  });
}

function borrarApartamento(k, id) {
  verificar_(k);
  return conBloqueo_(function () {
    var ss = hoja_();
    var conReservas = leer_(ss, 'Reservas').some(function (r) { return r.aptId === id && (r.total || r.huesped); });
    if (conReservas) throw new Error('Tiene reservas con datos. Ocúltalo en vez de borrarlo.');
    escribir_(ss, 'Apartamentos', leer_(ss, 'Apartamentos').filter(function (f) { return f.id !== id; }));
    escribir_(ss, 'Calendarios', leer_(ss, 'Calendarios').filter(function (f) { return f.aptId !== id; }));
    escribir_(ss, 'Reservas', leer_(ss, 'Reservas').filter(function (r) { return r.aptId !== id; }));
    return obtenerDatos(k);
  });
}

function guardarCalendario(k, cal) {
  verificar_(k);
  conBloqueo_(function () {
    if (!cal || !cal.aptId) throw new Error('Elige el apartamento.');
    if (!cal.plataforma) throw new Error('Elige la plataforma.');
    cal.url = String(cal.url || '').trim();
    if (!/^https:\/\//i.test(cal.url)) throw new Error('Pega el enlace completo, que empieza con https://');
    var ss = hoja_();
    cal.id = cal.id || nuevoId_('cal');
    guardarFila_(ss, 'Calendarios', 'id', limpiar_(cal, ['id', 'aptId', 'plataforma', 'url']));
  });
  return sincronizarAhora(k);
}

function borrarCalendario(k, id) {
  verificar_(k);
  return conBloqueo_(function () {
    var ss = hoja_();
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
  verificar_(k);
  return conBloqueo_(function () {
    if (!res || !res.aptId) throw new Error('Elige el apartamento.');
    if (!res.inicio || !res.fin) throw new Error('Pon la fecha de entrada y de salida.');
    if (res.fin <= res.inicio) throw new Error('La salida debe ser después de la entrada.');
    var ss = hoja_();
    var filas = leer_(ss, 'Reservas');
    var marca = ahora_();
    var DATOS = ['huesped', 'documento', 'telefono', 'correo', 'personas', 'total', 'comision', 'notas', 'tipo'];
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

function borrarReserva(k, uid) {
  verificar_(k);
  return conBloqueo_(function () {
    var ss = hoja_();
    var r = leer_(ss, 'Reservas').filter(function (x) { return x.uid === uid; })[0];
    if (!r) return obtenerDatos(k);
    if (r.origen === 'ical' && r.estado !== 'cancelada') throw new Error('Esta reserva viene del calendario: se quita sola si la cancelan allá.');
    escribir_(ss, 'Reservas', leer_(ss, 'Reservas').filter(function (x) { return x.uid !== uid; }));
    escribir_(ss, 'Abonos', leer_(ss, 'Abonos').filter(function (a) { return a.uid !== uid; }));
    return obtenerDatos(k);
  });
}

function guardarAbono(k, ab) {
  verificar_(k);
  return conBloqueo_(function () {
    if (!ab || !ab.uid) throw new Error('Falta la reserva.');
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
  verificar_(k);
  return conBloqueo_(function () {
    var ss = hoja_();
    escribir_(ss, 'Abonos', leer_(ss, 'Abonos').filter(function (a) { return a.id !== id; }));
    return obtenerDatos(k);
  });
}

function guardarGasto(k, g) {
  verificar_(k);
  return conBloqueo_(function () {
    if (!g || !g.fecha) throw new Error('Pon la fecha del gasto.');
    if (!g.categoria) throw new Error('Elige la categoría.');
    if (!(Number(g.monto) > 0)) throw new Error('Escribe el valor del gasto.');
    var ss = hoja_();
    g.id = g.id || nuevoId_('gas');
    guardarFila_(ss, 'Gastos', 'id', limpiar_(g, TABLAS.Gastos));
    return obtenerDatos(k);
  });
}

function borrarGasto(k, id) {
  verificar_(k);
  return conBloqueo_(function () {
    var ss = hoja_();
    escribir_(ss, 'Gastos', leer_(ss, 'Gastos').filter(function (f) { return f.id !== id; }));
    return obtenerDatos(k);
  });
}

function guardarAjustes(k, a) {
  verificar_(k);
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

/* ---------- Lectura de calendarios ---------- */

function sincronizarAhora(k) {
  verificar_(k);
  asegurarDisparador_();
  sincronizarTodo();
  return obtenerDatos(k);
}

/** La corre el disparador cada 2 horas. */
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

/** Deja un solo disparador de sincronizarTodo, cada 2 horas (borra uno viejo de otra frecuencia). */
function asegurarDisparador_() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'sincronizarTodo') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('sincronizarTodo').timeBased().everyHours(2).create();
}

/* ---------- Lógica pura (se prueba con node test/test.js) ---------- */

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
  module.exports = { parseIcs: parseIcs, clasificar: clasificar, combinarReservas: combinarReservas, sumarDias: sumarDias, asignarCodigos: asignarCodigos };
}
