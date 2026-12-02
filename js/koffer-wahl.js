/*
  Ruhepol – Koffer: Stimm-Begleitung, Atmung, Klang mit Lautstärke, Ablauf & Dauer (Bauschritt 6)

  Alles wirkt ab dem nächsten Start eines Ablaufs und bleibt im Gerät (js/einstellungen.js).
  Bedienung mit zitternden Händen: nur Auswahlzeilen, Knöpfe von mindestens 44 px, kein Ziehen
  mit dem Finger (die Reihenfolge wechselt ein Knopf; der Regler hat zusätzlich „−“ und „+“).
  Kein innerHTML: Texte werden nur über textContent gesetzt.
*/

import * as einst from "./einstellungen.js";
import * as ton from "./ton.js";

const $ = (sel) => document.querySelector(sel);
const NAMEN = { atmen: "Atmen", erden: "Erden" };
const LAUT_TEXT = {
  "-6": "ganz leise", "-5": "sehr leise", "-4": "leiser", "-3": "leiser", "-2": "etwas leiser",
  "-1": "etwas leiser", 0: "mittel", 1: "etwas lauter", 2: "etwas lauter", 3: "lauter",
  4: "lauter", 5: "deutlich lauter", 6: "am lautesten",
};
const NICHT_GESPEICHERT = "Das Gerät lässt gerade nichts speichern. Die Einstellung gilt nur bis zum Schließen.";

function melde(text) {
  $("#wahl-meldung").textContent = text;
}

/** Radiofelder einer Gruppe auf den gespeicherten Wert setzen. */
function markiere(name, wert) {
  for (const f of document.querySelectorAll(`input[name="${name}"]`)) f.checked = f.value === String(wert);
}

/* ---------------- Anzeige aus dem Speicher ---------------- */

function zeigeLaut(db) {
  const text = LAUT_TEXT[db] ?? "mittel";
  const regler = $("#laut-regler");
  regler.value = String(db);
  regler.setAttribute("aria-valuetext", text);
  $("#laut-wert").textContent = text;
  $("#laut-leiser").disabled = db <= einst.LAUT_MIN;
  $("#laut-lauter").disabled = db >= einst.LAUT_MAX;
}

function zeigeAblauf() {
  const a = einst.ablauf();
  const liste = $("#ablauf-liste");
  const tausch = liste.querySelector(".ablauf-tausch");
  const [erst, zweit] = a.reihenfolge;
  // Reihenfolge der Zeilen: Ankommen, erst, Tausch-Knopf, zweit, Halten
  liste.insertBefore(liste.querySelector(`[data-teil="${erst}"]`), tausch);
  liste.insertBefore(liste.querySelector(`[data-teil="${zweit}"]`), tausch.nextSibling);
  $("#tausch-text").textContent = `${NAMEN[zweit]} vor ${NAMEN[erst]}`;
  for (const name of ["atmen", "erden"]) {
    const an = a[name].an;
    const schalter = $(`#teil-${name}-an`);
    schalter.checked = an;
    // Das letzte eingeschaltete Teil lässt sich nicht ausschalten (nie beide aus).
    const anderes = name === "atmen" ? "erden" : "atmen";
    schalter.disabled = an && !a[anderes].an;
    markiere(`dauer-${name}`, a[name].minuten);
    liste.querySelector(`[data-teil="${name}"]`).dataset.an = an ? "ja" : "nein";
    for (const f of document.querySelectorAll(`input[name="dauer-${name}"]`)) f.disabled = !an;
  }
}

/** Alle Abschnitte aus dem Speicher zeigen. */
export function zeigeSeite() {
  markiere("begleitung", einst.begleitung());
  markiere("rhythmus", einst.rhythmusName());
  markiere("klang", ton.gewaehlterKlang());
  zeigeLaut(einst.lautstaerke());
  zeigeAblauf();
  zeigeProbe(ton.probeLaeuft());
  $("#grund-rueckfrage").hidden = true;
  $("#grund-frage").hidden = false;
}

/* ---------------- Bedienung ---------------- */

function gespeichert(ok) {
  melde(ok ? "" : NICHT_GESPEICHERT);
}

