/*
  Ruhepol – Fahrmodus, Startseite (Bauschritt 9, Freigabe Marco 30.11.2026)

  Start nur mit einem Tipp (das iPhone gibt Ton erst nach einem Tipp frei) – am besten im Stand.
  Der Ablauf selbst läuft in js/akut.js (art „fahrt“): fast schwarzer Bildschirm, nur Stimme und
  Klang, immer Ruhig 4–6, alle 5 Minuten die Ansage zum Anhalten. Nichts wird gespeichert.
  Die Adresse für Siri und die Automation zeigt direkt auf diese Seite (#fahrt).
*/

import * as akut from "./akut.js";
import { waermeVor, klangDa, bereiteVor, tonMoeglich, klangNeuVersuchen } from "./ton.js";

const $ = (sel) => document.querySelector(sel);

const KNOPF_TEXT = "Fahrmodus starten";
const LADE_FRIST = 15000; // ms: so lange darf das Vorbereiten des Klangs dauern (Codex R23 Nr. 1)
const TEXT_FEHLER = "Der Klang ließ sich gerade nicht laden. Ohne Klang startet der Fahrmodus nicht, damit er nie stumm läuft. Tippe auf „Klang erneut laden“ oder öffne Ruhepol neu.";
const TEXT_NICHT_MOEGLICH = "Auf diesem Gerät kann Ruhepol keinen Klang abspielen. Der Fahrmodus ist hier nicht verfügbar.";
let ladeNr = 0; // nur der neueste Ladeversuch darf den Knopf setzen

/**
 * Start erst, wenn der Naturklang bereitliegt – sonst könnte der Fahrmodus kurz nach dem Start
 * wegen fehlenden Klangs unterbrechen (Codex R22 Nr. 2). Ein Ladefehler zeigt sich schon hier.
 */
function pruefeKlang(neu = false) {
  const knopf = $("#fahrt-starten");
  // Der Statusbereich ist immer da (für VoiceOver); sein Text ändert sich – so wird er angesagt
  const hinweis = $("#fahrt-klang");
  const nr = ++ladeNr;
  if (klangDa()) {
    knopf.disabled = false;
    knopf.textContent = KNOPF_TEXT;
    hinweis.textContent = "";
    return;
  }
  if (!tonMoeglich()) {
    knopf.disabled = true;
    knopf.textContent = KNOPF_TEXT;
    hinweis.textContent = TEXT_NICHT_MOEGLICH;
    return;
  }
  knopf.disabled = true;
  knopf.textContent = "Klang wird vorbereitet …";
  hinweis.textContent = "Der Klang wird vorbereitet.";
  const frist = new Promise((fertig) => setTimeout(() => fertig(false), LADE_FRIST));
  // Nach einer abgelaufenen Frist beginnt ein Tipp einen wirklich neuen Ladeversuch (Codex R24 Nr. 1)
  const versuch = neu ? klangNeuVersuchen() : bereiteVor();
  Promise.race([Promise.resolve(versuch), frist]).then(() => {
    if (nr !== ladeNr) return; // inzwischen neuer Versuch
    if (klangDa()) {
      pruefeKlang();
      return;
    }
    knopf.disabled = false; // Tipp versucht es erneut
    knopf.textContent = "Klang erneut laden";
    hinweis.textContent = TEXT_FEHLER;
  });
}

const TEXT_NICHT_WACH = "Dieses Gerät lässt Ruhepol den Bildschirm gerade nicht anhalten. Stell vor der Fahrt die automatische Sperre aus: Einstellungen › Anzeige & Helligkeit › Automatische Sperre › Nie. Sonst verstummt Ruhepol, sobald der Bildschirm ausgeht.";
let wachNr = 0;

/**
 * Kann das Gerät den Bildschirm wach halten? Einmal kurz anfragen und sofort zurückgeben (Codex R37 Nr. 2).
 * Nein oder abgelehnt (z. B. Stromsparmodus) → Hinweis vor der Fahrt, auch für VoiceOver.
 */
async function pruefeWach() {
  const hinweis = $("#fahrt-wach");
  if (!hinweis) return;
  const nr = ++wachNr;
  let moeglich = false;
  if ("wakeLock" in navigator) {
    try {
      const probe = await navigator.wakeLock.request("screen");
      moeglich = true;
      // Läuft schon ein Ablauf, gehört ihm eine eigene Sperre – diese Probe stört sie nicht
      probe.release().catch(() => {});
    } catch {
      moeglich = false;
    }
  }
  if (nr !== wachNr) return;
  const text = moeglich ? "" : TEXT_NICHT_WACH;
  if (hinweis.textContent !== text) hinweis.textContent = text;
}

/** Beim Öffnen der Seite: Adresse für den Kurzbefehl zeigen (ohne Zusätze wie ?…), Klang prüfen. */
export function zeigeSeite() {
  $("#fahrt-adresse").textContent = `${location.origin}${location.pathname}#fahrt`;
  pruefeKlang();
  pruefeWach();
}

function starte() {
  if (akut.laeuft()) return; // zweites schnelles Tippen startet nicht neu
  if (!klangDa()) {
    pruefeKlang(true); // erneut laden, noch kein Start
    return;
  }
  // Fahrmodus: immer Ruhig 4–6, kein Luftanhalten – der Koffer bleibt, wie er ist
  akut.starte("ankommen", { art: "fahrt", rhythmus: "ruhig" });
  location.hash = "#akut";
}

export function richteEin() {
  const knopf = $("#fahrt-starten");
  knopf.addEventListener("click", starte);
  knopf.addEventListener("pointerdown", waermeVor, { passive: true });
}
