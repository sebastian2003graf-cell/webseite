/* DPSG Stamm Grafenau – gemeinsame Funktionen und Startseite */
(function () {
  'use strict';
  const BASIS = document.body.getAttribute('data-basis') || '';
  const KONFIG = window.KONFIG || {};
  // Feste Kurzpfade haben eine eigene Seite, neue Aktionen aus der Tabelle laufen über /anmeldung/#pfad
  const FESTE_PFADE = ['lager', 'legoland', 'hajk', 'waldmichl', 'baum'];
  const aktionLink = (pfad) => BASIS + (FESTE_PFADE.indexOf(pfad) >= 0 ? pfad + '/' : 'anmeldung/#' + encodeURIComponent(pfad));

  // Kleiner Baukasten für sichere HTML-Elemente (Text immer als textContent)
  function el(tag, attr, kinder) {
    const e = document.createElement(tag);
    if (attr) for (const k in attr) {
      const v = attr[k];
      if (v === null || v === undefined || v === false) continue;
      if (k === 'text') e.textContent = v;
      else if (k === 'klasse') e.className = v;
      else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? '' : v);
    }
    (Array.isArray(kinder) ? kinder : kinder ? [kinder] : []).forEach((k) => {
      if (k === null || k === undefined || k === false) return;
      e.appendChild(typeof k === 'string' ? document.createTextNode(k) : k);
    });
    return e;
  }

  function mitZeitlimit(promise, ms) {
    return Promise.race([promise, new Promise((_, nein) => setTimeout(() => nein(new Error('Zeitlimit')), ms))]);
  }

  async function holeJson(url, ms) {
    const r = await mitZeitlimit(fetch(url, { cache: 'no-store' }), ms || 9000);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  }

  // Inhalte: zuerst aus der Tabelle (Schnittstelle), sonst aus der Notfall-Datei inhalte.json
  async function holeInhalte() {
    if (KONFIG.api) {
      try {
        const d = await holeJson(KONFIG.api + '?a=inhalt');
        if (d && d.ok) return d;
      } catch (e) { /* weiter mit Notfall-Datei */ }
    }
    return holeJson(BASIS + 'inhalte.json');
  }

  async function sende(daten) {
    if (!KONFIG.api) {
      await new Promise((ja) => setTimeout(ja, 600));
      return { vorschau: true };
    }
    // text/plain vermeidet die Vorab-Anfrage des Browsers, die Apps Script nicht beantwortet
    const r = await mitZeitlimit(fetch(KONFIG.api, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(daten) }), 30000);
    return r.json();
  }

  const WOCHENTAGE = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
  function datumAus(iso) { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || ''); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; }
  function kurz(d, mitTag) { return (mitTag ? WOCHENTAGE[d.getDay()] + ' ' : '') + String(d.getDate()).padStart(2, '0') + '.' + String(d.getMonth() + 1).padStart(2, '0') + '.'; }
  function zeitraum(von, bis, mitJahr) {
    const a = datumAus(von), b = datumAus(bis);
    if (!a) return '';
    const j = mitJahr ? a.getFullYear() : '';
    if (!b || +a === +b) return kurz(a, true) + j;
    return kurz(a, true) + ' bis ' + kurz(b, true) + (mitJahr ? b.getFullYear() : '');
  }

  // Menü und Logo
  function kopfEinrichten() {
    const knopf = document.querySelector('.menueknopf');
    const menue = document.getElementById('menue');
    if (knopf && menue) knopf.addEventListener('click', () => {
      const offen = menue.classList.toggle('offen');
      knopf.setAttribute('aria-expanded', offen ? 'true' : 'false');
    });
    document.querySelectorAll('img[data-wegwenn-fehlt]').forEach((img) => {
      img.addEventListener('error', () => { img.style.display = 'none'; });
      if (img.complete && !img.naturalWidth) img.style.display = 'none';
    });
  }

  function hinweisZeigen(text) {
    if (!text) return;
    const ziel = document.getElementById('hinweis');
    if (ziel) { ziel.textContent = text; ziel.hidden = false; }
  }

  // ---------------------------------------------------------------- Startseite
  function startseite(d) {
    hinweisZeigen(d.hinweis);

    // Aktionen
    const box = document.getElementById('aktionen');
    if (box) {
      box.textContent = '';
      const liste = (d.aktionen || []).filter((a) => a.status === 'offen' || (a.status === 'bald' && a.beginn));
      liste.sort((x, y) => (x.status === 'offen' ? 0 : 1) - (y.status === 'offen' ? 0 : 1) || String(x.beginn).localeCompare(String(y.beginn)));
      liste.slice(0, 4).forEach((a) => {
        const offen = a.status === 'offen';
        box.appendChild(el('article', { klasse: 'karte hell' }, [
          el('div', { klasse: 'marke-klein', text: offen ? 'Anmeldung offen' : 'Anmeldung öffnet bald' }),
          el('h3', { text: a.name, style: 'font-size:1.45rem;margin-top:6px' }),
          a.einleitung ? el('p', { text: a.einleitung }) : null,
          a.beginn ? el('p', { klasse: 'grau', style: 'margin:0', text: zeitraum(a.beginn, a.ende, true) }) : null,
          a.ort ? el('p', { klasse: 'grau', text: a.ort }) : null,
          el('a', { klasse: 'knopf ' + (offen ? 'gruen breit' : 'leer breit'), href: aktionLink(a.pfad), text: offen ? 'Jetzt anmelden' : 'Mehr erfahren' })
        ]));
      });
      document.getElementById('aktionen-abschnitt').hidden = !liste.length;
    }

    // Gruppenstunden
    const gr = document.getElementById('gruppen');
    if (gr) {
      gr.textContent = '';
      (d.gruppenstunden || []).forEach((g) => {
        const zeit = [g.wochentag, g.uhrzeit].filter(Boolean).join(', ');
        gr.appendChild(el('div', { klasse: 'gruppe' }, [
          el('div', { klasse: 'farbe', style: 'background:' + (/^#[0-9a-f]{3,6}$/i.test(g.farbe) ? g.farbe : '#8a94a8') }),
          el('div', null, [
            el('b', { text: g.stufe }),
            el('span', { klasse: 'klein', text: g.alter }),
            el('div', { text: zeit || 'Zeit erfragen' }),
            g.ort ? el('div', { klasse: 'klein', text: g.ort }) : null,
            g.ansprechpartner ? el('div', { klasse: 'klein', text: 'Ansprechpartner: ' + g.ansprechpartner }) : null
          ])
        ]));
      });
      const sp = document.getElementById('stammplatz');
      if (sp && d.kontakt && d.kontakt.stammplatz) sp.textContent = 'Treffpunkt ist unser Stammplatz, ' + d.kontakt.stammplatz + '.';
    }

    // Termine
    const tl = document.getElementById('termine-liste');
    if (tl) {
      tl.textContent = '';
      (d.termine || []).slice(0, 8).forEach((t) => {
        const a = datumAus(t.von), b = datumAus(t.bis);
        const datum = b && +b !== +a ? kurz(a) + '–' + kurz(b) : kurz(a, true);
        const titel = t.pfad ? el('a', { href: aktionLink(t.pfad), text: t.titel }) : document.createTextNode(t.titel);
        tl.appendChild(el('li', null, [el('span', { klasse: 'datum', text: datum }), el('div', null, [titel, t.ort ? el('div', { klasse: 'ort', text: t.ort }) : null])]));
      });
      if (!(d.termine || []).length) tl.appendChild(el('li', { text: 'Neue Termine folgen bald.' }));
      const ics = document.getElementById('kalender');
      if (ics) ics.onclick = () => kalenderDatei(d.termine || []);
    }

    // Kontakt
    if (d.kontakt) {
      document.querySelectorAll('[data-kontakt-mail]').forEach((a) => { a.textContent = d.kontakt.mail; a.href = 'mailto:' + d.kontakt.mail; });
      document.querySelectorAll('[data-kontakt-stavos]').forEach((x) => { if (d.kontakt.stavos) x.textContent = 'Stammesvorsitzende: ' + d.kontakt.stavos; });
      document.querySelectorAll('[data-kontakt-telefon]').forEach((x) => { if (d.kontakt.telefon) { x.hidden = false; x.textContent = 'Telefon ' + d.kontakt.telefon; } });
    }
  }

  function kalenderDatei(termine) {
    const f = (d) => d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0');
    const esc = (s) => String(s || '').replace(/[\\;,]/g, (c) => '\\' + c).replace(/\n/g, '\\n');
    const z = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//DPSG Stamm Grafenau//Termine//DE'];
    termine.forEach((t, i) => {
      const a = datumAus(t.von); const b = datumAus(t.bis) || a;
      const nach = new Date(b.getFullYear(), b.getMonth(), b.getDate() + 1);
      z.push('BEGIN:VEVENT', 'UID:termin-' + f(a) + '-' + i + '@pfadfinder-grafenau.de', 'DTSTAMP:' + f(new Date()) + 'T000000Z',
        'DTSTART;VALUE=DATE:' + f(a), 'DTEND;VALUE=DATE:' + f(nach), 'SUMMARY:' + esc('Pfadfinder: ' + t.titel), 'LOCATION:' + esc(t.ort), 'END:VEVENT');
    });
    z.push('END:VCALENDAR');
    const url = URL.createObjectURL(new Blob([z.join('\r\n')], { type: 'text/calendar' }));
    const a = el('a', { href: url, download: 'Pfadfinder-Termine.ics' });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  // Schnupperstunde
  function schnupperFormular() {
    const f = document.getElementById('schnupper');
    if (!f) return;
    const start = Date.now();
    f.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const fd = new FormData(f);
      const msg = document.getElementById('schnupper-meldung');
      msg.hidden = false;
      if (!String(fd.get('name') || '').trim() || !String(fd.get('kontakt') || '').trim()) {
        msg.className = 'meldung'; msg.textContent = 'Bitte Name und Telefonnummer oder E-Mail angeben.'; return;
      }
      const knopf = f.querySelector('button[type=submit]');
      knopf.disabled = true; knopf.textContent = 'Wird gesendet …';
      try {
        const r = await sende({ typ: 'schnupper', name: fd.get('name'), alter: fd.get('alter'), kontakt: fd.get('kontakt'), nachricht: fd.get('nachricht'), hp: fd.get('webseite'), dauer: Date.now() - start });
        if (r.vorschau || r.ok) {
          f.reset();
          msg.className = 'meldung gut';
          msg.textContent = r.vorschau ? 'Vorschau: In der echten Seite geht die Anfrage jetzt an uns.' : 'Danke, wir melden uns in den nächsten Tagen.';
        } else { msg.className = 'meldung'; msg.textContent = r.fehler || 'Das hat nicht geklappt.'; }
      } catch (e) {
        msg.className = 'meldung'; msg.textContent = 'Keine Verbindung. Bitte später noch einmal versuchen oder eine Mail schreiben.';
      }
      knopf.disabled = false; knopf.textContent = 'Anfrage senden';
    });
  }

  window.STAMM = { el, holeJson, holeInhalte, sende, zeitraum, datumAus, kurz, hinweisZeigen, BASIS, KONFIG };

  kopfEinrichten();
  if (document.body.hasAttribute('data-startseite')) {
    schnupperFormular();
    holeInhalte().then(startseite).catch(() => {
      const box = document.getElementById('gruppen');
      if (box) box.textContent = 'Die Gruppenstunden konnten gerade nicht geladen werden.';
    });
  }
})();