function setzeLaut(db) {
  const n = Math.max(einst.LAUT_MIN, Math.min(einst.LAUT_MAX, Math.round(db)));
  gespeichert(einst.setzeLautstaerke(n));
  zeigeLaut(n);
  ton.lautstaerkeGeaendert();
}

function aendereAblauf(aenderung) {
  const a = einst.ablauf();
  aenderung(a);
  if (!a.atmen.an && !a.erden.an) return; // nie beide aus
  gespeichert(einst.setzeAblauf(a));
  zeigeAblauf();
}

function zeigeProbe(spielt) {
  const k = $("#klang-probe");
  k.dataset.spielt = spielt ? "ja" : "nein";
  k.textContent = spielt ? "Probe beenden" : "Probe hören";
}

async function schalteProbe() {
  if (ton.probeLaeuft()) {
    ton.stoppeProbe();
    zeigeProbe(false);
    return;
  }
  if (ton.probeGesperrt()) {
    melde("Während einer Aufnahme spielt keine Probe.");
    return;
  }
  zeigeProbe(true);
  const ok = await ton.probe(); // im Tipp aufgerufen: iOS gibt den Ton frei
  if (!ok) {
    zeigeProbe(false);
    melde("Die Probe ließ sich gerade nicht abspielen. Versuch es bitte gleich noch einmal.");
  } else {
    melde("");
  }
}

/** Seite verlassen oder App im Hintergrund: Probe beenden. */
export function verlasse() {
  ton.stoppeProbe();
}

export function richteEin() {
  for (const f of document.querySelectorAll('input[name="begleitung"]')) {
    f.addEventListener("change", () => gespeichert(einst.setzeBegleitung(f.value)));
  }
  for (const f of document.querySelectorAll('input[name="rhythmus"]')) {
    f.addEventListener("change", () => gespeichert(einst.setzeRhythmus(f.value)));
  }
  for (const f of document.querySelectorAll('input[name="klang"]')) {
    f.addEventListener("change", () => gespeichert(ton.waehleKlang(f.value)));
  }
  const regler = $("#laut-regler");
  regler.addEventListener("input", () => setzeLaut(Number(regler.value)));
  $("#laut-leiser").addEventListener("click", () => setzeLaut(einst.lautstaerke() - 1));
  $("#laut-lauter").addEventListener("click", () => setzeLaut(einst.lautstaerke() + 1));
  $("#klang-probe").addEventListener("click", schalteProbe);
  document.addEventListener("ruhepol-probe-ende", () => zeigeProbe(false));

  for (const name of ["atmen", "erden"]) {
    $(`#teil-${name}-an`).addEventListener("change", (e) => {
      aendereAblauf((a) => {
        a[name].an = e.target.checked;
      });
    });
    for (const f of document.querySelectorAll(`input[name="dauer-${name}"]`)) {
      f.addEventListener("change", () =>
        aendereAblauf((a) => {
          a[name].minuten = Number(f.value);
        }),
      );
    }
  }
  $("#ablauf-tauschen").addEventListener("click", () => {
    aendereAblauf((a) => a.reihenfolge.reverse());
    $("#ablauf-tauschen").focus({ preventScroll: true }); // Fokus bleibt auf dem Knopf
  });

  $("#grund-frage").addEventListener("click", () => {
    $("#grund-frage").hidden = true;
    $("#grund-rueckfrage").hidden = false;
    $("#grund-nein").focus({ preventScroll: true });
  });
  $("#grund-nein").addEventListener("click", () => {
    $("#grund-rueckfrage").hidden = true;
    $("#grund-frage").hidden = false;
    $("#grund-frage").focus({ preventScroll: true });
  });
  $("#grund-ja").addEventListener("click", () => {
    const ok = einst.zuruecksetzen();
    ton.waehleKlang("regen");
    zeigeSeite();
    ton.lautstaerkeGeaendert();
    melde(ok ? "Der Koffer ist wieder auf der Grundeinstellung." : NICHT_GESPEICHERT);
    $("#grund-frage").focus({ preventScroll: true });
  });
}
