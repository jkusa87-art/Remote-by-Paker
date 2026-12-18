const assert = require('node:assert/strict');
const { Signal, MqttConn, validSignal, seal, TOPIC } = require('../shared/rtc.js');

function packet(type, body) {
  const size = []; let n = body.length;
  do { const b = n & 127; n >>>= 7; size.push(b | (n ? 128 : 0)); } while (n);
  return Uint8Array.from([type, ...size, ...body]);
}
function pub(topic, data) {
  const bytes = new TextEncoder().encode(topic);
  return packet(0x30, [bytes.length >> 8, bytes.length & 255, ...bytes, ...data]);
}
class MockSocket {
  constructor() { this.readyState = 1; this.bufferedAmount = 0; this.sent = []; }
  send(bytes) { this.sent.push(bytes); }
  close() { this.readyState = 3; }
  receive(bytes) { this.onmessage({ data: Uint8Array.from(bytes).buffer }); }
}
globalThis.WebSocket = MockSocket;
async function main() {
  const id = 'pakerrd-123456789', source = 'pakerrd-c0123456789abcdef', topic = TOPIC(id);
  const c = new MqttConn('wss://example.test/mqtt', topic); c.connect();
  const ws = c.ws;
  let received = [];
  c.on('data', data => received.push([...data]));
  ws.receive([0x20, 2, 0, 0]);
  ws.receive([0x90, 3, 0, 1, 0]);
  assert.equal(c.ready, true);
  const p = pub(topic, [10, 20, 30]);
  ws.receive(p.slice(0, 3)); assert.equal(received.length, 0);
  ws.receive(p.slice(3)); assert.deepEqual(received, [[10, 20, 30]]);
  ws.receive(pub('wrong-topic', [0])); assert.equal(received.length, 1);
  ws.bufferedAmount = 600000; assert.equal(c.publish(topic, new Uint8Array(4)), false);
  c.close();
  for (const bad of [[0x30, 0], [0x30, 1, 0], [0x30, 2, 0, 2], [0x30, 128, 128, 128, 128], [0x30, 128, 128, 32], [0x90, 3, 0, 1, 128], new Uint8Array(524289)]) {
    const b = new MqttConn('wss://example.test/mqtt', topic); b.connect(); b.ws.receive(bad);
    assert.equal(b.ws.readyState, 3); assert.equal(b.buf.length, 0); b.close();
  }
  const msg = { i: '0123456789abcdef', t: Date.now(), src: source, type: 'OFFER', payload: { sdp: 'v=0' } };
  assert.ok(validSignal(msg));
  for (const invalid of [{...msg, i:{}}, {...msg, src: 1}, {...msg, t: 0}, {...msg, t: undefined}, {...msg, payload: []}, {...msg, type: 'OTHER'}, {...msg, payload: {sdp: 1}}]) assert.ok(!validSignal(invalid));
  const sig = new Signal({ id, keyId: id });
  let messages = 0; sig.on('msg', () => messages++);
  const encrypted = await seal(id, JSON.stringify(msg));
  await sig._in(encrypted); await sig._in(encrypted);
  assert.equal(messages, 1);
  await sig._in(await seal(id, JSON.stringify({...msg, i: 'abcdef0123456789', t: 0})));
  assert.equal(messages, 1);
  assert.equal(sig._enqueue(new Uint8Array(1)), false);
  for (let i=0; i<64; i++) assert.equal(sig._enqueue(encrypted), true);
  assert.equal(sig._enqueue(encrypted), false);
  await sig.qIn; assert.equal(sig.pendingIn, 0);
  const fake = { queue: [], publish: () => false, close: () => {} }; sig.conns = [fake];
  for (let i=0; i<64; i++) assert.equal(sig.send(source, 'LEAVE', {}), true);
  assert.equal(sig.send(source, 'LEAVE', {}), false);
  await sig.qOut; assert.equal(fake.queue.length, 64);
  assert.equal(sig.send(source, 'LEAVE', {}), true); await sig.qOut;
  assert.equal(fake.queue.length, 64);
  sig.close(); assert.equal(fake.queue.length, 0); assert.equal(sig._enqueue(encrypted), false);
  console.log('OK – limity MQTT, walidacja sygnalizacji, duplikaty, kolejki i rozłączenie');
}
main().catch(e => { console.error(e); process.exitCode = 1; });
