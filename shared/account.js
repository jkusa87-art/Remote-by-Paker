/* Pomoc i Dostęp Zdalny by Paker — „Moje komputery”: stały dostęp do własnych urządzeń przez konto Google.
   Konto Google służy TYLKO jako skrzynka na zaszyfrowane pliki (ukryty folder programu na Dysku, zakres drive.appdata).
   O dostępie decyduje klucz sieci K (256 bitów), którego Google nie zna:
   – pierwsze urządzenie losuje K i dostaje kod awaryjny (jedyny sposób wejścia bez zaufanego urządzenia),
   – nowe urządzenie pokazuje losowy kod; właściciel wpisuje go na zaufanym urządzeniu, które szyfruje nim K,
   – usunięcie urządzenia losuje nowe K i przekazuje je pozostałym (ECDH z ich kluczami),
   – hasło do komputera to HMAC(K, ID), sprawdzane tym samym wyzwaniem co zwykłe hasło (rtc.js).
   Przejęcie samego konta Google nie daje więc dostępu do żadnego komputera. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./rtc.js'));
  else root.PakerAccount = factory(root.PakerRTC);
})(typeof self !== 'undefined' ? self : this, function (R) {
  'use strict';
  const SCOPE = 'openid email https://www.googleapis.com/auth/drive.appdata';
  const ABC = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; /* 32 znaki bez 0/O i 1/I */
  const ITER = 310000, REQ_TTL = 15 * 60000, ALIVE = 12 * 60000, BEAT = 10 * 60000;
  const subtle = () => crypto.subtle;
  const rnd = (n) => crypto.getRandomValues(new Uint8Array(n));
  const unhex = (s) => new Uint8Array((String(s).match(/../g) || []).map((x) => parseInt(x, 16)));
  const tag = (s) => R.hex(R.sha256(R.utf8(s))).slice(0, 24);

  /* ---------- kody pokazywane człowiekowi: ostatni znak to suma kontrolna ---------- */
  const check = (s) => ABC[R.sha256(R.utf8('paker-code|' + s))[0] % 32];
  function newCode(len) { const s = Array.from(rnd(len - 1), (x) => ABC[x % 32]).join(''); return s + check(s); }
  const cleanCode = (s) => String(s || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
  function codeOk(s, len) { s = cleanCode(s); return s.length === len && [...s].every((c) => ABC.includes(c)) && check(s.slice(0, -1)) === s.slice(-1); }
  const fmtCode = (s) => cleanCode(s).replace(/(.{4})(?=.)/g, '$1-');
  const JOIN_LEN = 12, REC_LEN = 24;

  /* ---------- szyfrowanie ---------- */
  async function enc(keyBytes, obj, aad) {
    const k = await subtle().importKey('raw', keyBytes, 'AES-GCM', false, ['encrypt']), iv = rnd(12);
    const c = new Uint8Array(await subtle().encrypt({ name: 'AES-GCM', iv, additionalData: R.utf8(aad) }, k, R.utf8(JSON.stringify(obj))));
    return { iv: R.b64(iv), c: R.b64(c) };
  }
  async function dec(keyBytes, box, aad) {
    try {
      const k = await subtle().importKey('raw', keyBytes, 'AES-GCM', false, ['decrypt']);
      return JSON.parse(new TextDecoder().decode(await subtle().decrypt({ name: 'AES-GCM', iv: R.unb64(box.iv), additionalData: R.utf8(aad) }, k, R.unb64(box.c))));
    } catch (e) { return null; }
  }
  async function codeKey(code, salt) {
    const b = await subtle().importKey('raw', R.utf8(cleanCode(code)), 'PBKDF2', false, ['deriveBits']);
    return new Uint8Array(await subtle().deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: R.utf8(salt), iterations: ITER }, b, 256));
  }
  async function newPair() {
    const p = await subtle().generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
    return { priv: await subtle().exportKey('jwk', p.privateKey), pub: R.b64(new Uint8Array(await subtle().exportKey('raw', p.publicKey))) };
  }
  async function shared(priv, pub, info) {
    const a = await subtle().importKey('jwk', priv, { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
    const b = await subtle().importKey('raw', R.unb64(pub), { name: 'ECDH', namedCurve: 'P-256' }, false, []);
    const s = new Uint8Array(await subtle().deriveBits({ name: 'ECDH', public: b }, a, 256));
    return unhex(R.hmac(R.hex(s), R.utf8(info)));
  }
  const hostPw = (K, id) => R.hmac(K, R.utf8('host|' + id));

  /* ---------- kod jednorazowy z aplikacji (TOTP, RFC 6238) ---------- */
  const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const newTotp = () => Array.from(rnd(32), (x) => B32[x % 32]).join('');
  async function totpAt(secret, step) {
    let bits = ''; for (const c of secret) bits += B32.indexOf(c).toString(2).padStart(5, '0');
    const key = new Uint8Array((bits.match(/.{8}/g) || []).map((x) => parseInt(x, 2)));
    const m = new DataView(new ArrayBuffer(8)); m.setUint32(0, Math.floor(step / 0x100000000)); m.setUint32(4, step >>> 0);
    const k = await subtle().importKey('raw', key, { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
    const h = new Uint8Array(await subtle().sign('HMAC', k, m.buffer)), o = h[19] & 15;
    return String((((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3]) % 1000000).padStart(6, '0');
  }
  /* zwraca numer kroku (do odrzucania powtórzeń) albo 0 */
  async function totpCheck(secret, code, last, now) {
    code = String(code || '').replace(/\D/g, ''); if (code.length !== 6) return 0;
    const s = Math.floor((now || Date.now()) / 30000); let hit = 0;
    for (const d of [-1, 0, 1]) if ((await totpAt(secret, s + d)) === code && s + d > (last || 0)) hit = s + d;
    return hit;
  }
  const totpUri = (secret, name) => `otpauth://totp/${encodeURIComponent('Paker: ' + name)}?secret=${secret}&issuer=PakerSoft`;

  /* ---------- konto ----------
     io: { client() -> {id, key} klienta Google (typ „telewizory i urządzenia”, wspólny dla programów Paker, trzymany na pakersoft.com), http(method, url, headers, body) -> {status, text}, load() -> stan|null, save(stan|null), me() -> {id, name, os, host} } */
  class Account {
    constructor(io) {
      this.io = io; this.s = null; this.tok = null; this.devices = []; this.requests = []; this.cache = {};
      this.onchange = () => {}; this.busy = null; this.join = null; this.needLogin = false; this.beat = 0; this.gen = 0;
    }
    async init() { this.s = await this.io.load(); return this; }
    get signed() { return !!(this.s && this.s.rt); }
    get member() { return !!(this.s && this.s.K); }
    get email() { return (this.s && this.s.email) || ''; }
    get myTag() { return tag('dev|' + this.s.net + '|' + this.s.pub); }
    hostPassword(id) { return this.member ? hostPw(this.s.K, id) : ''; }
    async save() { await this.io.save(this.s); }

    /* --- logowanie: kod wpisywany na stronie Google (przepływ dla urządzeń) --- */
    async ready() { if (!this.app) { const c = await this.io.client(); if (!c || !c.id || !c.key) throw new Error('net'); this.app = c; } }
    async form(url, p) {
      const r = await this.io.http('POST', url, { 'Content-Type': 'application/x-www-form-urlencoded' }, new URLSearchParams(p).toString());
      let j = {}; try { j = JSON.parse(r.text); } catch (e) { /* pusta odpowiedź */ } return j;
    }
    async signIn(show, sleep) {
      const gen = ++this.gen, wait = sleep || ((ms) => new Promise((r) => setTimeout(r, ms)));
      await this.ready();
      const d = await this.form('https://oauth2.googleapis.com/device/code', { client_id: this.app.id, scope: SCOPE }).catch(() => ({}));
      if (!d.user_code) throw new Error('net');
      show({ code: d.user_code, url: 'https://www.google.com/device?user_code=' + encodeURIComponent(d.user_code) });
      let gap = Math.max(5, d.interval || 5); const end = Date.now() + (d.expires_in || 1800) * 1000;
      while (gen === this.gen && Date.now() < end) {
        await wait(gap * 1000); if (gen !== this.gen) break;
        const t = await this.form('https://oauth2.googleapis.com/token', { client_id: this.app.id, client_secret: this.app.key, device_code: d.device_code, grant_type: 'urn:ietf:params:oauth:grant-type:device_code' }).catch(() => ({ error: 'authorization_pending' }));
        if (gen !== this.gen) break;
        if (t.access_token && t.refresh_token) {
          if (!String(t.scope || '').includes('drive.appdata')) throw new Error('scope');
          let email = ''; try { email = String(JSON.parse(new TextDecoder().decode(R.unb64(t.id_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')))).email || ''); } catch (e) { /* bez adresu */ }
          if (this.member && this.s.email && email !== this.s.email) throw new Error('other');
          this.tok = { t: t.access_token, exp: Date.now() + (t.expires_in || 3600) * 1000 };
          this.s = Object.assign(this.s || {}, { rt: t.refresh_token, email }); this.needLogin = false; await this.save(); return true;
        }
        if (t.error === 'slow_down') gap += 5;
        else if (t.error === 'access_denied') throw new Error('denied');
        else if (t.error && t.error !== 'authorization_pending') throw new Error('expired');
      }
      throw new Error(gen === this.gen ? 'expired' : 'cancel');
    }
    cancel() { this.gen++; }
    async token() {
      if (this.tok && this.tok.exp > Date.now() + 60000) return this.tok.t;
      await this.ready();
      const j = await this.form('https://oauth2.googleapis.com/token', { client_id: this.app.id, client_secret: this.app.key, refresh_token: this.s.rt, grant_type: 'refresh_token' });
      if (j.error === 'invalid_grant') { this.needLogin = true; this.onchange(); throw new Error('login'); }
      if (!j.access_token) throw new Error('net');
      this.tok = { t: j.access_token, exp: Date.now() + (j.expires_in || 3600) * 1000 }; return this.tok.t;
    }

    /* --- pliki w ukrytym folderze programu na Dysku --- */
    async drive(method, url, headers, body) {
      const r = await this.io.http(method, 'https://www.googleapis.com/' + url, Object.assign({ Authorization: 'Bearer ' + await this.token() }, headers), body);
      if (r.status === 401) this.tok = null;
      if (method === 'DELETE' && r.status === 404) return '';
      if (r.status < 200 || r.status > 299) throw new Error('drive ' + r.status);
      return r.text;
    }
    async list() {
      const j = JSON.parse(await this.drive('GET', 'drive/v3/files?spaces=appDataFolder&pageSize=1000&orderBy=createdTime&fields=' + encodeURIComponent('files(id,name,modifiedTime)')));
      return j.files || [];
    }
    async get(f) {
      const c = this.cache[f.id]; if (c && c.m === f.modifiedTime) return c.v;
      let v = null; try { v = JSON.parse(await this.drive('GET', 'drive/v3/files/' + encodeURIComponent(f.id) + '?alt=media')); } catch (e) { if (!/404|JSON|Unexpected/.test(String(e))) throw e; }
      this.cache[f.id] = { m: f.modifiedTime, v }; return v;
    }
    async put(files, name, obj) {
      const old = (files || []).find((f) => f.name === name), body = JSON.stringify(obj);
      if (old) { await this.drive('PATCH', 'upload/drive/v3/files/' + encodeURIComponent(old.id) + '?uploadType=media', { 'Content-Type': 'application/json' }, body); return; }
      const b = 'paker' + R.hex(rnd(12));
      await this.drive('POST', 'upload/drive/v3/files?uploadType=multipart', { 'Content-Type': 'multipart/related; boundary=' + b },
        `--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name, parents: ['appDataFolder'] })}\r\n--${b}\r\nContent-Type: application/json\r\n\r\n${body}\r\n--${b}--`);
    }
    async del(files, test) { for (const f of files.filter((x) => test(x.name))) { await this.drive('DELETE', 'drive/v3/files/' + encodeURIComponent(f.id)); delete this.cache[f.id]; } }

    /* --- sieć urządzeń --- */
    async recBox(K, net, epoch) { const code = newCode(REC_LEN), salt = R.hex(rnd(16)); return { code, box: Object.assign({ salt }, await enc(await codeKey(code, salt), { K }, `rec|${net}|${epoch}`)) }; }
    async hasNetwork() { const f = (await this.list()).find((x) => x.name === 'net.json'); return !!(f && await this.get(f)); }
    /* pierwsze urządzenie: zwraca kod awaryjny */
    async create(reset) {
      const files = await this.list();
      if (files.some((f) => f.name === 'net.json')) { if (!reset) throw new Error('exists'); await this.del(files, () => true); }
      const K = R.hex(rnd(32)), net = R.hex(rnd(16)), rec = await this.recBox(K, net, 1);
      await this.put([], 'net.json', { v: 1, net, epoch: 1, rec: rec.box });
      const now = await this.list(), nets = now.filter((f) => f.name === 'net.json');
      if (nets.length > 1 && (await this.get(nets[0])).net !== net) { for (const f of nets) { const v = await this.get(f); if (v && v.net === net) await this.del([f], () => true); } throw new Error('exists'); }
      await this.enter({ K, net, epoch: 1 }); return rec.code;
    }
    async enter(k) {
      const p = await newPair();
      Object.assign(this.s, { K: k.K, net: k.net, epoch: k.epoch, priv: p.priv, pub: p.pub });
      await this.save(); this.join = null; await this.announce(await this.list()); await this.sync();
    }
    async announce(files) {
      const m = this.io.me();
      await this.put(files, 'd-' + this.myTag + '.json', await enc(unhex(this.s.K), { id: m.id, name: m.name, os: m.os, host: !!m.host, pub: this.s.pub }, 'dev|' + this.s.net + '|' + this.myTag));
      this.beat = Date.now(); this.said = JSON.stringify(m);
    }
    /* nowe urządzenie: zostawia prośbę i zwraca kod do przepisania na zaufanym urządzeniu */
    async ask() {
      const m = this.io.me(), rid = R.hex(rnd(12)), code = newCode(JOIN_LEN);
      await this.put([], 'q-' + rid + '.json', { name: m.name, os: m.os });
      this.join = { rid, code, t: Date.now() }; return code;
    }
    async pollJoin() {
      const j = this.join; if (!j) return false;
      const files = await this.list(), a = files.find((f) => f.name === 'a-' + j.rid + '.json');
      if (!a) { if (Date.now() - j.t > REQ_TTL) { await this.cancelJoin(); throw new Error('expired'); } return false; }
      const v = await this.get(a), k = v && await dec(await codeKey(j.code, j.rid), v, 'join|' + j.rid);
      await this.del(files, (n) => n.includes(j.rid));
      if (!k || !/^[0-9a-f]{64}$/.test(k.K)) { this.join = null; throw new Error('badcode'); }
      await this.enter(k); return true;
    }
    async cancelJoin() { const j = this.join; this.join = null; if (j) await this.del(await this.list(), (n) => n.includes(j.rid)).catch(() => {}); }
    async approve(rid, code) {
      if (!codeOk(code, JOIN_LEN)) return false;
      const files = await this.list(); if (!files.some((f) => f.name === 'q-' + rid + '.json')) throw new Error('gone');
      await this.put(files, 'a-' + rid + '.json', await enc(await codeKey(code, rid), { K: this.s.K, net: this.s.net, epoch: this.s.epoch }, 'join|' + rid));
      this.requests = this.requests.filter((r) => r.rid !== rid); this.onchange(); return true;
    }
    async reject(rid) { await this.del(await this.list(), (n) => n.includes(rid)); this.requests = this.requests.filter((r) => r.rid !== rid); this.onchange(); }
    async recover(code) {
      if (!codeOk(code, REC_LEN)) return false;
      const f = (await this.list()).find((x) => x.name === 'net.json'), n = f && await this.get(f); if (!n) throw new Error('gone');
      const k = await dec(await codeKey(code, n.rec.salt), n.rec, `rec|${n.net}|${n.epoch}`);
      if (!k) return false;
      await this.cancelJoin(); await this.enter({ K: k.K, net: n.net, epoch: n.epoch }); return true;
    }
    /* usunięcie urządzenia = nowy klucz dla pozostałych; zwraca nowy kod awaryjny */
    async remove(dropTag) {
      await this.sync(); if (!this.member) throw new Error('gone');
      const s = this.s, files = await this.list(), K = R.hex(rnd(32)), epoch = s.epoch + 1, old = unhex(s.K), keep = this.devices.filter((d) => d.tag !== dropTag && d.tag !== this.myTag);
      for (const d of keep) await this.put(files, `k-${epoch}-${d.tag}.json`, { from: this.myTag, box: await enc(await shared(s.priv, d.pub, `rot|${s.net}|${epoch}`), { K }, `rot|${s.net}|${epoch}|${d.tag}`) });
      const rec = await this.recBox(K, s.net, epoch);
      /* karty urządzeń przepisane nowym kluczem, żeby lista była od razu kompletna */
      for (const d of keep) await this.put(files, 'd-' + d.tag + '.json', await enc(unhex(K), { id: d.id, name: d.name, os: d.os, host: d.host, pub: d.pub }, 'dev|' + s.net + '|' + d.tag));
      await this.put(files, 'net.json', { v: 1, net: s.net, epoch, rec: rec.box });
      s.K = K; s.epoch = epoch; await this.save(); void old;
      await this.del(files, (n) => n === 'd-' + dropTag + '.json' || /^[qa]-/.test(n));
      await this.announce(files); await this.sync(); return rec.code;
    }
    async newRecovery() {
      const files = await this.list(), s = this.s, rec = await this.recBox(s.K, s.net, s.epoch);
      await this.put(files, 'net.json', { v: 1, net: s.net, epoch: s.epoch, rec: rec.box }); return rec.code;
    }
    sync() { return this.busy || (this.busy = this._sync().finally(() => { this.busy = null; })); }
    async _sync() {
      if (!this.signed || !this.member) return;
      const s = this.s, files = await this.list(), nf = files.find((f) => f.name === 'net.json'), n = nf && await this.get(nf);
      if (!n || n.net !== s.net) { if (n) await this.leave(); return; }
      if (n.epoch > s.epoch) {
        /* klucz zmieniony: nadawca musi być na liście odczytanej starym kluczem */
        for (let e = s.epoch + 1; e <= n.epoch; e++) {
          const f = files.find((x) => x.name === `k-${e}-${this.myTag}.json`), v = f && await this.get(f), by = v && (s.peers || {})[v.from];
          const k = by && await dec(await shared(s.priv, by, `rot|${s.net}|${e}`), v.box, `rot|${s.net}|${e}|${this.myTag}`);
          if (!k || !/^[0-9a-f]{64}$/.test(k.K)) { await this.leave(); return; }
          s.K = k.K; s.epoch = e;
        }
        await this.save();
      }
      const list = [], peers = {};
      for (const f of files) {
        const m = /^d-([0-9a-f]{24})\.json$/.exec(f.name); if (!m) continue;
        const v = await this.get(f), d = v && await dec(unhex(s.K), v, 'dev|' + s.net + '|' + m[1]);
        if (!d || tag('dev|' + s.net + '|' + d.pub) !== m[1] || !/^[1-9]\d{8}$/.test(d.id)) continue;
        list.push({ tag: m[1], id: d.id, name: String(d.name || '').slice(0, 60), os: String(d.os || '').slice(0, 30), host: !!d.host, pub: d.pub, me: m[1] === this.myTag, seen: Date.parse(f.modifiedTime) || 0 });
        peers[m[1]] = d.pub;
      }
      this.devices = list.sort((a, b) => a.name.localeCompare(b.name));
      if (JSON.stringify(peers) !== JSON.stringify(s.peers || {})) { s.peers = peers; await this.save(); }
      const reqs = [];
      for (const f of files) {
        const m = /^q-([0-9a-f]{24})\.json$/.exec(f.name); if (!m) continue;
        if (Date.now() - Date.parse(f.modifiedTime) > REQ_TTL) { await this.del(files, (x) => x.includes(m[1])); continue; }
        if (files.some((x) => x.name === 'a-' + m[1] + '.json')) continue;
        const v = await this.get(f) || {}; reqs.push({ rid: m[1], name: String(v.name || '').slice(0, 60), os: String(v.os || '').slice(0, 30) });
      }
      this.requests = reqs.slice(0, 5);
      if (!peers[this.myTag] || Date.now() - this.beat > BEAT || this.said !== JSON.stringify(this.io.me())) await this.announce(files);
      this.synced = Date.now(); this.onchange();
    }
    alive(d) { return Date.now() - d.seen < ALIVE; }
    /* tylko z tego urządzenia; tokenu nie unieważniamy w Google, bo wylogowałoby to wszystkie pozostałe */
    async signOut() { this.cancel(); try { if (this.member) await this.del(await this.list(), (n) => n === 'd-' + this.myTag + '.json'); else await this.cancelJoin(); } catch (e) { /* bez sieci */ } await this.leave(); }
    async leave() { this.s = null; this.tok = null; this.join = null; this.devices = []; this.requests = []; this.cache = {}; this.needLogin = false; await this.io.save(null); this.onchange(); }
  }
  return { Account, newCode, codeOk, fmtCode, cleanCode, hostPw, newTotp, totpAt, totpCheck, totpUri, JOIN_LEN, REC_LEN };
});
