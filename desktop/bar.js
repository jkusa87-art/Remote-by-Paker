const $ = (s) => document.querySelector(s);
window.bar.onState((st) => {
  if (!st) return;
  const t = st.t || {};
  $('#t').textContent = (st.privacy ? (t.blanked || '') : (t.connected || '') + ' ' + st.names);
  if (!st.privacy) { const s = document.createElement('small'); s.textContent = st.level || ''; $('#t').appendChild(s); }
  $('#b').classList.toggle('priv', !!st.privacy);
  $('#un').hidden = !st.privacy; $('#un').textContent = t.unblank || 'Unblank';
  $('#end').textContent = t.disconnect || 'Disconnect';
});
$('#un').onclick = () => window.bar.act('unblank');
$('#end').onclick = () => window.bar.act('disconnect');
$('#t').ondblclick = () => window.bar.act('open');
