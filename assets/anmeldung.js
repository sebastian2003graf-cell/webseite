/* DPSG Stamm Grafenau – Anmelde-Baukasten (eine Seite für alle Kurzpfade) */
(function () {
  'use strict';
  const S = window.STAMM;
  const el = S.el;
  // Feste Kurzpfade stehen im Seitenkopf, neue Aktionen kommen über /anmeldung/#<pfad>
  const ankerPfad = () => { let h = location.hash.slice(1); try { h = decodeURIComponent(h); } catch (e) { /* kaputter Anker */ } return h.toLowerCase().replace(/[^a-z0-9-]/g, ''); };
  const PFAD = document.body.getAttribute('data-pfad') || ankerPfad();
  if (!document.body.getAttribute('data-pfad')) window.addEventListener('hashchange', () => { if (ankerPfad() !== PFAD) location.reload(); });
  const app = document.getElementById('app');
  let aktion = null;
  let kontakt = { mail: 'dpsg-grafenau@gmx.de', telefon: '' };

  function zeige(kinder) {
    app.textContent = '';
    (Array.isArray(kinder) ? kinder : [kinder]).forEach((k) => k && app.appendChild(k));
    window.scrollTo(0, 0);
    const h = app.querySelector('h1, h2');
    if (h) { h.setAttribute('tabindex', '-1'); h.focus({ preventScroll: true }); }
  }

  function kontaktZeile() {
    return el('p', { klasse: 'grau' }, [
      'Fragen? ', el('a', { href: 'mailto:' + kontakt.mail, text: kontakt.mail }),
      kontakt.telefon ? ' oder ' + kontakt.telefon : ''
    ]);
  }

  async function laden() {
    let d = null;
    if (S.KONFIG.api) {
      // Apps Script braucht nach längerer Pause manchmal über zehn Sekunden. Deshalb lange warten und einmal nachfragen.
      const url = S.KONFIG.api + '?a=aktion&pfad=' + encodeURIComponent(PFAD);
      for (let versuch = 0; versuch < 2 && !d; versuch++) {
        try { d = await S.holeJson(url, 20000); } catch (e) { d = null; }
      }
    }
    if (!d) {
      try {
        const inh = await S.holeJson(S.BASIS + 'inhalte.json');
        d = (inh.aktionDetails && inh.aktionDetails[PFAD]) || { ok: false, unbekannt: true };
        if (!S.KONFIG.api) d.vorschau = true;
        else d.offline = true;
      } catch (e) { d = { ok: false, offline: true }; }
    }
    aktion = d;
    if (d.kontakt) kontakt = d.kontakt;
    document.title = (d.name || 'Anmeldung') + ' – DPSG Stamm Grafenau';
    if (!d.ok) return zeige(el('div', null, [
      el('h1', { text: d.offline ? 'Gerade keine Verbindung' : 'Hier ist gerade nichts offen' }),
      el('p', { text: d.offline ? 'Die Anmeldung konnte nicht geladen werden. Bitte in ein paar Minuten noch einmal versuchen.' : 'Zu dieser Adresse gibt es im Moment keine Anmeldung.' }),
      kontaktZeile(), el('a', { klasse: 'knopf leer', href: S.BASIS, text: 'Zur Startseite' })
    ]));
    if (d.offline && d.status === 'offen') d.status = 'offline';
    einstieg();
  }

  // ------------------------------------------------------------ Einstiegsseite
  function infoListe() {
    const a = aktion, z = [];
    const zeile = (titel, inhalt) => inhalt ? z.push(el('div', { klasse: 'gruppe' }, [el('div', { klasse: 'farbe', style: 'background:#1d2a44' }), el('div', null, [el('b', { text: titel }), typeof inhalt === 'string' ? el('div', { text: inhalt }) : inhalt])])) : null;
    zeile('Wann', a.beginn ? S.zeitraum(a.beginn, a.ende, true) : '');
    zeile('Wo', a.ort ? el('div', null, [a.ort, /^https:\/\//.test(a.kartenlink || '') ? el('div', null, el('a', { href: a.kartenlink, target: '_blank', rel: 'noopener', text: 'Auf der Karte ansehen' })) : null]) : '');
    zeile('Bringen', a.bringzeit);
    zeile('Abholen', a.abholzeit);
    const p = a.preise || {};
    if (p.mitglied || p.gast) {
      const t = [];
      if (p.mitglied) t.push('Mitglieder ' + p.mitglied + ' €');
      if (p.gast) t.push('Gäste ' + p.gast + ' €');
      if (p.geschwisterrabatt) t.push('Geschwister je ' + p.geschwisterrabatt + ' € weniger');
      zeile('Beitrag', t.join(', ') + '. Bezahlung bar' + (a.ueberweisung ? ' oder per Überweisung.' : '.'));
    }
    if (a.anmeldeschluss) zeile('Anmeldeschluss', S.zeitraum(a.anmeldeschluss, null, true));
    if (typeof a.gastplaetzeFrei === 'number') zeile('Gastplätze', a.gastplaetzeFrei > 0 ? 'noch ' + a.gastplaetzeFrei + ' frei' : 'voll, Gäste kommen auf die Warteliste');
    return el('div', { klasse: 'gruppen', style: 'grid-template-columns:1fr' }, z);
  }

  function packlisteBlock() {
    if (!aktion.packliste || !aktion.packliste.length) return null;
    return el('div', { klasse: 'packliste' }, aktion.packliste.map((k) => el('section', null, [
      el('h3', { text: k.kategorie }),
      el('ul', null, k.dinge.map((d) => el('li', null, [d.fett ? el('b', { text: d.text }) : d.text, d.hinweis ? el('i', { text: d.hinweis }) : null])))
    ])));
  }

  function einstieg() {
    const a = aktion, teile = [];
    if (a.vorschau) teile.push(el('div', { klasse: 'meldung gut', text: 'Vorschau ohne Verbindung zur Tabelle. Anmeldungen werden hier nicht gespeichert.' }));
    teile.push(el('h1', { text: a.name }));
    if (a.einleitung) teile.push(el('p', { style: 'font-size:1.15rem', text: a.einleitung }));
    teile.push(infoListe());

    if (a.status === 'offen') {
      teile.push(el('h2', { text: 'Jetzt anmelden', style: 'margin-top:28px' }));
      teile.push(el('div', { klasse: 'knopfreihe' }, a.formulare.map((f, i) => el('button', { klasse: 'knopf ' + (i === 0 ? 'gruen' : 'leer'), type: 'button', text: f.titel, onclick: () => assistent(f) }))));
      teile.push(el('p', { klasse: 'grau klein', style: 'margin-top:10px', text: 'Die Anmeldung dauert etwa ' + (Math.max.apply(null, a.formulare.map((f) => f.schritte.length)) > 3 ? 'fünf' : 'zwei') + ' Minuten, danach kommt eine Bestätigung per Mail.' }));
    } else {
      const text = { bald: 'Die Anmeldung öffnet bald' + (a.anmeldungAb ? ', am ' + S.zeitraum(a.anmeldungAb, null, true) : '') + '.', geschlossen: 'Die Anmeldung ist geschlossen. ' + (a.formulare.length && a.formulare.every((f) => f.anrede === 'du') ? 'Bei Fragen schreib uns.' : 'Bei Fragen schreiben Sie uns gerne.'), vorbei: 'Diese Aktion ist vorbei. Danke an alle, die dabei waren.', offline: 'Die Anmeldung kann gerade nicht geladen werden. Bitte in ein paar Minuten noch einmal versuchen.' }[a.status] || '';
      teile.push(el('div', { klasse: 'meldung gut', style: 'margin-top:24px', text: text }));
    }

    if (a.hinweise) teile.push(el('details', { klasse: 'mehr', open: true }, [el('summary', { text: 'Wichtige Hinweise' }), el('p', { text: a.hinweise, style: 'margin-top:8px' })]));
    const pl = packlisteBlock();
    if (pl) teile.push(el('details', { klasse: 'mehr' }, [el('summary', { text: 'Packliste' }), pl]));
    if (a.status === 'offen' || a.status === 'geschlossen') teile.push(el('details', { klasse: 'mehr' }, [el('summary', { text: 'Schon angemeldet? Ändern oder absagen' }), aenderungFormular()]));
    teile.push(kontaktZeile());
    zeige(teile);
  }

  function aenderungFormular() {
    const start = Date.now();
    const meldung = el('div', { hidden: true });
    // Nur Du-Formulare (z. B. Waldmichl): dann auch hier du, sonst Sie für die Eltern
    const du = aktion && aktion.formulare && aktion.formulare.length && aktion.formulare.every((x) => x.anrede === 'du');
    const f = el('form', { style: 'margin-top:12px' }, [
      feldText('a_name', du ? 'Dein Name' : 'Name des angemeldeten Kindes oder Ihr Name', 'text'),
      feldText('a_tel', du ? 'Deine Handynummer' : 'Ihre Handynummer', 'tel'),
      el('div', { klasse: 'feld' }, [el('label', { for: 'a_wunsch', text: du ? 'Was möchtest du ändern?' : 'Was möchten Sie ändern?' }), el('textarea', { id: 'a_wunsch', name: 'a_wunsch', maxlength: 600 })]),
      el('input', { klasse: 'honig', name: 'webseite', tabindex: '-1', autocomplete: 'off', 'aria-hidden': 'true' }),
      meldung,
      el('button', { klasse: 'knopf', type: 'submit', text: 'Senden' })
    ]);
    f.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const fd = new FormData(f);
      meldung.hidden = false;
      if (!fd.get('a_name').trim() || !fd.get('a_tel').trim() || !fd.get('a_wunsch').trim()) { meldung.className = 'meldung'; meldung.textContent = 'Bitte alle drei Felder ausfüllen.'; return; }
      try {
        const r = await S.sende({ typ: 'aenderung', pfad: PFAD, name: fd.get('a_name'), telefon: fd.get('a_tel'), wunsch: fd.get('a_wunsch'), hp: fd.get('webseite'), dauer: Date.now() - start });
        meldung.className = r.ok || r.vorschau ? 'meldung gut' : 'meldung';
        meldung.textContent = r.vorschau ? 'Vorschau: Hier käme ' + (du ? 'dein' : 'Ihr') + ' Wunsch bei uns an.' : r.ok ? 'Danke, wir kümmern uns darum und melden uns.' : (r.fehler || 'Das hat nicht geklappt.');
        if (r.ok) f.reset();
      } catch (e) { meldung.className = 'meldung'; meldung.textContent = 'Keine Verbindung. Bitte später noch einmal versuchen.'; }
    });
    return f;
  }

  function feldText(id, label, typ) {
    return el('div', { klasse: 'feld' }, [el('label', { for: id, text: label }), el('input', { id, name: id, type: typ, maxlength: 120 })]);
  }

  // ------------------------------------------------------------ Assistent
  function speicherSchluessel(f) { return 'anmeldung-' + PFAD + '-' + f.key; }
  // Geschwister in einer Anmeldung: diese Angaben gelten für alle Kinder der Familie, alles andere gibt es je Kind.
  // Die Felder eines Geschwisterkinds heißen g<Nummer>__<Feld>, z. B. g1__vorname. Abgeschickt wird jedes Kind einzeln.
  const GEMEINSAM = ['strasse', 'plz_ort', 'eltern_name', 'eltern_telefon', 'eltern_telefon2', 'eltern_email', 'hinweise_gelesen', 'unterschrift', 'wie_erfahren', 'anmerkungen'];
  const MAX_GESCHWISTER = 5;
  const gKey = (id, key) => 'g' + id + '__' + key;
  const grundKey = (k) => { const i = k.indexOf('__'); return i > 0 ? k.slice(i + 2) : k; };
  const jeKind = (felder) => felder.filter((fd) => GEMEINSAM.indexOf(fd.key) < 0);
  // Der Entwurf liegt nur im Speicher dieses Tabs (sessionStorage) und ist weg, sobald der Tab zu ist.
  // Alte Entwürfe aus früheren Versionen (localStorage) werden beim Öffnen gelöscht.
  try { Object.keys(localStorage).forEach((k) => { if (k.indexOf('anmeldung-') === 0) localStorage.removeItem(k); }); } catch (e) { /* egal */ }
  function ladeEntwurf(f) {
    try {
      const w = JSON.parse(sessionStorage.getItem(speicherSchluessel(f))) || {};
      if (w.__start && Date.now() - w.__start > 14 * 864e5) { loescheEntwurf(f); return {}; }
      return w;
    } catch (e) { return {}; }
  }
  // Gesundheitsangaben kommen nie in den Entwurf auf dem Gerät, nur der Rest
  function speichereEntwurf(f, w) {
    const ges = {};
    f.schritte.forEach((st) => st.felder.forEach((fd) => { if (fd.gesundheit) ges[fd.key] = true; }));
    const ohne = {};
    Object.keys(w).forEach((k) => { if (!ges[grundKey(k)]) ohne[k] = w[k]; });
    try { sessionStorage.setItem(speicherSchluessel(f), JSON.stringify(ohne)); } catch (e) { /* privat-Modus */ }
  }
  function loescheEntwurf(f) { try { sessionStorage.removeItem(speicherSchluessel(f)); } catch (e) { /* egal */ } }

  function assistent(f, vorbelegung) {
    const zustand = { schritt: 0, werte: Object.assign({}, ladeEntwurf(f), vorbelegung || {}), start: Date.now() };
    if (!zustand.werte.__clientId) zustand.werte.__clientId = (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2) + Date.now());
    if (!zustand.werte.__start) zustand.werte.__start = zustand.start; // Ausfüllzeit zählt ab dem ersten Öffnen, auch nach Neuladen
    zustand.start = zustand.werte.__start;
    const mitGeschwistern = f.key.indexOf('kind') === 0;
    if (!mitGeschwistern || !Array.isArray(zustand.werte.__geschwister)) zustand.werte.__geschwister = [];
    zustand.ergebnisse = {}; // schon gespeicherte Kinder, damit "Noch einmal senden" niemanden doppelt schickt
    const geschwister = () => zustand.werte.__geschwister;
    const kopie = (fd, id) => Object.assign({}, fd, { key: gKey(id, fd.key) });
    // Eine Seite je Schritt. Bei Geschwistern bekommt jeder Schritt mit Angaben je Kind eine eigene Seite pro Kind.
    // Die erste Seite ist die Ausnahme: dort stehen alle Kinder untereinander.
    function seiten() {
      const liste = [];
      f.schritte.forEach((s, i) => {
        liste.push({ s, i, kind: 0 });
        if (i > 0 && jeKind(s.felder).length) geschwister().forEach((id) => liste.push({ s, i, kind: id }));
      });
      return liste;
    }
    function seitenFelder(p) {
      if (p.kind) return jeKind(p.s.felder).map((fd) => kopie(fd, p.kind));
      if (p.i === 0) return p.s.felder.concat(...geschwister().map((id) => jeKind(p.s.felder).map((fd) => kopie(fd, id))));
      return p.s.felder;
    }
    function kindName(id) {
      const v = zustand.werte[id ? gKey(id, 'vorname') : 'vorname'];
      return v || (id ? (geschwister().indexOf(id) + 2) + '. Kind' : '1. Kind');
    }
    const anzahl = () => seiten().length + 1; // + Übersicht

    function fortschritt(i) {
      return el('div', null, [
        el('div', { klasse: 'schritt-info', text: f.titel + ', Schritt ' + (i + 1) + ' von ' + anzahl() }),
        el('div', { klasse: 'fortschritt', 'aria-hidden': 'true' }, Array.from({ length: anzahl() }, (_, k) => el('span', { klasse: k <= i ? 'fertig' : '' })))
      ]);
    }

    function zeigeSchritt() {
      const liste = seiten();
      if (zustand.schritt >= liste.length) return uebersicht();
      const p = liste[zustand.schritt];
      const s = { titel: p.s.titel, felder: seitenFelder(p) };
      const form = el('form', { novalidate: true });
      if (p.i === 0 && mitGeschwistern) ersteSeite(form, p);
      else s.felder.forEach((fd) => form.appendChild(feld(fd, zustand.werte)));
      const meldung = el('div', { klasse: 'meldung', hidden: true, role: 'alert' });
      form.appendChild(meldung);
      form.appendChild(el('div', { klasse: 'knopfreihe' }, [
        el('button', { klasse: 'knopf leer', type: 'button', text: 'Zurück', onclick: () => { lies(form, s); if (zustand.schritt === 0) einstieg(); else { zustand.schritt--; zeigeSchritt(); } } }),
        el('button', { klasse: 'knopf', type: 'submit', text: 'Weiter' })
      ]));
      form.addEventListener('submit', (ev) => {
        ev.preventDefault();
        lies(form, s);
        const fehler = pruefe(form, s);
        if (fehler) { meldung.hidden = false; meldung.textContent = fehler; return; }
        zustand.schritt++;
        zeigeSchritt();
      });
      const fuer = geschwister().length && p.i > 0 && jeKind(p.s.felder).length ? el('p', { klasse: 'fuer-kind', text: 'Für ' + kindName(p.kind) }) : null;
      zeige([fortschritt(zustand.schritt), el('h1', { text: s.titel }), fuer, form]);
    }

    // Erste Seite: das erste Kind, darunter die Geschwister und der Knopf, um ein weiteres Kind dazuzunehmen
    function ersteSeite(form, p) {
      p.s.felder.forEach((fd) => form.appendChild(feld(fd, zustand.werte)));
      const alle = { felder: seitenFelder(p) };
      geschwister().forEach((id, pos) => {
        const box = el('fieldset', { klasse: 'geschwister' }, [el('legend', { text: (pos + 2) + '. Kind' })]);
        jeKind(p.s.felder).forEach((fd) => box.appendChild(feld(kopie(fd, id), zustand.werte)));
        if (zustand.ergebnisse[id]) box.appendChild(el('p', { klasse: 'grau', text: 'Dieses Kind ist schon angemeldet (Nummer ' + zustand.ergebnisse[id].nr + '). Änderungen bitte per Mail an uns.' }));
        else box.appendChild(el('button', { klasse: 'knopf leer klein', type: 'button', text: 'Dieses Kind wieder entfernen', onclick: () => {
          lies(form, alle);
          Object.keys(zustand.werte).forEach((k) => { if (k.indexOf(gKey(id, '')) === 0) delete zustand.werte[k]; });
          zustand.werte.__geschwister = geschwister().filter((x) => x !== id);
          speichereEntwurf(f, zustand.werte);
          zeigeSchritt();
        } }));
        form.appendChild(box);
      });
      if (geschwister().length < MAX_GESCHWISTER) {
        form.appendChild(el('div', { klasse: 'feld geschwister-dazu' }, [
          el('button', { klasse: 'knopf leer', type: 'button', text: 'Geschwisterkind hinzufügen', onclick: () => {
            lies(form, alle);
            const id = Math.max(0, ...geschwister(), zustand.werte.__letzteId || 0) + 1;
            zustand.werte.__letzteId = id;
            zustand.werte.__geschwister = geschwister().concat(id);
            if (zustand.werte.nachname) zustand.werte[gKey(id, 'nachname')] = zustand.werte.nachname;
            speichereEntwurf(f, zustand.werte);
            zeigeSchritt();
            const neu = app.querySelector('[name="' + gKey(id, 'vorname') + '"]');
            if (neu) neu.focus();
          } }),
          el('span', { klasse: 'hilfe', text: 'Geschwister können Sie hier gleich mit anmelden. Adresse und Elternangaben füllen Sie dann nur einmal aus, jedes Kind bekommt eine eigene Anmeldenummer.' })
        ]));
      }
    }

    function lies(form, s) {
      s.felder.forEach((fd) => {
        if (fd.typ === 'tage') zustand.werte[fd.key] = Array.from(form.querySelectorAll('input[name="' + fd.key + '"]:checked')).map((x) => x.value);
        else if (fd.typ === 'haken') zustand.werte[fd.key] = !!form.querySelector('input[name="' + fd.key + '"]:checked');
        else if (fd.typ === 'janein' || (fd.typ === 'auswahl' && fd.optionen.length <= 4)) {
          const x = form.querySelector('input[name="' + fd.key + '"]:checked'); zustand.werte[fd.key] = x ? x.value : '';
        } else { const x = form.querySelector('[name="' + fd.key + '"]'); zustand.werte[fd.key] = x ? x.value.trim() : ''; }
      });
      speichereEntwurf(f, zustand.werte);
    }

    function pruefe(form, s) {
      form.querySelectorAll('.hatfehler').forEach((x) => x.classList.remove('hatfehler'));
      form.querySelectorAll('.fehler').forEach((x) => x.remove());
      let erste = null;
      s.felder.forEach((fd) => {
        const v = zustand.werte[fd.key];
        let fehler = '';
        if (fd.typ === 'tage') { if (fd.pflicht && !v.length) fehler = 'Bitte mindestens einen Tag auswählen.'; }
        else if (fd.typ === 'haken') { if (fd.pflicht && !v) fehler = 'Bitte bestätigen.'; }
        else if (fd.pflicht && !v) fehler = 'Bitte ausfüllen.';
        else if (v && fd.typ === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) fehler = 'Bitte eine gültige E-Mail-Adresse eingeben.';
        else if (v && fd.typ === 'tel' && v.replace(/\D/g, '').length < 6) fehler = 'Die Nummer ist zu kurz.';
        else if (v && fd.typ === 'date') { const d = S.datumAus(v); if (!d || d > new Date() || d.getFullYear() < 1930) fehler = 'Bitte ein gültiges Datum eingeben.'; }
        else if (v && fd.typ === 'zahl') { const n = parseInt(v, 10); if (isNaN(n) || n < (fd.min || 0) || n > (fd.max || 999)) fehler = 'Bitte eine Zahl eingeben.'; }
        if (fehler) {
          const box = form.querySelector('[data-feld="' + fd.key + '"]');
          box.classList.add('hatfehler');
          box.appendChild(el('p', { klasse: 'fehler', id: 'f-' + fd.key, text: fehler }));
          const inp = box.querySelector('input, select, textarea');
          if (inp) inp.setAttribute('aria-describedby', 'f-' + fd.key);
          if (!erste) erste = inp;
        }
      });
      if (erste) { erste.focus(); return 'Bitte die rot markierten Felder prüfen.'; }
      return '';
    }

    function uebersichtZeile(dl, fd, v) {
      let t = Array.isArray(v) ? v.map((iso) => S.kurz(S.datumAus(iso), true)).join(', ') : v === true ? 'ja' : v === false ? 'nein' : v;
      if (fd.typ === 'date' && v) t = S.kurz(S.datumAus(v)) + S.datumAus(v).getFullYear();
      if (fd.typ === 'haken') t = v ? 'bestätigt' : 'nicht bestätigt';
      dl.appendChild(el('dt', { text: fd.typ === 'haken' ? ({ erstversorgung: 'Erstversorgung', einwilligung_gesundheit: 'Einwilligung Gesundheit' }[fd.key] || 'Hinweise') : fd.label }));
      dl.appendChild(el('dd', { text: t || '–' }));
    }

    function uebersicht() {
      const alleFelder = [].concat(...f.schritte.map((s) => s.felder));
      let dl;
      if (!geschwister().length) {
        dl = el('dl', { klasse: 'uebersicht' });
        alleFelder.forEach((fd) => uebersichtZeile(dl, fd, zustand.werte[fd.key]));
      } else {
        // Je Kind ein Block, danach was für alle gilt
        dl = el('div', null, [0].concat(geschwister()).map((id) => {
          const d = el('dl', { klasse: 'uebersicht' });
          jeKind(alleFelder).forEach((fd) => uebersichtZeile(d, fd, zustand.werte[id ? gKey(id, fd.key) : fd.key]));
          return el('section', { klasse: 'uebersicht-kind' }, [el('h2', { text: kindName(id) }), d]);
        }));
        const gem = el('dl', { klasse: 'uebersicht' });
        alleFelder.filter((fd) => GEMEINSAM.indexOf(fd.key) >= 0).forEach((fd) => uebersichtZeile(gem, fd, zustand.werte[fd.key]));
        dl.appendChild(el('section', { klasse: 'uebersicht-kind' }, [el('h2', { text: 'Für alle Kinder' }), gem]));
      }
      const meldung = el('div', { klasse: 'meldung', hidden: true, role: 'alert' });
      const sendeKnopf = el('button', { klasse: 'knopf gruen breit', type: 'button', text: geschwister().length ? 'Alle ' + (geschwister().length + 1) + ' Kinder verbindlich anmelden' : 'Verbindlich anmelden' });
      sendeKnopf.addEventListener('click', () => absenden(sendeKnopf, meldung));
      zeige([fortschritt(seiten().length), el('h1', { text: 'Alles richtig?' }),
        el('p', { text: f.anrede === 'du' ? 'Bitte schau noch einmal drüber. Mit „Zurück“ kannst du alles ändern.' : 'Bitte prüfen Sie Ihre Angaben. Mit „Zurück“ können Sie alles ändern.' }),
        dl, el('input', { klasse: 'honig', id: 'webseite', tabindex: '-1', autocomplete: 'off', 'aria-hidden': 'true' }),
        meldung,
        el('div', { klasse: 'knopfreihe', style: 'margin-top:20px' }, [el('button', { klasse: 'knopf leer', type: 'button', text: 'Zurück', onclick: () => { zustand.schritt--; zeigeSchritt(); } }), sendeKnopf])]);
    }

    // Werte für ein Kind: was für alle gilt, dazu die eigenen Angaben des Kindes
    function werteFuer(id) {
      const w = {};
      Object.keys(zustand.werte).forEach((k) => { if (k.indexOf('__') < 0) w[k] = zustand.werte[k]; });
      if (id) {
        jeKind([].concat(...f.schritte.map((s) => s.felder))).forEach((fd) => {
          const v = zustand.werte[gKey(id, fd.key)];
          w[fd.key] = v === undefined ? (fd.typ === 'haken' ? false : fd.typ === 'tage' ? [] : '') : v;
        });
      }
      return w;
    }

    async function absenden(knopf, meldung) {
      knopf.disabled = true; knopf.textContent = 'Wird gesendet …'; meldung.hidden = true;
      const hp = (document.getElementById('webseite') || {}).value || '';
      const kinder = [0].concat(geschwister());
      let aktuell = null;
      try {
        for (const id of kinder) {
          if (zustand.ergebnisse[id]) continue;
          aktuell = id;
          const werte = werteFuer(id);
          const clientId = zustand.werte.__clientId + (id ? '-' + id : '');
          let r = await S.sende({ typ: 'anmeldung', pfad: PFAD, formular: f.key, werte, clientId, hp, dauer: Date.now() - zustand.start });
          if (r.vorschau) r = vorschauErgebnis(f, werte, kinder.length > 1);
          if (!r.ok) throw Object.assign(new Error('abgelehnt'), { text: r.fehler });
          r.name = r.name || [werte.vorname, werte.nachname].filter(Boolean).join(' ') || werte.name || 'Die Anmeldung';
          r.aktion = r.aktion || aktion.name;
          zustand.ergebnisse[id] = r;
        }
        loescheEntwurf(f);
        if (kinder.length === 1) danke(f, zustand.ergebnisse[0]);
        else dankeMehrere(f, kinder.map((id) => zustand.ergebnisse[id]));
      } catch (e) {
        meldung.hidden = false;
        const fertig = kinder.filter((id) => zustand.ergebnisse[id]).map((id) => zustand.ergebnisse[id].name);
        const vorher = fertig.length ? (fertig.join(' und ') + (fertig.length > 1 ? ' sind' : ' ist') + ' schon angemeldet. Für ' + kindName(aktuell) + ' hat es noch nicht geklappt. ') : '';
        meldung.textContent = vorher + (e.text || (f.anrede === 'du' ? 'Gerade keine Verbindung. Deine Angaben sind auf diesem Handy gespeichert. Bitte gleich auf „Noch einmal senden“ tippen.' : (fertig.length ? 'Gerade keine Verbindung. Bitte gleich auf „Noch einmal senden“ tippen.' : 'Gerade keine Verbindung. Ihre Angaben sind auf diesem Handy gespeichert. Bitte gleich auf „Noch einmal senden“ tippen.')));
        knopf.disabled = false; knopf.textContent = 'Noch einmal senden';
      }
    }

    zeigeSchritt();
  }

  function feld(fd, werte) {
    const id = 'f_' + fd.key, v = werte[fd.key];
    const box = el('div', { klasse: 'feld', 'data-feld': fd.key });
    const pfl = fd.pflicht ? '' : ' (freiwillig)';
    const hilfe = fd.hilfe ? el('span', { klasse: 'hilfe', id: id + '_h', text: fd.hilfe }) : null;

    if (fd.typ === 'janein' || (fd.typ === 'auswahl' && fd.optionen.length <= 4)) {
      const opt = fd.typ === 'janein' ? ['ja', 'nein'] : fd.optionen;
      const fs = el('fieldset', { style: 'border:0;margin:0;padding:0' }, [el('legend', { klasse: 'label', text: fd.label + pfl, style: 'font-weight:700;margin-bottom:6px;padding:0' }), hilfe,
        el('div', { klasse: 'wahl' }, opt.map((o) => el('label', null, [el('input', { type: 'radio', name: fd.key, value: o, checked: v === o }), o])))]);
      box.appendChild(fs);
      return box;
    }
    if (fd.typ === 'haken') {
      box.appendChild(el('label', { klasse: 'haken' }, [el('input', { type: 'checkbox', name: fd.key, checked: v === true }), el('span', { text: fd.label })]));
      return box;
    }
    if (fd.typ === 'tage') {
      const sel = Array.isArray(v) ? v : [];
      const tage = aktion.tage || [];
      const lagerTage = tage.filter((t) => !t.vorlager).map((t) => t.iso);
      const raster = el('div', { klasse: 'wahl tage' }, tage.map((t) => el('label', null, [el('input', { type: 'checkbox', name: fd.key, value: t.iso, checked: sel.indexOf(t.iso) >= 0 }), el('span', null, [t.text, t.vorlager ? el('span', { klasse: 'vl', text: 'Vorlager' }) : null])])));
      const alle = el('button', { klasse: 'knopf leer', type: 'button', text: 'Alle Lagertage ankreuzen', style: 'margin:0 0 10px', onclick: () => raster.querySelectorAll('input').forEach((x) => { if (lagerTage.indexOf(x.value) >= 0) x.checked = true; }) });
      const p = aktion.preise || {};
      box.appendChild(el('fieldset', { style: 'border:0;margin:0;padding:0' }, [el('legend', { klasse: 'label', text: fd.label, style: 'font-weight:700;margin-bottom:6px;padding:0' }),
        p.vorlagertag ? el('span', { klasse: 'hilfe', text: 'Lager ' + (p.leiter || 0) + ' €, jeder Vorlagertag ' + p.vorlagertag + ' € dazu.' }) : null, alle, raster]));
      return box;
    }
    box.appendChild(el('label', { for: id, text: fd.label + pfl }));
    if (hilfe) box.appendChild(hilfe);
    let inp;
    if (fd.typ === 'textarea') inp = el('textarea', { id, name: fd.key, maxlength: fd.max || 600 });
    else if (fd.typ === 'auswahl') inp = el('select', { id, name: fd.key }, [el('option', { value: '', text: 'Bitte wählen' })].concat(fd.optionen.map((o) => el('option', { value: o, text: o, selected: v === o }))));
    else {
      const typ = { email: 'email', tel: 'tel', date: 'date', zahl: 'number' }[fd.typ] || 'text';
      const auto = { vorname: 'given-name', nachname: 'family-name', geburtsdatum: 'bday', strasse: 'street-address', eltern_name: 'name', eltern_telefon: 'tel', telefon: 'tel', eltern_email: 'email', email: 'email', name: 'name' }[fd.key];
      inp = el('input', { id, name: fd.key, type: typ, maxlength: fd.max || null, min: fd.typ === 'zahl' ? (fd.min || 0) : null, max: fd.typ === 'zahl' ? (fd.max || 99) : null, autocomplete: auto || 'off', inputmode: fd.typ === 'tel' ? 'tel' : null });
    }
    if (v !== undefined && fd.typ !== 'auswahl') inp.value = v;
    if (hilfe) inp.setAttribute('aria-describedby', id + '_h');
    box.appendChild(inp);
    return box;
  }

  // ------------------------------------------------------------ Danke-Seite
  function danke(f, r) {
    const teile = [];
    if (r.vorschau) teile.push(el('div', { klasse: 'meldung gut', text: 'Vorschau: Diese Anmeldung wurde nicht gespeichert.' }));
    if (r.warteliste) {
      teile.push(el('h1', { text: 'Auf der Warteliste' }));
      teile.push(el('p', { text: 'Die Plätze sind gerade voll. ' + r.name + ' steht auf der Warteliste (Nummer ' + r.nr + '). Sobald ein Platz frei wird, melden wir uns. Bitte noch nichts bezahlen.' }));
    } else {
      if (r.schonAngemeldet) {
        teile.push(el('h1', { text: 'Schon angemeldet' }));
        teile.push(el('p', { text: r.name + ' war bereits für ' + r.aktion + ' angemeldet (Anmeldenummer ' + r.nr + '). Es wurde keine zweite Anmeldung angelegt.' }));
      } else {
        teile.push(el('h1', { text: 'Danke, die Anmeldung ist da.' }));
        teile.push(el('p', { text: r.name + ' ist für ' + r.aktion + ' angemeldet. Anmeldenummer ' + r.nr + '.' }));
      }
      if (r.betrag) {
        const zahl = el('div', { klasse: 'karte hell', style: 'margin:18px 0' }, [
          el('div', { klasse: 'grau', text: 'Beitrag' + (r.rabatt ? ' mit Geschwisterrabatt' : '') }),
          el('div', { klasse: 'betrag', text: r.betrag + ' €' }),
          ...(r.geschwisterAngepasst || []).map((g) => el('p', { text: 'Der Beitrag für ' + g.name + ' sinkt dadurch ebenfalls auf ' + g.betrag + ' €. Falls schon mehr bezahlt wurde, verrechnen wir das.' })),
          el('p', { text: r.ueberweisung ? 'Bitte bar in der Gruppenstunde oder bei den Stammesvorsitzenden bezahlen oder überweisen.' : 'Bitte bar in der Gruppenstunde oder bei den Stammesvorsitzenden bezahlen.' })
        ]);
        if (r.ueberweisung) {
          const u = r.ueberweisung;
          zahl.appendChild(el('dl', { klasse: 'uebersicht' }, [
            el('dt', { text: 'Empfänger' }), el('dd', { text: u.empfaenger }),
            el('dt', { text: 'IBAN' }), el('dd', { text: u.iban.replace(/(.{4})/g, '$1 ').trim() }),
            el('dt', { text: 'Verwendungszweck' }), el('dd', { text: r.verwendungszweck })
          ]));
          const qr = girocode(u, r.betrag, r.verwendungszweck);
          if (qr) zahl.appendChild(el('div', { klasse: 'qr', style: 'margin-top:14px' }, [qr, el('p', { klasse: 'grau klein', text: 'Mit der Banking-App scannen, dann ist alles ausgefüllt.' })]));
        }
        teile.push(zahl);
      }
    }
    const du = f.anrede === 'du';
    if (r.schonAngemeldet) teile.push(el('p', { text: du ? 'Die Bestätigung hast du schon per Mail bekommen. Etwas ändern? Einfach auf die Mail antworten.' : 'Die Bestätigung haben Sie schon per Mail bekommen. Etwas ändern? Einfach auf die Mail antworten.' }));
    else teile.push(el('p', { text: du ? 'Eine Bestätigung kommt gleich per Mail. Falls nicht, schau bitte auch im Spam-Ordner nach.' : 'Eine Bestätigung kommt gleich per Mail. Falls nicht, schauen Sie bitte auch im Spam-Ordner nach.' }));
    teile.push(kontaktZeile());
    const knoepfe = [];
    if (r.eltern && f.key.indexOf('kind') === 0) knoepfe.push(el('button', { klasse: 'knopf', type: 'button', text: 'Geschwisterkind anmelden', onclick: () => {
      const v = Object.assign({}, r.eltern);
      assistent(f, v);
    } }));
    knoepfe.push(el('a', { klasse: 'knopf leer', href: S.BASIS, text: 'Zur Startseite' }));
    teile.push(el('div', { klasse: 'knopfreihe' }, knoepfe));
    const pl = packlisteBlock();
    if (pl) teile.push(el('details', { klasse: 'mehr', style: 'margin-top:20px' }, [el('summary', { text: 'Packliste ansehen' }), pl]));
    zeige(teile);
  }

  // Danke-Seite, wenn mehrere Geschwister in einer Anmeldung kamen: jedes Kind mit Nummer, ein Betrag zusammen
  function dankeMehrere(f, liste) {
    const teile = [];
    if (liste.some((r) => r.vorschau)) teile.push(el('div', { klasse: 'meldung gut', text: 'Vorschau: Diese Anmeldungen wurden nicht gespeichert.' }));
    teile.push(el('h1', { text: 'Danke, die Anmeldungen sind da.' }));
    // Spätere Antworten senken den Beitrag der zuerst angemeldeten Geschwister, das wird hier gleich mit eingerechnet
    const betrag = {};
    liste.forEach((r) => { if (!r.schonAngemeldet && !r.warteliste && r.betrag) betrag[r.name] = Number(r.betrag); });
    const andere = [];
    const angepasst = {};
    liste.forEach((r) => (r.geschwisterAngepasst || []).forEach((g) => { if (g.name in betrag) { betrag[g.name] = Number(g.betrag); angepasst[g.name] = true; } else andere.push(g); }));
    // Kam eine Antwort doppelt (Verbindung weg, dann noch einmal gesendet), fehlt dort der Hinweis auf die gesenkten Beiträge.
    // Hat ein Kind den Rabatt, gilt er nach der Regel auch für die vorher angemeldeten Geschwister.
    const nachlass = Number((aktion.preise || {}).geschwisterrabatt) || 0;
    if (nachlass && liste.some((r) => r.rabatt && !r.warteliste && !r.schonAngemeldet)) {
      liste.forEach((r) => { if (r.name in betrag && !r.rabatt && !angepasst[r.name]) betrag[r.name] = Math.max(0, betrag[r.name] - nachlass); });
    }
    teile.push(el('ul', { klasse: 'kinderliste' }, liste.map((r) => el('li', null, [el('b', { text: r.name }), el('span', { text:
      r.schonAngemeldet ? 'war bereits angemeldet (Anmeldenummer ' + r.nr + '), keine zweite Anmeldung.'
        : r.warteliste ? 'steht auf der Warteliste (Nummer ' + r.nr + '). Für ' + r.name.split(' ')[0] + ' bitte noch nichts bezahlen.'
          : 'angemeldet, Anmeldenummer ' + r.nr + (r.name in betrag ? ', ' + betrag[r.name] + ' €' : '') + '.' })]))));
    const zahlen = Object.keys(betrag);
    const summe = zahlen.reduce((x, n) => x + betrag[n], 0);
    if (summe) {
      const mitRabatt = liste.some((r) => r.rabatt);
      const u = (liste.find((r) => r.ueberweisung) || {}).ueberweisung;
      const zweck = zahlen.join(', ').slice(0, 140);
      const zahl = el('div', { klasse: 'karte hell', style: 'margin:18px 0' }, [
        el('div', { klasse: 'grau', text: 'Beitrag zusammen' + (mitRabatt ? ' mit Geschwisterrabatt' : '') }),
        el('div', { klasse: 'betrag', text: summe + ' €' }),
        ...andere.map((g) => el('p', { text: 'Der Beitrag für ' + g.name + ' sinkt dadurch ebenfalls auf ' + g.betrag + ' €. Falls schon mehr bezahlt wurde, verrechnen wir das.' })),
        el('p', { text: u ? 'Bitte bar in der Gruppenstunde oder bei den Stammesvorsitzenden bezahlen oder überweisen. Eine Überweisung für alle Kinder zusammen reicht.' : 'Bitte bar in der Gruppenstunde oder bei den Stammesvorsitzenden bezahlen.' })
      ]);
      if (u) {
        zahl.appendChild(el('dl', { klasse: 'uebersicht' }, [
          el('dt', { text: 'Empfänger' }), el('dd', { text: u.empfaenger }),
          el('dt', { text: 'IBAN' }), el('dd', { text: u.iban.replace(/(.{4})/g, '$1 ').trim() }),
          el('dt', { text: 'Verwendungszweck' }), el('dd', { text: zweck })
        ]));
        const qr = girocode(u, summe, zweck);
        if (qr) zahl.appendChild(el('div', { klasse: 'qr', style: 'margin-top:14px' }, [qr, el('p', { klasse: 'grau klein', text: 'Mit der Banking-App scannen, dann ist alles ausgefüllt.' })]));
      }
      teile.push(zahl);
    }
    teile.push(el('p', { text: 'Für jedes Kind kommt gleich eine eigene Bestätigung per Mail. Falls nicht, schauen Sie bitte auch im Spam-Ordner nach.' }));
    teile.push(kontaktZeile());
    const eltern = (liste.find((r) => r.eltern) || {}).eltern;
    const knoepfe = [];
    if (eltern) knoepfe.push(el('button', { klasse: 'knopf', type: 'button', text: 'Noch ein Geschwisterkind anmelden', onclick: () => assistent(f, Object.assign({}, eltern)) }));
    knoepfe.push(el('a', { klasse: 'knopf leer', href: S.BASIS, text: 'Zur Startseite' }));
    teile.push(el('div', { klasse: 'knopfreihe' }, knoepfe));
    const pl = packlisteBlock();
    if (pl) teile.push(el('details', { klasse: 'mehr', style: 'margin-top:20px' }, [el('summary', { text: 'Packliste ansehen' }), pl]));
    zeige(teile);
  }

  // GiroCode (EPC-QR) für Banking-Apps
  function girocode(u, betrag, zweck) {
    if (!window.qrcode || !u.iban) return null;
    const daten = ['BCD', '002', '1', 'SCT', u.bic || '', (u.empfaenger || '').slice(0, 70), u.iban, 'EUR' + Number(betrag).toFixed(2), '', '', (zweck || '').slice(0, 140)].join('\n');
    try {
      window.qrcode.stringToBytes = window.qrcode.stringToBytesFuncs['UTF-8'];
      const q = window.qrcode(0, 'M');
      q.addData(daten, 'Byte'); q.make();
      const n = q.getModuleCount();
      let d = '';
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += 'M' + x + ' ' + y + 'h1v1h-1z';
      const ns = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(ns, 'svg');
      svg.setAttribute('viewBox', '-4 -4 ' + (n + 8) + ' ' + (n + 8));
      svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', 'GiroCode für die Überweisung');
      const p = document.createElementNS(ns, 'path'); p.setAttribute('d', d); p.setAttribute('fill', '#000');
      svg.appendChild(p);
      return svg;
    } catch (e) { return null; }
  }

  // Vorschau ohne Tabelle: Ergebnis so rechnen, wie es die Tabelle täte
  function vorschauErgebnis(f, w, mehrereKinder) {
    const p = aktion.preise || {};
    let betrag;
    if (f.key === 'leiter' || f.key === 'erwachsene') betrag = (p.leiter || 0) + (w.tage || []).filter((iso) => (aktion.tage || []).some((t) => t.iso === iso && t.vorlager)).length * (p.vorlagertag || 0);
    else betrag = w.mitglied === 'Gast' ? p.gast : p.mitglied;
    const rabatt = !!(mehrereKinder && p.geschwisterrabatt && betrag);
    if (rabatt) betrag = Math.max(0, betrag - p.geschwisterrabatt);
    const name = [w.vorname, w.nachname].filter(Boolean).join(' ') || w.name;
    return { ok: true, vorschau: true, nr: PFAD.slice(0, 2).toUpperCase() + '-000', name, aktion: aktion.name, betrag, rabatt, verwendungszweck: name,
      ueberweisung: { empfaenger: 'Beispiel, echte Kontodaten kommen aus der Tabelle', iban: 'DE00000000000000000000', bic: '' },
      eltern: w.eltern_name ? { eltern_name: w.eltern_name, eltern_telefon: w.eltern_telefon, eltern_telefon2: w.eltern_telefon2 || '', eltern_email: w.eltern_email, strasse: w.strasse || '', plz_ort: w.plz_ort || '' } : null };
  }

  laden();
})();
