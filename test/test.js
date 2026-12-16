// Pruebas de la lectura de calendarios. Se corren con: node test/test.js
const assert = require('assert');
const fs = require('fs'), vm = require('vm');
const ctx = { module: { exports: {} } };
vm.runInNewContext(fs.readFileSync(__dirname + '/../apps-script/Code.gs', 'utf8'), ctx);
const m = ctx.module.exports;

const air = 'BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nDTEND;VALUE=DATE:20261224\r\nDTSTART;VALUE=DATE:20261220\r\nUID:abc-1@airbnb.com\r\nSUMMARY:Reserved\r\nEND:VEVENT\r\nBEGIN:VEVENT\r\nDTEND;VALUE=DATE:20270105\r\nDTSTART;VALUE=DATE:20270101\r\nUID:abc-2@airbnb.com\r\nSUMMARY:Airbnb (Not available)\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n';
const bk = 'BEGIN:VCALENDAR\nBEGIN:VEVENT\nDTSTART;VALUE=DATE:20261220\nDTEND;VALUE=DATE:20261224\nUID:b1@booking.com\nSUMMARY:CLOSED - Not available\nEND:VEVENT\nBEGIN:VEVENT\nDTSTART;VALUE=DATE:20261227\nDTEND;VALUE=DATE:20261230\nUID:b2@booking.com\nSUMMARY:CLOSED - Not available\nEND:VEVENT\nEND:VCALENDAR';
const a = m.parseIcs(air), b = m.parseIcs(bk);
assert.strictEqual(a.length, 2); assert.strictEqual(b.length, 2);
assert.strictEqual(a[0].inicio, '2026-12-20'); assert.strictEqual(a[0].fin, '2026-12-24');

const cals = [{ id: 'c1', aptId: 'A', plataforma: 'Airbnb' }, { id: 'c2', aptId: 'A', plataforma: 'Booking' }];
let r = m.combinarReservas([], cals, { c1: a, c2: b }, '2026-12-13', 't1', {});
const tipo = (uid) => r.find((x) => x.uid === uid).tipo;
assert.strictEqual(tipo('c1|abc-1@airbnb.com'), 'reserva');
assert.strictEqual(tipo('c1|abc-2@airbnb.com'), 'bloqueo');
assert.strictEqual(tipo('c2|b1@booking.com'), 'espejo', 'Booking con las mismas fechas que Airbnb es el espejo');
assert.strictEqual(tipo('c2|b2@booking.com'), 'reserva');

// Una reserva con datos que desaparece del calendario queda cancelada, no se borra
r.find((x) => x.uid === 'c2|b2@booking.com').total = '600000';
r = m.combinarReservas(r, cals, { c1: a, c2: [b[0]] }, '2026-12-13', 't2', {});
assert.strictEqual(r.find((x) => x.uid === 'c2|b2@booking.com').estado, 'cancelada');

// Códigos de reserva en orden de entrada
m.asignarCodigos(r);
const conCodigo = r.filter((x) => x.codigo).sort((x, y) => (x.codigo < y.codigo ? -1 : 1));
assert.ok(conCodigo.length >= 2);
assert.ok(conCodigo.every((x) => /^HC-\d{4}$/.test(x.codigo)));
assert.ok(r.filter((x) => x.tipo === 'bloqueo').every((x) => !x.codigo));

// Permisos por categoría: sin "ver" una pestaña no hay permisos en ella; Abonos solo en Reservas
let pm = m.leerPermisos('cal,res,gas', 'res:ceba;gas:cebx;aju:ceb;cal:c');
assert.deepStrictEqual(Array.from(pm.ve), ['cal', 'res', 'gas']);
assert.strictEqual(pm.perm.res, 'ceba'); assert.strictEqual(pm.perm.gas, 'ceb');
assert.strictEqual(pm.perm.aju, '', 'sin ver Ajustes no puede cambiar Ajustes');
pm = m.leerPermisos('gas', 'gas:a');
assert.strictEqual(pm.perm.gas, '', 'abonos solo existe en Reservas');

