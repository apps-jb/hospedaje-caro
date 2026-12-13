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
console.log('Todas las pruebas pasaron.');
