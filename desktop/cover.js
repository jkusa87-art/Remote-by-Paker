const q = new URLSearchParams(location.search);
document.getElementById('t').textContent = q.get('t') || '';
document.getElementById('h').textContent = q.get('h') ? '⌨ ' + q.get('h') : '';
