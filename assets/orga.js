/* DPSG Stamm Grafenau – Orga, Bierkasse, Küche und Kassenbuch fürs Lager.
   Zugang nur über den persönlichen Link (#k=...). Eingaben werden auf dem Handy gesammelt
   und gesendet, sobald Netz da ist. Gesundheitsangaben werden nie auf dem Handy gespeichert. */
(function () {
  'use strict';
  const R = window.OrgaRechnen;
  const API = (window.KONFIG || {}).api || '';
  const BEREICH = document.body.getAttribute('data-bereich') || 'orga';
  const SP = { k: 'orga.k', stand: 'orga.stand', warte: 'orga.warte', bei: 'orga.bei', tab: 'orga.tab' };
  const app = document.getElementById('app');
  const statusEl = document.getElementById('netz');

  // ---------------------------------------------------------------------------
  // Speicher auf dem Handy
  // ---------------------------------------------------------------------------
  function lies(k, std) { try { const v = localStorage.getItem(k); return v === null ? std : JSON.parse(v); } catch (e) { return std; } }
  function schreib(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }

  // Offline-Speicher (sw.js neben der Seite): damit die Seite am Lagerplatz auch ohne Netz aufgeht
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => null);

  // Schlüssel aus dem Link übernehmen und aus der Adresszeile entfernen
  const m = /[#&]k=([0-9a-f]{32})/.exec(location.hash);
  if (m) {
    if (lies(SP.k, null) !== m[1]) { localStorage.removeItem(SP.stand); }
    schreib(SP.k, m[1]);
    history.replaceState(null, '', location.pathname + location.search);
  }
  let schluessel = lies(SP.k, null);
  let stand = lies(SP.stand, null);
  // Eine Woche nach der Aktion bleibt nichts mehr von ihr auf dem Handy liegen
  (function altenStandLoeschen() {
    const ende = stand && stand.aktion && (stand.aktion.ende || stand.aktion.beginn);
    const x = /^(\d{4})-(\d{2})-(\d{2})/.exec(ende || '');
    if (x && Date.now() > new Date(+x[1], +x[2] - 1, +x[3] + 8).getTime()) { localStorage.removeItem(SP.stand); stand = null; }
  })();
  let warte = lies(SP.warte, []);
  let meldungen = [];
  let netz = { laeuft: false, zuletzt: null, fehler: '' };
  const E = {}; // Entwürfe der Eingabefelder, damit beim Neuzeichnen nichts verloren geht
  let tab = null;
  const offeneKarten = new Set(); // aufgeklappte Teilnehmer-Karten

  // ---------------------------------------------------------------------------
  // Kleine Helfer
  // ---------------------------------------------------------------------------
  function h(tag, attr, kinder) {
    const e = document.createElement(tag);
    if (attr) for (const k in attr) {
      const v = attr[k];
      if (v === null || v === undefined || v === false) continue;
      if (k === 'text') e.textContent = v;
      else if (k === 'klasse') e.className = v;
      else if (k === 'value') e.value = v;
      else if (k === 'checked') e.checked = !!v;
      else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? '' : v);
    }
    (Array.isArray(kinder) ? kinder : (kinder !== undefined && kinder !== null) ? [kinder] : []).forEach((x) => {
      if (x === null || x === undefined || x === false) return;
      e.appendChild(typeof x === 'string' || typeof x === 'number' ? document.createTextNode(String(x)) : x);
    });
    return e;
  }
  const euro = R.euro;
  const WT = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
  function tagText(iso, ohneWt) {
    const x = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || ''); if (!x) return '';
    const d = new Date(+x[1], +x[2] - 1, +x[3]);
    return (ohneWt ? '' : WT[d.getDay()] + ' ') + x[3] + '.' + x[2] + '.';
  }
  function naechsterTag(iso) { const x = iso.split('-'); const d = new Date(+x[0], +x[1] - 1, +x[2] + 1); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  // Was auf dem Handy für "ohne Netz" liegen bleibt, ist auf das Nötigste gekürzt: Namen, Zelt, Status, Bezahlt, Tage, Essen, Schwimmer.
  // Geburtsdatum, Eltern, Telefonnummern, Orga-Notiz, Gesundheits-Kennzeichen und die Mailadressen für den Fotospeicher
  // gibt es nur, solange die Seite offen ist und Netz da war. Für Notfälle gibt es die gedruckte Notfallliste.
  function fuerHandy(st) {
    if (!st) return st;
    const o = Object.assign({}, st);
    delete o.fotoZugang;
    if (Array.isArray(st.teilnehmer)) o.teilnehmer = st.teilnehmer.map((t) => { const x = Object.assign({}, t); ['hinweis', 'eltern', 'telefon', 'geburtsdatum', 'notiz'].forEach((k) => delete x[k]); return x; });
    return o;
  }
  function jetztIso() {
    const d = new Date(), o = -d.getTimezoneOffset(), p = (n) => String(Math.abs(n)).padStart(2, '0');
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + 'T' + p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds()) +
      (o >= 0 ? '+' : '-') + p(Math.floor(Math.abs(o) / 60)) + ':' + p(Math.abs(o) % 60);
  }
  function heuteIso() { return jetztIso().slice(0, 10); }
  function neueId() { return (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2)).replace(/-/g, '').slice(0, 24); }
  function zahl(v) { if (v === '' || v === null || v === undefined) return null; const n = Number(String(v).replace(',', '.')); return isNaN(n) ? null : n; }

  function feld(id, attr) {
    attr = attr || {};
    const tagName = attr.tag || 'input';
    const e = h(tagName, Object.assign({}, attr, { id: id, tag: null, klasse: null }));
    e.className = 'feld' + (attr.klasse ? ' ' + attr.klasse : '');
    if (E[id] !== undefined) e.value = E[id];
    e.addEventListener('input', () => { E[id] = e.value; });
    return e;
  }
  function beschriftet(text, el, hilfe) {
    return h('label', { klasse: 'zeile' }, [h('span', { klasse: 'beschr', text: text }), el, hilfe ? h('small', { text: hilfe }) : null]);
  }
  function auswahl(id, optionen, attr) {
    const s = h('select', Object.assign({ id: id, klasse: 'feld' }, attr || {}), optionen.map((o) => {
      const [wert, text] = Array.isArray(o) ? o : [o, o];
      return h('option', { value: wert, text: text });
    }));
    if (E[id] !== undefined) s.value = E[id];
    s.addEventListener('change', () => { E[id] = s.value; });
    return s;
  }
  function knopf(text, fn, klasse, attr) { return h('button', Object.assign({ type: 'button', klasse: 'knopf ' + (klasse || ''), onclick: fn }, attr || {}), text); }
  // Zweimal tippen statt Bestätigungsfenster
  function sicherKnopf(text, fn, klasse) {
    const b = knopf(text, () => {
      if (b.dataset.sicher) { fn(); return; }
      b.dataset.sicher = '1'; b.textContent = 'Wirklich? Nochmal tippen';
      setTimeout(() => { if (b.isConnected) { delete b.dataset.sicher; b.textContent = text; } }, 4000);
    }, klasse);
    return b;
  }
  // Textfeld, das sein Getipptes über ein Neuzeichnen rettet (id muss fest sein). Nach dem Speichern vergessen().
  function merke(inp) {
    const alt = inp.value;
    if (E[inp.id] !== undefined) inp.value = E[inp.id];
    inp.addEventListener('input', () => { E[inp.id] = inp.value; });
    sichernBeimVerlassen(inp, alt);
    return inp;
  }
  // Wird ein Feld beim Neuzeichnen ersetzt, melden Safari und Firefox am neuen Feld kein change mehr, wenn man
  // danach nichts mehr tippt. Dann beim Verlassen selbst auslösen, solange der Entwurf noch nicht gespeichert ist.
  function sichernBeimVerlassen(inp, alt) {
    inp.addEventListener('blur', () => {
      if (E[inp.id] === undefined || document.activeElement === inp) return; // nur App gewechselt oder Handy gesperrt: weiter Entwurf
      if (inp.value === alt) { delete E[inp.id]; return; } // nichts geändert, sonst überschreibt der alte Entwurf später andere
      inp.dispatchEvent(new Event('change'));
    });
  }
  const vergessen = (inp) => { delete E[inp.id]; };
  function liste(namen, id) { return h('datalist', { id: id }, namen.map((n) => h('option', { value: n }))); }
  function hinweis(text, art) { return h('p', { klasse: 'meldung ' + (art || ''), role: art === 'fehler' ? 'alert' : null, text: text }); }
  let toastTimer = null;
  function toast(text) {
    let t = document.getElementById('toast');
    if (!t) { t = h('div', { id: 'toast', role: 'status', 'aria-live': 'polite' }); document.body.appendChild(t); }
    t.textContent = text; t.classList.add('sichtbar');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('sichtbar'), 3500);
  }

  // ---------------------------------------------------------------------------
  // Rollen und Reiter
  // ---------------------------------------------------------------------------
  const RECHTE = { 'fz.': ['orga'], 'tn.': ['orga'], 'todo.': ['orga'], 'person.': ['orga'], 'wa.': ['orga'], 'lvd.': ['orga'], 'kb.': ['orga'], 'bk.': ['orga', 'bierkasse'], 'ku.': ['orga', 'kueche'] };
  function rolle() { return stand && stand.ich ? stand.ich.rolle : null; }
  function darf(praefix) { return (RECHTE[praefix] || []).indexOf(rolle()) >= 0; }
  const TABS = [
    ['teilnehmer', 'Teilnehmer', ['orga']], ['checkin', 'Check-In', ['orga']], ['belegung', 'Belegung', ['orga']],
    ['zelte', 'Zelte und Gruppen', ['orga']], ['wache', 'Wache', ['orga']], ['lvd', 'LVD', ['orga']], ['todo', 'Todo', ['orga']],
    ['bierkasse', 'Bierkasse', ['orga', 'bierkasse', 'pruefung']], ['kueche', 'Küche', ['orga', 'kueche', 'pruefung']],
    ['kasse', 'Kassenbuch', ['orga', 'pruefung']], ['mehr', 'Mehr', ['orga', 'bierkasse', 'kueche', 'pruefung']]
  ];
  function erlaubteTabs() { return TABS.filter((t) => t[2].indexOf(rolle()) >= 0); }

  // ---------------------------------------------------------------------------
  // Ansicht = Stand vom Server + Eingaben, die noch warten
  // ---------------------------------------------------------------------------
  function ansicht() {
    if (!stand) return null;
    const a = JSON.parse(JSON.stringify(stand));
    warte.forEach((v) => R.anwenden(a, v));
    return a;
  }

  function vorgang(art, daten, still) {
    if (!schluessel) { zeichne(); return null; } // Link gesperrt: nichts mehr annehmen
    const v = Object.assign({ id: neueId(), zeit: jetztIso(), art: art }, daten);
    warte.push(v);
    if (!schreib(SP.warte, warte)) {
      warte.pop();
      toast('Der Speicher auf dem Handy ist voll. Bitte mit Netz erst senden.');
      return null;
    }
    if (!still) zeichne();
    senden();
    return v;
  }

  // ---------------------------------------------------------------------------
  // Netz
  // ---------------------------------------------------------------------------
  async function post(daten, ms) {
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const t = setTimeout(() => ctrl && ctrl.abort(), ms || 30000);
    try {
      const r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(daten), signal: ctrl ? ctrl.signal : undefined });
      return await r.json();
    } finally { clearTimeout(t); }
  }

  function paket() {
    // Fotos einzeln, sonst bis zu 20 Eingaben auf einmal
    const erstes = warte[0];
    if (erstes && erstes.foto) return [erstes];
    const p = [];
    for (const v of warte) { if (v.foto || p.length >= 20) break; p.push(v); }
    return p;
  }

  async function senden() {
    if (!API || !schluessel || netz.laeuft) return;
    netz.laeuft = true; zeigeNetz();
    try {
      let runden = 0;
      do {
        const p = paket();
        const r = await post({ typ: 'orga', k: schluessel, op: p.length ? 'schreibe' : 'lade', vorgaenge: p });
        if (r && r.zugang === false) { abgemeldet(r.fehler); return; }
        if (!r || !r.ok) throw new Error((r && r.fehler) || 'Antwort fehlt');
        const erledigt = r.erledigt || [], fehler = r.fehler || {};
        Object.keys(fehler).forEach((id) => {
          const v = warte.find((x) => x.id === id);
          meldungen.push('Nicht gespeichert' + (v ? ' (' + beschreibe(v) + ')' : '') + ': ' + fehler[id]);
        });
        warte = warte.filter((v) => erledigt.indexOf(v.id) < 0 && !fehler[v.id]);
        delete r.erledigt; delete r.fehler;
        stand = r; schreib(SP.stand, fuerHandy(stand)); schreib(SP.warte, warte);
        netz.zuletzt = new Date(); netz.fehler = '';
        runden++;
      } while (warte.length && runden < 10);
    } catch (e) {
      netz.fehler = navigator.onLine === false ? 'Kein Netz' : 'Keine Verbindung';
    } finally {
      netz.laeuft = false;
      hintergrundZeichnen();
    }
  }

  function beschreibe(v) {
    const t = { 'bk.einzahlung': 'Einzahlung ' + (v.name || ''), 'ku.buchung': (v.kart || 'Küche') + ' ' + euro(v.betrag), 'tn.setze': v.feld, 'tn.nachtragen': 'Nachtragen ' + (v.vorname || '') };
    return t[v.art] || v.art;
  }

  function zeigeNetz() {
    if (!statusEl) return;
    statusEl.className = 'netz';
    if (!API) { statusEl.textContent = 'Nicht verbunden'; statusEl.classList.add('rot'); return; }
    if (warte.length) {
      statusEl.textContent = warte.length + (warte.length === 1 ? ' Eingabe wartet' : ' Eingaben warten') + (netz.laeuft ? ', wird gesendet …' : ' auf Netz');
      statusEl.classList.add('gelb');
    } else if (netz.laeuft) {
      statusEl.textContent = 'Wird aktualisiert …';
    } else if (netz.fehler) {
      statusEl.textContent = netz.fehler + ', Stand ' + (stand && stand.zeit ? stand.zeit.slice(11) : '–');
      statusEl.classList.add('gelb');
    } else {
      statusEl.textContent = 'Alles gespeichert' + (stand && stand.zeit ? ', Stand ' + stand.zeit.slice(11) : '');
      statusEl.classList.add('gruen');
    }
  }

  let gesperrt = '';
  let gesperrtVerworfen = 0;
  function abgemeldet(text) {
    // Gesperrter oder ungültiger Link: alles von diesem Handy entfernen, auch noch nicht gesendete Eingaben
    [SP.k, SP.stand, SP.warte].forEach((k) => localStorage.removeItem(k));
    gesperrtVerworfen = warte.length;
    schluessel = null; stand = null; warte = [];
    gesperrt = text || 'Dieser Link gilt nicht (mehr).';
  }

  // ---------------------------------------------------------------------------
  // Zeichnen
  // ---------------------------------------------------------------------------
  // Antworten vom Server zeichnen die Seite nicht neu, solange jemand in einem Feld tippt, das noch nicht
  // gespeichert ist, oder gerade den Finger auf dem Bildschirm hat. Sonst würde das Feld oder der Knopf unter dem
  // Finger ersetzt. Nachgeholt wird, sobald das Feld verlassen oder der Finger gehoben ist.
  let zeichnenOffen = false, zeichnenTimer = null, gedruecktSeit = 0;
  const gedrueckt = () => gedruecktSeit > 0 && Date.now() - gedruecktSeit < 5000;
  function tipptGerade() {
    const el = document.activeElement;
    return !!(el && el.id && app.contains(el) && /^(INPUT|TEXTAREA)$/.test(el.tagName) && E[el.id] !== undefined);
  }
  function hintergrundZeichnen() {
    if (schluessel && (tipptGerade() || gedrueckt())) { zeichnenOffen = true; zeigeNetz(); return; }
    zeichne();
  }
  function nachholen() {
    if (!zeichnenOffen) return;
    clearTimeout(zeichnenTimer);
    zeichnenTimer = setTimeout(() => { if (zeichnenOffen && !tipptGerade() && !gedrueckt()) zeichne(); }, 400);
  }
  document.addEventListener('focusout', nachholen, true);
  document.addEventListener('pointerdown', () => { gedruecktSeit = Date.now(); }, true);
  ['pointerup', 'pointercancel'].forEach((t) => document.addEventListener(t, () => { gedruecktSeit = 0; nachholen(); }, true));

  function zeichne() {
    zeichnenOffen = false; clearTimeout(zeichnenTimer);
    zeigeNetz();
    if (!schluessel) {
      app.replaceChildren(h('div', { klasse: 'karte' }, gesperrt ? [h('h1', { text: 'Kein Zugang' }), h('p', { text: gesperrt }),
        gesperrtVerworfen ? hinweis(gesperrtVerworfen + (gesperrtVerworfen === 1 ? ' Eingabe war noch nicht gesendet und wurde' : ' Eingaben waren noch nicht gesendet und wurden') + ' mit dem Link vom Handy gelöscht. Bitte Sebastian Graf oder Simon Schießl sagen, was fehlt.', 'fehler') : null]
        : [h('h1', { text: 'Orga' }), h('p', { text: 'Bitte den persönlichen Link öffnen, den du von Sebastian Graf oder Simon Schießl bekommen hast.' })]));
      return;
    }
    if (!API) { app.replaceChildren(hinweis('Die Seite ist noch nicht mit der Tabelle verbunden (konfig.js).', 'fehler')); return; }
    const a = ansicht();
    if (!a) { app.replaceChildren(h('p', { klasse: 'laden', text: netz.fehler ? 'Keine Verbindung. Beim ersten Öffnen braucht die Seite einmal Netz.' : 'Wird geladen …' })); return; }

    // Fokus merken, damit Tippen nicht unterbrochen wird
    const fokus = document.activeElement && document.activeElement.id && app.contains(document.activeElement) ? { id: document.activeElement.id, a: document.activeElement.selectionStart, b: document.activeElement.selectionEnd } : null;
    const scroll = window.scrollY;

    const tabs = erlaubteTabs();
    const gewuenscht = (location.hash || '').slice(1) || tab || lies(SP.tab, null) || (BEREICH === 'orga' ? 'teilnehmer' : BEREICH);
    tab = tabs.some((t) => t[0] === gewuenscht) ? gewuenscht : tabs[0][0];
    schreib(SP.tab, tab);

    const nav = h('nav', { klasse: 'reiter', 'aria-label': 'Bereiche' }, tabs.length > 1 ? tabs.map((t) => h('a', { href: '#' + t[0], klasse: t[0] === tab ? 'aktiv' : '', 'aria-current': t[0] === tab ? 'page' : null, text: t[1] })) : []);
    const kopf = h('div', { klasse: 'appkopf' }, [h('p', { klasse: 'wer' }, [h('b', { text: a.aktion.name }), ' · ' + a.ich.name + (rolle() === 'pruefung' ? ' (nur lesen)' : '')]), nav]);
    const inhalt = h('div', { klasse: 'reiterinhalt' });
    const msg = meldungen.length ? h('div', { klasse: 'meldungen' }, meldungen.map((t) => hinweis(t, 'fehler')).concat([knopf('Gelesen', () => { meldungen = []; zeichne(); }, 'leer klein')])) : null;
    ({ teilnehmer, checkin, belegung, zelte, wache, lvd, todo, bierkasse, kueche, kasse, mehr })[tab](a, inhalt);
    app.replaceChildren(kopf, msg || '', inhalt);

    if (fokus) {
      const f = document.getElementById(fokus.id);
      if (f) { f.focus({ preventScroll: true }); try { if (fokus.a !== null) f.setSelectionRange(fokus.a, fokus.b); } catch (e) { /* select */ } }
    }
    window.scrollTo(0, scroll);
  }

  window.addEventListener('hashchange', () => { if ((location.hash || '').length > 1) { tab = location.hash.slice(1); window.scrollTo(0, 0); zeichne(); } });

  // ---------------------------------------------------------------------------
  // Teilnehmer
  // ---------------------------------------------------------------------------
  const STUFEN = ['', 'Biber', 'Wölflinge', 'Jungpfadfinder', 'Pfadfinder', 'Rover', 'Leiter'];
  function teilnehmer(a, el) {
    const tn = a.teilnehmer || [];
    const aktiv = tn.filter((t) => t.status === 'angemeldet');
    const offenSumme = R.r2(aktiv.reduce((s, t) => s + Math.max(0, R.offen(t)), 0));
    el.append(h('p', { klasse: 'zahlen' }, [
      h('span', {}, [h('b', { text: aktiv.filter((t) => t.kind).length }), ' Kinder']),
      h('span', {}, [h('b', { text: aktiv.filter((t) => !t.kind).length }), ' Leiter']),
      h('span', {}, [h('b', { text: tn.filter((t) => t.status === 'Warteliste').length }), ' Warteliste']),
      h('span', {}, [h('b', { text: euro(offenSumme) }), ' offen'])
    ]));

    const suche = feld('tn_suche', { type: 'search', placeholder: 'Name suchen', 'aria-label': 'Name suchen', autocomplete: 'off' });
    const filter = auswahl('tn_filter', [['alle', 'Alle'], ['kinder', 'Kinder'], ['leiter', 'Leiter'], ['offen', 'Noch nicht bezahlt'], ['warteliste', 'Warteliste'], ['abgesagt', 'Abgesagt'], ['ohnezelt', 'Ohne Zelt'], ['hinweis', 'Mit Gesundheitshinweis'], ['keinefotos', 'Keine Fotos']], { 'aria-label': 'Filter' });
    const listeEl = h('div', { klasse: 'liste' });
    const zeigeListe = () => {
      const q = (E.tn_suche || '').trim().toLowerCase(), f = E.tn_filter || 'alle';
      const sicht = tn.filter((t) => {
        if (q && t.name.toLowerCase().indexOf(q) < 0) return false;
        if (f === 'alle') return t.status !== 'abgesagt';
        if (f === 'kinder') return t.kind && t.status !== 'abgesagt';
        if (f === 'leiter') return !t.kind && t.status !== 'abgesagt';
        if (f === 'offen') return R.offen(t) > 0;
        if (f === 'warteliste') return t.status === 'Warteliste';
        if (f === 'abgesagt') return t.status === 'abgesagt';
        if (f === 'ohnezelt') return t.status === 'angemeldet' && !t.zelt;
        if (f === 'hinweis') return t.hinweis && t.status !== 'abgesagt';
        if (f === 'keinefotos') return keineFotos(t) && t.status !== 'abgesagt';
        return true;
      }).sort((x, y) => (x.nachname + x.vorname).localeCompare(y.nachname + y.vorname, 'de'));
      listeEl.replaceChildren(...(sicht.length ? sicht.map(tnKarte) : [h('p', { klasse: 'nichts', text: 'Niemand gefunden.' })]));
    };
    suche.addEventListener('input', zeigeListe);
    filter.addEventListener('change', zeigeListe);
    zeigeListe();
    el.append(h('div', { klasse: 'suchzeile' }, [suche, filter]), listeEl, liste(zeltNamen(a), 'zelte_liste'), nachtragenForm(a));
  }

  function keineFotos(t) { return t.fotos === 'nein' || t.fotosIntern === 'nein'; }
  function fotoText(t) {
    if (t.fotos === 'nein' && t.fotosIntern === 'nein') return 'gar keine Fotos';
    if (t.fotosIntern === 'nein') return 'nicht in den Fotospeicher';
    if (t.fotos === 'nein') return 'nicht für Werbung';
    return t.fotos || t.fotosIntern ? 'ja' : '';
  }
  function zeltNamen(a) { return Array.from(new Set((a.teilnehmer || []).map((t) => t.zelt).filter(Boolean))).sort((x, y) => x.localeCompare(y, 'de')); }

  function bezahltChip(t) {
    if (t.status === 'Warteliste') return h('span', { klasse: 'chip grau', text: 'Warteliste' });
    if (t.status === 'abgesagt') return h('span', { klasse: 'chip grau', text: 'abgesagt' });
    const o = R.offen(t);
    if (o > 0) return h('span', { klasse: 'chip rot', text: 'offen ' + euro(o) });
    if (o < 0) return h('span', { klasse: 'chip gelb', text: euro(-o) + ' zu viel' });
    return h('span', { klasse: 'chip gruen', text: 'bezahlt' });
  }

  function tnKarte(t) {
    const id = 'tn_' + t.nr;
    const offen = offeneKarten.has(t.nr);
    const d = h('details', { klasse: 'person', open: offen || null }, [
      h('summary', {}, [
        h('span', { klasse: 'name' }, [h('b', { text: t.name }), h('small', { text: [t.kind ? (t.alter ? t.alter + ' Jahre' : 'Kind') : 'Leiter', t.stufe, t.zelt ? 'Zelt ' + t.zelt : '', t.wartet ? 'wird gespeichert' : ''].filter(Boolean).join(' · ') })]),
        h('span', { klasse: 'chips' }, [t.hinweis ? h('span', { klasse: 'chip blau', text: 'Hinweis', title: 'Gesundheits- oder Essenshinweis, steht in der Notfallliste' }) : null, keineFotos(t) ? h('span', { klasse: 'chip gelb', text: 'keine Fotos', title: fotoText(t) }) : null, bezahltChip(t)])
      ])
    ]);
    d.addEventListener('toggle', () => { if (d.open) offeneKarten.add(t.nr); else offeneKarten.delete(t.nr); });
    if (!t.wartet && darf('tn.')) {
      const set = (feldName, wert) => vorgang('tn.setze', { nr: t.nr, cid: t.cid, feld: feldName, wert: wert });
      const soll = Number(t.betragSoll) || 0;
      const zahlKnoepfe = t.status === 'angemeldet' && R.offen(t) > 0 ? h('div', { klasse: 'knopfreihe' }, [
        knopf('Bar bezahlt (' + euro(soll) + ')', () => { set('Bezahlt Ist', soll); set('Bezahlt wie', 'bar'); toast(t.name + ': bar bezahlt'); }, 'gruen'),
        knopf('Überwiesen', () => { set('Bezahlt Ist', soll); set('Bezahlt wie', 'Überweisung'); toast(t.name + ': Überweisung eingetragen'); }, 'leer')
      ]) : null;
      const f = {
        soll: feld(id + '_soll', { type: 'text', inputmode: 'decimal', value: t.betragSoll === null || t.betragSoll === undefined ? '' : String(t.betragSoll).replace('.', ',') }),
        ist: feld(id + '_ist', { type: 'text', inputmode: 'decimal', value: t.bezahltIst === null || t.bezahltIst === undefined ? '' : String(t.bezahltIst).replace('.', ',') }),
        wie: auswahl(id + '_wie', [['', '–'], 'bar', 'Überweisung'], { value: t.bezahltWie || '' }),
        status: auswahl(id + '_status', ['angemeldet', 'Warteliste', 'abgesagt']),
        stufe: auswahl(id + '_stufe', STUFEN.map((s) => [s, s || '–'])),
        gruppe: feld(id + '_gruppe', { value: t.gruppe || '' }),
        zelt: feld(id + '_zelt', { value: t.zelt || '', list: 'zelte_liste' }),
        notiz: feld(id + '_notiz', { tag: 'textarea', rows: 2, value: t.notiz || '' })
      };
      if (E[id + '_status'] === undefined) f.status.value = t.status;
      if (E[id + '_stufe'] === undefined) f.stufe.value = t.stufe || '';
      if (E[id + '_wie'] === undefined) f.wie.value = t.bezahltWie || '';
      const speichern = () => {
        const alt = { 'Betrag Soll': t.betragSoll === null ? '' : String(t.betragSoll), 'Bezahlt Ist': t.bezahltIst === null ? '' : String(t.bezahltIst), 'Bezahlt wie': t.bezahltWie || '', Status: t.status, Stufe: t.stufe || '', Gruppe: t.gruppe || '', Zelt: t.zelt || '', 'Orga-Notiz': t.notiz || '' };
        const neu = { 'Betrag Soll': f.soll.value.trim().replace(',', '.'), 'Bezahlt Ist': f.ist.value.trim().replace(',', '.'), 'Bezahlt wie': f.wie.value, Status: f.status.value, Stufe: f.stufe.value, Gruppe: f.gruppe.value.trim(), Zelt: f.zelt.value.trim(), 'Orga-Notiz': f.notiz.value.trim() };
        for (const k of ['Betrag Soll', 'Bezahlt Ist']) if (neu[k] !== '' && zahl(neu[k]) === null) { toast(k + ': bitte eine Zahl eingeben'); return; }
        let n = 0;
        Object.keys(neu).forEach((k) => { if (String(neu[k]) !== String(alt[k])) { warte.push({ id: neueId(), zeit: jetztIso(), art: 'tn.setze', nr: t.nr, cid: t.cid, feld: k, wert: neu[k] }); n++; } });
        Object.keys(E).forEach((k) => { if (k.indexOf(id + '_') === 0) delete E[k]; });
        if (!n) { toast('Nichts geändert'); return; }
        schreib(SP.warte, warte); toast('Gespeichert'); zeichne(); senden();
      };
      d.append(h('div', { klasse: 'detail' }, [
        h('dl', { klasse: 'fakten' }, [
          t.eltern ? [h('dt', { text: 'Eltern' }), h('dd', { text: t.eltern })] : null,
          t.telefon ? [h('dt', { text: 'Telefon' }), h('dd', {}, h('a', { href: 'tel:' + t.telefon.replace(/[^\d+]/g, ''), text: t.telefon }))] : null,
          [h('dt', { text: 'Anmeldung' }), h('dd', { text: t.nr + ' · ' + t.formular + (t.eingang ? ' · ' + tagText(t.eingang, true) : '') })],
          !t.kind && t.tage && t.tage.length ? [h('dt', { text: 'Tage' }), h('dd', { text: t.tage.map((x) => tagText(x, true)).join(', ') })] : null,
          t.mitglied ? [h('dt', { text: 'Mitglied' }), h('dd', { text: t.mitglied })] : null,
          [h('dt', { text: 'Essen' }), h('dd', { text: t.vegetarisch ? 'vegetarisch' : 'normal' })],
          t.schwimmer ? [h('dt', { text: 'Schwimmer' }), h('dd', { text: t.schwimmer })] : null,
          fotoText(t) ? [h('dt', { text: 'Fotos' }), h('dd', { klasse: keineFotos(t) ? 'rot' : '', text: fotoText(t) })] : null,
          t.eingecheckt ? [h('dt', { text: 'Check-In' }), h('dd', { text: t.eingecheckt })] : null
        ].flat().filter(Boolean)),
        zahlKnoepfe,
        h('div', { klasse: 'raster2' }, [
          beschriftet('Betrag soll (€)', f.soll), beschriftet('Bezahlt (€)', f.ist), beschriftet('Bezahlt wie', f.wie), beschriftet('Status', f.status),
          beschriftet('Stufe', f.stufe), beschriftet('Gruppe', f.gruppe), beschriftet('Zelt', f.zelt)
        ]),
        beschriftet('Notiz für die Orga', f.notiz),
        knopf('Änderungen speichern', speichern, 'breit')
      ]));
    }
    return d;
  }

  function nachtragenForm(a) {
    if (!darf('tn.')) return null;
    const istLeiter = E.nt_art === 'leiter';
    const tage = a.aktion.tage || [];
    const tageEl = istLeiter ? h('fieldset', { klasse: 'tage' }, [h('legend', { text: 'Tage' })].concat(tage.map((t) => {
      const cb = h('input', { type: 'checkbox', value: t.iso, checked: (E.nt_tage || []).indexOf(t.iso) >= 0 });
      cb.addEventListener('change', () => { const s = new Set(E.nt_tage || []); cb.checked ? s.add(t.iso) : s.delete(t.iso); E.nt_tage = Array.from(s); });
      return h('label', { klasse: 'tag' + (t.vorlager ? ' vorlager' : '') }, [cb, t.text]);
    }))) : null;
    const art = auswahl('nt_art', [['kind', 'Kind'], ['leiter', 'Leiter oder Rover']]);
    art.addEventListener('change', zeichne);
    return h('details', { klasse: 'karte nachtragen', open: E.nt_offen || null, ontoggle: (e) => { E.nt_offen = e.target.open; } }, [
      h('summary', { text: 'Papier- oder Telefon-Anmeldung nachtragen' }),
      h('p', { klasse: 'klein', text: 'Nur Name ist Pflicht. Die Anmeldung bekommt die Notiz "Angaben noch offen". Gesundheitsangaben bitte auf Papier zur Notfallmappe legen.' }),
      h('div', { klasse: 'raster2' }, [
        beschriftet('Wer', art),
        istLeiter ? null : beschriftet('Mitglied oder Gast', auswahl('nt_mitglied', ['Mitglied', 'Gast'])),
        beschriftet('Vorname', feld('nt_vorname', { autocomplete: 'off' })), beschriftet('Nachname', feld('nt_nachname', { autocomplete: 'off' })),
        istLeiter ? null : beschriftet('Geburtsdatum', feld('nt_geb', { type: 'date' })),
        beschriftet('Telefon', feld('nt_tel', { type: 'tel', autocomplete: 'off' }))
      ]),
      tageEl,
      beschriftet('Notiz', feld('nt_notiz', { tag: 'textarea', rows: 2 })),
      knopf('Nachtragen', () => {
        const vn = (E.nt_vorname || '').trim(), nn = (E.nt_nachname || '').trim();
        if (!vn || !nn) { toast('Bitte Vor- und Nachname eintragen'); return; }
        vorgang('tn.nachtragen', { formular: istLeiter ? 'leiter' : 'kind', vorname: vn, nachname: nn, geburtsdatum: istLeiter ? '' : (E.nt_geb || ''), telefon: (E.nt_tel || '').trim(), mitglied: E.nt_mitglied || 'Mitglied', tage: istLeiter ? (E.nt_tage || []) : [], notiz: (E.nt_notiz || '').trim() }, true);
        ['nt_vorname', 'nt_nachname', 'nt_geb', 'nt_tel', 'nt_notiz', 'nt_tage'].forEach((k) => delete E[k]);
        toast(vn + ' ' + nn + ' nachgetragen');
        zeichne();
      }, 'breit')
    ]);
  }

  // ---------------------------------------------------------------------------
  // Check-In am Anreisetag
  // ---------------------------------------------------------------------------
  function checkin(a, el) {
    const kinder = (a.teilnehmer || []).filter((t) => t.kind && t.status === 'angemeldet').sort((x, y) => (x.nachname + x.vorname).localeCompare(y.nachname + y.vorname, 'de'));
    const da = kinder.filter((t) => t.eingecheckt).length;
    el.append(h('p', { klasse: 'zahlen gross' }, [h('span', {}, [h('b', { text: da }), ' von ' + kinder.length + ' Kindern da'])]));
    el.append(h('p', { klasse: 'klein', text: 'Antippen, wenn das Kind da ist. Rot heißt noch nicht da. Nochmal tippen nimmt den Haken wieder weg.' }));
    const suche = feld('ci_suche', { type: 'search', placeholder: 'Name suchen', 'aria-label': 'Name suchen', autocomplete: 'off' });
    const listeEl = h('div', { klasse: 'checkliste' });
    const zeige = () => {
      const q = (E.ci_suche || '').trim().toLowerCase();
      listeEl.replaceChildren(...kinder.filter((t) => !q || t.name.toLowerCase().indexOf(q) >= 0).map((t) => {
        const o = R.offen(t);
        return h('div', { klasse: 'checkzeile' }, [
          h('button', { type: 'button', klasse: 'check ' + (t.eingecheckt ? 'da' : 'fehlt'), 'aria-pressed': t.eingecheckt ? 'true' : 'false',
            onclick: () => vorgang('tn.setze', { nr: t.nr, cid: t.cid, feld: 'Eingecheckt', wert: !t.eingecheckt }) }, [
            h('b', { text: t.name }), h('small', { text: t.eingecheckt ? 'da ' + t.eingecheckt : 'noch nicht da' })
          ]),
          o > 0 ? knopf(euro(o) + ' bar', () => { vorgang('tn.setze', { nr: t.nr, cid: t.cid, feld: 'Bezahlt Ist', wert: Number(t.betragSoll) || 0 }, true); vorgang('tn.setze', { nr: t.nr, cid: t.cid, feld: 'Bezahlt wie', wert: 'bar' }); toast(t.name + ': bar bezahlt'); }, 'klein rotrand', { title: 'Noch offen, jetzt bar bezahlt' }) : null,
          t.hinweis ? h('span', { klasse: 'chip blau', text: 'Hinweis' }) : null
        ]);
      }));
    };
    suche.addEventListener('input', zeige);
    zeige();
    el.append(suche, listeEl);
  }

  // ---------------------------------------------------------------------------
  // Belegung je Tag
  // ---------------------------------------------------------------------------
  function belegungTabelle(a) {
    return h('table', { klasse: 'tabelle' }, [
      h('thead', {}, h('tr', {}, ['Tag', 'Kinder', 'Leiter', 'Gesamt', 'vegetarisch', 'mit Hinweis'].map((x) => h('th', { text: x })))),
      h('tbody', {}, (a.belegung || []).map((t) => h('tr', { klasse: t.vorlager ? 'vorlager' : '' }, [
        h('td', { text: t.text + (t.vorlager ? ' (Vorlager)' : '') }), h('td', { text: t.kinder }), h('td', { text: t.leiter }), h('td', {}, h('b', { text: t.gesamt })), h('td', { text: t.vegetarisch }), h('td', { text: t.mitHinweis })
      ])))
    ]);
  }
  function belegung(a, el) {
    el.append(h('p', { klasse: 'klein', text: 'Wer an welchem Tag da ist, aus den Anmeldungen. Kinder zählen an allen Lagertagen, Leiter an den Tagen, die sie angegeben haben. "Mit Hinweis" heißt: Allergie, Krankheit oder Essensbesonderheit, Details in der Notfallliste.' }));
    el.append(h('div', { klasse: 'scroll' }, belegungTabelle(a)));
    el.append(knopf('Drucken', () => drucke('Belegung je Tag', [belegungTabelle(a)]), 'leer'));
  }

  // ---------------------------------------------------------------------------
  // Zelte und Gruppen
  // ---------------------------------------------------------------------------
  function zelte(a, el) {
    const nach = E.zg_nach || 'Zelt';
    const aktiv = (a.teilnehmer || []).filter((t) => t.status === 'angemeldet');
    const art = auswahl('zg_nach', [['Zelt', 'nach Zelt'], ['Gruppe', 'nach Gruppe']], { 'aria-label': 'Ansicht' });
    art.addEventListener('change', zeichne);
    const schluessel = nach === 'Zelt' ? 'zelt' : 'gruppe';
    const gruppen = {};
    aktiv.forEach((t) => { const k = t[schluessel] || ''; (gruppen[k] = gruppen[k] || []).push(t); });
    const namen = Object.keys(gruppen).sort((x, y) => (x === '' ? 1 : y === '' ? -1 : x.localeCompare(y, 'de')));
    el.append(h('div', { klasse: 'suchzeile' }, [art, knopf(nach === 'Zelt' ? 'Zeltliste drucken' : 'Gruppenliste drucken', () => drucke(nach === 'Zelt' ? 'Zeltliste' : 'Gruppenliste', druckGruppen(gruppen, namen, nach)), 'leer')]));
    el.append(h('p', { klasse: 'klein', text: nach + ' direkt hier eintippen, es wird beim Verlassen des Feldes gespeichert.' }));
    el.append(liste(Array.from(new Set(aktiv.map((t) => t[schluessel]).filter(Boolean))), 'zg_liste'));
    namen.forEach((g) => {
      const leute = gruppen[g].sort((x, y) => (x.kind === y.kind ? 0 : x.kind ? 1 : -1) || (x.nachname + x.vorname).localeCompare(y.nachname + y.vorname, 'de'));
      el.append(h('section', { klasse: 'karte gruppe' }, [
        h('h3', { text: (g || 'Noch ohne ' + nach) + ' (' + leute.length + ')' }),
        h('div', {}, leute.map((t) => {
          const inp = merke(h('input', { klasse: 'feld klein', value: t[schluessel] || '', list: 'zg_liste', 'aria-label': nach + ' für ' + t.name, id: 'zg_' + schluessel + '_' + t.nr }));
          inp.addEventListener('change', () => { vergessen(inp); if (inp.value.trim() !== (t[schluessel] || '')) vorgang('tn.setze', { nr: t.nr, cid: t.cid, feld: nach, wert: inp.value.trim() }, true); });
          return h('div', { klasse: 'zgzeile' }, [h('span', {}, [t.name, h('small', { text: t.kind ? ' ' + (t.alter || '') + (t.stufe ? ' · ' + t.stufe : '') : ' Leiter' })]), inp]);
        }))
      ]));
    });
  }
  function druckGruppen(gruppen, namen, nach) {
    return namen.map((g) => h('div', { klasse: 'druckblock' }, [h('h2', { text: g || 'Noch ohne ' + nach }), h('ol', {}, gruppen[g].map((t) => h('li', { text: t.name + (t.kind ? (t.alter ? ', ' + t.alter + ' J.' : '') : ', Leiter') })))]));
  }

  // ---------------------------------------------------------------------------
  // Wache und LVD
  // ---------------------------------------------------------------------------
  function lagerTage(a) { return (a.aktion.tage || []).filter((t) => !t.vorlager).map((t) => t.iso); }
  function naechte(a) { const l = lagerTage(a); return l.length > 1 ? l.slice(0, -1) : l; }
  function daFunktion(a) {
    const tage = {};
    (a.teilnehmer || []).forEach((t) => { if (!t.kind && t.status === 'angemeldet' && t.tage && t.tage.length) tage[t.name.toLowerCase()] = t.tage; });
    return (name, iso) => { const l = tage[String(name).toLowerCase()]; return !l || l.indexOf(iso) >= 0; };
  }
  function zeltVon(a, name) { const t = (a.teilnehmer || []).find((x) => x.name.toLowerCase() === String(name).toLowerCase()); return t && t.zelt ? t.zelt : ''; }

  // Wache und LVD machen alle angemeldeten Leiter. Wer nicht mitmacht (z. B. Küchenteam), wird abgehakt;
  // das steht dann im Blatt Personen ohne "ja". Abgesagte, Warteliste und nicht Angemeldete kommen nicht dran.
  function leute(a) {
    const m = new Map();
    (a.personen || []).forEach((p) => m.set(p.name.toLowerCase(), { name: p.name, geld: !!p.geld, wache: !!p.wache, lvd: !!p.lvd, inListe: true, leiter: false }));
    (a.teilnehmer || []).filter((t) => !t.kind && t.status === 'angemeldet').forEach((t) => {
      const k = t.name.toLowerCase();
      if (m.has(k)) m.get(k).leiter = true;
      else m.set(k, { name: t.name, geld: false, wache: true, lvd: true, inListe: false, leiter: true });
    });
    return Array.from(m.values()).sort((x, y) => x.name.localeCompare(y.name, 'de'));
  }
  function kandidaten(a) { return leute(a).filter((p) => p.leiter); }
  const hakenId = (f, name) => 'hk_' + f + '_' + Array.from(name.toLowerCase()).map((c) => c.charCodeAt(0).toString(36)).join('');
  function personSetzen(p, f, wert) {
    if (p.inListe) vorgang('person.setze', { name: p.name, feld: f, wert: wert });
    else vorgang('person.neu', { name: p.name, geld: f === 'geld' ? wert : false, wache: f === 'wache' ? wert : true, lvd: f === 'lvd' ? wert : true, feld: f });
  }
  // Auswahl vor dem Auslosen: alle Kandidaten mit Haken, abhaken wer nicht mitmacht
  function werMachtMit(a, f, titel, offen) {
    const alle = kandidaten(a), dabei = alle.filter((p) => p[f]).length, merk = 'auswahl_' + f;
    if (E[merk] === undefined) E[merk] = !!offen;
    return h('details', { klasse: 'karte auswahl-leute', open: E[merk] || null, ontoggle: (e) => { E[merk] = e.target.open; } }, [
      h('summary', { text: titel + ' (' + dabei + ' von ' + alle.length + ')' }),
      h('p', { klasse: 'klein', text: 'Alle angemeldeten Leiter sind dabei. Wer nicht mitmacht, zum Beispiel das Küchenteam, hier abhaken.' }),
      alle.length ? h('div', { klasse: 'haken-liste' }, alle.map((p) => h('label', { klasse: 'todo' }, [
        h('input', { type: 'checkbox', id: hakenId(f, p.name), checked: p[f], 'aria-label': titel + ': ' + p.name, onchange: (e) => personSetzen(p, f, e.target.checked) }),
        h('span', { text: p.name })
      ]))) : h('p', { klasse: 'nichts', text: 'Noch keine Leiter angemeldet.' })
    ]);
  }

  function wache(a, el) {
    const schichten = a.einstellungen.schichten, pro = a.einstellungen.wachePersonen;
    const leute = kandidaten(a).filter((p) => p.wache).map((p) => p.name);
    const plan = {};
    (a.wache || []).forEach((w) => { plan[w.datum + '|' + w.schicht] = w.personen; });
    el.append(h('p', { klasse: 'klein', text: pro + ' Personen je Schicht. Ausgelost wird unter allen angemeldeten Leitern, die unten angehakt sind. Wer schon oft dran war, kommt seltener. Leiter werden nur an den Tagen eingeteilt, an denen sie da sind.' }));
    el.append(werMachtMit(a, 'wache', 'Wer macht Wache?', !(a.wache || []).some((w) => w.personen.length)));
    el.append(h('div', { klasse: 'knopfreihe' }, [
      knopf('Leere Schichten auslosen', () => {
        const j = ansicht() || a; // frisch, mit dem, was gerade von Hand eingetippt wurde
        const leute = kandidaten(j).filter((p) => p.wache).map((p) => p.name);
        const neu = R.wacheAuslosen({ naechte: naechte(j), schichten, personen: leute, proSchicht: pro, wache: j.wache, da: daFunktion(j) });
        neu.forEach((w) => warte.push({ id: neueId(), zeit: jetztIso(), art: 'wa.setze', datum: w.datum, schicht: w.schicht, personen: w.personen }));
        schreib(SP.warte, warte); toast(neu.length ? neu.length + ' Schichten ausgelost' : !leute.length ? 'Niemand für Wache angehakt' : 'Keine Schicht mehr frei, die jemand übernehmen kann'); zeichne(); senden();
      }),
      knopf('Wachplan drucken', () => drucke('Wachplan', druckWache(a)), 'leer'),
      sicherKnopf('Plan leeren', () => {
        ((ansicht() || a).wache || []).forEach((w) => { if (w.personen.length) warte.push({ id: neueId(), zeit: jetztIso(), art: 'wa.setze', datum: w.datum, schicht: w.schicht, personen: [] }); });
        schreib(SP.warte, warte); zeichne(); senden();
      }, 'leer')
    ]));
    if (!leute.length) el.append(hinweis('Noch niemand für Wache angehakt.', 'fehler'));
    el.append(liste(leute, 'wa_leute'));
    naechte(a).forEach((iso) => {
      el.append(h('section', { klasse: 'karte nacht' }, [
        h('h3', { text: 'Nacht ' + tagText(iso) + ' auf ' + tagText(naechsterTag(iso)) }),
        h('div', {}, schichten.map((s) => {
          const wer = plan[iso + '|' + s] || [];
          const inp = merke(h('input', { klasse: 'feld', id: 'wa_' + iso + '_' + s.replace(/\W/g, ''), value: wer.join(', '), 'aria-label': 'Wache ' + s, placeholder: 'Namen mit Komma' }));
          inp.addEventListener('change', () => { vergessen(inp); vorgang('wa.setze', { datum: iso, schicht: s, personen: inp.value.split(',').map((x) => x.trim()).filter(Boolean) }, true); });
          return h('label', { klasse: 'schicht' }, [h('span', { text: s }), inp]);
        }))
      ]));
    });
    el.append(zaehlTabelle('Wer wie oft Wache hat', R.zaehleWache(a.wache), leute));
  }
  function zaehlTabelle(titel, zaehler, leute) {
    const alle = Array.from(new Set(leute.concat(Object.keys(zaehler)))).sort((x, y) => (zaehler[y] || 0) - (zaehler[x] || 0) || x.localeCompare(y, 'de'));
    return h('section', { klasse: 'karte' }, [h('h3', { text: titel }), h('table', { klasse: 'tabelle' }, h('tbody', {}, alle.map((n) => h('tr', {}, [h('td', { text: n }), h('td', { text: zaehler[n] || 0 })]))))]);
  }
  function druckWache(a) {
    const plan = {};
    (a.wache || []).forEach((w) => { plan[w.datum + '|' + w.schicht] = w.personen; });
    return naechte(a).map((iso) => h('div', { klasse: 'druckblock' }, [
      h('h2', { text: 'Nacht ' + tagText(iso) + ' auf ' + tagText(naechsterTag(iso)) }),
      h('table', { klasse: 'tabelle' }, [h('thead', {}, h('tr', {}, [h('th', { text: 'Schicht' }), h('th', { text: 'Wer (Zelt)' })])),
        h('tbody', {}, a.einstellungen.schichten.map((s) => h('tr', {}, [h('td', { text: s }), h('td', { text: (plan[iso + '|' + s] || []).map((n) => n + (zeltVon(a, n) ? ' (' + zeltVon(a, n) + ')' : '')).join(', ') || '' })])))])
    ]));
  }

  function lvd(a, el) {
    const leute = kandidaten(a).filter((p) => p.lvd).map((p) => p.name);
    const plan = {};
    (a.lvd || []).forEach((l) => { plan[l.datum] = l.person; });
    el.append(h('p', { klasse: 'klein', text: 'Lager vom Dienst: eine Person je Tag, nie zwei Tage hintereinander. Ausgelost wird unter allen angemeldeten Leitern, die unten angehakt sind.' }));
    el.append(werMachtMit(a, 'lvd', 'Wer macht LVD?', !(a.lvd || []).some((l) => l.person)));
    el.append(h('div', { klasse: 'knopfreihe' }, [
      knopf('Leere Tage auslosen', () => {
        const j = ansicht() || a; // frisch, mit dem, was gerade von Hand eingetippt wurde
        const leute = kandidaten(j).filter((p) => p.lvd).map((p) => p.name);
        const neu = R.lvdAuslosen({ tage: lagerTage(j), personen: leute, lvd: j.lvd, da: daFunktion(j) });
        neu.forEach((l) => warte.push({ id: neueId(), zeit: jetztIso(), art: 'lvd.setze', datum: l.datum, person: l.person }));
        schreib(SP.warte, warte); toast(neu.length ? neu.length + ' Tage ausgelost' : !leute.length ? 'Niemand für LVD angehakt' : 'Kein Tag mehr frei, den jemand übernehmen kann'); zeichne(); senden();
      }),
      knopf('LVD-Blatt drucken', () => drucke('Lager vom Dienst', druckLvd(a)), 'leer')
    ]));
    if (!leute.length) el.append(hinweis('Noch niemand für LVD angehakt.', 'fehler'));
    el.append(liste(leute, 'lvd_leute'));
    el.append(h('section', { klasse: 'karte' }, lagerTage(a).map((iso) => {
      const inp = merke(h('input', { klasse: 'feld', id: 'lvd_' + iso, value: plan[iso] || '', list: 'lvd_leute', 'aria-label': 'LVD ' + tagText(iso) }));
      inp.addEventListener('change', () => { vergessen(inp); vorgang('lvd.setze', { datum: iso, person: inp.value.trim() }, true); });
      return h('label', { klasse: 'schicht' }, [h('span', { text: tagText(iso) }), inp]);
    })));
    el.append(zaehlTabelle('Wer wie oft LVD hat', R.zaehleLvd(a.lvd), leute));
  }
  function druckLvd(a) {
    const plan = {};
    (a.lvd || []).forEach((l) => { plan[l.datum] = l.person; });
    const auf = a.lvdAufgaben || [];
    const gruppe = (art) => auf.filter((x) => x.art === art).map((x) => x.text);
    return [
      h('table', { klasse: 'tabelle' }, h('tbody', {}, lagerTage(a).map((iso) => h('tr', {}, [h('td', { text: tagText(iso) }), h('td', { text: plan[iso] || '' })])))),
      h('div', { klasse: 'druckblock' }, [h('h2', { text: 'Dresscode' }), h('p', { text: gruppe('Dresscode').join(', ') })]),
      h('div', { klasse: 'druckblock' }, [h('h2', { text: 'Zeiten' }), h('ul', {}, gruppe('Zeit').map((x) => h('li', { text: x })))]),
      h('div', { klasse: 'druckblock' }, [h('h2', { text: 'Aufgaben' }), h('ul', { klasse: 'haken' }, gruppe('Aufgabe').map((x) => h('li', { text: x })))])
    ];
  }

  // ---------------------------------------------------------------------------
  // Todo
  // ---------------------------------------------------------------------------
  function todo(a, el) {
    const wer = (a.personen || []).map((p) => p.name);
    el.append(h('div', { klasse: 'karte' }, [
      beschriftet('Was ist zu tun?', feld('td_text', { autocomplete: 'off' })),
      h('div', { klasse: 'raster2' }, [beschriftet('Wer', auswahl('td_wer', [['', 'offen']].concat(wer))), h('div', { klasse: 'zeile ende' }, knopf('Hinzufügen', () => {
        const t = (E.td_text || '').trim();
        if (!t) { toast('Bitte eintragen, was zu tun ist'); return; }
        vorgang('todo.neu', { text: t, wer: E.td_wer || '' }, true); delete E.td_text; zeichne();
      }, 'breit'))])
    ]));
    const offen = (a.todo || []).filter((t) => !t.erledigt), fertig = (a.todo || []).filter((t) => t.erledigt);
    const zeile = (t) => {
      const cb = h('input', { type: 'checkbox', checked: t.erledigt, disabled: t.wartet && !t.erledigt ? null : null });
      cb.addEventListener('change', () => vorgang('todo.erledigt', { tid: t.id, erledigt: cb.checked }));
      return h('label', { klasse: 'todo' + (t.erledigt ? ' erledigt' : '') }, [cb, h('span', {}, [t.text, t.wer ? h('small', { text: ' · ' + t.wer }) : null])]);
    };
    const filterWer = auswahl('td_filter', [['', 'Alle']].concat(wer), { 'aria-label': 'Nur von' });
    filterWer.addEventListener('change', zeichne);
    const f = E.td_filter || '';
    el.append(h('div', { klasse: 'suchzeile' }, [h('h3', { text: 'Offen (' + offen.length + ')' }), filterWer]));
    el.append(h('div', { klasse: 'karte' }, offen.filter((t) => !f || t.wer === f || !t.wer).map(zeile).concat(offen.length ? [] : [h('p', { klasse: 'nichts', text: 'Nichts offen.' })])));
    if (fertig.length) el.append(h('details', { klasse: 'karte', open: E.td_fertig_offen || null, ontoggle: (e) => { E.td_fertig_offen = e.target.open; } }, [h('summary', { text: 'Erledigt (' + fertig.length + ')' })].concat(fertig.map(zeile))));
  }

  // ---------------------------------------------------------------------------
  // Bierkasse
  // ---------------------------------------------------------------------------
  // Namenssuche: "si" findet Simon Weiß und Simon Schießl, "we" nur Simon Weiß, "simon sch" nur Simon Schießl.
  // Jedes getippte Wort muss der Anfang eines Namensteils sein; Groß/klein, ß/ss und Umlaute egal.
  function namePlain(t) { return String(t || '').toLowerCase().replace(/ß/g, 'ss').replace(/ae/g, 'a').replace(/oe/g, 'o').replace(/ue/g, 'u').normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }
  function namenTreffer(namen, eingabe) {
    const teile = namePlain(eingabe).split(/[\s,-]+/).filter(Boolean);
    if (!teile.length) return [];
    return namen.filter((n) => {
      const woerter = namePlain(n).split(/[\s-]+/);
      return teile.every((t) => woerter.some((w) => w.startsWith(t)));
    });
  }
  // Getippter Name, der (bis auf Groß/klein und ß) einem bekannten entspricht, wird in dessen Schreibweise gespeichert.
  function bekannterName(namen, eingabe) {
    const t = String(eingabe || '').trim().replace(/\s+/g, ' ');
    return namen.find((n) => namePlain(n) === namePlain(t)) || t;
  }
  // Aufklappliste unter dem Namensfeld, wie bei einer Suche: tippen, Liste klappt auf, Namen antippen.
  let namenlisteZu = null; // schließt die gerade offene Liste, wenn man woanders hintippt (nicht beim Scrollen)
  document.addEventListener('click', (ev) => { if (namenlisteZu) namenlisteZu(ev.target); }, true);
  function namenFeld(namen) {
    const eingabe = feld('bk_name', {
      autocomplete: 'off', autocapitalize: 'words', spellcheck: 'false', enterkeyhint: 'next', placeholder: 'Name eintippen',
      role: 'combobox', 'aria-autocomplete': 'list', 'aria-expanded': 'false', 'aria-controls': 'bk_vorschlaege', 'aria-describedby': 'bk_namehinweis'
    });
    const liste = h('ul', { id: 'bk_vorschlaege', klasse: 'vorschlagliste', role: 'listbox', 'aria-label': 'Passende Namen', hidden: true });
    const hinweis = h('small', { id: 'bk_namehinweis', 'aria-live': 'polite' });
    const kombi = h('div', { klasse: 'kombi' }, [eingabe, liste]);
    let treffer = [], aktiv = -1;
    function schliessen() {
      liste.hidden = true; liste.textContent = ''; aktiv = -1;
      eingabe.setAttribute('aria-expanded', 'false'); eingabe.removeAttribute('aria-activedescendant');
    }
    function oeffnen() {
      const wert = (eingabe.value || '').trim();
      treffer = wert ? namenTreffer(namen, wert) : [];
      hinweis.textContent = wert && !treffer.length ? 'Nicht in der Liste, wird als Gast gespeichert.' : '';
      schliessen();
      if (!treffer.length || (treffer.length === 1 && namePlain(treffer[0]) === namePlain(wert))) return;
      treffer.slice(0, 30).forEach((n, i) => {
        const li = h('li', { id: 'bk_v' + i, role: 'option', klasse: 'vorschlag', 'aria-selected': 'false' }, n);
        li.addEventListener('mousedown', (ev) => ev.preventDefault()); // Feld behält den Fokus bis zur Wahl
        li.addEventListener('click', () => nehmen(n, false));
        liste.append(li);
      });
      liste.hidden = false; eingabe.setAttribute('aria-expanded', 'true');
      namenlisteZu = (ziel) => { if (!kombi.isConnected || !kombi.contains(ziel)) { schliessen(); namenlisteZu = null; } };
    }
    function markieren(i) {
      const lis = liste.querySelectorAll('li'); if (!lis.length) return;
      aktiv = (i + lis.length) % lis.length;
      lis.forEach((li, k) => li.setAttribute('aria-selected', k === aktiv ? 'true' : 'false'));
      eingabe.setAttribute('aria-activedescendant', lis[aktiv].id); lis[aktiv].scrollIntoView({ block: 'nearest' });
    }
    // Mit dem Finger gewählt: Tastatur zu, damit die Betrag-Knöpfe sichtbar sind. Mit der Tastatur gewählt: Fokus bleibt im Feld.
    function nehmen(n, mitTastatur) { eingabe.value = n; E.bk_name = n; hinweis.textContent = ''; schliessen(); if (mitTastatur) eingabe.focus(); else eingabe.blur(); }
    eingabe.addEventListener('input', () => { delete E.bk_gastOk; oeffnen(); });
    eingabe.addEventListener('focus', oeffnen);
    eingabe.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== eingabe) schliessen(); }, 200));
    eingabe.addEventListener('keydown', (ev) => {
      if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') { if (liste.hidden) oeffnen(); ev.preventDefault(); markieren(aktiv + (ev.key === 'ArrowDown' ? 1 : -1)); }
      else if (ev.key === 'Escape') schliessen();
      else if (ev.key === 'Enter') {
        const wahl = aktiv >= 0 ? treffer[aktiv] : (treffer.length === 1 ? treffer[0] : null);
        if (wahl && !liste.hidden) { ev.preventDefault(); nehmen(wahl, true); }
      }
    });
    if (E.bk_name) { const t = namenTreffer(namen, E.bk_name); hinweis.textContent = t.length ? '' : 'Nicht in der Liste, wird als Gast gespeichert.'; }
    const wrap = h('div', { klasse: 'zeile namenwahl' }, [h('label', { for: 'bk_name', klasse: 'beschr', text: 'Name' }), kombi, hinweis]);
    wrap.oeffnen = oeffnen;
    return wrap;
  }

  function bierkasse(a, el) {
    const bk = a.bierkasse;
    const b = R.bierkasse(bk);
    const schreiben = darf('bk.');
    const geldLeute = (a.personen || []).filter((p) => p.geld).map((p) => p.name);
    const ichDa = geldLeute.indexOf(a.ich.name) >= 0 ? a.ich.name : '';
    if (E.bk_bei === undefined) E.bk_bei = lies(SP.bei, ichDa) || ichDa || '';

    if (schreiben) {
      const namen = Array.from(new Set((a.namen || []).concat((a.personen || []).map((p) => p.name), Object.keys(b.eingezahlt || {})))).filter(Boolean).sort((x, y) => x.localeCompare(y, 'de'));
      const nf = namenFeld(namen);
      const betragEl = feld('bk_betrag', { type: 'text', inputmode: 'decimal', placeholder: '0,00', 'aria-label': 'Betrag in Euro' });
      el.append(h('section', { klasse: 'karte schnell' }, [
        h('h2', { text: 'Einzahlung' }),
        // Name eintippen, darunter erscheinen sofort passende Namen zum Antippen: alle angemeldeten Leiter,
        // alle aus dem Blatt Personen (Mehr, Personen) und alle, die schon eingezahlt haben. Gäste tippt man ganz ein.
        nf,
        h('div', { klasse: 'zeile' }, [h('span', { klasse: 'beschr', text: 'Betrag (€)' }), h('div', { klasse: 'betraege' }, [10, 20, 30, 50].map((n) => knopf(n + ' €', () => { E.bk_betrag = String(n); betragEl.value = String(n); }, 'leer klein'))), betragEl]),
        beschriftet('Geld ist bei', auswahl('bk_bei', [['', 'bitte wählen']].concat(geldLeute))),
        knopf('Einzahlung speichern', () => {
          const name = bekannterName(namen, E.bk_name), betrag = zahl(E.bk_betrag), bei = E.bk_bei || '';
          if (!name) { toast('Name fehlt'); return; }
          // "we" getippt und nicht angetippt: nicht still als Person "we" speichern. Ein Gast, dessen Name zufällig
          // zu jemandem in der Liste passt, geht mit einem zweiten Tippen auf Speichern. Ein versehentlicher
          // Doppeltipp (unter einer Sekunde) zählt nicht als zweites Tippen.
          const gastOk = String(E.bk_gastOk || '').split('|');
          if (namen.indexOf(name) < 0 && namenTreffer(namen, name).length && !(gastOk[0] === namePlain(name) && Date.now() - Number(gastOk[1]) >= 1000)) {
            E.bk_gastOk = namePlain(name) + '|' + Date.now();
            toast('Bitte den Namen in der Liste antippen. Ist es ein Gast, nochmal auf Speichern tippen.');
            nf.oeffnen();
            return;
          }
          if (!betrag || betrag <= 0) { toast('Betrag fehlt'); return; }
          if (!bei) { toast('Bitte auswählen, bei wem das Geld ist'); return; }
          schreib(SP.bei, bei);
          vorgang('bk.einzahlung', { name: name, betrag: betrag, bei: bei }, true);
          delete E.bk_name; delete E.bk_betrag; delete E.bk_gastOk;
          toast(euro(betrag) + ' von ' + name + ' gespeichert, Geld bei ' + bei);
          zeichne();
        }, 'gruen breit')
      ]));
    }

    // Überblick
    const offenListe = Object.keys(b.offenBei);
    el.append(h('section', { klasse: 'karte' }, [
      h('h2', { text: 'Geld' }),
      h('dl', { klasse: 'fakten' }, [
        h('dt', { text: 'In der Kasse (soll)' }), h('dd', {}, h('b', { text: euro(b.kasseSoll) })),
        offenListe.length ? [h('dt', { text: 'Mit Geld bei Personen' }), h('dd', {}, h('b', { text: euro(b.geldGesamt) }))] : null,
        b.letzteZaehlung ? [h('dt', { text: 'Letzte Zählung' }), h('dd', { klasse: Math.abs(b.letzteZaehlung.differenz) >= 0.01 ? 'rot' : '', text: euro(b.letzteZaehlung.gezaehlt) + ' gezählt am ' + tagText(b.letzteZaehlung.zeit) + ', ' + (b.letzteZaehlung.differenz === 0 ? 'stimmt' : (b.letzteZaehlung.differenz < 0 ? 'fehlen ' + euro(-b.letzteZaehlung.differenz) : euro(b.letzteZaehlung.differenz) + ' zu viel')) })] : null,
        h('dt', { text: 'Eingezahlt gesamt' }), h('dd', { text: euro(b.eingezahltGesamt) }),
        h('dt', { text: 'Aus der Kinderkasse' }), h('dd', { text: euro(b.kinderkasse) }),
        h('dt', { text: 'Ausgaben' }), h('dd', { text: euro(b.ausgaben) }),
        h('dt', { text: 'Getränke verbraucht' }), h('dd', { text: euro(b.verbrauchtWert) + ' (Einkaufspreis)' })
      ].flat().filter(Boolean)),
      offenListe.length ? h('h3', { text: 'Noch nicht in der Kasse' }) : h('p', { klasse: 'klein', text: 'Alles eingezahlte Geld ist in der Kasse.' }),
      offenListe.length ? h('div', {}, offenListe.map((p) => h('div', { klasse: 'offenbei' }, [h('span', {}, [p + ': ', h('b', { text: euro(b.offenBei[p]) })]),
        schreiben ? sicherKnopf('In die Kasse gegeben', () => { vorgang('bk.inKasse', { bei: p, betrag: b.offenBei[p] }); toast(euro(b.offenBei[p]) + ' von ' + p + ' in der Kasse'); }, 'klein') : null]))) : null
    ]));

    // Morgens Inventur
    if (schreiben) {
      el.append(h('details', { klasse: 'karte', open: E.bk_inv_offen || null, ontoggle: (e) => { E.bk_inv_offen = e.target.open; } }, [
        h('summary', { text: 'Morgens: Inventur eintragen' }),
        h('p', { klasse: 'klein', text: 'Volle Kisten zählen (angebrochene als Teil, z. B. 0,5) und das Geld in der Kasse. Was leer bleibt, wird nicht gespeichert.' }),
        knopf('Zählliste drucken', () => drucke('Inventur Bierkasse', druckInventur(bk, b, geldLeute)), 'leer klein'),
        h('div', { klasse: 'raster2' }, bk.getraenke.map((g) => beschriftet(g.name, feld('bk_inv_' + g.name.replace(/\W/g, '_'), { type: 'text', inputmode: 'decimal', autocomplete: 'off' })))),
        beschriftet('Geld in der Kasse gezählt (€)', feld('bk_inv_kasse', { type: 'text', inputmode: 'decimal' })),
        knopf('Inventur speichern', () => {
          const z = {}; let n = 0;
          bk.getraenke.forEach((g) => { const v = zahl(E['bk_inv_' + g.name.replace(/\W/g, '_')]); if (v !== null) { z[g.name] = v; n++; } });
          const kasse = zahl(E.bk_inv_kasse);
          if (!n && kasse === null) { toast('Nichts eingetragen'); return; }
          vorgang('bk.inventur', { zaehlung: z, kasse: kasse === null ? '' : kasse }, true);
          Object.keys(E).forEach((k) => { if (k.indexOf('bk_inv_') === 0 && k !== 'bk_inv_offen') delete E[k]; });
          toast('Inventur gespeichert'); zeichne();
        }, 'breit')
      ]));
    }

    // Getränke
    el.append(h('section', { klasse: 'karte' }, [
      h('h2', { text: 'Getränke' }),
      h('div', { klasse: 'scroll' }, h('table', { klasse: 'tabelle' }, [
        h('thead', {}, h('tr', {}, ['Getränk', 'Bestand', 'je Tag', 'reicht für', ''].map((x) => h('th', { text: x })))),
        h('tbody', {}, b.getraenke.map((g) => h('tr', { klasse: g.nachkaufen ? 'warn' : '' }, [
          h('td', { text: g.name }), h('td', { text: g.bestand === null ? '–' : String(g.bestand).replace('.', ',') }),
          h('td', { text: g.proTag === null ? '–' : String(g.proTag).replace('.', ',') }),
          h('td', { text: g.reichtTage === null ? '–' : String(g.reichtTage).replace('.', ',') + ' Tage' }),
          h('td', {}, g.nachkaufen ? h('b', { text: 'nachkaufen' }) : '')
        ])))
      ])),
      h('p', { klasse: 'klein', text: 'Bestand und Verbrauch in Kisten aus Lieferungen und den Zählungen am Morgen. "Nachkaufen" heißt: reicht weniger als zwei Tage.' }),
      schreiben && bk.getraenke.some((g) => !g.preis) ? hinweis((bk.getraenke.filter((g) => !g.preis).length === 1 ? 'Bei 1 Getränk' : 'Bei ' + bk.getraenke.filter((g) => !g.preis).length + ' Getränken') + ' fehlt noch der Preis je Kiste. Unten bei "Getränke und Preise" eintragen.') : null
    ]));

    if (schreiben) {
      el.append(h('details', { klasse: 'karte', open: E.bk_lief_offen || null, ontoggle: (e) => { E.bk_lief_offen = e.target.open; } }, [
        h('summary', { text: 'Lieferung oder Einkauf eintragen' }),
        h('div', { klasse: 'raster2' }, [beschriftet('Getränk', auswahl('bk_lief_g', bk.getraenke.map((g) => g.name))), beschriftet('Kisten', feld('bk_lief_k', { type: 'text', inputmode: 'decimal' }))]),
        knopf('Lieferung speichern', () => {
          const g = E.bk_lief_g || (bk.getraenke[0] && bk.getraenke[0].name), k = zahl(E.bk_lief_k);
          if (!g || !k) { toast('Getränk und Kisten eintragen'); return; }
          vorgang('bk.lieferung', { getraenk: g, kisten: k }, true); delete E.bk_lief_k; toast(k + ' Kisten ' + g + ' eingetragen'); zeichne();
        }),
        h('h3', { text: 'Bezahlt aus der Bierkasse' }),
        h('div', { klasse: 'raster2' }, [beschriftet('Betrag (€)', feld('bk_aus_b', { type: 'text', inputmode: 'decimal' })), beschriftet('Wofür', feld('bk_aus_t')), beschriftet('Beleg-Nr.', feld('bk_aus_n'))]),
        knopf('Ausgabe speichern', () => {
          const bb = zahl(E.bk_aus_b), t = (E.bk_aus_t || '').trim();
          if (!bb || !t) { toast('Betrag und wofür eintragen'); return; }
          vorgang('bk.ausgabe', { betrag: bb, text: t, beleg: (E.bk_aus_n || '').trim() }, true); ['bk_aus_b', 'bk_aus_t', 'bk_aus_n'].forEach((k) => delete E[k]); toast('Ausgabe gespeichert'); zeichne();
        })
      ]));
      el.append(h('details', { klasse: 'karte', open: E.bk_gl_offen || null, ontoggle: (e) => { E.bk_gl_offen = e.target.open; } }, [
        h('summary', { text: 'Getränke und Preise' }),
        h('p', { klasse: 'klein', text: 'Preis je Kiste im Einkauf, so wie er auf der Rechnung steht. Was ihr nicht bestellt, entfernen. Ein entferntes Getränk kommt wieder, wenn ihr es unten mit gleichem Namen neu anlegt. Den Preis dann neu eintragen, er darf beim Anlegen auch leer bleiben.' }),
        h('div', { klasse: 'getraenkeliste' }, bk.getraenke.map((g) => {
          const id = hakenId('preis', g.name);
          const gespeichert = g.preis ? g.preis.toFixed(2).replace('.', ',') : '';
          const inp = h('input', { klasse: 'feld', inputmode: 'decimal', value: E[id] !== undefined ? E[id] : gespeichert, placeholder: 'fehlt', 'aria-label': 'Preis ' + g.name, id: id });
          inp.addEventListener('input', () => { E[id] = inp.value; });
          sichernBeimVerlassen(inp, gespeichert);
          inp.addEventListener('change', () => {
            if (inp.value.trim() === '') { delete E[id]; return; }
            const p = zahl(inp.value);
            if (p === null || p < 0) { toast('Preis als Zahl eintragen, zum Beispiel 14,50'); return; }
            delete E[id]; vorgang('bk.getraenk', { name: g.name, preis: p }, true); g.preis = p; inp.value = p.toFixed(2).replace('.', ','); toast(g.name + ': ' + euro(p) + ' je Kiste');
          });
          let sicher = null;
          const weg = h('button', { type: 'button', klasse: 'knopf leer klein', text: 'entfernen', 'aria-label': g.name + ' entfernen' });
          weg.addEventListener('click', () => {
            const gebucht = (b.getraenke || []).some((x) => x.name.toLowerCase() === g.name.toLowerCase() && x.bestand !== null);
            if (gebucht) { toast(g.name + ' hat schon Lieferungen oder eine Inventur und bleibt bis nach dem Lager in der Liste'); return; }
            if (!sicher) { weg.textContent = 'Wirklich?'; sicher = setTimeout(() => { sicher = null; weg.textContent = 'entfernen'; }, 3000); return; }
            clearTimeout(sicher); vorgang('bk.getraenkWeg', { name: g.name }); toast(g.name + ' entfernt');
          });
          return h('div', { klasse: 'getraenk-zeile' }, [h('label', { for: id, text: g.name }), inp, weg]);
        })),
        h('div', { klasse: 'raster2' }, [beschriftet('Neues Getränk', feld('bk_neu_n')), beschriftet('Preis je Kiste (€)', feld('bk_neu_p', { inputmode: 'decimal', placeholder: 'kann leer bleiben' }))]),
        knopf('Getränk hinzufügen', () => {
          const n = (E.bk_neu_n || '').trim(), leer = !(E.bk_neu_p || '').trim(), p = leer ? '' : zahl(E.bk_neu_p);
          if (!n) { toast('Namen eintragen'); return; }
          if (p === null || p < 0) { toast('Preis als Zahl eintragen oder leer lassen'); return; }
          vorgang('bk.getraenk', { name: n, preis: p }, true); delete E.bk_neu_n; delete E.bk_neu_p; toast(n + ' ist in der Liste'); zeichne();
        }, 'leer')
      ]));
    }

    // Kinderkasse
    el.append(h('details', { klasse: 'karte', open: E.bk_kk_offen || null, ontoggle: (e) => { E.bk_kk_offen = e.target.open; } }, [
      h('summary', { text: 'Kinderkasse' }),
      h('p', { klasse: 'klein', text: 'Die Kinder kaufen mit ihrem Taschengeld. Alle paar Tage die Kinderkasse zählen und das Geld in die Bierkasse geben.' }),
      schreiben ? h('div', { klasse: 'raster2' }, [beschriftet('Gezählt (€)', feld('bk_kk', { type: 'text', inputmode: 'decimal' })), h('div', { klasse: 'zeile ende' }, knopf('Geleert, in die Bierkasse', () => {
        const v = zahl(E.bk_kk);
        if (!v) { toast('Betrag fehlt'); return; }
        vorgang('bk.kinderleeren', { betrag: v }, true); delete E.bk_kk; toast(euro(v) + ' aus der Kinderkasse'); zeichne();
      }))]) : null,
      knopf('Preisliste drucken', () => drucke('Preisliste Kinderkasse', [h('table', { klasse: 'tabelle gross' }, h('tbody', {}, bk.kinderpreise.map((p) => h('tr', {}, [h('td', { text: p.artikel }), h('td', { text: euro(p.preis) })]))))], { ohneKopf: true }), 'leer klein'),
      h('div', { klasse: 'raster2' }, bk.kinderpreise.map((p) => {
        const id = hakenId('kp', p.artikel);
        const gespeichert = Number(p.preis).toFixed(2).replace('.', ',');
        const inp = h('input', { klasse: 'feld', inputmode: 'decimal', value: E[id] !== undefined ? E[id] : gespeichert, 'aria-label': 'Preis ' + p.artikel, disabled: schreiben ? null : true, id: id });
        inp.addEventListener('input', () => { E[id] = inp.value; });
        sichernBeimVerlassen(inp, gespeichert);
        inp.addEventListener('change', () => { const v = zahl(inp.value); if (v === null || v < 0) { toast('Preis als Zahl eintragen'); return; } delete E[id]; vorgang('bk.kinderpreis', { artikel: p.artikel, preis: v }, true); p.preis = v; inp.value = v.toFixed(2).replace('.', ','); });
        return beschriftet(p.artikel, inp);
      }))
    ]));

    // Einzahlungen je Person und Buchungen
    const ez = Object.keys(b.eingezahlt).sort((x, y) => x.localeCompare(y, 'de'));
    el.append(h('details', { klasse: 'karte', open: E.bk_ez_offen || null, ontoggle: (e) => { E.bk_ez_offen = e.target.open; } }, [h('summary', { text: 'Einzahlungen je Person (' + ez.length + ')' }),
      h('table', { klasse: 'tabelle' }, h('tbody', {}, ez.map((n) => h('tr', {}, [h('td', { text: n }), h('td', { text: euro(b.eingezahlt[n]) })]))))]));
    const buch = (bk.buchungen || []).slice().sort((x, y) => String(y.zeit).localeCompare(String(x.zeit))).slice(0, 60);
    el.append(h('details', { klasse: 'karte', open: E.bk_lb_offen || null, ontoggle: (e) => { E.bk_lb_offen = e.target.open; } }, [h('summary', { text: 'Letzte Buchungen' })].concat(buch.map((x) => h('div', { klasse: 'buchung' + (x.art === 'storniert' ? ' storniert' : '') }, [
      h('span', {}, [h('small', { text: tagText(x.zeit) + ' ' + String(x.zeit).slice(11, 16) + ' · ' + x.art }), ' ' + [x.name, x.getraenk ? x.getraenk + ' ' + String(x.kisten).replace('.', ',') + ' Kisten' : '', x.notiz, x.bei ? 'bei ' + x.bei : ''].filter(Boolean).join(', ')]),
      h('b', { text: x.betrag ? euro(x.betrag) : '' }),
      schreiben && x.art !== 'storniert' && !x.wartet ? sicherKnopf('Storno', () => vorgang('bk.storno', { bid: x.id }), 'klein leer') : null
    ])))));
  }
  function druckInventur(bk, b, geldLeute) {
    const offen = Object.keys(b.offenBei || {});
    const wer = geldLeute.length ? geldLeute.join(', ').replace(/, ([^,]*)$/, ' oder $1') : 'die Bierkasse';
    return [
      h('p', { text: 'Datum: ____________   Gezählt von: ______________________' }),
      h('table', { klasse: 'tabelle zaehl' }, [h('thead', {}, h('tr', {}, [h('th', { text: 'Getränk' }), h('th', { text: 'volle Kisten' }), h('th', { text: 'Notiz' })])),
        h('tbody', {}, bk.getraenke.map((g) => h('tr', {}, [h('td', { text: g.name }), h('td'), h('td')])))]),
      h('p', { klasse: 'abstand', text: 'Geld in der Kasse gezählt: ______________ €' }),
      offen.length ? h('p', { text: 'Noch nicht in der Kasse, laut Bierkasse beim Drucken: ' + offen.map((p) => p + ' ' + euro(b.offenBei[p])).join(', ') + '.' }) : null,
      h('p', { text: 'Danach an ' + wer + ' geben, die tragen es in der Bierkasse ein.' })
    ];
  }

  // ---------------------------------------------------------------------------
  // Küche
  // ---------------------------------------------------------------------------
  let belegFoto = null; // { daten, link, liest }
  function kueche(a, el) {
    const ku = a.kueche, k = R.kueche(ku);
    const schreiben = darf('ku.');
    el.append(h('section', { klasse: 'karte' }, [
      h('h2', { text: 'Küchenkasse' }),
      h('dl', { klasse: 'fakten' }, [
        h('dt', { text: 'Bekommen' }), h('dd', { text: euro(k.bekommen) }),
        h('dt', { text: 'Belege' }), h('dd', { text: euro(k.belege) + ' (' + k.anzahlBelege + ' Stück' + (k.ungeprueft ? ', ' + k.ungeprueft + ' noch nicht geprüft' : '') + ')' }),
        h('dt', { text: 'Zurückgegeben' }), h('dd', { text: euro(k.rueckgabe) }),
        h('dt', { text: 'Sollte in der Kasse sein' }), h('dd', {}, h('b', { text: euro(k.inKasse) }))
      ])
    ]));

    if (schreiben) {
      const fotoInput = h('input', { type: 'file', accept: 'image/*', capture: 'environment', id: 'ku_foto', klasse: 'feld' });
      fotoInput.addEventListener('change', () => fotoGewaehlt(fotoInput.files && fotoInput.files[0]));
      el.append(h('section', { klasse: 'karte schnell' }, [
        h('h2', { text: 'Beleg erfassen' }),
        beschriftet('Foto vom Kassenzettel', fotoInput, 'Der Betrag wird, wenn möglich, vom Foto gelesen. Bitte immer prüfen.'),
        belegFoto ? h('p', { klasse: 'klein', id: 'ku_fotostatus', text: belegFoto.liest ? 'Betrag wird gelesen …' : (belegFoto.link ? 'Foto gespeichert.' : 'Foto wird mit dem Beleg gesendet.') + (belegFoto.gelesen === false ? ' Betrag konnte nicht gelesen werden, bitte eintippen.' : '') }) : null,
        h('div', { klasse: 'raster2' }, [beschriftet('Betrag (€)', feld('ku_betrag', { type: 'text', inputmode: 'decimal' })), beschriftet('Laden oder Notiz', feld('ku_text', { placeholder: 'z. B. Großmarkt' }))]),
        knopf('Beleg speichern', () => {
          const b = zahl(E.ku_betrag);
          if (!b || b <= 0) { toast('Betrag fehlt'); return; }
          if (belegFoto && belegFoto.liest) { toast('Einen Moment, das Foto wird noch gelesen'); return; }
          const d = { kart: 'Beleg', betrag: b, text: (E.ku_text || '').trim() };
          if (belegFoto) { if (belegFoto.link) d.fotoLink = belegFoto.link; else d.foto = belegFoto.daten; }
          if (!vorgang('ku.buchung', d, true)) return;
          belegFoto = null; delete E.ku_betrag; delete E.ku_text;
          toast('Beleg über ' + euro(b) + ' gespeichert. Nummer auf den Zettel schreiben, sobald sie in der Liste steht.');
          zeichne();
        }, 'gruen breit')
      ]));
      el.append(h('details', { klasse: 'karte', open: E.ku_geld_offen || null, ontoggle: (e) => { E.ku_geld_offen = e.target.open; } }, [
        h('summary', { text: 'Geld bekommen oder zurückgegeben' }),
        h('div', { klasse: 'raster2' }, [beschriftet('Was', auswahl('ku_art', [['Vorschuss', 'Vorschuss aus der Lagerkasse'], ['Nachschuss', 'Nachschuss aus der Lagerkasse'], ['Rückgabe', 'Rückgabe an die Lagerkasse']])), beschriftet('Betrag (€)', feld('ku_geld', { type: 'text', inputmode: 'decimal' }))]),
        knopf('Speichern', () => {
          const b = zahl(E.ku_geld), art = E.ku_art || 'Vorschuss';
          if (!b || b <= 0) { toast('Betrag fehlt'); return; }
          vorgang('ku.buchung', { kart: art, betrag: b }, true); delete E.ku_geld; toast(art + ' ' + euro(b) + ' gespeichert'); zeichne();
        })
      ]));
    }

    const belege = (ku.buchungen || []).slice().sort((x, y) => String(y.zeit).localeCompare(String(x.zeit)));
    if (E.ku_bu_offen === undefined) E.ku_bu_offen = rolle() === 'pruefung';
    el.append(h('details', { klasse: 'karte', open: E.ku_bu_offen || null, ontoggle: (e) => { E.ku_bu_offen = e.target.open; } }, [h('summary', { text: 'Buchungen der Küche (' + belege.length + ')' })].concat(belege.map((x) => h('div', { klasse: 'buchung' + (x.art === 'storniert' ? ' storniert' : '') }, [
      h('span', {}, [h('small', { text: tagText(x.zeit) + ' · ' + x.art + (x.beleg ? ' Nr. ' + x.beleg : '') }), ' ' + (x.text || ''),
        x.foto && /^https:\/\//.test(x.foto) ? h('a', { href: x.foto, target: '_blank', rel: 'noopener', text: ' Foto' }) : (x.foto === 'wartet' ? h('small', { text: ' Foto wartet' }) : null)]),
      h('b', { text: euro(x.betrag) }),
      x.art === 'Beleg' && rolle() === 'orga' && !x.wartet ? h('label', { klasse: 'geprueft' }, [h('input', { type: 'checkbox', checked: x.geprueft, onchange: (e) => vorgang('ku.pruefen', { bid: x.id, geprueft: e.target.checked }) }), 'geprüft']) : (x.art === 'Beleg' && x.geprueft ? h('small', { text: 'geprüft' }) : null),
      schreiben && x.art !== 'storniert' && !x.wartet ? sicherKnopf('Storno', () => vorgang('ku.storno', { bid: x.id }), 'klein leer') : null
    ])))));

    // Speiseplan
    const plan = {};
    (ku.speiseplan || []).forEach((s) => { plan[s.datum] = s; });
    el.append(h('details', { klasse: 'karte', open: E.ku_sp_offen || null, ontoggle: (e) => { E.ku_sp_offen = e.target.open; } }, [
      h('summary', { text: 'Speiseplan' }),
      knopf('Speiseplan drucken', () => drucke('Speiseplan', [h('table', { klasse: 'tabelle' }, [h('thead', {}, h('tr', {}, ['Tag', 'Mittag (13:00)', 'Abend (19:00)'].map((x) => h('th', { text: x })))),
        h('tbody', {}, (a.aktion.tage || []).map((t) => h('tr', {}, [h('td', { text: t.text }), h('td', { text: (plan[t.iso] || {}).mittag || '' }), h('td', { text: (plan[t.iso] || {}).abend || '' })])))])]), 'leer klein'),
      h('div', {}, (a.aktion.tage || []).map((t) => {
        const p = plan[t.iso] || {};
        const mi = merke(h('input', { klasse: 'feld', id: 'sp_m_' + t.iso, value: p.mittag || '', placeholder: 'Mittag', 'aria-label': 'Mittag ' + t.text, disabled: schreiben ? null : true }));
        const ab = merke(h('input', { klasse: 'feld', id: 'sp_a_' + t.iso, value: p.abend || '', placeholder: 'Abend', 'aria-label': 'Abend ' + t.text, disabled: schreiben ? null : true }));
        const speichern = () => {
          vergessen(mi); vergessen(ab);
          if (mi.value !== (p.mittag || '') || ab.value !== (p.abend || '')) { vorgang('ku.speise', { datum: t.iso, mittag: mi.value.trim(), abend: ab.value.trim() }, true); p.mittag = mi.value.trim(); p.abend = ab.value.trim(); }
        };
        mi.addEventListener('change', speichern); ab.addEventListener('change', speichern);
        return h('div', { klasse: 'speisezeile' + (t.vorlager ? ' vorlager' : '') }, [h('span', { text: t.text }), mi, ab]);
      }))
    ]));
    if (a.belegung) {
      el.append(h('details', { klasse: 'karte', open: E.ku_bel_offen || null, ontoggle: (e) => { E.ku_bel_offen = e.target.open; } }, [h('summary', { text: 'Wie viele essen mit' }), h('div', { klasse: 'scroll' }, belegungTabelle(a)),
        h('p', { klasse: 'klein', text: 'Besonderheiten beim Essen (Allergien) bitte bei der Lagerleitung erfragen, sie stehen nicht hier.' })]));
    }
  }

  async function fotoGewaehlt(datei) {
    if (!datei) return;
    let daten;
    try { daten = await verkleinern(datei, 1600, 0.7); } catch (e) { toast('Das Foto konnte nicht gelesen werden'); return; }
    belegFoto = { daten: daten, link: '', liest: !!(API && navigator.onLine !== false) };
    zeichne();
    if (!belegFoto.liest) return;
    try {
      const r = await post({ typ: 'orga', k: schluessel, op: 'erkenne', foto: daten }, 45000);
      if (r && r.ok) {
        belegFoto.link = r.fotoLink || '';
        belegFoto.gelesen = r.betrag !== null && r.betrag !== undefined;
        if (belegFoto.gelesen && !E.ku_betrag) E.ku_betrag = String(r.betrag).replace('.', ',');
      }
    } catch (e) { /* ohne Netz: Foto geht mit dem Beleg */ }
    if (belegFoto) belegFoto.liest = false;
    zeichne(); // sofort, damit der gelesene Betrag zu sehen ist, bevor jemand speichert
  }

  function verkleinern(datei, max, qualitaet) {
    return new Promise((ja, nein) => {
      const url = URL.createObjectURL(datei);
      const img = new Image();
      img.onload = () => {
        const f = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * f); c.height = Math.round(img.height * f);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        ja(c.toDataURL('image/jpeg', qualitaet));
      };
      img.onerror = () => { URL.revokeObjectURL(url); nein(new Error('Bild')); };
      img.src = url;
    });
  }

  // ---------------------------------------------------------------------------
  // Kassenbuch
  // ---------------------------------------------------------------------------
  function kasse(a, el) {
    const kb = R.kassenbuch(a);
    const schreiben = darf('kb.');
    el.append(h('section', { klasse: 'karte' }, [h('dl', { klasse: 'fakten' }, [
      h('dt', { text: 'Einnahmen' }), h('dd', { text: euro(kb.einnahmen) }),
      h('dt', { text: 'Ausgaben' }), h('dd', { text: euro(kb.ausgaben) }),
      h('dt', { text: 'Ergebnis' }), h('dd', {}, h('b', { klasse: kb.saldo < 0 ? 'rot' : '', text: euro(kb.saldo) }))
    ]), knopf('Kassenbuch drucken', () => drucke('Kassenbuch', [kassenTabelle(kb, false), h('p', { klasse: 'abstand', text: 'Geprüft am ____________   Unterschriften: ______________________   ______________________' })]), 'leer klein')]));
    if (schreiben) {
      if (E.kb_datum === undefined) E.kb_datum = heuteIso();
      el.append(h('details', { klasse: 'karte', open: E.kb_offen || null, ontoggle: (e) => { E.kb_offen = e.target.open; } }, [
        h('summary', { text: 'Buchung eintragen' }),
        h('div', { klasse: 'raster2' }, [
          beschriftet('Datum', feld('kb_datum', { type: 'date' })), beschriftet('Art', auswahl('kb_art', ['Ausgabe', 'Einnahme'])),
          beschriftet('Beleg-Nr.', feld('kb_beleg')), beschriftet('Betrag (€)', feld('kb_betrag', { inputmode: 'decimal' }))
        ]),
        beschriftet('Text', feld('kb_text', { placeholder: 'z. B. Platzmiete, Zuschuss Stadt' })),
        beschriftet('Bemerkung', feld('kb_bem')),
        knopf('Buchen', () => {
          const b = zahl(E.kb_betrag), t = (E.kb_text || '').trim();
          if (!b || !t) { toast('Text und Betrag eintragen'); return; }
          vorgang('kb.buchung', { datum: E.kb_datum || heuteIso(), kart: E.kb_art || 'Ausgabe', beleg: (E.kb_beleg || '').trim(), text: t, betrag: b, bemerkung: (E.kb_bem || '').trim() }, true);
          ['kb_beleg', 'kb_betrag', 'kb_text', 'kb_bem'].forEach((k) => delete E[k]); toast('Gebucht'); zeichne();
        }, 'breit')
      ]));
    }
    el.append(h('div', { klasse: 'scroll' }, kassenTabelle(kb, schreiben)));
    el.append(h('p', { klasse: 'klein', text: 'Grau: automatisch aus Teilnehmerliste (bezahlt), Küche und Bierkasse. Die Bierkasse hat ihr eigenes Geld, hier steht nur ihr Ergebnis.' }));
  }
  function kassenTabelle(kb, storno) {
    return h('table', { klasse: 'tabelle kasse' }, [
      h('thead', {}, h('tr', {}, ['Datum', 'Beleg', 'Text', 'Einnahme', 'Ausgabe', ''].map((x) => h('th', { text: x })))),
      h('tbody', {}, kb.zeilen.map((z) => h('tr', { klasse: z.auto ? 'auto' : '' }, [
        h('td', { text: z.datum ? tagText(z.datum, true) : '' }), h('td', { text: z.beleg || '' }), h('td', { text: z.text + (z.bemerkung ? ' (' + z.bemerkung + ')' : '') }),
        h('td', { text: z.art === 'Einnahme' ? euro(z.betrag) : '' }), h('td', { text: z.art === 'Ausgabe' ? euro(z.betrag) : '' }),
        h('td', {}, storno && !z.auto && !z.wartet ? sicherKnopf('Storno', () => vorgang('kb.storno', { bid: z.id }), 'klein leer') : '')
      ]))),
      h('tfoot', {}, h('tr', {}, [h('td', { colspan: 3, text: 'Summe' }), h('td', { text: euro(kb.einnahmen) }), h('td', { text: euro(kb.ausgaben) }), h('td')]))
    ]);
  }

  // ---------------------------------------------------------------------------
  // Mehr: Notfallliste, Personen, Abmelden
  // ---------------------------------------------------------------------------
  function mehr(a, el) {
    if (rolle() === 'orga') {
      el.append(h('section', { klasse: 'karte' }, [
        h('h2', { text: 'Notfallliste' }),
        h('p', { klasse: 'klein', text: 'Mit Telefonnummern, Impfungen, Allergien und Medikamenten. Sie wird nur mit Netz geladen, nicht auf dem Handy gespeichert, und gleich gedruckt. Deshalb vor dem Lager ausdrucken und in die Notfallmappe legen.' }),
        knopf('Notfallliste drucken', notfallDrucken)
      ]));
      const pers = leute(a);
      el.append(h('section', { klasse: 'karte' }, [
        h('h2', { text: 'Personen' }),
        h('p', { klasse: 'klein', text: 'Wer Geld annehmen darf (Bierkasse) und wer bei Wache und LVD mit ausgelost wird. Angemeldete Leiter stehen automatisch hier und sind bei Wache und LVD dabei. Wache und LVD gibt es nur für angemeldete Leiter.' }),
        h('table', { klasse: 'tabelle' }, [h('thead', {}, h('tr', {}, ['Name', 'Geld', 'Wache', 'LVD'].map((x) => h('th', { text: x })))),
          h('tbody', {}, pers.map((p) => h('tr', {}, [h('td', { text: p.name })].concat(['geld', 'wache', 'lvd'].map((f) => h('td', {}, f !== 'geld' && !p.leiter
            ? h('span', { klasse: 'grau', title: 'nicht als Leiter angemeldet', text: '–' })
            : h('input', { type: 'checkbox', id: hakenId('m' + f, p.name), checked: p[f], 'aria-label': { geld: 'Geld annehmen', wache: 'Wache', lvd: 'LVD' }[f] + ': ' + p.name, onchange: (e) => personSetzen(p, f, e.target.checked) })))))))]),
        h('div', { klasse: 'raster2' }, [beschriftet('Neue Person', feld('ps_name', { placeholder: 'Vor- und Nachname' })), h('div', { klasse: 'zeile ende' }, knopf('Hinzufügen', () => {
          const n = (E.ps_name || '').trim();
          if (!/\S+\s+\S+/.test(n)) { toast('Bitte Vor- und Nachname'); return; }
          vorgang('person.neu', { name: n, geld: false, wache: true, lvd: true }, true); delete E.ps_name; zeichne();
        }, 'leer'))])
      ]));
      el.append(fotoBereich(a));
    }
    el.append(h('section', { klasse: 'karte' }, [
      h('h2', { text: 'Dieses Handy' }),
      h('p', { klasse: 'klein', text: warte.length ? warte.length + ' Eingaben sind noch nicht gesendet.' : 'Alles ist gesendet.' }),
      h('div', { klasse: 'knopfreihe' }, [
        knopf('Jetzt aktualisieren', () => senden(), 'leer'),
        warte.length ? sicherKnopf('Abmelden (ungesendete Eingaben gehen verloren)', abmelden, 'leer') : sicherKnopf('Abmelden', abmelden, 'leer')
      ])
    ]));
  }
  function fotoBereich(a) {
    const zugang = (a.fotoZugang || []).slice().sort((x, y) => (x.name || x.email).localeCompare(y.name || y.email, 'de'));
    const ohne = (a.teilnehmer || []).filter((t) => t.status !== 'abgesagt' && keineFotos(t)).sort((x, y) => (x.nachname + x.vorname).localeCompare(y.nachname + y.vorname, 'de'));
    return h('section', { klasse: 'karte' }, [
      h('h2', { text: 'Fotos' }),
      h('h3', { text: 'Wer nicht fotografiert werden darf (' + ohne.length + ')' }),
      h('p', { klasse: 'klein', text: 'Aus den Anmeldungen. Diese Liste allen geben, die im Lager fotografieren oder Fotos hochladen.' }),
      ohne.length ? h('ul', {}, ohne.map((t) => h('li', { text: t.name + ': ' + fotoText(t) }))) : h('p', { klasse: 'nichts', text: 'Niemand.' }),
      knopf('Liste drucken', () => drucke('Bitte nicht fotografieren', [h('p', { text: 'Diese Kinder und Leiter haben bei der Anmeldung Fotos ganz oder teilweise abgelehnt. Fotos, auf denen sie gut zu erkennen sind, bitte nicht hochladen.' }),
        h('table', { klasse: 'tabelle' }, [h('thead', {}, h('tr', {}, [h('th', { text: 'Name' }), h('th', { text: 'Was gilt' }), h('th', { text: 'Zelt' })])),
          h('tbody', {}, ohne.map((t) => h('tr', {}, [h('td', { text: t.name }), h('td', { text: fotoText(t) }), h('td', { text: t.zelt || '' })])))])]), 'leer klein'),
      h('h3', { text: 'Zugang zum Fotospeicher (' + zugang.length + ')' }),
      h('p', { klasse: 'klein', text: 'Diese Adressen kommen mit einem Code aus der Mail in den Fotospeicher. Die Liste geht einmal am Tag an Cloudflare. "Hochladen" dürfen nur Leiter.' }),
      zugang.length > 45 ? h('p', { klasse: 'hinweis', text: 'Kostenlos lässt Cloudflare höchstens 50 Personen gleichzeitig zu. Wer länger nicht da war, wird nach der eingestellten Frist automatisch frei. Am besten pro Familie nur eine Adresse.' }) : null,
      h('div', {}, zugang.map((z) => h('div', { klasse: 'offenbei' }, [
        h('span', {}, [z.name ? z.name + ' ' : '', h('small', { text: z.email + ' · ' + z.rolle })]),
        z.wartet ? h('small', { text: 'wird gespeichert' }) : sicherKnopf('Entfernen', () => vorgang('fz.weg', { email: z.email }), 'klein leer')
      ]))),
      h('div', { klasse: 'raster2' }, [
        beschriftet('E-Mail', feld('fz_mail', { type: 'email', autocomplete: 'off' })), beschriftet('Name oder Familie', feld('fz_name', { autocomplete: 'off' })),
        beschriftet('Darf', auswahl('fz_rolle', [['ansehen', 'ansehen'], ['hochladen', 'ansehen und hochladen']])),
        h('div', { klasse: 'zeile ende' }, knopf('Freischalten', () => {
          const m = (E.fz_mail || '').trim().toLowerCase();
          if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(m)) { toast('Die E-Mail-Adresse stimmt nicht'); return; }
          vorgang('fz.neu', { email: m, name: (E.fz_name || '').trim(), rolle: E.fz_rolle || 'ansehen' }, true);
          delete E.fz_mail; delete E.fz_name; toast(m + ' freigeschaltet'); zeichne();
        }, 'leer'))
      ])
    ]);
  }

  function abmelden() {
    [SP.k, SP.stand, SP.warte, SP.tab].forEach((k) => localStorage.removeItem(k));
    schluessel = null; stand = null; warte = []; zeichne();
  }

  async function notfallDrucken() {
    if (!API || navigator.onLine === false) { toast('Dafür braucht es Netz'); return; }
    toast('Notfallliste wird geladen …');
    let r;
    try { r = await post({ typ: 'orga', k: schluessel, op: 'notfall' }); } catch (e) { toast('Keine Verbindung. Bitte später nochmal.'); return; }
    if (!r || !r.ok) { toast((r && r.fehler) || 'Hat nicht geklappt'); return; }
    const l = r.liste.slice().sort((x, y) => x.name.localeCompare(y.name, 'de'));
    drucke('Notfallliste', [h('table', { klasse: 'tabelle notfall' }, [
      h('thead', {}, h('tr', {}, ['Name', 'Geboren', 'Erreichbar', 'Anschrift', 'Tetanus / FSME / Impfen im Notfall', 'Allergien, Krankheiten, Medikamente', 'Essen', 'Schwimmer', 'Zelt'].map((x) => h('th', { text: x })))),
      h('tbody', {}, l.map((t) => h('tr', {}, [
        h('td', {}, [h('b', { text: t.name }), h('br'), h('small', { text: /kind/i.test(t.formular) ? 'Kind' : 'Leiter' })]),
        h('td', { text: t.geburtsdatum + (t.alter ? ' (' + t.alter + ')' : '') }),
        h('td', { text: [t.eltern, t.telefon, t.telefon2 ? 'Notfall ' + t.telefon2 : ''].filter(Boolean).join('\n') }),
        h('td', { text: t.anschrift }),
        h('td', { text: [t.tetanus || '–', t.fsme || '–', t.impfen || '–'].join(' / ') }),
        h('td', { text: t.gesundheit }),
        h('td', { text: [t.vegetarisch === 'ja' ? 'vegetarisch' : '', t.ernaehrung].filter(Boolean).join(', ') }),
        h('td', { text: t.schwimmer }), h('td', { text: t.zelt })
      ])))
    ]), h('p', { klasse: 'klein', text: 'Vertraulich. Nur für die Lagerleitung. Nach dem Lager vernichten.' })], { quer: true, vertraulich: true });
  }

  // ---------------------------------------------------------------------------
  // Drucken
  // ---------------------------------------------------------------------------
  function drucke(titel, inhalt, opt) {
    opt = opt || {};
    const a = ansicht();
    let d = document.getElementById('druck');
    if (!d) { d = h('div', { id: 'druck' }); document.body.appendChild(d); }
    d.className = opt.quer ? 'quer' : '';
    const jetzt = new Date();
    d.replaceChildren(
      opt.ohneKopf ? h('h1', { klasse: 'riesig', text: titel }) : h('header', { klasse: 'druckkopf' }, [h('h1', { text: titel }), h('p', { text: (a ? a.einstellungen.stammName + ' · ' + a.aktion.name + ' · ' : '') + 'Stand ' + jetzt.toLocaleDateString('de-DE') + ' ' + jetzt.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) })]),
      ...inhalt
    );
    document.body.classList.add('druckt');
    const fertig = () => {
      document.body.classList.remove('druckt');
      if (opt.vertraulich) d.replaceChildren();
      window.removeEventListener('afterprint', fertig);
    };
    window.addEventListener('afterprint', fertig);
    window.print();
    if (opt.vertraulich) setTimeout(fertig, 60000);
  }

  // ---------------------------------------------------------------------------
  // Start
  // ---------------------------------------------------------------------------
  window.addEventListener('online', () => senden());
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') senden(); });
  setInterval(() => { if (warte.length || !netz.zuletzt || Date.now() - netz.zuletzt > 120000) senden(); }, 30000);
  zeichne();
  senden();
})();
