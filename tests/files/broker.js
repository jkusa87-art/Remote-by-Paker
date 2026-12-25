/* Mały broker MQTT (tylko to, czego używa rtc.js) do prób bez internetu. node broker.js [port] */
const { WebSocketServer } = require('ws');
module.exports = (port) => {
  const subs = new Map(), wss = new WebSocketServer({ port, handleProtocols: () => 'mqtt' });
  const pkt = (t, b) => { const l = []; let n = b.length; do { let x = n % 128; n = n >> 7; if (n) x |= 128; l.push(x); } while (n); return Buffer.concat([Buffer.from([t, ...l]), Buffer.from(b)]); };
  wss.on('connection', (ws) => {
    const mine = new Set();
    ws.on('message', (d) => {
      let i = 1, len = 0, m = 1; do { len += (d[i] & 127) * m; m *= 128; } while (d[i++] & 128);
      const b = d.subarray(i, i + len), t = d[0] & 0xf0;
      if (t === 0x10) ws.send(pkt(0x20, [0, 0]));
      else if (t === 0x80) { const n = b.readUInt16BE(2), s = b.subarray(4, 4 + n).toString(); mine.add(s); if (!subs.has(s)) subs.set(s, new Set()); subs.get(s).add(ws); ws.send(pkt(0x90, [b[0], b[1], 0])); }
      else if (t === 0x30) { const n = b.readUInt16BE(0), s = b.subarray(2, 2 + n).toString(); for (const w of subs.get(s) || []) w.send(pkt(0x30, b)); }
      else if (t === 0xc0) ws.send(pkt(0xd0, []));
    });
    ws.on('close', () => { for (const s of mine) subs.get(s).delete(ws); });
  });
  return wss;
};
if (require.main === module) { module.exports(Number(process.argv[2] || 18083)); console.log('broker'); }
