// ImmoPartner – Kundenseite. Liest ein geteiltes Angebot über die Funktion teilen_lesen (nur lesend)
// und zeigt es an. Keine Cookies, kein Speichern im Browser, keine fremden Skripte.
// Alle Inhalte aus der Datenbank werden als Text eingesetzt (textContent), nie als HTML.
'use strict';
(function () {
  const SERVER = 'https://efnjeisgkeaxeuxckfov.supabase.co';
  const SCHLUESSEL = 'sb_publishable_5_-W8XmmQsCx3q_OXZs7Zw_Fp5lyHUf'; // öffentlicher Schlüssel, nur für freigegebene Abfragen
  const BUCKET = 'projekt-unterlagen';

  const main = document.getElementById('inhalt');
  const eur = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
  const zahl = (n, d = 0) => new Intl.NumberFormat('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d }).format(n);
  const dez = x => Math.abs(x * 100 - Math.round(x) * 100) < 0.5 ? 0 : Math.abs(x * 100 - Math.round(x * 10) * 10) < 0.5 ? 1 : 2;
  const datum = s => new Date(s).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
  const MONATE = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
  const monat = s => { const m = /^(\d{4})-(\d{2})/.exec(s || ''); return m ? `${MONATE[Number(m[2]) - 1]} ${m[1]}` : s; };
  const ist = v => typeof v === 'number' && isFinite(v);

  /** Element bauen: h('p', { class: 'x' }, 'Text', kind, …). Texte werden immer als Text eingesetzt. */
  function h(tag, attrs, ...kinder) {
    const el = document.createElement(tag);
    if (attrs) for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else el.setAttribute(k, v === true ? '' : String(v));
    }
    for (const k of kinder.flat()) if (k != null && k !== false) el.append(k instanceof Node ? k : document.createTextNode(String(k)));
    return el;
  }
  const zeilenTabelle = (zeilen, beschriftung) => h('table', { class: 'zeilen', 'aria-label': beschriftung },
    h('tbody', null, zeilen.filter(z => z && z[1] != null && z[1] !== '').map(([k, v, summe]) => h('tr', { class: summe ? 'summe' : null }, h('th', { scope: 'row' }, k), h('td', null, v)))));

  function fertig(...knoten) {
    main.replaceChildren(...knoten);
    main.setAttribute('aria-busy', 'false');
  }
  function fehler(titel, text) {
    document.title = 'Angebot nicht verfügbar';
    fertig(h('div', { class: 'fehler' }, h('h1', null, titel), h('p', { class: 'leise' }, text)));
  }

  /** Passt ein Bildname (z. B. „Grundriss_2-4OG.jpg“) zu einem Geschoss (z. B. „3. OG“)? Wie in der App. */
  function zeigtGeschoss(name, geschoss) {
    if (!geschoss) return false;
    const n = String(name).toLowerCase().replace(/\.(jpe?g|png|webp|pdf)$/, '');
    const g = String(geschoss).toUpperCase().replace(/\s+/g, ' ').trim();
    const og = /^(\d+)\.? ?(OG|OBERGESCHOSS)/.exec(g);
    if (og) {
      const z = Number(og[1]);
      for (const m of n.matchAll(/(\d+)\s*[-–]\s*(\d+)\s*\.?\s*_?\s*(og|obergeschoss)/g)) if (z >= Number(m[1]) && z <= Number(m[2])) return true;
      for (const m of n.matchAll(/(\d+)\s*\.?\s*_?\s*(og|obergeschoss)/g)) if (Number(m[1]) === z) return true;
      return false;
    }
    const kurz = /^(EG|ERDGESCHOSS)/.test(g) ? ['eg', 'erdgeschoss'] : /^(DG|DACH)/.test(g) ? ['dg', 'dachgeschoss'] : /^(UG|KG|TG)/.test(g) ? ['ug', 'kg', 'tg', 'untergeschoss', 'keller'] : [];
    return kurz.some(k => new RegExp(`(^|[^a-z])${k}([^a-z]|$)`).test(n));
  }

  async function rpc(code) {
    const r = await fetch(`${SERVER}/rest/v1/rpc/teilen_lesen`, {
      method: 'POST', headers: { apikey: SCHLUESSEL, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_code: code }),
      credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store',
    });
    if (!r.ok) throw new Error('Abruf fehlgeschlagen: ' + r.status);
    return r.json();
  }
  async function bildAdressen(pfade) {
    if (!pfade.length) return {};
    try {
      const r = await fetch(`${SERVER}/storage/v1/object/sign/${BUCKET}`, {
        method: 'POST', headers: { apikey: SCHLUESSEL, 'Content-Type': 'application/json' }, body: JSON.stringify({ expiresIn: 3600, paths: pfade }),
        credentials: 'omit', referrerPolicy: 'no-referrer',
      });
      if (!r.ok) return {};
      const liste = await r.json();
      const aus = {};
      for (const x of liste) if (x && x.signedURL && !x.error) aus[x.path] = `${SERVER}/storage/v1${x.signedURL}`;
      return aus;
    } catch { return {}; }
  }

  /* ---------------------------------- Bausteine ---------------------------------- */

  function bildElement(url, alt, klasse) {
    if (!url) return null;
    return h('div', { class: klasse || 'bild' }, h('img', { src: url, alt, loading: 'lazy', decoding: 'async' }));
  }

  function kennzahlen(werte) {
    return h('div', { class: 'kennzahlen' }, werte.map(([w, k]) => h('div', null, h('b', null, w), h('span', null, k))));
  }

  function merkmale(liste) {
    const l = liste.filter(Boolean);
    return l.length ? h('ul', { class: 'merkmale', 'aria-label': 'Merkmale' }, l.map(m => h('li', null, m))) : null;
  }

  function planFuer(einheit, bilder) {
    const grundrisse = bilder.filter(b => b.art === 'grundriss');
    const eigen = einheit.grundriss ? grundrisse.find(b => b.pfad === einheit.grundriss) : null;
    if (eigen) return { bild: eigen, text: `Grundriss Wohnung ${einheit.nr}` };
    const geschoss = grundrisse.find(b => zeigtGeschoss(b.name, einheit.geschoss));
    return geschoss ? { bild: geschoss, text: `Geschossplan ${einheit.geschoss}: Wohnung ${einheit.nr} liegt in diesem Geschoss` } : null;
  }

  function rechenbeispiel(rech, foerderName, optionen) {
    const e = rech.eingabe || {}, r = rech.ergebnis || {};
    if (!ist(r.cfNachSteuer)) return null;
    const gut = r.cfNachSteuer >= 0;
    const steuerMonat = (r.steuerJahr1 || 0) / 12;
    const fName = (foerderName || 'Förderdarlehen').split(' (')[0];
    const rein = [['Kaltmiete', e.miete, 'gruen'], ...(steuerMonat > 0 ? [['Steuererstattung (Jahr 1)', steuerMonat, 'gruen halb']] : [])];
    const raus = [
      [r.darlehenFoerder ? `Zinsen (${fName}${r.darlehenBank ? ' und Bank' : ''})` : 'Zinsen', (r.zinsJahr1 || 0) / 12, 'rot'],
      ['Tilgung (baut Vermögen auf)', (r.tilgungJahr1 || 0) / 12, 'rot halb'],
      ['Nicht umlegbares Hausgeld', e.hausgeldNu, 'weiss halb'],
      ['Mietausfall', r.ausfall, 'weiss halb'],
      ...(steuerMonat < 0 ? [['Steuernachzahlung (Jahr 1)', -steuerMonat, 'weiss']] : []),
    ].filter(x => ist(x[1]) && x[1] > 0.5);
    const summe = l => l.reduce((a, x) => a + (x[1] || 0), 0);
    const max = Math.max(summe(rein), summe(raus), 1);
    const balken = (titel, teile) => {
      const spur = h('div', { class: 'spur', 'aria-hidden': 'true' });
      for (const [, w, f] of teile) { const i = h('i', { class: f }); i.style.flex = String(w / max); spur.append(i); }
      const rest = h('i'); rest.style.flex = String(Math.max(0, 1 - summe(teile) / max)); spur.append(rest);
      return h('div', { class: 'balken' },
        h('div', { class: 'balken-kopf' }, h('span', null, titel), h('b', null, eur.format(summe(teile)))),
        spur,
        h('div', { class: 'posten' }, teile.map(([n, w, f]) => h('div', null, h('span', { class: `farbe ${f}`, 'aria-hidden': 'true' }), h('span', null, n), h('span', null, eur.format(w))))));
    };
    const panel = h('section', { class: 'ergebnis', 'aria-label': 'Rechenbeispiel, Ergebnis' },
      h('div', null,
        h('p', { class: 'label' }, 'Monatlich nach Steuern (Beispiel)'),
        h('p', { class: `wert ${gut ? 'gut' : 'schlecht'}` }, `${gut ? '+ ' : '− '}${eur.format(Math.abs(r.cfNachSteuer))}`),
        h('p', { class: 'notiz' }, `Vor Steuern ${eur.format(r.cfVorSteuer)} im Monat. Steuereffekt im ersten Jahr ca. ${eur.format(Math.abs(r.steuerJahr1 || 0))} ${(r.steuerJahr1 || 0) >= 0 ? 'Erstattung' : 'Nachzahlung'}.`)),
      balken('Rein', rein), balken('Raus', raus));

    const opt = (optionen || []).filter(o => o && o.anzahl);
    const kauf = zeilenTabelle([
      ['Kaufpreis', eur.format(e.kaufpreis)],
      ...opt.map(o => [`${o.name}${o.anzahl > 1 ? ` (${o.anzahl}×)` : ''}`, eur.format(o.preis * o.anzahl)]),
      [`Kaufnebenkosten (ca. ${zahl(e.nebenkostenPct, dez(e.nebenkostenPct))} %)`, eur.format(r.nebenkosten)],
      ['Gesamtkosten', eur.format(r.gesamt), true],
      ['Eigenkapital', eur.format(e.eigenkapital || 0)],
      r.darlehenFoerder ? [`${foerderName || 'Förderdarlehen'} (${zahl(e.foerder.zins, dez(e.foerder.zins))} % Zins, ${zahl(e.foerder.tilgung, dez(e.foerder.tilgung))} % Tilgung)`, eur.format(r.darlehenFoerder)] : null,
      r.darlehenBank ? [`Bankdarlehen (${zahl(e.bank.zins, dez(e.bank.zins))} % Zins, ${zahl(e.bank.tilgung, dez(e.bank.tilgung))} % Tilgung)`, eur.format(r.darlehenBank)] : null,
      ['Monatliche Rate', eur.format(r.rate), true],
    ], 'Kauf und Finanzierung');
    const steuer = zeilenTabelle([
      ['Mieteinnahmen im Jahr', eur.format((e.miete || 0) * 12)],
      ['Zinsen im ersten Jahr', `− ${eur.format(r.zinsJahr1 || 0)}`],
      [`Abschreibung (${zahl(e.afaPct, dez(e.afaPct))} % auf ${zahl(e.gebaeudeAnteilPct, 0)} % Gebäudeanteil)`, `− ${eur.format(r.afaJahr || 0)}`],
      ['Nicht umlegbares Hausgeld und Mietausfall im Jahr', `− ${eur.format(((e.hausgeldNu || 0) + (r.ausfall || 0)) * 12)}`],
      ['Ergebnis aus Vermietung', eur.format(r.ueberschussJahr1 || 0), true],
      [`Steuereffekt bei ${zahl(e.steuersatz, dez(e.steuersatz))} % Grenzsteuersatz`, `${(r.steuerJahr1 || 0) >= 0 ? '+ ' : '− '}${eur.format(Math.abs(r.steuerJahr1 || 0))}`, true],
    ], 'Steuer im ersten Jahr');
    const annahmen = zeilenTabelle([
      ['Kaltmiete im Monat', eur.format(e.miete || 0)],
      ['Mietausfallwagnis', `${zahl(e.ausfallPct || 0, dez(e.ausfallPct || 0))} %`],
      ['Nicht umlegbares Hausgeld im Monat', eur.format(e.hausgeldNu || 0)],
      ['Persönlicher Grenzsteuersatz', `${zahl(e.steuersatz || 0, dez(e.steuersatz || 0))} %`],
    ], 'Annahmen');
    return h('div', { class: 'spalte' },
      panel,
      h('div', { class: 'karte' }, h('h3', null, 'Kauf und Finanzierung'), kauf),
      h('details', { class: 'karte' }, h('summary', null, 'Steuer im ersten Jahr'), steuer),
      h('details', { class: 'karte' }, h('summary', null, 'Annahmen'), annahmen));
  }

  function rechtlicherHinweis(stand) {
    return h('p', { class: 'rechtlich' },
      `Beispielrechnung auf Grundlage der genannten Annahmen${stand ? `, Stand ${datum(stand)}` : ''}. Sie ersetzt keine Anlage-, Finanzierungs- oder Steuerberatung. ` +
      'Mieten, Zinsen, Förderbedingungen und die steuerliche Behandlung können abweichen; die Steuerwirkung hängt von Ihren persönlichen Verhältnissen ab. ' +
      'Maßgeblich sind allein die Vertragsunterlagen.');
  }

  function projektBlock(p, optionen, ohneTitel) {
    const f = p.foerderung;
    const teile = [];
    if (!ohneTitel) teile.push(h('h2', null, `Über das Projekt ${p.name}`));
    if (p.beschreibung) teile.push(h('p', null, p.beschreibung));
    teile.push(zeilenTabelle([
      ['Adresse', [p.strasse, [p.plz, p.ort].filter(Boolean).join(' ')].filter(Boolean).join(', ')],
      ['Wohnungen', p.einheiten_geplant ? String(p.einheiten_geplant) : null],
      ['Preis pro m² Wohnfläche', ist(p.preis_qm) ? eur.format(p.preis_qm) : null],
      ['Baubeginn', p.baubeginn ? monat(p.baubeginn) : null],
      ['Fertigstellung', p.fertigstellung ? monat(p.fertigstellung) : null],
      f && ist(f.betrag) ? [f.name || 'Förderdarlehen', `bis ${eur.format(f.betrag)} je Wohnung${ist(f.zins) ? `, ${zahl(f.zins, dez(f.zins))} % Zins` : ''}`] : null,
    ], 'Projektdaten'));
    if (f && f.hinweis) teile.push(h('p', { class: 'rechtlich' }, f.hinweis));
    if (optionen && optionen.length) {
      teile.push(h('h3', null, 'Zusatzkäufe'));
      teile.push(zeilenTabelle(optionen.map(o => [o.hinweis ? `${o.name} (${o.hinweis})` : o.name, `${eur.format(o.preis)}${o.mehrfach ? ' je Stück' : ''}`]), 'Zusatzkäufe'));
    }
    return h('section', { class: 'karte' }, teile);
  }

  function bilderBlock(bilder, urls, titel) {
    const mitUrl = bilder.filter(b => urls[b.pfad]);
    if (mitUrl.length < 2) return null;
    return h('section', { class: 'karte' }, h('h2', null, titel || 'Bilder und Grundrisse'),
      h('div', { class: 'bildleiste' }, mitUrl.map(b => h('a', { href: urls[b.pfad], target: '_blank', rel: 'noopener noreferrer', 'aria-label': `${b.name} groß öffnen` },
        h('img', { src: urls[b.pfad], alt: b.name, loading: 'lazy', decoding: 'async' })))));
  }

  function kontaktBlock(v, leiste) {
    const tel = v.telefon ? v.telefon.replace(/[^\d+]/g, '') : null;
    const knoepfe = [
      tel ? h('a', { class: 'knopf voll', href: `tel:${tel}` }, 'Anrufen') : null,
      v.email ? h('a', { class: 'knopf rand', href: `mailto:${v.email}` }, 'E-Mail schreiben') : null,
    ].filter(Boolean);
    if (leiste && knoepfe.length) {
      const l = document.getElementById('kontaktleiste');
      l.replaceChildren(...knoepfe.map(k => k.cloneNode(true)));
      l.hidden = false;
      document.body.classList.add('mit-leiste');
    }
    return h('section', { class: 'karte kontakt', 'aria-label': 'Ihr Ansprechpartner' },
      h('h2', null, 'Ihr Ansprechpartner'),
      v.name ? h('p', { class: 'name' }, v.name) : null,
      v.firma ? h('p', null, v.firma) : null,
      v.telefon ? h('p', null, h('a', { href: `tel:${tel}` }, v.telefon)) : null,
      v.email ? h('p', null, h('a', { href: `mailto:${v.email}` }, v.email)) : null,
      v.erlaubnis ? h('p', { class: 'klein leise' }, v.erlaubnis) : null,
      knoepfe.length ? h('div', { class: 'knoepfe' }, knoepfe) : null);
  }

  /* ----------------------------------- Ansichten ---------------------------------- */

  function ortZeile(p) {
    return [p.name, [p.strasse, [p.plz, p.ort].filter(Boolean).join(' ')].filter(Boolean).join(', ')].filter(Boolean).join(', ');
  }
  function einheitTitel(e) {
    const z = ist(e.zimmer) ? `${zahl(e.zimmer, dez(e.zimmer))}-Zimmer-Wohnung` : 'Wohnung';
    return `${z}${e.geschoss ? ` im ${e.geschoss}` : ''}`;
  }

  function ansichtEinheit(d, urls) {
    const p = d.projekt, e = d.einheit || {}, rech = d.rechnung || {};
    document.title = `Wohnung ${e.nr}, ${p.name}`;
    const plan = planFuer(e, d.bilder);
    const titelbild = d.bilder.find(b => b.art === 'bild');
    const links = h('div', { class: 'spalte' },
      bildElement(titelbild && urls[titelbild.pfad], `Visualisierung ${p.name}`),
      h('div', { class: 'titel' }, d.kunde ? h('p', { class: 'gruss' }, `Persönliches Angebot für ${d.kunde}`) : null,
        h('h1', null, einheitTitel(e)), h('p', { class: 'ort' }, ortZeile(p))),
      h('section', { class: 'karte', 'aria-label': 'Wohnung' },
        h('p', { class: 'leise klein' }, `Wohnung ${e.nr}${e.geschoss ? `, ${e.geschoss}` : ''}`),
        h('p', { class: 'preis' }, ist(e.preis) ? eur.format(e.preis) : 'Preis auf Anfrage'),
        kennzahlen([
          [ist(e.flaeche) ? `${zahl(e.flaeche, 2)} m²` : '–', 'Wohnfläche'],
          [ist(e.zimmer) ? zahl(e.zimmer, dez(e.zimmer)) : '–', 'Zimmer'],
          [ist(e.preis) && ist(e.flaeche) ? eur.format(e.preis / e.flaeche) : '–', 'Preis pro m²'],
        ]),
        merkmale([e.aussen, p.baubeginn || p.fertigstellung ? 'Neubau' : null, p.foerderung && ist(p.foerderung.betrag) ? `${(p.foerderung.name || 'Förderdarlehen').split(' (')[0]} förderfähig` : null])),
      plan && urls[plan.bild.pfad] ? h('figure', { class: 'karte' },
        h('div', { class: 'plan' }, h('img', { src: urls[plan.bild.pfad], alt: plan.text, loading: 'lazy' })), h('figcaption', { class: 'bildunterschrift' }, plan.text)) : null,
      h('h2', null, 'Ihr Rechenbeispiel'),
      rechenbeispiel(rech, rech.foerderName || (p.foerderung && p.foerderung.name), rech.optionen) || h('p', { class: 'hinweis' }, 'Für diese Wohnung wurde kein Rechenbeispiel hinterlegt.'),
      rechtlicherHinweis(rech.stand),
      projektBlock(p, d.optionen),
      bilderBlock(d.bilder, urls));
    return h('div', { class: 'raster' }, links, h('div', { class: 'spalte seitlich' }, kontaktBlock(d.vertrieb, true)));
  }

  function ansichtAuswahl(d, urls) {
    const p = d.projekt, rech = d.rechnung || {}, liste = d.einheiten || [];
    document.title = `${liste.length} Wohnungen, ${p.name}`;
    const titelbild = d.bilder.find(b => b.art === 'bild');
    const karten = liste.map(e => {
      const r = (rech.einheiten || {})[e.nr];
      const cf = r && r.ergebnis && ist(r.ergebnis.cfNachSteuer) ? r.ergebnis.cfNachSteuer : null;
      const plan = planFuer(e, d.bilder);
      return h('section', { class: 'karte wohnungskarte', 'aria-label': `Wohnung ${e.nr}` },
        h('div', { class: 'kopfzeile' }, h('h2', null, `Wohnung ${e.nr}${e.geschoss ? `, ${e.geschoss}` : ''}`), h('p', { class: 'preis' }, ist(e.preis) ? eur.format(e.preis) : '')),
        kennzahlen([
          [ist(e.flaeche) ? `${zahl(e.flaeche, 2)} m²` : '–', 'Wohnfläche'],
          [ist(e.zimmer) ? zahl(e.zimmer, dez(e.zimmer)) : '–', 'Zimmer'],
          [cf != null ? `${cf >= 0 ? '+ ' : '− '}${eur.format(Math.abs(cf))}` : '–', 'Monatlich nach Steuern'],
        ]),
        e.status !== 'frei' ? h('p', { class: `klein t-${e.status}` }, e.status === 'reserviert' ? 'Diese Wohnung ist inzwischen reserviert.' : 'Diese Wohnung ist inzwischen verkauft.') : null,
        r ? h('details', { class: 'karte' }, h('summary', null, 'Rechenbeispiel ansehen'),
          plan && urls[plan.bild.pfad] ? h('div', { class: 'plan' }, h('img', { src: urls[plan.bild.pfad], alt: plan.text, loading: 'lazy' })) : null,
          rechenbeispiel(r, rech.foerderName, r.optionen)) : null);
    });
    const links = h('div', { class: 'spalte' },
      bildElement(titelbild && urls[titelbild.pfad], `Visualisierung ${p.name}`),
      h('div', { class: 'titel' }, d.kunde ? h('p', { class: 'gruss' }, `Persönliche Auswahl für ${d.kunde}`) : null,
        h('h1', null, `${liste.length} ${liste.length === 1 ? 'Wohnung' : 'Wohnungen'} für Sie`), h('p', { class: 'ort' }, ortZeile(p))),
      karten,
      rechtlicherHinweis(rech.stand),
      projektBlock(p, d.optionen),
      bilderBlock(d.bilder, urls));
    return h('div', { class: 'raster' }, links, h('div', { class: 'spalte seitlich' }, kontaktBlock(d.vertrieb, true)));
  }

  function ansichtProjekt(d, urls) {
    const p = d.projekt, liste = d.einheiten || [];
    document.title = p.name;
    const titelbild = d.bilder.find(b => b.art === 'bild');
    const frei = liste.filter(e => e.status === 'frei');
    const flaechen = liste.map(e => e.flaeche).filter(ist);
    const spanne = (w, f, einheit) => !w.length ? '–' : Math.min(...w) === Math.max(...w) ? `${f(Math.min(...w))}${einheit}` : `${f(Math.min(...w))}–${f(Math.max(...w))}${einheit}`;
    const mieteQm = ist(p.mietansatz_qm) ? p.mietansatz_qm : null;
    const rendite = e => mieteQm && ist(e.flaeche) && ist(e.preis) && e.preis > 0 ? Math.round(mieteQm * e.flaeche) * 12 / e.preis * 100 : null;
    const tabelle = h('table', { class: 'tabelle' },
      h('caption', { class: 'sprung' }, 'Wohnungen des Projekts'),
      h('thead', null, h('tr', null, h('th', { scope: 'col' }, 'Wohnung'), h('th', { scope: 'col' }, 'Fläche'), h('th', { scope: 'col', class: 'r' }, 'Kaufpreis'),
        mieteQm ? h('th', { scope: 'col', class: 'r' }, 'Rendite*') : null, h('th', { scope: 'col' }, 'Status'))),
      h('tbody', null, liste.map(e => h('tr', { class: e.status },
        h('td', { class: 'nr' }, h('b', null, e.nr), e.geschoss ? h('small', null, e.geschoss) : null),
        h('td', null, ist(e.flaeche) ? `${zahl(e.flaeche, 2)} m²` : '–'),
        h('td', { class: 'r preis-zelle' }, ist(e.preis) ? eur.format(e.preis) : '–'),
        mieteQm ? h('td', { class: 'r gut-text' }, rendite(e) != null ? `${zahl(rendite(e), 2)} %` : '–') : null,
        h('td', { class: `t-${e.status}` }, h('span', { class: `status s-${e.status}`, 'aria-hidden': 'true' }), e.status === 'frei' ? 'frei' : e.status === 'reserviert' ? 'reserviert' : 'verkauft')))));
    const links = h('div', { class: 'spalte' },
      bildElement(titelbild && urls[titelbild.pfad], `Visualisierung ${p.name}`),
      h('div', { class: 'titel' }, d.kunde ? h('p', { class: 'gruss' }, `Für ${d.kunde}`) : null, h('h1', null, p.name),
        h('p', { class: 'ort' }, [p.strasse, [p.plz, p.ort].filter(Boolean).join(' ')].filter(Boolean).join(', '))),
      kennzahlen([
        [frei.length ? eur.format(Math.min(...frei.map(e => e.preis).filter(ist))) : '–', 'Kaufpreis ab'],
        [spanne(flaechen, x => zahl(x, 0), ' m²'), 'Wohnfläche'],
        [`${frei.length} / ${liste.length}`, 'Wohnungen frei'],
      ]),
      projektBlock(p, d.optionen, true),
      h('section', { class: 'karte' }, h('h2', null, 'Wohnungen'), h('div', { class: 'scroll', tabindex: '0', role: 'region', 'aria-label': 'Wohnungstabelle' }, tabelle),
        mieteQm ? h('p', { class: 'rechtlich' }, `* Brutto-Mietrendite aus einer angenommenen Kaltmiete von ${zahl(mieteQm, dez(mieteQm))} € pro m² Wohnfläche${p.mietansatz_hinweis ? ` (${p.mietansatz_hinweis.replace(/\.$/, '')})` : ''}, ohne Zusatzkäufe und Nebenkosten. Keine Zusage.`) : null),
      bilderBlock(d.bilder, urls));
    return h('div', { class: 'raster' }, links, h('div', { class: 'spalte seitlich' }, kontaktBlock(d.vertrieb, true)));
  }

  /* ------------------------------------- Start ------------------------------------ */

  async function start() {
    const code = new URLSearchParams(location.search).get('c');
    // Ohne Code: Produktseite von ImmoPartner
    if (!code) { location.replace('plattform.html'); return; }
    if (!/^[A-Za-z0-9]{10,32}$/.test(code)) {
      fehler('Kein Angebot gefunden', 'Bitte öffnen Sie den vollständigen Link aus Ihrer Nachricht. Wenn das nicht hilft, wenden Sie sich an Ihren Ansprechpartner.');
      main.querySelector('.fehler').append(h('p', { class: 'klein' }, 'Sie sind Vertriebspartner oder Bauträger? ', h('a', { href: 'plattform.html' }, 'Mehr über ImmoPartner')));
      return;
    }
    let d;
    try { d = await rpc(code); } catch {
      return fehler('Angebot konnte nicht geladen werden', 'Bitte prüfen Sie Ihre Internetverbindung und laden Sie die Seite neu. Wenn das Problem bleibt, versuchen Sie es später noch einmal.');
    }
    if (!d) return fehler('Dieser Link ist nicht mehr gültig', 'Der Link ist abgelaufen oder wurde entfernt. Bitte wenden Sie sich an Ihren Ansprechpartner, er schickt Ihnen gern einen neuen.');
    d.bilder = Array.isArray(d.bilder) ? d.bilder : [];
    const v = d.vertrieb || {};
    document.getElementById('absender').textContent = v.firma || 'Ihr Immobilienangebot';
    document.getElementById('fuss-text').textContent = `Erstellt am ${datum(d.erstellt)}, gültig bis ${datum(d.gueltig_bis)}.${v.firma ? ` Angebot von ${v.firma}.` : ''}`;

    // Nur Bilder holen, die die Ansicht braucht
    const pfade = new Set();
    const titel = d.bilder.find(b => b.art === 'bild'); if (titel) pfade.add(titel.pfad);
    const einheiten = d.einheit ? [d.einheit] : (d.einheiten || []);
    if (d.art !== 'projekt') for (const e of einheiten) { const pl = planFuer(e, d.bilder); if (pl) pfade.add(pl.bild.pfad); }
    for (const b of d.bilder.slice(0, 12)) pfade.add(b.pfad);
    const urls = await bildAdressen([...pfade]);

    const ansicht = d.art === 'einheit' ? ansichtEinheit(d, urls) : d.art === 'auswahl' ? ansichtAuswahl(d, urls) : ansichtProjekt(d, urls);
    const seitlich = ansicht.querySelector('.seitlich');
    if (seitlich && typeof window.print === 'function') {
      const knopf = h('button', { type: 'button', class: 'knopf rand drucken' }, 'Als PDF speichern oder drucken');
      knopf.addEventListener('click', () => window.print());
      seitlich.append(h('section', { class: 'karte drucken', 'aria-label': 'Angebot speichern' },
        h('p', { class: 'klein leise' }, 'Speichern Sie das Angebot mit allen Rechenbeispielen als PDF oder drucken Sie es aus.'), knopf));
    }
    fertig(ansicht);
  }
  // Beim Drucken alle aufklappbaren Abschnitte zeigen, danach wieder wie vorher
  let zugeklappt = [];
  window.addEventListener('beforeprint', () => {
    zugeklappt = [...document.querySelectorAll('details:not([open])')];
    zugeklappt.forEach(x => { x.open = true; });
  });
  window.addEventListener('afterprint', () => { zugeklappt.forEach(x => { x.open = false; }); zugeklappt = []; });

  start();
})();
