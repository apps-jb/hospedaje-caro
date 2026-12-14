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
console.log('Todas las pruebas pasaron.');