// Un usuario con apartamentos asignados solo recibe esos datos, sin enlaces de calendario ni hoja
const datos = {
  apartamentos: [{ id: 'A' }, { id: 'B' }],
  calendarios: [{ id: 'c1', aptId: 'A', url: 'https://x/a.ics' }, { id: 'c2', aptId: 'B', url: 'https://x/b.ics' }],
  reservas: [{ uid: 'r1', aptId: 'A' }, { uid: 'r2', aptId: 'B' }],
  abonos: [{ id: 'ab1', uid: 'r1' }, { id: 'ab2', uid: 'r2' }],
  gastos: [{ id: 'g1', aptId: 'A' }, { id: 'g2', aptId: '' }], ajustes: {}
};
const extra = { hojaUrl: 'https://hoja', usuarios: [{ correo: 'a@b.co', claveHash: 'secreto' }], categorias: [] };
const yoD = { admin: false, nombre: 'Dueño A', correo: 'd@a.co', ve: ['cal', 'dash'], perm: {}, apts: ['A'] };
const dU = m.paraUsuario(datos, yoD, extra);
assert.deepStrictEqual(dU.reservas.map((x) => x.uid), ['r1']);
assert.deepStrictEqual(dU.abonos.map((x) => x.id), ['ab1']);
assert.deepStrictEqual(dU.gastos.map((x) => x.id), ['g1']);
assert.strictEqual(dU.calendarios.length, 1); assert.strictEqual(dU.calendarios[0].url, '');
assert.strictEqual(dU.hojaUrl, undefined); assert.strictEqual(dU.usuarios, undefined);
const dA = m.paraUsuario(datos, { admin: true, nombre: 'Admin', correo: '', ve: [], perm: {}, apts: [] }, extra);
assert.strictEqual(dA.hojaUrl, 'https://hoja'); assert.strictEqual(dA.reservas.length, 2);
assert.strictEqual(dA.usuarios[0].claveHash, undefined, 'la clave nunca sale del servidor');
// Apartamentos de cada usuario y nota del comprobante
assert.strictEqual(JSON.stringify(m.aptsDe('*')), '[]'); assert.strictEqual(JSON.stringify(m.aptsDe('a1, a2')), '["a1","a2"]'); assert.strictEqual(JSON.stringify(m.aptsDe('')), '[]');
assert.strictEqual(m.notaPoliticas('Gracias por elegirnos. Presenta este comprobante al llegar. Los abonos no son reembolsables salvo acuerdo previo.'),
  'Gracias por elegirnos. Presenta este comprobante al llegar. Los reembolsos de abonos aplican según las políticas de la plataforma.');
assert.strictEqual(m.notaPoliticas('Nota propia.'), 'Nota propia.');
// Crear, editar y borrar en Calendario permite manejar reservas desde allí, pero no los abonos
const yoCal = { admin: false, perm: { cal: 'ceb', res: '' } };
m.exigir_(yoCal, 'res', 'c'); m.exigir_(yoCal, 'res', 'e'); m.exigir_(yoCal, 'res', 'b');
assert.throws(() => m.exigir_(yoCal, 'res', 'a'));
assert.throws(() => m.exigir_({ admin: false, perm: { cal: '' } }, 'res', 'c'));
// El RNT se guarda en trozos que caben en una celda y se vuelve a unir igual
const b64 = 'QUJD'.repeat(30000) + 'QQ==';
const trozos = m.partirArchivo_(b64);
assert.strictEqual(trozos.join(''), b64);
assert.ok(trozos.every((p) => p.length <= 45002 && p.charAt(0) !== '='));
const borde = 'A'.repeat(45000) + '==';
assert.strictEqual(JSON.stringify(m.partirArchivo_(borde).map((p) => p.length)), '[45002]');

