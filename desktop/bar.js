const $ = (s) => document.querySelector(s);
const t0 = Date.now();
const fmt = () => { const s = Math.floor((Date.now() - t0) / 1000), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); };
setInterval(() => { const e = $('#el'); if (e) e.textContent = fmt(); }, 1000);
window.bar.onState((st) => {
  if (!st) return;
  const t = st.t || {};
  $('#t').textContent = (st.privacy ? (t.blanked || '') : (t.connected || '') + ' ' + st.names);
  if (!st.privacy) { const s = document.createElement('small'); s.textContent = st.level || ''; $('#t').appendChild(s); }
  { const e = document.createElement('small'); e.id = 'el'; e.textContent = fmt(); $('#t').appendChild(e); }
  $('#b').classList.toggle('priv', !!st.privacy);
  $('#un').hidden = !st.privacy; $('#un').textContent = t.unblank || 'Unblank';
  $('#pz').textContent = st.paused ? (t.resume || 'Resume') : (t.pause || 'Pause'); $('#pz').hidden = !!st.privacy;
  $('#end').textContent = t.disconnect || 'Disconnect';
});
$('#un').onclick = () => window.bar.act('unblank');
$('#end').onclick = () => window.bar.act('disconnect');
$('#t').ondblclick = () => window.bar.act('open');

$('#pz').onclick = () => window.bar.act('pause');
