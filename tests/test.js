// Testy bez zależności: kryptografia (zgodność z Node), tłumaczenia, format ID i haseł.
globalThis.self = globalThis;
const assert = require('assert');
const crypto = require('crypto');
const R = require('../shared/rtc.js');
const I = require('../shared/i18n.js');
for (const s of ['', 'abc', 'zażółć', 'x'.repeat(5000)]) assert.strictEqual(R.hex(R.sha256(R.utf8(s))), crypto.createHash('sha256').update(s).digest('hex'));
assert.strictEqual(R.hmac('k', R.utf8('m')), crypto.createHmac('sha256', 'k').update('m').digest('hex'));
assert.strictEqual(R.proof(' AbC123 ', 'n', 'H', 'C'), crypto.createHmac('sha256', 'abc123').update('n|H|C').digest('hex'));
assert.strictEqual(R.fingerprint('a=x\r\na=fingerprint:sha-256 ab:cd\r\n'), 'AB:CD');
for (let i = 0; i < 200; i++) { assert.match(R.newId(), /^[1-9]\d{8}$/); assert.match(R.newPassword(), /^[a-z2-9]{6}$/); }
assert.strictEqual(R.fmtId('123456789'), '123 456 789');
assert.strictEqual(Object.keys(I.NAMES).length, 14);
for (const [k, v] of Object.entries(I.D)) assert.strictEqual(v.length, 13, 'tłumaczenia: ' + k);
assert.strictEqual(I.pick('', ['xx-YY']), 'en');
assert.strictEqual(I.pick('', ['de-AT']), 'de');
const Gd = require('../shared/guard.js');
assert.ok(Gd.site('iPKO – PKO Bank Polski - Google Chrome'));
assert.ok(Gd.site('Logowanie | mBank'));
assert.strictEqual(Gd.site('Wiadomości – Onet'), '');
assert.strictEqual(Gd.site('Pomoc i Dostęp Zdalny by Paker'), '');
assert.ok(Gd.words('podaj kod BLIK').length);
assert.strictEqual(Gd.words('dzień dobry, kliknij start').length, 0);
assert.strictEqual(Gd.app('pl.pkobp.iko'), 'pl.pkobp.iko');
console.log('OK – wszystkie testy przeszły');