/* ===== Estrategia ===== */
// Permisos: la pestaña "est" existe y sin permiso no se cambia nada
assert.ok(m.PESTANAS.includes('est'));
pm = m.leerPermisos('est', 'est:ceba');
assert.strictEqual(pm.perm.est, 'ceb', 'abonos solo existe en Reservas');
assert.strictEqual(m.leerPermisos('cal', 'est:ceb').perm.est, '', 'sin ver Estrategia no puede cambiarla');
assert.throws(() => m.exigir_({ admin: false, perm: { est: '' } }, 'est', 'c'));
m.exigir_({ admin: false, perm: { est: 'c' } }, 'est', 'c');
// Un usuario sin la pestaña no recibe competidores ni historial; con apartamentos asignados, solo los suyos
const datosE = Object.assign({}, datos, {
  competidores: [{ id: 'c1', aptId: 'A' }, { id: 'c2', aptId: 'B' }], historial: [{ codigo: 'X1', aptId: 'A' }, { codigo: 'X2', aptId: 'B' }]
});
let dE = m.paraUsuario(datosE, { admin: false, nombre: 'D', correo: 'd@a.co', ve: ['cal'], perm: {}, apts: [] }, extra);
assert.strictEqual(dE.competidores.length, 0); assert.strictEqual(dE.historial.length, 0);
dE = m.paraUsuario(datosE, { admin: false, nombre: 'D', correo: 'd@a.co', ve: ['est'], perm: {}, apts: ['A'] }, extra);
assert.deepStrictEqual(dE.competidores.map((x) => x.id), ['c1']); assert.deepStrictEqual(dE.historial.map((x) => x.codigo), ['X1']);
dE = m.paraUsuario(datosE, { admin: true, nombre: 'Admin', correo: '', ve: [], perm: {}, apts: [] }, extra);
assert.strictEqual(dE.competidores.length, 2);
// Anuncios: validación
assert.throws(() => m.limpiarCompetidor_({ nombre: '' }), /nombre/);
assert.throws(() => m.limpiarCompetidor_({ nombre: 'x', calificacion: '5.5' }), /1 a 5/);
assert.throws(() => m.limpiarCompetidor_({ nombre: 'x', precio: '1.000' }), /precio/);
assert.throws(() => m.limpiarCompetidor_({ nombre: 'x', enlace: 'http://a.co' }), /https/);
assert.strictEqual(m.limpiarCompetidor_({ nombre: ' Casa ', precio: '250000', calificacion: '4,80', resenas: '12' }).calificacion, '4.8');
// Historial: el mismo código reemplaza, nunca duplica
const hf = (c, tot) => ({ codigo: c, aptId: 'A', anuncio: 'Casa', inicio: '2026-01-05', fin: '2026-01-08', total: tot });
let mz = m.mezclarHistorial([], [hf('HMAAAA1', '100'), hf('HMAAAA2', '200'), hf('HMAAAA1', '150')], 't1');
assert.strictEqual(mz.filas.length, 2); assert.strictEqual(mz.agregadas, 2);
assert.strictEqual(mz.filas[0].total, '150', 'si el código se repite en el archivo, queda el último');
assert.strictEqual(mz.filas[0].noches, '3');
mz = m.mezclarHistorial(mz.filas, [hf('HMAAAA2', '999'), hf('constructor', '5')], 't2');
assert.strictEqual(mz.filas.length, 3); assert.strictEqual(mz.reemplazadas, 1); assert.strictEqual(mz.agregadas, 1);
assert.strictEqual(mz.filas.find((x) => x.codigo === 'HMAAAA2').total, '999');
assert.throws(() => m.mezclarHistorial([], [Object.assign(hf('HMBBBB1', '1'), { fin: '2026-01-05' })], 't'), /Fila 1/);
assert.throws(() => m.mezclarHistorial([], [Object.assign(hf('HMBBBB1', '1'), { inicio: '2026-02-30' })], 't'), /fechas/);
assert.throws(() => m.mezclarHistorial([], [hf('a b', '1')], 't'), /código/);

