/* Seite /fotos: Link zum Fotospeicher (aus der Tabelle) und Formular "Foto löschen lassen" */
(function () {
  'use strict';
  const S = window.STAMM;
  const start = Date.now();
  const box = document.getElementById('fotozugang');
  S.holeInhalte().then((d) => {
    if (d && /^https:\/\//.test(d.fotospeicher || '')) {
      box.replaceChildren(S.el('a', { klasse: 'knopf gruen', href: d.fotospeicher, rel: 'noopener', text: 'Zum Fotospeicher' }));
    }
  }).catch(() => { /* Hinweis bleibt stehen */ });

  const f = document.getElementById('loeschform');
  const msg = document.getElementById('loeschmeldung');
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(f);
    msg.hidden = false;
    if (!['name', 'kontakt', 'foto'].every((k) => String(fd.get(k) || '').trim())) {
      msg.className = 'meldung'; msg.textContent = 'Bitte Name, Kontakt und das Foto angeben.'; return;
    }
    const knopf = f.querySelector('button[type=submit]');
    knopf.disabled = true; knopf.textContent = 'Wird gesendet …';
    try {
      const r = await S.sende({ typ: 'fotoloeschen', name: fd.get('name'), kontakt: fd.get('kontakt'), foto: fd.get('foto'), nachricht: fd.get('nachricht'), hp: fd.get('webseite'), dauer: Date.now() - start });
      if (r.vorschau || r.ok) {
        f.reset();
        msg.className = 'meldung gut';
        msg.textContent = r.vorschau ? 'Vorschau: In der echten Seite geht die Nachricht jetzt an uns.' : 'Danke. Wir nehmen das Foto heraus und melden uns, wenn es erledigt ist.';
      } else { msg.className = 'meldung'; msg.textContent = r.fehler || 'Das hat nicht geklappt.'; }
    } catch (err) {
      msg.className = 'meldung'; msg.textContent = 'Keine Verbindung. Bitte später noch einmal versuchen oder eine Mail an dpsg-grafenau@gmx.de schreiben.';
    }
    knopf.disabled = false; knopf.textContent = 'Löschen lassen';
  });
})();
