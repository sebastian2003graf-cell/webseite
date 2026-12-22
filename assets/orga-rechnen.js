/* Rechnungen für Orga, Bierkasse, Küche und Kassenbuch.
   Läuft im Browser (window.OrgaRechnen) und in den Tests (require). Ändert nichts, rechnet nur. */
(function (root, fabrik) {
  if (typeof module === 'object' && module.exports) module.exports = fabrik();
  else root.OrgaRechnen = fabrik();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function r2(n) { return Math.round((Number(n) || 0) * 100) / 100; }
  function gueltig(l) { return (l || []).filter(function (b) { return b.art !== 'storniert'; }); }
  function nachZeit(l) { return l.slice().sort(function (a, b) { return String(a.zeit).localeCompare(String(b.zeit)); }); }
  function tagVon(zeit) { return String(zeit).slice(0, 10); }
  function tageZwischen(a, b) { return Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 86400000); }

  // -------------------------------------------------------------------------
  // Bierkasse
  // -------------------------------------------------------------------------
  function bierkasse(bk, heute) {
    var b = nachZeit(gueltig(bk && bk.buchungen));
    var o = {
      offenBei: {}, eingezahlt: {}, eingezahltGesamt: 0, kasseSoll: 0, ausgaben: 0, kinderkasse: 0,
      letzteZaehlung: null, getraenke: [], verbrauchtWert: 0
    };
    var preise = {};
    ((bk && bk.getraenke) || []).forEach(function (g) { preise[g.name] = g.preis; });

    b.forEach(function (x) {
      var betrag = Number(x.betrag) || 0;
      if (x.art === 'Einzahlung') {
        o.offenBei[x.bei] = r2((o.offenBei[x.bei] || 0) + betrag);
        o.eingezahlt[x.name] = r2((o.eingezahlt[x.name] || 0) + betrag);
        o.eingezahltGesamt = r2(o.eingezahltGesamt + betrag);
      } else if (x.art === 'In Kasse') {
        o.offenBei[x.bei] = r2((o.offenBei[x.bei] || 0) - betrag);
        o.kasseSoll = r2(o.kasseSoll + betrag);
      } else if (x.art === 'Ausgabe') {
        o.kasseSoll = r2(o.kasseSoll - betrag);
        o.ausgaben = r2(o.ausgaben + betrag);
      } else if (x.art === 'Kinderkasse geleert') {
        o.kasseSoll = r2(o.kasseSoll + betrag);
        o.kinderkasse = r2(o.kinderkasse + betrag);
      } else if (x.art === 'Kassenzählung') {
        o.letzteZaehlung = { zeit: x.zeit, gezaehlt: r2(betrag), soll: o.kasseSoll, differenz: r2(betrag - o.kasseSoll) };
      }
    });
    Object.keys(o.offenBei).forEach(function (k) { if (!o.offenBei[k]) delete o.offenBei[k]; });

    // Getränke: Bestand aus Inventur (gezählt) und Lieferungen, Verbrauch zwischen zwei Zählungen
    var namen = [];
    ((bk && bk.getraenke) || []).forEach(function (g) { namen.push(g.name); });
    b.forEach(function (x) { if (x.getraenk && namen.indexOf(x.getraenk) < 0) namen.push(x.getraenk); });
    namen.forEach(function (name) {
      var g = { name: name, preis: preise[name] || 0, bestand: null, verbraucht: 0, ersterTag: null, letzteZaehlung: null, proTag: null, reichtTage: null, nachkaufen: false };
      b.forEach(function (x) {
        if (x.getraenk !== name) return;
        var k = Number(x.kisten) || 0;
        if (x.art === 'Lieferung') {
          g.bestand = (g.bestand || 0) + k;
          if (!g.ersterTag) g.ersterTag = tagVon(x.zeit);
        } else if (x.art === 'Inventur') {
          if (g.bestand !== null) g.verbraucht = r2(g.verbraucht + g.bestand - k);
          g.bestand = k;
          if (!g.ersterTag) g.ersterTag = tagVon(x.zeit);
          g.letzteZaehlung = tagVon(x.zeit);
        }
      });
      if (g.letzteZaehlung && g.ersterTag) {
        var tage = tageZwischen(g.ersterTag, g.letzteZaehlung);
        if (tage > 0) {
          g.proTag = r2(g.verbraucht / tage);
          if (g.proTag > 0) {
            g.reichtTage = Math.floor((g.bestand / g.proTag) * 10) / 10;
            g.nachkaufen = g.reichtTage < 2;
          }
        }
      }
      g.verbrauchtWert = r2(g.verbraucht * g.preis);
      o.verbrauchtWert = r2(o.verbrauchtWert + g.verbrauchtWert);
      o.getraenke.push(g);
    });
    o.offenGesamt = r2(Object.keys(o.offenBei).reduce(function (s, k) { return s + o.offenBei[k]; }, 0));
    o.geldGesamt = r2(o.kasseSoll + o.offenGesamt);
    return o;
  }

  // -------------------------------------------------------------------------
  // Küche
  // -------------------------------------------------------------------------
  function kueche(k) {
    var o = { bekommen: 0, belege: 0, rueckgabe: 0, ungeprueft: 0, anzahlBelege: 0 };
    gueltig(k && k.buchungen).forEach(function (x) {
      var b = Number(x.betrag) || 0;
      if (x.art === 'Vorschuss' || x.art === 'Nachschuss') o.bekommen = r2(o.bekommen + b);
      else if (x.art === 'Beleg') { o.belege = r2(o.belege + b); o.anzahlBelege++; if (!x.geprueft) o.ungeprueft++; }
      else if (x.art === 'Rückgabe') o.rueckgabe = r2(o.rueckgabe + b);
    });
    o.inKasse = r2(o.bekommen - o.belege - o.rueckgabe);
    return o;
  }

  // -------------------------------------------------------------------------
  // Kassenbuch: eigene Buchungen plus Zeilen, die sich aus Teilnehmerliste, Küche und Bierkasse ergeben
  // -------------------------------------------------------------------------
  function kassenbuch(stand) {
    var zeilen = [];
    if (stand.beitraege) zeilen.push({ auto: true, art: 'Einnahme', text: 'Lagerbeiträge (bezahlt laut Teilnehmerliste)', betrag: r2(stand.beitraege) });
    if (stand.kueche) {
      var k = kueche(stand.kueche);
      if (k.bekommen) zeilen.push({ auto: true, art: 'Ausgabe', text: 'An die Küchenkasse gegeben', betrag: k.bekommen });
      if (k.rueckgabe) zeilen.push({ auto: true, art: 'Einnahme', text: 'Rückgabe aus der Küchenkasse', betrag: k.rueckgabe });
    }
    if (stand.bierkasse) {
      var b = bierkasse(stand.bierkasse);
      var ueber = r2(b.eingezahltGesamt + b.kinderkasse - b.ausgaben);
      if (ueber) zeilen.push({ auto: true, art: ueber > 0 ? 'Einnahme' : 'Ausgabe', text: 'Bierkasse: ' + (ueber > 0 ? 'Überschuss' : 'Fehlbetrag') + ' (Einzahlungen und Kinderkasse minus Ausgaben)', betrag: Math.abs(ueber) });
    }
    gueltig(stand.kassenbuch).forEach(function (x) { zeilen.push(x); });
    var ein = 0, aus = 0;
    zeilen.forEach(function (z) { if (z.art === 'Einnahme') ein += Number(z.betrag) || 0; else if (z.art === 'Ausgabe') aus += Number(z.betrag) || 0; });
    return { zeilen: zeilen, einnahmen: r2(ein), ausgaben: r2(aus), saldo: r2(ein - aus) };
  }

  // -------------------------------------------------------------------------
  // Teilnehmer
  // -------------------------------------------------------------------------
  function offen(t) {
    if (t.status !== 'angemeldet') return 0;
    return r2((Number(t.betragSoll) || 0) - (Number(t.bezahltIst) || 0));
  }

  // -------------------------------------------------------------------------
  // Wache und LVD fair auslosen: wer bisher am wenigsten hatte, kommt zuerst dran; bei Gleichstand das Los
  // -------------------------------------------------------------------------
  function zaehleWache(wache) {
    var n = {};
    (wache || []).forEach(function (w) { (w.personen || []).forEach(function (p) { n[p] = (n[p] || 0) + 1; }); });
    return n;
  }
  function zaehleLvd(lvd) {
    var n = {};
    (lvd || []).forEach(function (l) { if (l.person) n[l.person] = (n[l.person] || 0) + 1; });
    return n;
  }
  // Von Hand getippte Namen: Groß- und Kleinschreibung und Leerzeichen am Rand egal
  function gleich(x, y) { return !!x && !!y && String(x).trim().toLowerCase() === String(y).trim().toLowerCase(); }
  function drin(liste, p) { return (liste || []).some(function (x) { return gleich(x, p); }); }
  function waehle(kandidaten, zaehler, anzahl, zufall) {
    var mit = kandidaten.map(function (name) { return { name: name, n: zaehler[name] || 0, los: zufall() }; });
    mit.sort(function (a, b) { return a.n - b.n || a.los - b.los; });
    return mit.slice(0, anzahl).map(function (x) { return x.name; });
  }

  // Füllt alle leeren Plätze im Wachplan. da(name, iso) sagt, ob jemand in der Nacht vor Ort ist.
  // Gibt nur die neu gesetzten Schichten zurück: [{datum, schicht, personen}]
  function wacheAuslosen(opt) {
    var zufall = opt.zufall || Math.random;
    var zaehler = zaehleWache(opt.wache);
    var bestehend = {};
    (opt.wache || []).forEach(function (w) { bestehend[w.datum + '|' + w.schicht] = w.personen || []; });
    var neu = [];
    opt.naechte.forEach(function (iso) {
      var schonDieseNacht = [];
      opt.schichten.forEach(function (s) { (bestehend[iso + '|' + s] || []).forEach(function (p) { schonDieseNacht.push(p); }); });
      opt.schichten.forEach(function (s, i) {
        var hat = (bestehend[iso + '|' + s] || []).slice();
        var fehlt = opt.proSchicht - hat.length;
        if (fehlt <= 0) return;
        var da = function (p) { return !opt.da || opt.da(p, iso); };
        var kand = opt.personen.filter(function (p) { return !drin(schonDieseNacht, p) && da(p); });
        var gewaehlt = waehle(kand, zaehler, fehlt, zufall);
        // Zu wenige Leute für eine Schicht je Person? Dann darf jemand ein zweites Mal ran, aber nicht direkt anschließend.
        if (gewaehlt.length < fehlt) {
          var vorher = i > 0 ? (bestehend[iso + '|' + opt.schichten[i - 1]] || []) : [];
          var nachher = i < opt.schichten.length - 1 ? (bestehend[iso + '|' + opt.schichten[i + 1]] || []) : [];
          var noch = opt.personen.filter(function (p) { return da(p) && !drin(hat, p) && !drin(gewaehlt, p) && !drin(vorher, p) && !drin(nachher, p); });
          gewaehlt = gewaehlt.concat(waehle(noch, zaehler, fehlt - gewaehlt.length, zufall));
        }
        gewaehlt.forEach(function (p) { zaehler[p] = (zaehler[p] || 0) + 1; schonDieseNacht.push(p); });
        if (gewaehlt.length) { bestehend[iso + '|' + s] = hat.concat(gewaehlt); neu.push({ datum: iso, schicht: s, personen: hat.concat(gewaehlt) }); }
      });
    });
    return neu;
  }

  function lvdAuslosen(opt) {
    var zufall = opt.zufall || Math.random;
    var zaehler = zaehleLvd(opt.lvd);
    var belegt = {};
    (opt.lvd || []).forEach(function (l) { if (l.person) belegt[l.datum] = l.person; });
    var neu = [], gestern = null;
    opt.tage.forEach(function (iso, i) {
      if (belegt[iso]) { gestern = belegt[iso]; return; }
      var morgen = belegt[opt.tage[i + 1]] || null; // schon von Hand eingetragen
      var kand = opt.personen.filter(function (p) { return !gleich(p, gestern) && !gleich(p, morgen) && (!opt.da || opt.da(p, iso)); });
      var p = waehle(kand, zaehler, 1, zufall)[0];
      if (p) { zaehler[p] = (zaehler[p] || 0) + 1; neu.push({ datum: iso, person: p }); }
      gestern = p || null;
    });
    return neu;
  }

  // -------------------------------------------------------------------------
  // Eingaben, die noch nicht beim Server sind, schon in der Anzeige zeigen
  // -------------------------------------------------------------------------
  var TN_FELD = { 'Betrag Soll': 'betragSoll', 'Bezahlt Ist': 'bezahltIst', 'Bezahlt wie': 'bezahltWie', 'Status': 'status', 'Stufe': 'stufe', 'Gruppe': 'gruppe', 'Zelt': 'zelt', 'Eingecheckt': 'eingecheckt', 'Orga-Notiz': 'notiz' };

  function anwenden(stand, v) {
    var s = stand;
    var zeit = v.zeit || '';
    var bk = s.bierkasse && s.bierkasse.buchungen;
    var neuBk = function (o) { if (bk) bk.push(Object.assign({ id: v.id, zeit: zeit, wartet: true }, o)); };
    switch (v.art) {
      case 'tn.setze':
        (s.teilnehmer || []).forEach(function (t) {
          if (t.nr !== v.nr || (v.nr === '(neu)' && t.cid !== v.cid)) return;
          var f = TN_FELD[v.feld];
          if (!f) return;
          if (v.feld === 'Eingecheckt') t[f] = v.wert ? 'gerade eben' : '';
          else if (v.feld === 'Bezahlt Ist' || v.feld === 'Betrag Soll') t[f] = v.wert === '' ? null : Number(v.wert);
          else t[f] = v.wert;
        });
        break;
      case 'tn.nachtragen':
        if (s.teilnehmer) s.teilnehmer.push({ nr: '(neu)', cid: v.id, name: v.vorname + ' ' + v.nachname, vorname: v.vorname, nachname: v.nachname, kind: v.formular !== 'leiter', status: 'angemeldet', tage: v.tage || [], notiz: 'Wird gerade gespeichert', wartet: true });
        break;
      case 'todo.neu': if (s.todo) s.todo.push({ id: v.id, text: v.text, wer: v.wer || '', erledigt: false, wartet: true }); break;
      case 'todo.erledigt': (s.todo || []).forEach(function (t) { if (t.id === v.tid) t.erledigt = !!v.erledigt; }); break;
      case 'person.neu':
        if (s.personen) {
          var da = s.personen.filter(function (p) { return p.name.toLowerCase() === String(v.name).toLowerCase(); })[0];
          // Schon da (z. B. von einem anderen Handy angelegt): nur das geänderte Feld übernehmen
          if (da) { if (v.feld === 'geld' || v.feld === 'wache' || v.feld === 'lvd') da[v.feld] = v.feld === 'geld' ? !!v.geld : v[v.feld] !== false; }
          else s.personen.push({ name: v.name, geld: !!v.geld, wache: v.wache !== false, lvd: v.lvd !== false });
        }
        break;
      case 'person.setze': (s.personen || []).forEach(function (p) { if (p.name === v.name) p[v.feld] = !!v.wert; }); break;
      case 'bk.einzahlung': neuBk({ art: 'Einzahlung', name: v.name, betrag: Number(v.betrag), bei: v.bei, notiz: v.notiz || '' }); break;
      case 'bk.inKasse': neuBk({ art: 'In Kasse', betrag: Number(v.betrag), bei: v.bei }); break;
      case 'bk.ausgabe': neuBk({ art: 'Ausgabe', betrag: Number(v.betrag), notiz: v.text }); break;
      case 'bk.lieferung': neuBk({ art: 'Lieferung', getraenk: v.getraenk, kisten: Number(v.kisten) }); break;
      case 'bk.inventur':
        Object.keys(v.zaehlung || {}).forEach(function (g, i) { if (v.zaehlung[g] !== '' && v.zaehlung[g] !== null) neuBk({ id: v.id + '-' + i, art: 'Inventur', getraenk: g, kisten: Number(v.zaehlung[g]) }); });
        if (v.kasse !== '' && v.kasse !== null && v.kasse !== undefined) neuBk({ id: v.id + '-k', art: 'Kassenzählung', betrag: Number(v.kasse) });
        break;
      case 'bk.kinderleeren': neuBk({ art: 'Kinderkasse geleert', betrag: Number(v.betrag) }); break;
      case 'bk.storno': (bk || []).forEach(function (b) { if (b.id === v.bid) b.art = 'storniert'; }); break;
      case 'bk.getraenk':
        if (s.bierkasse) {
          var g = s.bierkasse.getraenke.filter(function (x) { return x.name.toLowerCase() === String(v.name).toLowerCase(); })[0];
          var ohnePreis = v.preis === '' || v.preis === null || v.preis === undefined;
          if (g) { if (!ohnePreis) g.preis = Number(v.preis); } else s.bierkasse.getraenke.push({ name: v.name, preis: ohnePreis ? 0 : Number(v.preis) });
        }
        break;
      case 'bk.getraenkWeg':
        if (s.bierkasse) s.bierkasse.getraenke = s.bierkasse.getraenke.filter(function (x) { return x.name.toLowerCase() !== String(v.name).toLowerCase(); });
        break;
      case 'bk.kinderpreis':
        if (s.bierkasse) {
          var a = s.bierkasse.kinderpreise.filter(function (x) { return x.artikel.toLowerCase() === String(v.artikel).toLowerCase(); })[0];
          if (a) a.preis = Number(v.preis); else s.bierkasse.kinderpreise.push({ artikel: v.artikel, preis: Number(v.preis) });
        }
        break;
      case 'ku.buchung': if (s.kueche) s.kueche.buchungen.push({ id: v.id, zeit: zeit, art: v.kart, text: v.text || '', betrag: Number(v.betrag), foto: v.fotoLink || (v.foto ? 'wartet' : ''), geprueft: false, wartet: true }); break;
      case 'ku.pruefen': ((s.kueche && s.kueche.buchungen) || []).forEach(function (b) { if (b.id === v.bid) b.geprueft = !!v.geprueft; }); break;
      case 'ku.storno': ((s.kueche && s.kueche.buchungen) || []).forEach(function (b) { if (b.id === v.bid) b.art = 'storniert'; }); break;
      case 'ku.speise':
        if (s.kueche) {
          var sp = s.kueche.speiseplan.filter(function (x) { return x.datum === v.datum; })[0];
          if (sp) { sp.mittag = v.mittag; sp.abend = v.abend; } else s.kueche.speiseplan.push({ datum: v.datum, mittag: v.mittag, abend: v.abend });
        }
        break;
      case 'kb.buchung': if (s.kassenbuch) s.kassenbuch.push({ id: v.id, datum: v.datum, art: v.kart === 'Einnahme' ? 'Einnahme' : 'Ausgabe', beleg: v.beleg || '', text: v.text, betrag: Number(v.betrag), bemerkung: v.bemerkung || '', wartet: true }); break;
      case 'kb.storno': (s.kassenbuch || []).forEach(function (b) { if (b.id === v.bid) b.art = 'storniert'; }); break;
      case 'wa.setze':
        if (s.wache) {
          var w = s.wache.filter(function (x) { return x.datum === v.datum && x.schicht === v.schicht; })[0];
          if (w) w.personen = v.personen.slice(); else s.wache.push({ datum: v.datum, schicht: v.schicht, personen: v.personen.slice() });
        }
        break;
      case 'fz.neu':
        if (s.fotoZugang) {
          var fz = s.fotoZugang.filter(function (x) { return x.email === String(v.email).toLowerCase(); })[0];
          if (fz) fz.rolle = v.rolle; else s.fotoZugang.push({ email: String(v.email).toLowerCase(), name: v.name || '', rolle: v.rolle === 'hochladen' ? 'hochladen' : 'ansehen', wartet: true });
        }
        break;
      case 'fz.weg': if (s.fotoZugang) s.fotoZugang = s.fotoZugang.filter(function (x) { return x.email !== String(v.email).toLowerCase(); }); break;
      case 'lvd.setze':
        if (s.lvd) {
          var l = s.lvd.filter(function (x) { return x.datum === v.datum; })[0];
          if (l) l.person = v.person; else s.lvd.push({ datum: v.datum, person: v.person });
        }
        break;
    }
    return s;
  }

  function euro(n) {
    if (n === null || n === undefined || n === '' || isNaN(Number(n))) return '';
    return Number(n).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ' €';
  }

  return {
    r2: r2, bierkasse: bierkasse, kueche: kueche, kassenbuch: kassenbuch, offen: offen,
    zaehleWache: zaehleWache, zaehleLvd: zaehleLvd, wacheAuslosen: wacheAuslosen, lvdAuslosen: lvdAuslosen,
    anwenden: anwenden, euro: euro
  };
});
