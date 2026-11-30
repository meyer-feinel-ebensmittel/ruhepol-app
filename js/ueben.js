/*
  Ruhepol – Vorbeugen & Trainieren (Bauschritt 8, Freigabe Marco 30.11.2026)

  Drei kurze Übungen für ruhige Zeiten. Sie laufen auf dem Bildschirm der Akuthilfe (js/akut.js):
    - Atemrhythmus lernen: 3 Minuten nur Atmen. Ruhig 4–6, Box oder 4-7-8 – die Wahl gilt nur
      für die Übung, wird nicht gespeichert und ändert den Koffer nicht.
    - Erdung üben: 1 Minute 5-4-3-2-1.
    - Ablauf einmal durchspielen: der ganze Ablauf, wie im Koffer eingestellt.
  Es wird nichts gezählt, nichts gespeichert, nichts gesendet. Keine neuen Aufnahmen.
*/

import * as akut from "./akut.js";
import * as einst from "./einstellungen.js";
import { waermeVor } from "./ton.js";

const $ = (sel) => document.querySelector(sel);

/** Gewählter Rhythmus für die Atem-Übung – nur im Arbeitsspeicher, solange die App offen ist. */
let rhythmus = null;

/** Beim Öffnen der Seite: Auswahl zeigen (vorgewählt ist der Rhythmus aus dem Koffer). */
export function zeigeSeite() {
  const aktiv = rhythmus ?? einst.rhythmusName();
  for (const feld of document.querySelectorAll('input[name="ueben-rhythmus"]')) {
    feld.checked = feld.value === aktiv;
  }
}

/** Startet eine Übung – direkt im Tipp, damit iOS den Ton freigibt. */
function starte(art) {
  if (akut.laeuft()) return; // zweites schnelles Tippen startet nicht neu
  const r = art === "atmen" ? (rhythmus ?? einst.rhythmusName()) : null;
  akut.starte("ankommen", { art, rhythmus: r });
  location.hash = "#akut";
}

export function richteEin() {
  for (const feld of document.querySelectorAll('input[name="ueben-rhythmus"]')) {
    feld.addEventListener("change", () => {
      if (feld.checked && Object.hasOwn(einst.RHYTHMEN, feld.value)) rhythmus = feld.value;
    });
  }
  for (const art of ["atmen", "erden", "ablauf"]) {
    const knopf = $(`#ueben-${art}`);
    knopf.addEventListener("click", () => starte(art));
    // Ton-Kontext schon beim Berühren anlegen, wie beim großen Knopf (Bauschritt 5)
    knopf.addEventListener("pointerdown", waermeVor, { passive: true });
  }
}