// El servidor completo con una hoja simulada: quién puede cambiar qué
{
  const crypto = require('crypto');
  const hojas = {};
  const mk = () => {
    const data = [];
    const rango = (r, c, nr, nc) => ({
      getDisplayValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => String((data[r - 1 + i] || [])[c - 1 + j] ?? ''))),
      getValues: function () { return this.getDisplayValues(); },
      setValues: function (v) { v.forEach((row, i) => { data[r - 1 + i] = data[r - 1 + i] || []; row.forEach((x, j) => { data[r - 1 + i][c - 1 + j] = x; }); }); return this; },
      clearContent: function () { for (let i = 0; i < nr; i++) if (data[r - 1 + i]) for (let j = 0; j < nc; j++) data[r - 1 + i][c - 1 + j] = ''; return this; },
      setNumberFormat: function () { return this; }, setFontWeight: function () { return this; },
      setValue: function (x) { data[r - 1] = data[r - 1] || []; data[r - 1][c - 1] = x; return this; }
    });
    return { data, getLastRow: () => data.length, getLastColumn: () => Math.max(0, ...data.map((x) => x.length)),
      getRange: (r, c, nr, nc) => typeof r === 'string' ? { setNumberFormat() { return this; } } : rango(r, c, nr || 1, nc || 1),
      setFrozenRows() {}, deleteRow: (i) => data.splice(i - 1, 1) };
  };
  const ss = { getSheetByName: (n) => hojas[n] || null, insertSheet: (n) => (hojas[n] = mk()), getSheets: () => Object.keys(hojas).map((n) => hojas[n]), deleteSheet() {}, getId: () => 'id', getUrl: () => 'https://hoja' };
  const props = {};
  const c2 = { module: { exports: {} }, SpreadsheetApp: { create: () => ss, openById: () => ss },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props[k] || null, setProperty: (k, v) => { props[k] = v; } }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    Utilities: { computeDigest: (a, t) => Array.from(crypto.createHash('sha256').update(t).digest()), base64Encode: (b) => Buffer.from(b).toString('base64'),
      DigestAlgorithm: { SHA_256: 1 }, Charset: { UTF_8: 1 }, getUuid: () => crypto.randomUUID(), formatDate: () => '2026-12-16T10:00:00' } };
  vm.runInNewContext(fs.readFileSync(__dirname + '/../apps-script/Code.gs', 'utf8'), c2);
  const run = (code) => vm.runInContext(code, vm.createContext(c2));
  vm.createContext(c2);
  const S = (code) => vm.runInContext(code, c2);
  props.CLAVE_HASH = S("hash_('admin-clave')");
  S('hoja_()');
  S("escribir_(hoja_(), 'Categorias', [" +
    "{id:'ver',nombre:'Solo ver',ve:'cal',permisos:''},{id:'miro',nombre:'Mira',ve:'est',permisos:'est:'},{id:'crea',nombre:'Crea',ve:'est',permisos:'est:c'},{id:'todo',nombre:'Todo',ve:'est',permisos:'est:ceb'}])");
  const usr = (correo, cat, apts) => ({ correo, nombre: correo, categoria: cat, claveHash: S("hash_('" + correo + "|pw')"), apts, activo: 'si', creado: '' });
  c2.__u = [usr('ver@a.co', 'ver', '*'), usr('miro@a.co', 'miro', '*'), usr('crea@a.co', 'crea', '*'), usr('todo@a.co', 'todo', 'apt_guaduales')];
  S("escribir_(hoja_(), 'Usuarios', __u)");
  const K = { admin: 'admin-clave', ver: 'u|ver@a.co|pw', miro: 'u|miro@a.co|pw', crea: 'u|crea@a.co|pw', todo: 'u|todo@a.co|pw' };
  const llamar = (fn, k, ...a) => { c2.__a = a; c2.__k = K[k]; return S(fn + '(__k, ...__a)'); };
  const sinPermiso = (fn, k, ...a) => assert.throws(() => llamar(fn, k, ...a), /permiso/, fn + ' con ' + k);
  const G = 'apt_guaduales', N = 'apt_antawara';
  const hg = (c, t) => Object.assign(hf(c, t), { aptId: G });
  const anuncio = (o) => Object.assign({ aptId: G, nombre: 'Mi casa', precio: '300000', calificacion: '4.5', resenas: '10', propio: 'si' }, o);
  // sin permiso no se cambia nada
  ['ver', 'miro'].forEach((k) => { sinPermiso('guardarCompetidor', k, anuncio({})); sinPermiso('borrarCompetidor', k, 'x'); sinPermiso('importarHistorial', k, [hg('HMCCCC1', '1')]); sinPermiso('borrarHistorial', k, 'x'); });
  sinPermiso('guardarCompetidor', 'crea', anuncio({ id: 'com_x' }));   // editar
  sinPermiso('borrarCompetidor', 'crea', 'x');
  // crear: un solo anuncio propio por apartamento
  let r = llamar('guardarCompetidor', 'admin', anuncio({}));
  assert.strictEqual(r.competidores.length, 1); assert.strictEqual(r.competidores[0].propio, 'si');
  assert.throws(() => llamar('guardarCompetidor', 'admin', anuncio({ nombre: 'Otro' })), /ya tiene su anuncio/);
  llamar('guardarCompetidor', 'admin', anuncio({ nombre: 'Vecino', propio: '', precio: '200000', calificacion: '4.8', resenas: '90' }));
  llamar('guardarCompetidor', 'admin', anuncio({ aptId: N, nombre: 'Casa N', propio: '' }));
  assert.strictEqual(llamar('obtenerDatos', 'admin').competidores.length, 3);
  // quien no ve la pestaña no recibe nada; el que tiene un apartamento solo ve el suyo y no toca el otro
  assert.strictEqual(llamar('obtenerDatos', 'ver').competidores.length, 0);
  assert.deepStrictEqual(llamar('obtenerDatos', 'todo').competidores.map((x) => x.aptId), [G, G]);
  assert.throws(() => llamar('guardarCompetidor', 'todo', anuncio({ aptId: N, propio: '', nombre: 'x' })), /acceso/);
  const idN = llamar('obtenerDatos', 'admin').competidores.find((x) => x.aptId === N).id;
  assert.throws(() => llamar('borrarCompetidor', 'todo', idN), /acceso/);
  // importar: el mismo código reemplaza; lo inválido no escribe nada
  r = llamar('importarHistorial', 'crea', [hg('HMDDDD1', '100'), hg('HMDDDD2', '200')]);
  assert.strictEqual(r.historial.length, 2);
  sinPermiso('importarHistorial', 'crea', [hg('HMDDDD1', '555')]);   // reemplazar pide permiso de editar
  assert.strictEqual(llamar('obtenerDatos', 'admin').historial.find((x) => x.codigo === 'HMDDDD1').total, '100');
  r = llamar('importarHistorial', 'admin', [hg('HMDDDD1', '555'), hg('HMDDDD3', '7')]);
  assert.strictEqual(r.historial.length, 3); assert.strictEqual(r.historial.find((x) => x.codigo === 'HMDDDD1').total, '555');
  assert.throws(() => llamar('importarHistorial', 'admin', [hg('HMEEEE1', '1'), Object.assign(hg('HMEEEE2', '1'), { fin: '2026-01-01' })]), /Fila 2/);
  assert.throws(() => llamar('importarHistorial', 'admin', [Object.assign(hg('HMEEEE3', '1'), { aptId: 'nada' })]), /apartamento/);
  assert.strictEqual(llamar('obtenerDatos', 'admin').historial.length, 3, 'un lote con un error no guarda nada');
  llamar('importarHistorial', 'admin', [Object.assign(hg('HMNNNN1', '9'), { aptId: N })]);
  assert.throws(() => llamar('importarHistorial', 'todo', [hg('HMNNNN1', '1')]), /acceso/, 'no pisa lo de otro apartamento');
  assert.throws(() => llamar('importarHistorial', 'todo', [Object.assign(hg('HMZZZZ1', '1'), { aptId: N })]), /acceso/);
  // borrar
  assert.throws(() => llamar('borrarHistorial', 'todo', 'HMNNNN1'), /acceso/);
  assert.strictEqual(llamar('borrarHistorial', 'todo', 'HMDDDD3').historial.length, 2);
  assert.strictEqual(llamar('borrarHistorial', 'admin', 'HMNNNN1').historial.length, 2);
  assert.throws(() => llamar('borrarApartamento', 'admin', G), /reservas/, 'un apartamento con historial no se borra');
}

