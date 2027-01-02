/* Odczyt kodow QR by Paker: napisany od zera na podstawie normy ISO/IEC 18004 (pakersoft.com).
   Uzycie: qrOdczyt(rgba, szer, wys) -> { data: 'tekst', rogi: [{x, y} x 4] } albo null; rogi: lewy gorny, prawy gorny, prawy dolny, lewy dolny.
   qrOdczyt.wszystkie(rgba, szer, wys, ile) -> lista takich wynikow. Czyta tez kody obrocone, w perspektywie, odwrocone (jasne na ciemnym) i w lustrze. */
var qrOdczyt = (function () {
  'use strict';
  // bajty korekcji na blok i liczba blokow; kolumny: L, M, Q, H; wiersze: wersje 1-40
  var KOREKCJA = [[7, 10, 13, 17], [10, 16, 22, 28], [15, 26, 18, 22], [20, 18, 26, 16], [26, 24, 18, 22], [18, 16, 24, 28], [20, 18, 18, 26], [24, 22, 22, 26], [30, 22, 20, 24], [18, 26, 24, 28],
    [20, 30, 28, 24], [24, 22, 26, 28], [26, 22, 24, 22], [30, 24, 20, 24], [22, 24, 30, 24], [24, 28, 24, 30], [28, 28, 28, 28], [30, 26, 28, 28], [28, 26, 26, 26], [28, 26, 30, 28],
    [28, 26, 28, 30], [28, 28, 30, 24], [30, 28, 30, 30], [30, 28, 30, 30], [26, 28, 30, 30], [28, 28, 28, 30], [30, 28, 30, 30], [30, 28, 30, 30], [30, 28, 30, 30], [30, 28, 30, 30],
    [30, 28, 30, 30], [30, 28, 30, 30], [30, 28, 30, 30], [30, 28, 30, 30], [30, 28, 30, 30], [30, 28, 30, 30], [30, 28, 30, 30], [30, 28, 30, 30], [30, 28, 30, 30], [30, 28, 30, 30]];
  var BLOKI = [[1, 1, 1, 1], [1, 1, 1, 1], [1, 1, 2, 2], [1, 2, 2, 4], [1, 2, 4, 4], [2, 4, 4, 4], [2, 4, 6, 5], [2, 4, 6, 6], [2, 5, 8, 8], [4, 5, 8, 8],
    [4, 5, 8, 11], [4, 8, 10, 11], [4, 9, 12, 16], [4, 9, 16, 16], [6, 10, 12, 18], [6, 10, 17, 16], [6, 11, 16, 19], [6, 13, 18, 21], [7, 14, 21, 25], [8, 16, 20, 25],
    [8, 17, 23, 25], [9, 17, 23, 34], [9, 18, 25, 30], [10, 20, 27, 32], [12, 21, 29, 35], [12, 23, 34, 37], [12, 25, 34, 40], [13, 26, 35, 42], [14, 28, 38, 45], [15, 29, 40, 48],
    [16, 31, 43, 51], [17, 33, 45, 54], [18, 35, 48, 57], [19, 37, 51, 60], [19, 38, 53, 63], [20, 40, 56, 66], [21, 43, 59, 70], [22, 45, 62, 74], [24, 47, 65, 77], [25, 49, 68, 81]];
  var ZNAKI = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:', KOLUMNA = [1, 0, 3, 2]; // dwa bity poziomu -> kolumna tabeli

  /* ---- czesc 1: z pol kodu na tekst ---- */
  var EXP = [], LOG = [], i, x = 1;
  for (i = 0; i < 255; i++) { EXP[i] = EXP[i + 255] = x; LOG[x] = i; x <<= 1; if (x > 255) x ^= 0x11D; }
  function razy(a, b) { return a && b ? EXP[LOG[a] + LOG[b]] : 0; }
  function wartosc(w, e) { var s = 0, k; for (k = w.length - 1; k >= 0; k--) s = razy(s, EXP[e]) ^ w[k]; return s; } // w[k] stoi przy x^k

  function popraw(blok, ne, limit) { // Reed-Solomon: poprawia bajty w miejscu, false = za duzo bledow
    var n = blok.length, syn = [], zle = false, k, j, s;
    for (j = 0; j < ne; j++) { s = 0; for (k = 0; k < n; k++) s = razy(s, EXP[j]) ^ blok[k]; syn.push(s); if (s) zle = true; }
    if (!zle) return true;
    var lok = [1], stary = [1], L = 0, m = 1, b = 1, d, t, wsp; // Berlekamp-Massey
    for (k = 0; k < ne; k++) {
      d = syn[k]; for (j = 1; j <= L; j++) d ^= razy(lok[j] || 0, syn[k - j]);
      if (!d) { m++; continue; }
      t = lok.slice(); wsp = EXP[(LOG[d] + 255 - LOG[b]) % 255];
      for (j = 0; j < stary.length; j++) lok[j + m] = (lok[j + m] || 0) ^ razy(wsp, stary[j]);
      for (j = 0; j < lok.length; j++) lok[j] = lok[j] || 0;
      if (2 * L <= k) { L = k + 1 - L; stary = t; b = d; m = 1; } else m++;
    }
    while (lok.length > 1 && !lok[lok.length - 1]) lok.pop();
    if (lok.length - 1 !== L || L > limit) return false;
    var om = [], poch = [], ile = 0; // Forney
    for (k = 0; k < ne; k++) { s = 0; for (j = 0; j <= k && j < lok.length; j++) s ^= razy(lok[j], syn[k - j]); om.push(s); }
    for (k = 1; k < lok.length; k++) poch.push(k % 2 ? lok[k] : 0);
    for (k = 0; k < n; k++) {
      j = (255 - k) % 255; if (wartosc(lok, j)) continue;
      d = wartosc(poch, j); if (!d) return false;
      s = wartosc(om, j); if (s) blok[n - 1 - k] ^= EXP[(LOG[s] + 255 - LOG[d] + k) % 255];
      ile++;
    }
    return ile === L;
  }

  function srodki(v) { if (v === 1) return []; var ile = Math.floor(v / 7) + 2, ost = 4 * v + 10, krok = v === 32 ? 26 : Math.ceil((ost - 6) / (2 * ile - 2)) * 2, r = [6], k; for (k = ile - 2; k >= 0; k--) r.push(ost - k * krok); return r; }
  function bch(w, ile, gen) { var r = w << ile, n = 31; while (n >= ile) { if (r >> n & 1) r ^= gen << (n - ile); n--; } return w << ile | r; }
  function rozne(a, b) { var z = a ^ b, n = 0; while (z) { z &= z - 1; n++; } return n; }
  var FORMATY = [], WERSJE = [];
  for (i = 0; i < 32; i++) FORMATY.push(bch(i, 10, 0x537) ^ 0x5412);
  for (i = 7; i <= 40; i++) WERSJE.push(bch(i, 12, 0x1F25));

  var WZORY = {}; // stale pola: 0 = dane, 1 = jasne, 2 = ciemne, 3 = format lub wersja
  function wzor(v) {
    if (WZORY[v]) return WZORY[v];
    var n = 4 * v + 17, p = new Uint8Array(n * n), a = srodki(v), k, j, r, c, o;
    function st(R, C, z) { if (R >= 0 && C >= 0 && R < n && C < n) p[R * n + C] = z; }
    for (k = 0; k < n; k++) { st(6, k, k % 2 ? 1 : 2); st(k, 6, k % 2 ? 1 : 2); }
    for (k = 0; k < 9; k++) { st(8, k, 3); st(k, 8, 3); if (k < 8) { st(8, n - 1 - k, 3); st(n - 1 - k, 8, 3); } }
    for (k = 0; k < a.length; k++) for (j = 0; j < a.length; j++) {
      if ((!k && !j) || (!k && j === a.length - 1) || (k === a.length - 1 && !j)) continue;
      for (r = -2; r <= 2; r++) for (c = -2; c <= 2; c++) st(a[k] + r, a[j] + c, Math.max(Math.abs(r), Math.abs(c)) === 1 ? 1 : 2);
    }
    for (r = -4; r <= 4; r++) for (c = -4; c <= 4; c++) { o = Math.max(Math.abs(r), Math.abs(c)); o = o === 2 || o === 4 ? 1 : 2; st(3 + r, 3 + c, o); st(3 + r, n - 4 + c, o); st(n - 4 + r, 3 + c, o); }
    st(6, 8, 2); st(8, 6, 2); st(n - 8, 8, 2);
    if (v >= 7) for (r = 0; r < 6; r++) for (c = n - 11; c < n - 8; c++) { st(r, c, 3); st(c, r, 3); }
    var ile = 0, pkt; for (k = 0; k < n * n; k++) if (p[k] === 1 || p[k] === 2) ile++;
    pkt = new Int16Array(ile * 3); for (k = 0, j = 0; k < n * n; k++) if (p[k] === 1 || p[k] === 2) { pkt[j++] = k % n; pkt[j++] = Math.floor(k / n); pkt[j++] = p[k] === 2 ? 1 : -1; } // kolumna, wiersz, ciemne czy jasne
    return (WZORY[v] = { n: n, v: v, pola: p, srodki: a, punkty: pkt });
  }

  function maska(m, r, c) {
    switch (m) {
      case 0: return (r + c) % 2 === 0; case 1: return r % 2 === 0; case 2: return c % 3 === 0; case 3: return (r + c) % 3 === 0;
      case 4: return ((r >> 1) + Math.floor(c / 3)) % 2 === 0; case 5: return r * c % 6 === 0;
      case 6: return (r * c % 2 + r * c % 3) % 2 === 0; default: return ((r + c) % 2 + r * c % 3) % 2 === 0;
    }
  }

  function zPol(pola, n) { // pola: 1 = ciemne; wynik: { tekst, bajty } albo null
    var v = (n - 17) / 4, k, j, t, f1 = 0, f2 = 0, naj = 9, fmt = -1; function P(r, c) { return pola[r * n + c]; }
    for (t = 14; t >= 0; t--) {
      f1 = f1 << 1 | (t < 6 ? P(t, 8) : t === 6 ? P(7, 8) : t === 7 ? P(8, 8) : t === 8 ? P(8, 7) : P(8, 14 - t));
      f2 = f2 << 1 | (t < 8 ? P(8, n - 1 - t) : P(n - 15 + t, 8));
    }
    for (k = 0; k < 32; k++) { j = Math.min(rozne(FORMATY[k], f1), rozne(FORMATY[k], f2)); if (j < naj) { naj = j; fmt = k; } }
    if (naj > 3) return null;
    var p = KOLUMNA[fmt >> 3], m = fmt & 7, W = wzor(v).pola, slowa = [], bajt = 0, ile = 0, gora = true, r, c, y;
    for (c = n - 1; c > 0; c -= 2) { if (c === 6) c = 5; for (k = 0; k < n; k++) { y = gora ? n - 1 - k : k; for (j = 0; j < 2; j++) if (!W[y * n + c - j]) { bajt = bajt << 1 | (P(y, c - j) ^ (maska(m, y, c - j) ? 1 : 0)); if (++ile === 8) { slowa.push(bajt); bajt = ile = 0; } } } gora = !gora; }
    var ne = KOREKCJA[v - 1][p], nb = BLOKI[v - 1][p], dane = slowa.length - ne * nb, krotki = Math.floor(dane / nb), dluzsze = dane % nb, bl = [], poz = 0, wy = [];
    for (k = 0; k < nb; k++) bl.push([]);
    for (j = 0; j <= krotki; j++) for (k = 0; k < nb; k++) if (j < krotki || k >= nb - dluzsze) bl[k].push(slowa[poz++]);
    for (j = 0; j < ne; j++) for (k = 0; k < nb; k++) bl[k].push(slowa[poz++]);
    var zapas = v === 1 ? [3, 2, 1, 1][p] : v === 2 && !p ? 2 : v === 3 && !p ? 1 : 0; // norma: w malych kodach czesc korekcji sluzy tylko do wykrywania pomylek
    for (k = 0; k < nb; k++) { if (!popraw(bl[k], ne, (ne - zapas) >> 1)) return null; wy = wy.concat(bl[k].slice(0, bl[k].length - ne)); }
    return tresc(wy, v);
  }

  var STRONY = { 1: 'iso-8859-1', 3: 'iso-8859-1', 4: 'iso-8859-2', 5: 'iso-8859-3', 6: 'iso-8859-4', 7: 'iso-8859-5', 8: 'iso-8859-6', 9: 'iso-8859-7', 10: 'iso-8859-8', 11: 'windows-1254', 13: 'windows-874', 15: 'iso-8859-13', 16: 'iso-8859-14', 17: 'iso-8859-15', 18: 'iso-8859-16', 20: 'shift_jis', 21: 'windows-1250', 22: 'windows-1251', 23: 'windows-1252', 24: 'windows-1256', 25: 'utf-16be', 26: 'utf-8', 28: 'big5', 29: 'gb18030', 30: 'euc-kr', 32: 'gb18030' };
  function utf8(b) { try { var s = '', k; for (k = 0; k < b.length; k++) s += '%' + (b[k] < 16 ? '0' : '') + b[k].toString(16); return decodeURIComponent(s); } catch (e) { return null; } }
  function japonski(b) { // starsze japońskie kody nie podają strony kodowej: poprawny Shift_JIS, w którym choć trzy znaki z rzędu są japońskie
    var k, c, e, pol = 0, para = 0, naj = 0;
    for (k = 0; k < b.length; k++) {
      c = b[k]; if (c < 128) { pol = para = 0; continue; }
      if (c > 160 && c < 224) { pol++; para = 0; } else { e = b[++k]; if (c === 128 || c === 160 || c > 252 || !(e > 63 && e < 253 && e !== 127)) return false; para++; pol = 0; }
      naj = Math.max(naj, pol, para);
    }
    return naj > 2;
  }
  function naTekst(b, eci) { // bez podanej strony kodowej: UTF-8, potem Shift_JIS, a gdy to nie one, Latin-1
    var s = eci && eci !== 26 ? null : utf8(b), k;
    if (s === null && eci && STRONY[eci] && typeof TextDecoder === 'function') { try { s = new TextDecoder(STRONY[eci]).decode(new Uint8Array(b)); } catch (e) { s = null; } }
    if (s === null) s = utf8(b);
    if (s === null && japonski(b) && typeof TextDecoder === 'function') { try { s = new TextDecoder('shift_jis').decode(new Uint8Array(b)); } catch (e) { s = null; } }
    if (s === null) for (s = '', k = 0; k < b.length; k++) s += String.fromCharCode(b[k]);
    return s;
  }
  function tresc(d, v) {
    var poz = 0, kon = d.length * 8, wy = '', eci = 0, z = v < 10 ? 0 : v < 27 ? 1 : 2, fnc = false, tryb, ile, w, b, s;
    function bity(n) { var r = 0; if (poz + n > kon) { poz = kon + 1; return 0; } while (n--) { r = r << 1 | (d[poz >> 3] >> (7 - poz % 8) & 1); poz++; } return r; }
    while (poz + 4 <= kon) {
      tryb = bity(4); if (!tryb) break;
      if (tryb === 1) {
        ile = bity([10, 12, 14][z]);
        for (; ile > 0; ile -= 3) { w = Math.min(ile, 3); b = bity(w * 3 + 1); if (b >= Math.pow(10, w)) return null; s = String(b); while (s.length < w) s = '0' + s; wy += s; }
      } else if (tryb === 2) {
        ile = bity([9, 11, 13][z]); s = '';
        for (; ile > 1; ile -= 2) { b = bity(11); if (b >= 2025) return null; s += ZNAKI.charAt(Math.floor(b / 45)) + ZNAKI.charAt(b % 45); }
        if (ile) { b = bity(6); if (b >= 45) return null; s += ZNAKI.charAt(b); }
        wy += fnc ? s.replace(/%%|%/g, function (q) { return q === '%%' ? '%' : '\x1d'; }) : s;
      } else if (tryb === 4) {
        ile = bity(z ? 16 : 8); if (poz + ile * 8 > kon) return null;
        for (b = []; ile > 0; ile--) b.push(bity(8));
        wy += naTekst(b, eci);
      } else if (tryb === 8) { // kanji: 13 bitow na znak Shift JIS
        ile = bity([8, 10, 12][z]); if (poz + ile * 13 > kon) return null;
        for (b = []; ile > 0; ile--) { w = bity(13); w = Math.floor(w / 0xC0) << 8 | w % 0xC0; w += w < 0x1F00 ? 0x8140 : 0xC140; b.push(w >> 8, w & 255); }
        wy += naTekst(b, 20);
      } else if (tryb === 13) { // znaki chinskie: 13 bitow na znak GB 2312
        if (bity(4) !== 1) return null; ile = bity([8, 10, 12][z]); if (poz + ile * 13 > kon) return null;
        for (b = []; ile > 0; ile--) { w = bity(13); w = Math.floor(w / 0x60) << 8 | w % 0x60; w += w < 0xA00 ? 0xA1A1 : 0xA6A1; b.push(w >> 8, w & 255); }
        wy += naTekst(b, 29);
      } else if (tryb === 7) { w = bity(8); eci = w < 128 ? w : w < 192 ? (w & 63) << 8 | bity(8) : (w & 31) << 16 | bity(16); }
      else if (tryb === 3) bity(16); // czesc wiekszej calosci: czytamy sama tresc
      else if (tryb === 5) fnc = true;
      else if (tryb === 9) { fnc = true; bity(8); }
      else return null;
      if (poz > kon) return null;
    }
    return { tekst: wy };
  }

  /* ---- czesc 2: z obrazu na pola kodu ---- */
  // mapa: dodatnie = ciemne, ujemne = jasne (od -127 do 127), wzgledem progu
  // sposob: 0 = srednia z okolicy, 1 = jeden prog dla calego obrazu, 2 = srednia z bliskiej okolicy (odblask, cien)
  function prog(szary, w, h, sposob, odwroc) {
    var n = w * h, mapa = new Int8Array(n), k, q, y, X, t, zn = odwroc ? -1 : 1;
    if (sposob === 1) { // jeden prog dla calego obrazu, najlepiej rozdzielajacy dwie grupy jasnosci
      var hist = new Float64Array(256), suma = 0, wb = 0, sb = 0, naj = -1, T = 128, a, b; for (k = 0; k < n; k++) { hist[szary[k]]++; suma += szary[k]; }
      for (k = 0; k < 255; k++) { wb += hist[k]; if (!wb) continue; if (wb === n) break; sb += k * hist[k]; a = sb / wb; b = (suma - sb) / (n - wb); q = wb * (n - wb) * (a - b) * (a - b); if (q > naj) { naj = q; T = (a + b) / 2; } }
      for (k = 0; k < n; k++) { q = (T - szary[k]) * zn; mapa[k] = q > 127 ? 127 : q < -127 ? -127 : q > 0 && q < 1 ? 1 : q; }
      return mapa;
    }
    var S = new Float64Array((w + 1) * (h + 1)), W = w + 1, r = Math.max(8, Math.round(Math.max(w, h) / (sposob ? 45 : 14))), x0, x1, y0, y1; // srednia z okolicy, liczona z sum narastajacych
    for (y = 0; y < h; y++) for (t = 0, X = 0; X < w; X++) { t += szary[y * w + X]; S[(y + 1) * W + X + 1] = S[y * W + X + 1] + t; }
    for (y = 0; y < h; y++) {
      y0 = Math.max(0, y - r); y1 = Math.min(h, y + r + 1);
      for (X = 0; X < w; X++) {
        x0 = X > r ? X - r : 0; x1 = X + r + 1 < w ? X + r + 1 : w;
        t = (S[y1 * W + x1] - S[y0 * W + x1] - S[y1 * W + x0] + S[y0 * W + x0]) / ((x1 - x0) * (y1 - y0));
        q = (t - szary[y * w + X]) * zn - 4; mapa[y * w + X] = q > 127 ? 127 : q < -127 ? -127 : q;
      }
    }
    return mapa;
  }

  function Obraz(mapa, w, h, szary, odwrocony) { this.m = mapa; this.w = w; this.h = h; this.g = szary; this.odwrocony = odwrocony; }
  Obraz.prototype.w_ = function (X, Y) { X = X | 0; Y = Y | 0; return X < 0 || Y < 0 || X >= this.w || Y >= this.h ? 0 : this.m[Y * this.w + X]; };
  Obraz.prototype.ciemne = function (X, Y) { return X >= 0 && Y >= 0 && X < this.w && Y < this.h && this.m[(Y | 0) * this.w + (X | 0)] > 0; };

  function stosunek(a, b, c, d, e) { // 1:1:3:1:1 z tolerancja
    var s = a + b + c + d + e, m = s / 7, o = m * 0.7 + 0.5; if (s < 7) return 0;
    return Math.abs(a - m) < o && Math.abs(b - m) < o && Math.abs(c - 3 * m) < 2 * o && Math.abs(d - m) < o && Math.abs(e - m) < o ? m : 0;
  }
  function przekroj(ob, X, Y, dx, dy, lim) { // przekroj naroznika przez (X, Y); zwraca przesuniecie srodka i wielkosc pola
    var g = [0, 0, 0, 0, 0], k, x1 = X, y1 = Y;
    if (!ob.ciemne(X, Y)) return null;
    while (ob.ciemne(x1, y1) && g[2] < lim * 4) { g[2]++; x1 -= dx; y1 -= dy; }
    var lewo = g[2]; for (k = 1; k >= 0; k--) while (x1 >= 0 && y1 >= 0 && x1 < ob.w && y1 < ob.h && ob.ciemne(x1, y1) === (k === 0) && g[k] <= lim * 2) { g[k]++; x1 -= dx; y1 -= dy; }
    x1 = X + dx; y1 = Y + dy; var prawo = 0;
    while (ob.ciemne(x1, y1) && prawo < lim * 4) { prawo++; x1 += dx; y1 += dy; } g[2] += prawo;
    for (k = 3; k <= 4; k++) while (x1 >= 0 && y1 >= 0 && x1 < ob.w && y1 < ob.h && ob.ciemne(x1, y1) === (k === 4) && g[k] <= lim * 2) { g[k]++; x1 += dx; y1 += dy; }
    var m = stosunek(g[0], g[1], g[2], g[3], g[4]); return m ? { o: (prawo - lewo + 1) / 2, m: m } : null;
  }

  function narozniki(ob) {
    var w = ob.w, h = ob.h, zn = [], y, X, g = [0, 0, 0, 0, 0], kon = [0, 0, 0, 0, 0], kol, t, m = ob.m, krok = h > 1400 ? 2 : 1, kratki = {}, szer = (w >> 4) + 1;
    // znalezione narozniki leza w kratkach 16x16, zeby przy tysiacach falszywych nie przegladac kazdego od nowa
    function blisko(X2, Y2) { return kratki[(Y2 >> 4) * szer + (X2 >> 4)] || []; }
    function dodaj(z) {
      var a, b, d = 2 * z.m, k; zn.push(z);
      for (b = Math.max(0, z.y - d >> 4); b <= (Math.min(h, z.y + d) >> 4); b++) for (a = Math.max(0, z.x - d >> 4); a <= (Math.min(w - 1, z.x + d) >> 4); a++) { k = b * szer + a; (kratki[k] || (kratki[k] = [])).push(z); }
    }
    function sprawdz(sx, sy, mp) {
      var k, z, a, b, cx, cy, mo, obok = blisko(sx, sy);
      for (k = 0; k < obok.length; k++) { z = obok[k]; if (Math.abs(z.x - sx) < z.m * 0.8 && Math.abs(z.y - sy) < z.m * 1.6 && Math.abs(z.m - mp) < z.m * 0.5) { z.ile++; return; } }
      a = przekroj(ob, sx | 0, sy, 0, 1, mp * 2.2); if (!a || a.m > mp * 2.2 || a.m < mp / 2.2) return;
      cy = sy + a.o; b = przekroj(ob, sx | 0, cy | 0, 1, 0, a.m * 2.2); if (!b) return;
      cx = (sx | 0) + b.o; a = przekroj(ob, cx | 0, cy | 0, 0, 1, b.m * 2.2); if (!a) return; cy = (cy | 0) + a.o; mo = (a.m + b.m) / 2;
      if (!przekroj(ob, cx | 0, cy | 0, 1, 1, mo * 2.2) && !przekroj(ob, cx | 0, cy | 0, 1, -1, mo * 2.2)) return;
      for (obok = blisko(cx, cy), k = 0; k < obok.length; k++) { z = obok[k]; if (Math.abs(z.x - cx) < z.m * 2 && Math.abs(z.y - cy) < z.m * 2) { z.ile++; return; } }
      dodaj({ x: cx + 0.5, y: cy + 0.5, m: mo, ile: 1 });
    }
    for (y = krok >> 1; y < h; y += krok) {
      if (!(y & 31) && Date.now() > ob.koniec) break;
      kol = false; t = 0; g[0] = g[1] = g[2] = g[3] = g[4] = 0;
      for (X = 0; X <= w; X++) {
        var c = X < w && m[y * w + X] > 0;
        if (c === kol && X < w) { t++; continue; }
        g[0] = g[1]; g[1] = g[2]; g[2] = g[3]; g[3] = g[4]; g[4] = t; kon[0] = kon[1]; kon[1] = kon[2]; kon[2] = kon[3]; kon[3] = kon[4]; kon[4] = X;
        if (kol && g[0]) { var mp = stosunek(g[0], g[1], g[2], g[3], g[4]); if (mp) sprawdz(kon[2] - g[2] / 2, y, mp); }
        kol = c; t = 1;
      }
    }
    zn.sort(function (a, b) { return b.ile / b.m - a.ile / a.m; }); // im pelniejszy naroznik, tym wiecej linii go trafia
    // drobny wzor (piksele ekranu, mora) daje mnostwo malych falszywych naroznikow, wiec zostaje tez miejsce dla najwiekszych
    return zn.slice(0, 16).concat(zn.slice(16).sort(function (a, b) { return b.ile - a.ile; }).slice(0, 6));
  }

  function trojki(zn) {
    var wy = [], a, b, c;
    function dl(p, q) { return Math.sqrt((p.x - q.x) * (p.x - q.x) + (p.y - q.y) * (p.y - q.y)); }
    function proba(A, B, C) { // A = naroznik przy kacie prostym
      var p = dl(A, B), q = dl(A, C), ms = (A.m + B.m + C.m) / 3, kat = Math.abs(((B.x - A.x) * (C.x - A.x) + (B.y - A.y) * (C.y - A.y)) / (p * q || 1)), mx = Math.max(A.m, B.m, C.m), mn = Math.min(A.m, B.m, C.m);
      if (Math.min(p, q) < ms * 9 || Math.max(p, q) > ms * 260 || Math.max(p, q) > 2.1 * Math.min(p, q) || kat > 0.55 || mx > 2.1 * mn) return;
      var k = (B.x - A.x) * (C.y - A.y) - (B.y - A.y) * (C.x - A.x);
      wy.push({ a: A, b: k > 0 ? B : C, c: k > 0 ? C : B, o: kat + Math.abs(p - q) / Math.max(p, q) + (mx - mn) / mx - Math.min(A.ile / A.m, B.ile / B.m, C.ile / C.m, 3) * 0.1 });
    }
    for (a = 0; a < zn.length; a++) for (b = a + 1; b < zn.length; b++) for (c = b + 1; c < zn.length; c++) { proba(zn[a], zn[b], zn[c]); proba(zn[b], zn[a], zn[c]); proba(zn[c], zn[a], zn[b]); }
    wy.sort(function (p, q) { return p.o - q.o; }); return wy.slice(0, 14);
  }

  function rzut(q, n, r4) { // przeksztalcenie pol kodu na punkty obrazu przez 4 pary punktow; q = [x, y] x 4
    var s = [[3.5, 3.5], [n - 3.5, 3.5], [3.5, n - 3.5], [r4, r4]], M = [], k, j, i2, p, f, t;
    for (k = 0; k < 4; k++) { M.push([s[k][0], s[k][1], 1, 0, 0, 0, -s[k][0] * q[2 * k], -s[k][1] * q[2 * k], q[2 * k]]); M.push([0, 0, 0, s[k][0], s[k][1], 1, -s[k][0] * q[2 * k + 1], -s[k][1] * q[2 * k + 1], q[2 * k + 1]]); }
    for (k = 0; k < 8; k++) {
      p = k; for (j = k + 1; j < 8; j++) if (Math.abs(M[j][k]) > Math.abs(M[p][k])) p = j;
      if (Math.abs(M[p][k]) < 1e-9) return null; t = M[k]; M[k] = M[p]; M[p] = t;
      for (j = 0; j < 8; j++) if (j !== k && M[j][k]) { f = M[j][k] / M[k][k]; for (i2 = k; i2 < 9; i2++) M[j][i2] -= f * M[k][i2]; }
    }
    return M.map(function (w, k2) { return w[8] / w[k2]; });
  }
  function punkt(H, u, v) { var d = H[6] * u + H[7] * v + 1; return { x: (H[0] * u + H[1] * v + H[2]) / d, y: (H[3] * u + H[4] * v + H[5]) / d }; }

  var PU = [0.2, 0.8, 0.2, 0.8, 0.5], PV = [0.2, 0.2, 0.8, 0.8, 0.5];
  function zgodnosc(ob, H, W) { // jak dobrze stale wzory kodu pasuja do obrazu: 1 = idealnie
    var p = W.punkty, m = ob.m, w = ob.w, h = ob.h, s = 0, j, k, u, v, d, X, Y, q, A = H[0], B = H[1], C = H[2], D = H[3], E = H[4], F = H[5], G = H[6], I = H[7];
    for (j = 0; j < p.length; j += 3) for (k = 0; k < 5; k++) {
      u = p[j] + PU[k]; v = p[j + 1] + PV[k]; d = G * u + I * v + 1; if (!(d > 0)) return -1;
      X = (A * u + B * v + C) / d; Y = (D * u + E * v + F) / d; if (!(X >= 0 && Y >= 0 && X < w && Y < h)) continue;
      q = m[(Y | 0) * w + (X | 0)]; s += p[j + 2] * (q > 24 ? 24 : q < -24 ? -24 : q);
    }
    return s / 24 / (p.length / 3 * 5);
  }

  function wielkosc(ob, a, b) { // wielkosc pola w narozniku a, mierzona w strone b i z powrotem
    var dx = b.x - a.x, dy = b.y - a.y, d = Math.sqrt(dx * dx + dy * dy), suma = 0, k, t, zm, kol, c; dx /= d; dy /= d;
    for (k = -1; k <= 1; k += 2) { zm = 0; kol = true; for (t = 0; t < a.m * 9; t += 0.25) { c = ob.ciemne(a.x + k * dx * t, a.y + k * dy * t); if (c !== kol) { kol = c; if (++zm === 3) break; } } if (zm < 3) return 0; suma += t; }
    return suma / 7;
  }

  function naroznikiPasuja(ob, H, n) { // tania kontrola przed dokladnym dopasowaniem: trzy pelne narozniki 7x7
    var g, r, c, o, p, w, s, og = [[0, 0], [n - 7, 0], [0, n - 7]], suma = 0;
    for (g = 0; g < 3; g++) { s = 0; for (r = 0; r < 7; r++) for (c = 0; c < 7; c++) { o = Math.max(Math.abs(r - 3), Math.abs(c - 3)); p = punkt(H, og[g][0] + c + 0.5, og[g][1] + r + 0.5); w = ob.w_(p.x, p.y); s += (o === 2 ? -1 : 1) * (w > 0 ? 1 : w < 0 ? -1 : 0); } s /= 49; if (s < 0.1) return false; suma += s; }
    return suma > 1.05;
  }

  function wyrownanie(ob, H, n, u, v, zas) { // szuka wzoru wyrownujacego 5x5 w poblizu miejsca (u, v); lista najlepszych
    var wy = [], du, dv, r, c, s, p, z, w, k, blisko;
    for (dv = -zas; dv <= zas; dv += 0.5) for (du = -zas; du <= zas; du += 0.5) {
      p = punkt(H, u + du, v + dv); if (!ob.ciemne(p.x, p.y)) continue;
      s = 0; for (r = -2; r <= 2; r++) for (c = -2; c <= 2; c++) { p = punkt(H, u + du + c, v + dv + r); z = Math.max(Math.abs(r), Math.abs(c)) === 1 ? -1 : 1; w = ob.w_(p.x, p.y); s += z * (w > 24 ? 1 : w < -24 ? -1 : w / 24) * (r || c ? 1 : 3); }
      s = s / 27 - (Math.abs(du) + Math.abs(dv)) * 0.006; if (s < 0.45) continue;
      blisko = false; for (k = 0; k < wy.length; k++) if (Math.abs(wy[k].u - du) < 1.6 && Math.abs(wy[k].v - dv) < 1.6) { blisko = true; if (s > wy[k].s) wy[k] = { s: s, u: du, v: dv }; break; }
      if (!blisko) wy.push({ s: s, u: du, v: dv });
    }
    wy.sort(function (p1, p2) { return p2.s - p1.s; }); return wy.slice(0, 3);
  }

  function dostroj(ob, q, W, r4, m) { // przesuwa 4 punkty oparcia, az stale wzory pasuja najlepiej
    var H = rzut(q, W.n, r4), naj = H ? zgodnosc(ob, H, W) : -1, krok, k, zn, t, G, z, lepiej, obieg;
    for (krok = m; krok > m * 0.06; krok /= 2) for (obieg = 0; obieg < 6; obieg++) {
      lepiej = false;
      for (k = 0; k < 8; k++) for (zn = -1; zn <= 1; zn += 2) {
        if (k < 6 && krok > m * 0.6) continue;
        t = q[k]; q[k] += zn * krok; G = rzut(q, W.n, r4); z = G ? zgodnosc(ob, G, W) : -1;
        if (z > naj + 1e-6) { naj = z; H = G; lepiej = true; } else q[k] = t;
      }
      if (!lepiej) break;
    }
    return H ? { H: H, o: naj } : null;
  }

  function miejsce(u, v, poprawki) { // pogiety papier: przesuniecie z najblizszych wzorow wyrownujacych
    if (!poprawki) return { u: u, v: v };
    var s = 0, su = 0, sv = 0, k, d, p;
    for (k = 0; k < poprawki.length; k++) { p = poprawki[k]; d = (p[0] - u) * (p[0] - u) + (p[1] - v) * (p[1] - v) + 1; d = 1 / (d * d); s += d; su += d * p[2]; sv += d * p[3]; }
    return { u: u + su / s, v: v + sv / s };
  }
  function zLustrem(pola, n) {
    var wy = zPol(pola, n), lustro, r, c; if (wy) return wy;
    lustro = new Uint8Array(n * n); for (r = 0; r < n; r++) for (c = 0; c < n; c++) lustro[c * n + r] = pola[r * n + c];
    wy = zPol(lustro, n); if (wy) wy.lustro = true; return wy;
  }

  function czytaj(ob, H, W, poprawki) { // pobiera pola i probuje je odczytac, takze w lustrze
    var n = W.n, pola = new Uint8Array(n * n), r, c, k, p, w, z, wy, X, Y, e;
    for (r = 0; r < n; r++) for (c = 0; c < n; c++) {
      z = miejsce(c + 0.5, r + 0.5, poprawki);
      w = 0; for (k = 0; k < 5; k++) { e = k ? 0.22 : 0; p = punkt(H, z.u + (k === 1 ? e : k === 2 ? -e : 0), z.v + (k === 3 ? e : k === 4 ? -e : 0)); w += ob.w_(p.x, p.y) * (k ? 1 : 2); }
      pola[r * n + c] = w > 0 ? 1 : 0;
    }
    wy = zLustrem(pola, n); if (wy) return wy;
    if (W.v >= 7) for (k = 0, X = 0, Y = 0; k < 18; k++) { X |= pola[Math.floor(k / 3) * n + n - 11 + k % 3] << k; Y |= pola[(n - 11 + k % 3) * n + Math.floor(k / 3)] << k; } // zapisany w kodzie numer wersji
    if (W.v >= 7) for (k = 0; k < WERSJE.length; k++) if (k + 7 !== W.v && Math.min(rozne(WERSJE[k], X), rozne(WERSJE[k], Y)) <= 3) return { wersja: k + 7 };
    return null;
  }

  // Nieostre zdjecie: sasiednie pola zlewaja sie, wiec od jasnosci pola odejmujemy czesc jasnosci sasiadow
  // i dopiero wtedy porownujemy ja ze srednia z okolicy.
  function czytajRozmyte(ob, H, W, poprawki) {
    var n = W.n, b = n + 2, N = n + 1, g = new Float64Array(b * b), ostre = new Float64Array(n * n), suma = new Float64Array(N * N), pola = new Uint8Array(n * n), SILY = [1, 2.5, 5], r, c, k, j, z, p, x, w, r0, r1, c0, c1, wy;
    for (r = 0; r < b; r++) for (c = 0; c < b; c++) { // pola kodu z ramka na jedno pole marginesu
      z = miejsce(c - 0.5, r - 0.5, poprawki); w = 0;
      for (k = 0; k < 5; k++) { p = punkt(H, z.u + (k === 1 ? 0.2 : k === 2 ? -0.2 : 0), z.v + (k === 3 ? 0.2 : k === 4 ? -0.2 : 0)); w += ob.g[Math.max(0, Math.min(ob.h - 1, p.y | 0)) * ob.w + Math.max(0, Math.min(ob.w - 1, p.x | 0))] * (k ? 1 : 2); }
      g[r * b + c] = w / 6;
    }
    for (k = 0; k < SILY.length; k++) {
      for (r = 0; r < n; r++) for (c = 0; c < n; c++) {
        j = (r + 1) * b + c + 1; x = ostre[r * n + c] = g[j] + SILY[k] * (g[j] - (g[j - 1] + g[j + 1] + g[j - b] + g[j + b]) / 4);
        suma[(r + 1) * N + c + 1] = suma[(r + 1) * N + c] + suma[r * N + c + 1] - suma[r * N + c] + x;
      }
      for (r = 0; r < n; r++) for (c = 0; c < n; c++) {
        r0 = Math.max(0, r - 4); r1 = Math.min(n, r + 5); c0 = Math.max(0, c - 4); c1 = Math.min(n, c + 5);
        x = (suma[r1 * N + c1] - suma[r0 * N + c1] - suma[r1 * N + c0] + suma[r0 * N + c0]) / ((r1 - r0) * (c1 - c0));
        pola[r * n + c] = (ostre[r * n + c] < x) !== ob.odwrocony ? 1 : 0;
      }
      wy = zLustrem(pola, n); if (wy) return wy;
    }
    return null;
  }

  function zTrojki(ob, t) {
    var A = t.a, B = t.b, C = t.c, m1 = wielkosc(ob, A, B), m2 = wielkosc(ob, B, A), m3 = wielkosc(ob, A, C), m4 = wielkosc(ob, C, A);
    m1 = m1 || m2; m2 = m2 || m1; m3 = m3 || m4; m4 = m4 || m3; if (!m1 || !m3) return null;
    var p = Math.sqrt(((A.x - B.x) * (A.x - B.x) + (A.y - B.y) * (A.y - B.y)) / (m1 * m2)), q = Math.sqrt(((A.x - C.x) * (A.x - C.x) + (A.y - C.y) * (A.y - C.y)) / (m3 * m4));
    var szac = ((p + q) / 2 + 7 - 17) / 4, m = (A.m + B.m + C.m) / 3, luz = Math.max(1, Math.ceil(szac * 0.12 + Math.abs(p - q) / 8)), bazy = [], naj = {}, lista = [], byly = {}, v, k, j, s, H, W, baza, a, r4, kand, d, wy, pr, r, c, z, g, o;
    // Czwarty rog: jak w rownolegloboku albo z perspektywy. Blizsza strona kodu ma wieksze pola, a z ich stosunku
    // wychodza wagi naroznikow wzgledem A: pierwiastek z ilorazu wielkosci pol na obu koncach boku.
    function rog(wb, wc) { var wd = wb + wc - 1; if (wd > 0.3) bazy.push([A.x, A.y, B.x, B.y, C.x, C.y, (wb * B.x + wc * C.x - A.x) / wd, (wb * B.y + wc * C.y - A.y) / wd]); }
    rog(1, 1); rog(Math.sqrt(m1 / m2), Math.sqrt(m3 / m4));
    for (v = Math.max(1, Math.round(szac) - luz); v <= Math.min(40, Math.round(szac) + luz); v++) for (W = wzor(v), k = 0; k < bazy.length; k++) {
      H = rzut(bazy[k], W.n, W.n - 3.5); if (!H) continue; o = zgodnosc(ob, H, W) - Math.abs(v - szac) * 0.05;
      if (!naj[v]) lista.push(naj[v] = { v: v, o: o, baza: bazy[k] }); else if (o > naj[v].o) { naj[v].o = o; naj[v].baza = bazy[k]; } // dla kazdej wersji lepszy z dwoch rogow
    }
    lista.sort(function (x1, x2) { return x2.o - x1.o; }); lista = lista.slice(0, 4);
    for (k = 0, a = false; k < Math.min(2, lista.length) && !a; k++) { W = wzor(lista[k].v); a = naroznikiPasuja(ob, rzut(lista[k].baza, W.n, W.n - 3.5), W.n); }
    if (!a) return null;
    for (k = 0; k < lista.length; k++) {
      if (Date.now() > ob.koniec) return null;
      v = lista[k].v; if (byly[v]) continue; byly[v] = 1; W = wzor(v); baza = lista[k].baza; r4 = W.n - 3.5; H = rzut(baza, W.n, r4); if (!H) continue; kand = [baza.slice()];
      if (v > 1) { // prawy dolny wzor wyrownujacy daje perspektywe
        a = W.n - 6.5; s = wyrownanie(ob, H, W.n, a, a, Math.min(14, 3 + W.n * 0.12));
        if (s.length) { r4 = a; kand = s.map(function (w) { var e = punkt(H, a + w.u, a + w.v); return [A.x, A.y, B.x, B.y, C.x, C.y, e.x, e.y]; }); }
      }
      for (j = 0; j < kand.length; j++) {
        d = dostroj(ob, kand[j], W, r4, m); if (!d || d.o < 0.42) continue;
        wy = czytaj(ob, d.H, W, null);
        if (wy && wy.wersja) { if (!byly[wy.wersja]) lista.splice(k + 1, 0, { v: wy.wersja, o: 1, baza: naj[wy.wersja] ? naj[wy.wersja].baza : lista[0].baza }); wy = null; }
        if (!wy) wy = czytajRozmyte(ob, d.H, W, null);
        if (!wy && v > 1) { // pogiety papier: miejscowe poprawki z kazdego wzoru wyrownujacego
          pr = [[3.5, 3.5, 0, 0], [W.n - 3.5, 3.5, 0, 0], [3.5, W.n - 3.5, 0, 0]]; a = W.srodki;
          for (s = 0; s < a.length * a.length; s++) { r = Math.floor(s / a.length); c = s % a.length; if (!r && !c || !r && c === a.length - 1 || !c && r === a.length - 1) continue; z = wyrownanie(ob, d.H, W.n, a[c] + 0.5, a[r] + 0.5, 2)[0]; if (z && z.s > 0.6) pr.push([a[c] + 0.5, a[r] + 0.5, z.u, z.v]); }
          if (pr.length > 3) { wy = czytaj(ob, d.H, W, pr); if (!wy || wy.wersja) wy = czytajRozmyte(ob, d.H, W, pr); }
        }
        if (wy) { g = [punkt(d.H, 0, 0), punkt(d.H, W.n, 0), punkt(d.H, W.n, W.n), punkt(d.H, 0, W.n)]; if (wy.lustro) g = [g[0], g[3], g[2], g[1]]; return { data: wy.tekst, rogi: g }; }
      }
    }
    return null;
  }

  function naSzary(d, w, h) { var g = new Uint8Array(w * h), k, a; for (k = 0; k < g.length; k++) { a = d[4 * k + 3]; g[k] = (d[4 * k] * 77 + d[4 * k + 1] * 150 + d[4 * k + 2] * 29 >> 8) * a / 255 + 255 - a; } return g; } // przezroczyste tlo = biale
  function skala(g, w, h, dwa) { // dwa razy wieksze (male kody) albo dwa razy mniejsze (szum)
    var W = dwa ? w * 2 : w >> 1, H = dwa ? h * 2 : h >> 1, o = new Uint8Array(W * H), X, Y, a, b, fx, fy, x0, y0, x1, y1;
    for (Y = 0; Y < H; Y++) for (X = 0; X < W; X++) {
      if (!dwa) { a = 2 * Y * w + 2 * X; o[Y * W + X] = (g[a] + g[a + 1] + g[a + w] + g[a + w + 1]) >> 2; continue; }
      fx = Math.max(0, (X - 0.5) / 2); fy = Math.max(0, (Y - 0.5) / 2); x0 = fx | 0; y0 = fy | 0; fx -= x0; fy -= y0; x1 = Math.min(w - 1, x0 + 1); y1 = Math.min(h - 1, y0 + 1);
      a = g[y0 * w + x0] * (1 - fx) + g[y0 * w + x1] * fx; b = g[y1 * w + x0] * (1 - fx) + g[y1 * w + x1] * fx; o[Y * W + X] = a * (1 - fy) + b * fy;
    }
    return { g: o, w: W, h: H };
  }

  function szukaj(g, w, h, max, koniec) {
    var wy = [], t, k, j, ob, zn, tr, r, zajete;
    function wSrodku(p, q) { var s = 0, e, a, b; for (e = 0; e < 4; e++) { a = q[e]; b = q[(e + 1) % 4]; s += (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x) > 0 ? 1 : -1; } return Math.abs(s) === 4; }
    for (t = 0; t < 6; t++) { // trzy rodzaje progu, najpierw kod ciemny na jasnym, potem odwrotny
      ob = new Obraz(prog(g, w, h, t % 3, t > 2), w, h, g, t > 2); ob.koniec = koniec; zn = narozniki(ob); if (zn.length < 3) continue; tr = trojki(zn);
      for (k = 0; k < tr.length; k++) {
        zajete = false; for (j = 0; j < wy.length && !zajete; j++) zajete = wSrodku(tr[k].a, wy[j].rogi) || wSrodku(tr[k].b, wy[j].rogi) || wSrodku(tr[k].c, wy[j].rogi);
        if (zajete) continue; if (Date.now() > koniec) return wy;
        r = zTrojki(ob, tr[k]); if (r) { wy.push(r); if (wy.length >= max) return wy; }
      }
      if (wy.length) break;
    }
    return wy;
  }

  function wszystkie(d, w, h, max) {
    if (!(w > 0 && h > 0) || d.length < w * h * 4) return [];
    var koniec = Date.now() + (w * h > 1e6 ? 3000 : 700), g = naSzary(d, w, h), wy = szukaj(g, w, h, max || 6, koniec), m, f = 0; // limit czasu: obraz z kamery nie moze zawiesic okna
    if (!wy.length && Math.max(w, h) <= 500) { m = skala(g, w, h, true); wy = szukaj(m.g, m.w, m.h, max || 6, koniec); f = 0.5; }
    else if (!wy.length && Math.min(w, h) >= 300) { m = skala(g, w, h, false); wy = szukaj(m.g, m.w, m.h, max || 6, koniec); f = 2; }
    if (f) wy.forEach(function (r) { r.rogi = r.rogi.map(function (p) { return { x: p.x * f, y: p.y * f }; }); });
    return wy;
  }
  function qrOdczyt(d, w, h) { return wszystkie(d, w, h, 1)[0] || null; }
  qrOdczyt.wszystkie = wszystkie;
  return qrOdczyt;
})();
if (typeof module === 'object' && module.exports) module.exports = qrOdczyt;
else if (typeof window !== 'undefined') window.qrOdczyt = qrOdczyt;
else if (typeof self !== 'undefined') self.qrOdczyt = qrOdczyt;
