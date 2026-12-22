/* Fehlerseite: Gibt es zu /<pfad> eine Aktion in der Tabelle, geht es zur Anmeldung.
   So bekommt jede neue Zeile im Blatt Aktionen ihre Kurzadresse, ohne dass jemand die Seite neu hochlädt.
   Das klappt auf der eigenen Domain. Auf der Testadresse github.io/webseite direkt /anmeldung/#<pfad> aufrufen. */
(function () {
  'use strict';
  var teile = location.pathname.split('/').filter(Boolean);
  if (teile.length !== 1 || !/^[a-z0-9-]{2,30}$/i.test(teile[0])) return;
  var pfad = teile[0].toLowerCase();
  var api = window.KONFIG && window.KONFIG.api;
  if (!api) return;
  var h1 = document.querySelector('main h1');
  var text = h1 ? h1.textContent : '';
  if (h1) h1.textContent = 'Einen Moment …';
  var zurueck = function () { if (h1) h1.textContent = text; };
  fetch(api + '?a=aktion&pfad=' + encodeURIComponent(pfad))
    .then(function (r) { return r.json(); })
    .then(function (d) { if (d && d.ok) location.replace('/anmeldung/#' + pfad); else zurueck(); })
    .catch(zurueck);
})();
