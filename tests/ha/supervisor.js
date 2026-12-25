/* Atrapa Supervisora: tylko dwa adresy, których używa dodatek. */
require('http').createServer((q, w) => {
  const d = { '/core/info': { port: 8123, ssl: false }, '/addons/self/info': { ingress_port: 62123 } }[q.url];
  w.writeHead(d && q.headers.authorization === 'Bearer test' ? 200 : 403); w.end(JSON.stringify({ result: 'ok', data: d }));
}).listen(80, '127.0.0.1');
