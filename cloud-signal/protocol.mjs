// Deliberately limited MQTT 3.1.1 subset used by Remote by Paker.
// Not a general-purpose anonymous MQTT broker. Only QoS 0 / exact topics.
export const MAX_PACKET = 262144;
export const TOPIC = /^pakerrd\/v1\/[0-9a-f]{32}$/;
const USER = /^[A-Za-z0-9_-]{1,64}$/;
const HASH = /^[0-9a-f]{64}$/;
const text = new TextDecoder("utf-8", {fatal:true});
const enc = new TextEncoder();

export function packet(type, body = new Uint8Array()) {
  let n = body.length;
  const len = [];
  do { const digit = n % 128; n = Math.floor(n / 128); len.push(digit | (n ? 128 : 0)); } while (n);
  const bytes = new Uint8Array(1 + len.length + body.length);
  bytes.set([type,...len]); bytes.set(body,1+len.length);
  return bytes;
}
export function frame(message) {
  if (!(message instanceof ArrayBuffer) && !(message instanceof Uint8Array)) throw Error("binary");
  const b = message instanceof Uint8Array ? message : new Uint8Array(message);
  if (b.length < 2 || b.length > MAX_PACKET + 5) throw Error("size");
  let len = 0, mul = 1, i = 1;
  for (; i < 5; i++) {
    if (i >= b.length) throw Error("length");
    const digit = b[i]; len += (digit & 127) * mul;
    if (!(digit & 128)) {
      if ((i > 1 && digit === 0) || len > MAX_PACKET || i + 1 + len !== b.length) throw Error("length");
      return {type:b[0], body:b.subarray(i+1)};
    }
    mul *= 128;
  }
  throw Error("length");
}
function reader(b) {
  let i = 0;
  return {
    byte(){ if (i >= b.length) throw Error("truncated"); return b[i++]; },
    word(){ return this.byte()*256 + this.byte(); },
    string(){ const n=this.word(); if (i+n>b.length) throw Error("truncated"); const s=text.decode(b.subarray(i,i+n)); i+=n; if(s.includes("\0")) throw Error("string"); return s; },
    rest(){ const out=b.subarray(i); i=b.length; return out; },
    done(){ if(i!==b.length) throw Error("trailing"); }
  };
}
export function connect(body) {
  const r = reader(body);
  if (r.string() !== "MQTT" || r.byte() !== 4 || r.byte() !== 0xc2) throw Error("connect");
  const keepAlive = r.word(), client = r.string(), user = r.string(), password = r.string();
  r.done();
  if (keepAlive < 10 || keepAlive > 120 || !USER.test(client) || !USER.test(user) || !HASH.test(password)) throw Error("credentials");
  return {user,password};
}
export function subscribe(body) {
  const r=reader(body), id=r.word(), topic=r.string(), qos=r.byte(); r.done();
  if (!id || !TOPIC.test(topic) || qos !== 0) throw Error("subscribe");
  return {id,topic};
}
export function publish(body) {
  const r=reader(body), topic=r.string(), payload=r.rest();
  if (!TOPIC.test(topic) || payload.length < 28) throw Error("publish");
  return {topic,payload};
}
export function loadAccounts(raw) {
  if (!raw || typeof raw !== "string" || raw.length > 32768) throw Error("accounts");
  const parsed = JSON.parse(raw);
  if (!Array.isArray(parsed) || parsed.length === 0 || parsed.length > 32) throw Error("accounts");
  const accounts = new Map();
  for (const a of parsed) {
    if (!a || !USER.test(a.user || "") || accounts.has(a.user) || !HASH.test(a.hash || "") ||
        !Number.isSafeInteger(a.expires) || !Array.isArray(a.read) || !Array.isArray(a.write) ||
        a.read.length !== 1 || a.write.length < 1 || a.write.length > 4 ||
        [...a.read,...a.write].some(t=>typeof t !== "string" || !TOPIC.test(t))) throw Error("account");
    accounts.set(a.user, a);
  }
  return accounts;
}
export async function digest(s) {
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",enc.encode(s))), x=>x.toString(16).padStart(2,"0")).join("");
}
function constantEqual(a,b) { let mismatch=0; for(let i=0;i<64;i++) mismatch |= a.charCodeAt(i)^b.charCodeAt(i); return mismatch===0; }
export async function authorize(accounts, user, password, now=Date.now()) {
  const account=accounts.get(user);
  const hash=await digest(password);
  const ok=constantEqual(hash,account?.hash || "0".repeat(64));
  if(!account || !ok || account.expires<=now) return null;
  return {user, expires:account.expires, read:[...account.read], write:[...account.write]};
}
// Bound CPU/bandwidth impact of a single authenticated socket.
export function budget(state, bytes, now=Date.now()) {
  if (now-state.window>=10000 || now<state.window) { state.window=now; state.messages=0; state.bytes=0; }
  state.messages++; state.bytes+=bytes;
  return state.messages<=80 && state.bytes<=1048576;
}