// Motor de la pestaña Estrategia (se lee de Index.html, igual que corre en el navegador)
{
  const html = fs.readFileSync(__dirname + '/../apps-script/Index.html', 'utf8');
  const motor = html.slice(html.indexOf('/*MOTOR-INICIO*/'), html.indexOf('/*MOTOR-FIN*/'));
  const una = (nombre) => { const mm = new RegExp('^function ' + nombre + '\\(.*$', 'm').exec(html); assert.ok(mm, nombre); return mm[0]; };
  const ayudas = ['sumarDias', 'difDias', 'mesDe', 'mesSum', 'diasMes', 'fechaC', 'num', 'numDec', 'plata', 'pct', 'cuenta', 'sinTildes'].map(una).join('\n') +
    '\n' + /^var MES_C=.*$/m.exec(html)[0] + '\n' + /^var D=.*$/m.exec('var D=null;')[0];
  const E = {};
  vm.runInNewContext(ayudas + '\n' + motor + '\nthis.E={importarCsv,fechaMDA,leerCsv,estadiasApt,analizarApt,compararApt,estrategiaApt,estrategiaDe,resumenEst,mediana,UMBRAL};', E);
  const e = E.E, HOY = '2026-12-16';

  // CSV de Airbnb: solo "Reservación", fechas MM/DD/AAAA, comas y comillas, un código repartido en dos filas, anuladas
  assert.strictEqual(e.fechaMDA('12/31/2025'), '2025-12-31'); assert.strictEqual(e.fechaMDA('31/12/2025'), '');
  assert.strictEqual(e.fechaMDA('02/30/2026'), ''); assert.strictEqual(e.fechaMDA('2025-12-31'), '');
  const csv = '﻿Fecha,Tipo,Código de confirmación,Fecha de inicio,Fecha de finalización,Noches,Huésped,Anuncio,Moneda,Monto,Ingresos brutos\r\n' +
    '12/24/2025,Reservación,HMAAAA1,12/20/2025,12/24/2025,4,"Pérez, Ana","Casa, vista al río",COP,"850,000.00","1,000,000.00"\r\n' +
    '01/06/2026,Reservación,HMAAAA2,01/05/2026,01/06/2026,1,Luis,"Casa, vista al río",COP,170000,200000\r\n' +
    '03/05/2026,Reservación,HMAAAA3,03/01/2026,03/11/2026,10,Eva,"Casa, vista al río",COP,800000,1000000\r\n' +
    '04/05/2026,Reservación,HMAAAA3,03/01/2026,03/11/2026,10,Eva,"Casa, vista al río",COP,400000,500000\r\n' +
    '01/10/2026,Pago,,,,,,"Casa, vista al río",COP,5,5\r\n' +
    '02/01/2026,Reservación,HMBBBB1,02/10/2026,02/12/2026,2,X,"Casa, vista al río",COP,300000,300000\r\n' +
    '02/05/2026,Reservación,HMBBBB1,02/10/2026,02/12/2026,2,X,"Casa, vista al río",COP,-300000,-300000\r\n' +
    '25/12/2025,Reservación,HMCCCC1,25/12/2025,27/12/2025,2,Y,"Casa, vista al río",COP,1,1\r\n' +
    '05/05/2026,Reservación,HMDDDD1,05/01/2026,05/03/2026,2,Z,"Casa, vista al río",USD,1,1\r\n';
  const imp = e.importarCsv(csv);
  assert.ok(!imp.error, imp.error);
  assert.strictEqual(imp.filas.map((x) => x.codigo).join(), 'HMAAAA1,HMAAAA2,HMAAAA3');
  assert.strictEqual(imp.filas[0].anuncio, 'Casa, vista al río'); assert.strictEqual(imp.filas[0].total, 1000000); assert.strictEqual(imp.filas[0].noches, 4);
  assert.strictEqual(imp.filas[2].total, 1500000, 'las filas del mismo código se suman');
  assert.strictEqual(imp.omitidas.otroTipo, 1); assert.strictEqual(imp.omitidas.anuladas, 1); assert.strictEqual(imp.omitidas.fechas, 1); assert.strictEqual(imp.omitidas.moneda, 1);
  assert.ok(e.importarCsv('a,b\n1,2').error.includes('Código de confirmación'));
  assert.ok(e.importarCsv('').error);

  // Combinar reservas y CSV sin contar dos veces
  const hist = (c, a, b, t) => ({ codigo: c, aptId: 'A', anuncio: 'Casa', inicio: a, fin: b, noches: '0', total: String(t) });
  const res = (u, a, b, t, o) => Object.assign({ uid: u, aptId: 'A', plataforma: 'Airbnb', tipo: 'reserva', estado: 'activa', inicio: a, fin: b, total: t ? String(t) : '' }, o);
  let d = { reservas: [res('r1', '2025-12-20', '2025-12-24', 0)], historial: imp.filas.map((x) => Object.assign({}, x, { aptId: 'A', total: String(x.total) })), competidores: [], calendarios: [] };
  let st = e.estadiasApt(d, 'A');
  assert.strictEqual(st.length, 3, 'la reserva y el CSV del 20 al 24 dic son la misma estadía');
  assert.strictEqual(st[0].total, 1000000, 'la reserva sin valor toma el del CSV');
  d.reservas[0].total = '900000'; st = e.estadiasApt(d, 'A');
  assert.strictEqual(st.length, 3); assert.strictEqual(st[0].total, 900000, 'si la reserva ya tiene valor, se respeta');
  d.reservas.push(res('r2', '2026-03-01', '2026-03-04', 0), res('r3', '2026-03-05', '2026-03-08', 0));   // el CSV cruza dos reservas: no se reparte el valor
  st = e.estadiasApt(d, 'A'); assert.strictEqual(st.length, 4); assert.strictEqual(st.filter((x) => x.total === 1500000).length, 0);
  d.reservas = [res('r1', '2025-12-20', '2025-12-24', 0), res('rx', '2026-05-01', '2026-05-03', 100, { tipo: 'bloqueo' }), res('rc', '2026-06-01', '2026-06-03', 100, { estado: 'cancelada' }), res('re', '2026-07-01', '2026-07-03', 100, { tipo: 'espejo' })];
  assert.strictEqual(e.estadiasApt(d, 'A').length, 3, 'bloqueos, canceladas y espejos no son estadías');

  // Tus números: los últimos 12 meses completos (dic 2025 a nov 2026), sin contar el mes en curso
  let A = e.analizarApt(d, 'A', HOY);
  assert.strictEqual(A.meses.length, 12); assert.strictEqual(A.meses[0].m, '2025-12'); assert.strictEqual(A.meses[11].m, '2026-11');
  assert.strictEqual(A.desde, '2025-12-20');
  assert.strictEqual(A.meses[0].cubierto, false, 'el primer mes con datos pudo empezar a medias');
  assert.strictEqual(A.mesesCub, 11);
  assert.strictEqual(A.meses[1].ocup, 1); assert.strictEqual(A.meses[1].dias, 31);          // enero: 1 noche
  assert.strictEqual(A.meses[3].ocup, 10);                                                  // marzo: del 1 al 10
  assert.strictEqual(A.ocup, 11); assert.strictEqual(A.diasCub, 365 - 31); assert.strictEqual(A.libres, 334 - 11);
  assert.strictEqual(A.nEst, 3); assert.strictEqual(A.ingresos, 1000000 + 200000 + 1500000);
  assert.strictEqual(A.nochesValor, 15); assert.ok(Math.abs(A.tarifa - 2700000 / 15) < 1e-9);
  assert.strictEqual(A.estadia, 5); assert.strictEqual(A.unaNoche, 1); assert.strictEqual(A.sinValor, 0);
  // estancias que entran antes del 12 meses o en el mes en curso no cuentan para tarifa ni estadía
  d.historial.push(hist('HMOLD001', '2025-11-01', '2025-11-05', 400000), hist('HMNOW001', '2026-12-10', '2026-12-12', 400000));
  A = e.analizarApt(d, 'A', HOY); assert.strictEqual(A.nEst, 3);
  assert.strictEqual(A.desde, '2025-11-01'); assert.strictEqual(A.meses[0].cubierto, true, 'con datos desde noviembre, diciembre ya es un mes completo');
  d.historial.splice(-2);
  // sin datos no hay números inventados
  const vacio = e.analizarApt({ reservas: [], historial: [] }, 'A', HOY);
  assert.strictEqual(vacio.hayDatos, false); assert.strictEqual(vacio.ocup12, null); assert.strictEqual(vacio.tarifa, null); assert.strictEqual(vacio.estadia, null); assert.strictEqual(vacio.mesesCub, 0);
  // reservas sin valor: la tarifa solo usa las que traen valor
  const sv = e.analizarApt({ reservas: [res('a', '2026-01-01', '2026-01-03', 200000), res('b', '2026-02-01', '2026-02-05', 0), res('c', '2026-03-01', '2026-03-02', 0)], historial: [] }, 'A', HOY);
  assert.strictEqual(sv.sinValor, 2); assert.strictEqual(sv.tarifa, 100000); assert.strictEqual(sv.ingresos, 200000);

  // Noches sueltas: 1 o 2 noches entre dos estadías, no si hay un bloqueo
  const base = { historial: [], competidores: [], calendarios: [{ aptId: 'A', ultimaLectura: '2026-12-16T08:00:00', ultimoError: '' }] };
  let sl = e.analizarApt(Object.assign({}, base, { reservas: [res('s1', '2026-12-20', '2026-12-23', 1), res('s2', '2026-12-24', '2026-12-27', 1), res('s3', '2026-12-30', '2027-01-02', 1)] }), 'A', HOY);
  assert.strictEqual(sl.sueltasFut.map((g) => g.ini + ':' + g.n).join(), '2026-12-23:1', 'el hueco de 3 noches no es suelto');
  sl = e.analizarApt(Object.assign({}, base, { reservas: [res('s1', '2026-12-20', '2026-12-23', 1), res('s2', '2026-12-24', '2026-12-27', 1), res('b', '2026-12-23', '2026-12-24', 0, { tipo: 'bloqueo' })] }), 'A', HOY);
  assert.strictEqual(sl.sueltasFut.length, 0);

  // Comparación con la competencia (mediana)
  assert.strictEqual(e.mediana([3, 1, 2]), 2); assert.strictEqual(e.mediana([4, 1, 2, 3]), 2.5); assert.strictEqual(e.mediana([]), null);
  const comp = (id, nom, pre, cal, rs, propio) => ({ id, aptId: 'A', nombre: nom, propio: propio ? 'si' : '', precio: String(pre), calificacion: String(cal), resenas: String(rs), actualizado: '2026-12-01T10:00:00' });
  d.competidores = [comp('p', 'Mío', 300000, 4.5, 10, true), comp('c1', 'a', 200000, 4.8, 100), comp('c2', 'b', 220000, 4.9, 80), comp('c3', 'c', 240000, 4.7, 120), comp('c4', 'd', '', '', '')];
  const C = e.compararApt(d, 'A');
  assert.strictEqual(C.n, 4); assert.strictEqual(C.precio.med, 220000); assert.strictEqual(C.precio.n, 3); assert.ok(Math.abs(C.precio.dif - 80 / 220 * 100) < 1e-9);
  assert.strictEqual(C.calif.med, 4.8); assert.ok(Math.abs(C.calif.dif - (4.5 - 4.8)) < 1e-9); assert.strictEqual(C.resenas.med, 100);

  // Estrategia: cada regla sale de un dato y lleva su prioridad
  const apt = { id: 'A', nombre: 'Casa' };
  d.calendarios = [{ aptId: 'A', ultimaLectura: '2026-12-16T08:00:00', ultimoError: '' }];
  d.reservas = [res('s1', '2026-12-20', '2026-12-23', 0), res('s2', '2026-12-24', '2026-12-27', 0)];
  const es = e.estrategiaApt(d, apt, HOY), por = (tema) => es.filter((x) => x.tema === tema);
  assert.strictEqual(por('precio')[0].prio, 'Alta'); assert.ok(/\+36,4 %/.test(por('precio')[0].dato), por('precio')[0].dato);
  assert.strictEqual(por('meses')[0].prio, 'Alta', 'tres o más meses flojos');
  assert.ok(/ene 2026 \(3 %\)/.test(por('meses')[0].dato), por('meses')[0].dato);
  assert.strictEqual(por('sueltas')[0].prio, 'Alta', 'hueco suelto que empieza en menos de 14 días');
  assert.strictEqual(por('resenas').length, 2, 'calificación y reseñas por debajo de la zona');
  assert.strictEqual(por('resenas').find((x) => /calificación/.test(x.titulo)).prio, 'Media', '4,5 no está por debajo de 4,5');
  assert.strictEqual(por('dias').find((x) => /próximos 30/.test(x.titulo)).prio, 'Alta');
  assert.ok(por('dias').some((x) => /Más de la mitad/.test(x.titulo)));
  assert.ok(!por('estadia').length, 'con menos de 5 estadías no se habla de estadía media');
  assert.ok(es.every((x) => x.dato && x.accion && ['Alta', 'Media', 'Baja'].includes(x.prio)));
  const ord = e.estrategiaDe(d, [apt], HOY).map((x) => x.prio);
  assert.deepStrictEqual(ord, ord.slice().sort((a, b) => ({ Alta: 0, Media: 1, Baja: 2 })[a] - ({ Alta: 0, Media: 1, Baja: 2 })[b]), 'primero las altas');
  // sin anuncio propio ni zona, solo avisos de datos (y nada de precio ni reseñas)
  const es2 = e.estrategiaApt({ reservas: d.reservas, historial: [], competidores: [], calendarios: [] }, apt, HOY);
  assert.ok(es2.some((x) => /Falta el anuncio propio/.test(x.titulo))); assert.ok(es2.some((x) => /No hay anuncios de la zona/.test(x.titulo)));
  assert.ok(!es2.some((x) => x.tema === 'precio' || x.tema === 'resenas'));
  assert.ok(es2.some((x) => x.tema === 'datos' && /Faltan datos de 12 meses/.test(x.titulo)));
  // sin reservas ni historial: solo el aviso
  const es3 = e.estrategiaApt({ reservas: [], historial: [], competidores: [], calendarios: [] }, apt, HOY);
  assert.ok(es3.every((x) => x.tema === 'datos')); assert.ok(es3.some((x) => /No hay reservas ni historial/.test(x.titulo)));
  // precio bajo la zona y casi lleno → subir; en línea con la zona y ocupación baja → no es el precio
  const lleno = []; for (let i = 0; i < 12; i++) { const mm = e.UMBRAL && ('2025-' + String(i + 1).padStart(2, '0')); }
  const hl = []; for (let mes = 0; mes < 12; mes++) { const mm = mes < 11 ? '2026-' + String(mes + 1).padStart(2, '0') : '2025-12'; hl.push(hist('HMLL' + String(100 + mes), mm + '-01', mm + '-29', 1000000)); }
  hl.push(hist('HMLL999', '2025-11-01', '2025-11-02', 1));
  const dl = { reservas: [], historial: hl, calendarios: [], competidores: [comp('p', 'Mío', 150000, 4.9, 50, true), comp('c1', 'a', 200000, 4.8, 50), comp('c2', 'b', 220000, 4.9, 50), comp('c3', 'c', 240000, 4.7, 50)] };
  const el = e.estrategiaApt(dl, apt, HOY);
  assert.ok(el.some((x) => x.tema === 'precio' && /menos que la zona/.test(x.titulo) && x.prio === 'Alta'), JSON.stringify(el.map((x) => x.titulo)));
  assert.ok(el.some((x) => x.tema === 'meses' && /lleno/.test(x.titulo)));
  assert.ok(!el.some((x) => x.tema === 'meses' && /flojo/.test(x.titulo)));
  // estadía media baja
  const de = { reservas: [], historial: [hist('HMEE0001', '2026-01-01', '2026-01-02', 1), hist('HMEE0002', '2026-02-01', '2026-02-02', 1), hist('HMEE0003', '2026-03-01', '2026-03-02', 1), hist('HMEE0004', '2026-04-01', '2026-04-03', 1), hist('HMEE0005', '2026-05-01', '2026-05-02', 1), hist('HMEE0006', '2025-10-01', '2025-10-02', 1)], competidores: [], calendarios: [] };
  const ee = e.estrategiaApt(de, apt, HOY).find((x) => x.tema === 'estadia');
  assert.ok(ee && ee.prio === 'Media' && /media de 1,2 noches/.test(ee.dato) && /4 fueron de 1 noche/.test(ee.dato), ee && ee.dato);
}

console.log('Todas las pruebas pasaron.');
