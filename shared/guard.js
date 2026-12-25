/* Pomoc i Dostęp Zdalny by Paker — ochrona przed oszustwami.
   Gdy na udostępnianym urządzeniu na wierzchu jest strona lub aplikacja finansowa (bank, płatności, BLIK, kryptowaluty),
   osoba pomagająca traci obraz i sterowanie, a zasłonięcie ekranu jest wyłączane. Czat jest sprawdzany pod kątem
   typowych zwrotów oszustów (BLIK, przelew, kod, pieniądze…). Lista jest jedna dla komputera i Androida. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PakerGuard = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  /* tytuły okien / stron (porównanie bez wielkości liter i bez polskich znaków) */
  const SITES = [
    'bank', 'banking', 'bankowosc', 'bankowość', 'banque', 'banca', 'banco', 'sparkasse', 'volksbank', 'raiffeisen', 'kreditkarte',
    'blik', 'przelew', 'platnosc', 'płatność', 'platnosci', 'płatności', 'payment', 'paypal', 'revolut', 'wise.com', 'transferwise', 'skrill', 'payoneer',
    'western union', 'moneygram', 'przelewy24', 'payu', 'tpay', 'dotpay', 'paysafecard', 'klarna', 'stripe checkout',
    'ipko', 'pko bp', 'pkobp', 'mbank', 'ing bank', 'moje ing', 'santander', 'pekao', 'millennium', 'alior', 'credit agricole', 'bnp paribas', 'citi handlowy', 'citibank',
    'getin', 'velobank', 'nest bank', 'bos bank', 'bank pocztowy', 'envelo', 'plus bank', 'toyota bank', 'inteligo', 'aion', 'n26', 'bunq', 'monzo', 'starling',
    'binance', 'coinbase', 'kraken', 'bitstamp', 'bybit', 'kucoin', 'zondacrypto', 'zonda', 'bitbay', 'crypto.com', 'metamask', 'trust wallet', 'ledger live', 'exodus wallet',
    'kryptowalut', 'bitcoin', 'giełda krypto', 'portfel krypto', 'xtb', 'etoro', 'plus500', 'trading 212', 'interactive brokers',
    'ePUAP', 'profil zaufany', 'e-urząd skarbowy', 'podatki.gov', 'zus pue', 'emeryt', 'kredyt', 'pożyczka', 'chwilówka', 'loan', 'credit card', 'karta kredytowa',
  ];
  /* aplikacje Androida (nazwy pakietów – początek) */
  const APPS = [
    'pl.pkobp.iko', 'pl.mbank', 'pl.ing.', 'pl.ing.mojeing', 'pl.santander', 'eu.eleader.mobilebanking', 'pl.bzwbk', 'pl.pekao', 'softax.pekao', 'pl.millennium', 'wit.android.bcpBankingApp.millenniumPL',
    'pl.aliorbank', 'com.finanteq', 'pl.creditagricole', 'pl.bnpparibas', 'com.citi', 'pl.citihandlowy', 'pl.getinbank', 'pl.velobank', 'pl.nestbank', 'pl.bos', 'pl.envelo', 'pl.toyotabank', 'pl.inteligo',
    'com.revolut', 'com.transferwise', 'com.paypal', 'com.skrill', 'pl.blik', 'pl.payu', 'com.westernunion', 'com.moneygram', 'de.number26', 'com.bunq', 'co.uk.getmondo', 'com.starlingbank',
    'com.binance', 'com.coinbase', 'com.kraken', 'com.bybit', 'com.kubi.kucoin', 'com.zondacrypto', 'net.bitbay', 'co.mona.android', 'io.metamask', 'com.wallet.crypto.trustapp', 'com.ledger.live', 'exodusmovement.exodus',
    'pl.xtb', 'com.etoro', 'com.plus500', 'com.avivacommercial', 'de.sparkasse', 'com.db.pbc', 'de.commerzbanking', 'com.google.android.apps.walletnfcrel', 'com.samsung.android.spay',
  ];
  /* zwroty typowe dla oszustw na czacie */
  const WORDS = [
    'blik', 'kod blik', 'przelew', 'przelać', 'przelac', 'pieniądze', 'pieniadze', 'kasa', 'gotówka', 'gotowka', 'wypłać', 'wyplac', 'wpłać', 'wplac', 'konto bankowe', 'numer konta', 'login do banku', 'hasło do banku', 'haslo do banku',
    'kod sms', 'kod z sms', 'kod autoryzacyjny', 'autoryzuj', 'potwierdź w aplikacji', 'potwierdz w aplikacji', 'pin', 'cvv', 'numer karty', 'karta płatnicza', 'karta platnicza',
    'kryptowalut', 'bitcoin', 'inwestycja', 'zysk', 'bezpieczne konto', 'konto techniczne', 'policja', 'prokurator', 'knf', 'abw', 'pracownik banku', 'konsultant banku', 'dział bezpieczeństwa', 'dzial bezpieczenstwa',
    'transfer', 'money', 'bank account', 'wire', 'gift card', 'iban', 'verification code', 'one-time code', 'crypto', 'investment',
    'überweisung', 'geld', 'virement', 'argent', 'transferencia', 'dinero', 'bonifico', 'soldi', 'transferência', 'dinheiro', 'overboeking', 'geld',
    'převod', 'peníze', 'prevod', 'peniaze', 'переказ', 'гроші', 'перевод', 'деньги', 'havale', '转账', '汇款', '验证码',
  ];
  const fold = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/g, 'l');
  const SITES_F = SITES.map(fold), WORDS_F = WORDS.map(fold);
  const wordRe = (w) => new RegExp('(^|[^\\p{L}\\p{N}])' + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '($|[^\\p{L}\\p{N}])', 'u');
  const SITE_RE = SITES_F.map((w) => (w.length <= 4 ? wordRe(w) : null));
  const WORD_RE = WORDS_F.map(wordRe);
  /* czy tytuł okna/strony wskazuje na finanse; zwraca dopasowane słowo albo '' */
  function site(title) {
    const t = fold(title); if (!t) return '';
    for (let i = 0; i < SITES_F.length; i++) if (SITE_RE[i] ? SITE_RE[i].test(t) : t.includes(SITES_F[i])) return SITES[i];
    return '';
  }
  function app(pkg) { const p = String(pkg || ''); return APPS.find((a) => p.startsWith(a)) || ''; }
  /* słowa ryzyka w wiadomości czatu */
  function words(text) { const t = fold(text); const out = []; WORD_RE.forEach((re, i) => { if (re.test(t) && !out.includes(WORDS[i])) out.push(WORDS[i]); }); return out; }
  return { SITES, APPS, WORDS, site, app, words, fold };
});
