// L'interfaccia in inglese, presa da Trama Lite in R (www/traduci.js) e adattata: niente Shiny, i dizionari arrivano dal ponte.
// Con l'inglese acceso sostituisce i testi dello schermo con quelli di trama-en.json (il dizionario di R) più trama-en-ts.json
// (i testi che esistono solo in questa interfaccia); spento, rimette l'italiano. Lavora sul DOM: il database e gli export restano italiani.
// Tre modi di riconoscere un testo, dal più sicuro: esatto; modello (con numeri o nomi dentro); composto (pezzi noti in testa, in coda, in mezzo).
// Dove ci sono DATI (celle, segnature, testi del foglio) valgono solo l'esatto e il modello: un titolo o un nome non si toccano mai.
const Traduci = (() => {
  var diz = null, modelli = [], perTrim = {}, frammenti = [], attivo = false, rg = null;
  var originali = typeof WeakMap === 'function' ? new WeakMap() : null;   // nodo di testo -> {it, en}
  var ATTRIBUTI = ['placeholder', 'title', 'aria-label'];
  // I valori del database e le parole di sintassi non si traducono mai.
  var SALTA = 'script, style, textarea, code, pre, .no-trad, [contenteditable]';
  var DATI = 'td, option, .dato, .et, .mono, .libero, .testo, .rv-campo, .rv-tipo';
  var aPezzi = {};   // ciò che è stato tradotto a pezzi, non per intero
  var inglese = lingua => lingua === 'en';

  function prepara(elenco) {
    var d = { esatti: {}, modelli: [], regesto: null };
    elenco.forEach(function (x) { Object.assign(d.esatti, x.esatti || {}); d.modelli = d.modelli.concat(x.modelli || []); d.regesto = x.regesto || d.regesto; });
    diz = d.esatti; perTrim = {}; frammenti = [];
    Object.keys(diz).forEach(function (k) {
      var t = k.trim(); if (!t) return;
      if (!(t in perTrim)) perTrim[t] = diz[k].trim();
      if (t.length >= 3) frammenti.push([k, diz[k]]);
    });
    frammenti.sort(function (a, b) { return b[0].length - a[0].length; });
    modelli = d.modelli.map(function (m) { return { re: new RegExp(m.re), en: m.en, en1: m.en1, e: m.e }; });
    rg = d.regesto || null;
  }

  // Il regesto composto narrativo: «Tipo per reato; reato contro|circa Nomi».
  // Si traduce solo se OGNI pezzo fisso è noto (tipo, ogni reato, connettore):
  // un regesto scritto a mano resta com'è. I nomi non si toccano.
  function regesto(testo) {
    if (!rg) return null;
    var t = testo.trim(), punto = /\.$/.test(t) ? '.' : ''; if (punto) t = t.slice(0, -1);
    var reati = function (x) {
      var v = x.split('; '), en = [];
      for (var i = 0; i < v.length; i++) { if (!(v[i] in rg.reati)) return null; en.push(rg.reati[v[i]]); }
      return en.join('; ');
    };
    var m = t.match(/^Atti per diversi per (.+)$/), r;
    if (m) { r = reati(m[1]); return r === null ? null : rg.per_diversi + ' ' + rg.per + ' ' + r + punto; }
    m = t.match(/^(.+?) per (.+?) (contro|circa) (.+)$/);
    if (!m || !(m[1] in rg.tipi) || !(m[3] in rg.connettori)) return null;
    r = reati(m[2]); if (r === null) return null;
    var chi = m[4] === 'ignoti' ? rg.ignoti : m[4] === 'diversi soggetti' ? rg.diversi : m[4].replace(/ e /g, ' ' + rg.e + ' ');
    return rg.tipi[m[1]] + ' ' + rg.per + ' ' + r + ' ' + rg.connettori[m[3]] + ' ' + chi + punto;
  }

  // Un pezzo inserito in un modello può essere a sua volta un testo
  // dell'interfaccia («ultima copia» + «8 minuti fa»): si traduce anche quello.
  // «2 di forma (…) e 1 di contenuto (…) e 2 da decidere»: un elenco con «e» si
  // traduce solo se OGNI pezzo è un testo noto (i nomi propri non si toccano).
  function congiunti(v, livello) {
    var coda = / e $/.test(v) ? ' and ' : '', p = v.replace(/ e $/, '').split(' e '), out = [], r, i;
    if (p.length < 2 && !coda) return null;
    for (i = 0; i < p.length; i++) { r = intero(p[i], livello); if (r === null) return null; out.push(r.trim()); }
    return out.join(' and ') + coda;
  }

  function conModello(t, livello) {
    for (var i = 0; i < modelli.length; i++) {
      var m = t.match(modelli[i].re); if (!m) continue;
      var en = (modelli[i].en1 && m[1] === '1') ? modelli[i].en1 : modelli[i].en;
      return en.replace(/\$(\d)/g, function (_, n) {
        var v = m[+n]; if (v === undefined) return '';
        if (modelli[i].e) return v.replace(/ e /g, modelli[i].e);     // titoli: «X e Y» -> «X and Y», i nomi restano
        if ((livello || 0) < 2 && /[A-Za-zÀ-ÿ]{2}/.test(v)) { var dentro = intero(v, (livello || 0) + 1); if (dentro === null) dentro = congiunti(v, (livello || 0) + 1); if (dentro !== null) return dentro; }
        return v;
      });
    }
    return null;
  }

  function lettera(c) { return !!c && /[A-Za-zÀ-ÿ]/.test(c); }

  // Il testo intero: esatto, o un modello. null se non si riconosce.
  // Nel DOM un testo arriva con spazi e a capo attorno: si prova com'è,
  // rifilato, e con uno spazio solo davanti o dietro (« su %d. Scaffale…»).
  function intero(testo, livello) {
    if (testo in diz) return diz[testo];
    var t = testo.trim(); if (!t) return null;
    var p = testo.indexOf(t), prima = testo.slice(0, p), dopo = testo.slice(p + t.length);
    if (t in perTrim) return prima + perTrim[t] + dopo;
    var forme = [testo, t, ' ' + t, t + ' ', ' ' + t + ' '], i, r;
    for (i = 0; i < forme.length; i++) {
      r = (i > 0 && forme[i] in diz) ? diz[forme[i]] : conModello(forme[i], livello);
      if (r !== null) return i === 0 ? r : prima + r.trim() + dopo;
    }
    return null;
  }

  // Frase composta a pezzi: i pezzi noti in testa e in coda, poi quelli
  // lunghi in mezzo (mai dentro una parola).
  function composto(testo) {
    // Nel DOM i pezzi arrivano separati da a capo e rientri (che il browser
    // mostra come uno spazio): si lavora sul testo con gli spazi ridotti a uno.
    var s = testo.replace(/\s+/g, ' ').trim(), cambiato = false, giro, i, k, en, p;
    var bordoPrima = /^\s/.test(testo) ? ' ' : '', bordoDopo = /\s$/.test(testo) ? ' ' : '';
    for (giro = 0; giro < 4; giro++) {
      var trovato = false;
      for (i = 0; i < frammenti.length && !trovato; i++) {
        k = frammenti[i][0]; en = frammenti[i][1];
        if (k.trim().length < 4 && !/^\s|\s$/.test(k)) continue;
        // (se il pezzo finisce con una lettera, dopo non deve continuare la parola)
        if (s.indexOf(k) === 0 && s.length > k.length && !(lettera(k.slice(-1)) && lettera(s.charAt(k.length)))) {
          var resto = intero(s.slice(k.length));
          // Una parola sola in testa («Archivio», «Importa») non basta a dire che
          // la frase è nostra: «Archivio Storico Diocesano di Capua» diventava
          // «Archive Storico…» (5/10). Si accetta solo se anche il resto si traduce.
          if (resto === null && k.trim().indexOf(' ') < 0 && lettera(k.slice(-1))) continue;
          s = en + (resto === null ? s.slice(k.length) : resto); trovato = cambiato = true;
        }
      }
      if (!trovato) break;
    }
    for (i = 0; i < frammenti.length; i++) {
      k = frammenti[i][0]; en = frammenti[i][1];
      if (k.trim().length < 8) break;
      p = s.indexOf(k);
      while (p >= 0) {
        if (!lettera(s.charAt(p - 1)) && !lettera(s.charAt(p + k.length))) {
          s = s.slice(0, p) + en + s.slice(p + k.length); cambiato = true; p = s.indexOf(k, p + en.length);
        } else p = s.indexOf(k, p + 1);
      }
    }
    for (i = 0; i < frammenti.length; i++) {           // un pezzo corto in coda (« buste», « righe»)
      k = frammenti[i][0]; en = frammenti[i][1];
      if (/^\s/.test(k) && s.length > k.length && s.slice(-k.length) === k) { s = s.slice(0, -k.length) + en; cambiato = true; break; }
    }
    return cambiato ? bordoPrima + s + bordoDopo : null;
  }

  // Un elenco di voci del vocabolario in una cella («Censura, Eresia»): si
  // traduce solo se OGNI voce è nel dizionario, così «Rossi, Mario» e
  // «Napoli, Roma» restano come sono.
  function elenco(testo) {
    var t = testo.trim(), sep = t.indexOf('; ') >= 0 ? '; ' : ', ';
    var voci = t.split(sep); if (voci.length < 2) return null;
    var en = [];
    for (var i = 0; i < voci.length; i++) { if (!(voci[i] in perTrim)) return null; en.push(perTrim[voci[i]]); }
    var p = testo.indexOf(t);
    return testo.slice(0, p) + en.join(sep) + testo.slice(p + t.length);
  }

  function traduci(testo, dati) {
    if (!diz || !testo || !/[A-Za-zÀ-ÿ]/.test(testo)) return null;
    var r = intero(testo);
    if (r === null) r = regesto(testo);
    if (r === null) r = elenco(testo);
    if (r === null && !dati) { r = composto(testo); if (r !== null && r !== testo) aPezzi[testo] = r; }
    // In una cella, una nota «etichetta: esempi» (Qualità: «coda di lavoro: Civitella…»):
    // si traduce l'etichetta fino ai due punti, gli esempi sono dati e restano.
    if (r === null && dati) {
      var d2 = testo.indexOf(': '), testa = d2 > 0 ? testo.slice(0, d2 + 1).trim() : '';
      if (testa && testa in perTrim) r = testo.replace(testa, perTrim[testa]);
    }
    return (r === null || r === testo) ? null : r;
  }


  function nodoTesto(n) {
    var p = n.parentElement; if (!p || p.closest(SALTA)) return;
    var o = originali.get(n), ora = n.nodeValue;
    if (o && ora === o.en) return;
    var en = traduci(ora, !!p.closest(DATI));
    if (en === null) { originali.delete(n); return; }
    originali.set(n, { it: ora, en: en }); n.nodeValue = en;
  }
  function attributi(el) {
    if (el.closest && el.closest(SALTA)) return;
    ATTRIBUTI.forEach(function (a) {
      if (!el.hasAttribute(a)) return;
      var v = el.getAttribute(a);
      if (el.getAttribute('data-en-' + a) === v) return;
      var en = traduci(v, false); if (en === null) return;
      el.setAttribute('data-it-' + a, v); el.setAttribute('data-en-' + a, en); el.setAttribute(a, en);
    });
  }
  function percorri(radice) {
    if (radice.nodeType === 3) return nodoTesto(radice);
    if (radice.nodeType !== 1) return;
    attributi(radice);
    var w = document.createTreeWalker(radice, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, null), n;
    while ((n = w.nextNode())) { if (n.nodeType === 3) nodoTesto(n); else attributi(n); }
  }
  function ripristina() {
    var w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, null), n, o;
    while ((n = w.nextNode())) {
      if (n.nodeType === 3) { o = originali.get(n); if (o && n.nodeValue === o.en) n.nodeValue = o.it; originali.delete(n); }
      else ATTRIBUTI.forEach(function (a) {
        if (n.hasAttribute('data-it-' + a)) {
          if (n.getAttribute(a) === n.getAttribute('data-en-' + a)) n.setAttribute(a, n.getAttribute('data-it-' + a));
          n.removeAttribute('data-it-' + a); n.removeAttribute('data-en-' + a);
        }
      });
    }
  }
  var osservatore = typeof MutationObserver === 'function' ? new MutationObserver(function (lista) {
    if (!attivo) return;
    lista.forEach(function (m) {
      if (m.type === 'characterData') nodoTesto(m.target);
      else if (m.type === 'attributes') attributi(m.target);
      else m.addedNodes.forEach(percorri);
    });
  }) : null;
  if (typeof document !== 'undefined' && osservatore) document.addEventListener('DOMContentLoaded', function () {
    osservatore.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRIBUTI });
  });

  // I dizionari: dal ponte nell'app, dai file accanto alla pagina altrove (prove nel browser).
  var leggiDizionari = function () {
    if (window.trama && window.trama.dizionarioEn) return window.trama.dizionarioEn();
    return Promise.all(['trama-en.json', 'trama-en-ts.json'].map(function (f) { return fetch(f).then(function (r) { return r.json(); }); }));
  };
  /** Accende o spegne l'inglese ('en' / 'it'). Restituisce una promessa: finisce quando la pagina è tradotta. */
  function imposta(lingua) {
    var voglio = inglese(lingua);
    if (voglio === attivo) return Promise.resolve();
    attivo = voglio;
    document.documentElement.lang = voglio ? 'en' : 'it';
    if (!voglio) { ripristina(); return Promise.resolve(); }
    if (diz) { percorri(document.body); return Promise.resolve(); }
    return leggiDizionari().then(function (d) { prepara(d); if (attivo) percorri(document.body); })
      .catch(function (e) { attivo = false; document.documentElement.lang = 'it'; console.error('Trama: dizionario inglese non caricato', e); throw e; });
  }
  // Per il collaudo: i testi visibili che con l'inglese acceso sono rimasti com'erano (fuori dalle zone di dati).
  function nonTradotti(radice) {
    var out = [], w = document.createTreeWalker(radice || document.body, NodeFilter.SHOW_TEXT, null), n, p, t;
    while ((n = w.nextNode())) {
      p = n.parentElement; t = n.nodeValue.trim();
      if (!p || !t || !/[A-Za-zÀ-ÿ]{3}/.test(t) || p.closest(SALTA) || p.closest(DATI) || originali.has(n)) continue;
      if (p.offsetParent === null) continue;
      out.push(t);
    }
    return out;
  }
  /** Il testo in inglese, o lo stesso testo se non lo conosce. Per le prove: i dizionari si danno con carica([...]). */
  var testo = function (it) { var r = traduci(it, false); return r === null ? it : r; };
  return { imposta: imposta, testo: testo, carica: prepara, nonTradotti: nonTradotti, traduci: function (t) { return traduci(t, false); } };
})();
