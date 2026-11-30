/*
  Ruhepol – Erststart-Hinweis (Bauschritt 7, Freigabe Marco 30.11.2026)

  Beim ersten Öffnen steht unter dem Notfallknopf ein ruhiger Kasten „Gut zu wissen“:
  keine Behandlung, neue Beschwerden ärztlich abklären, alles bleibt auf dem Gerät.
  Er versperrt nichts – der Knopf „Ich brauche jetzt Ruhe“ bleibt sofort benutzbar
  (Abnahmepunkt 1). Nach „Verstanden“ kommt er nicht wieder; gemerkt wird das nur im Gerät.

  Läuft Ruhepol noch im Safari-Tab (nicht vom Home-Bildschirm), steht zusätzlich der Tipp,
  es auf den Home-Bildschirm zu legen (arbeitsplan.md, Technikfrage 1).
  Lässt das Gerät nichts speichern, erscheint der Kasten beim nächsten Öffnen eben erneut.
*/

const SCHLUESSEL = "ruhepol-erststart";
const $ = (sel) => document.querySelector(sel);

function gesehen() {
  try {
    return localStorage.getItem(SCHLUESSEL) === "gesehen";
  } catch {
    return false;
  }
}

function merke() {
  try {
    localStorage.setItem(SCHLUESSEL, "gesehen");
  } catch {
    // Speicher gesperrt: der Hinweis kommt beim nächsten Öffnen wieder – kein Schaden
  }
}

/** Läuft Ruhepol als App vom Home-Bildschirm? */
function vomHomeBildschirm() {
  return window.matchMedia?.("(display-mode: standalone)").matches || navigator.standalone === true;
}

export function richteEin() {
  const kasten = $("#erststart");
  if (gesehen()) return;
  $("#erststart-tipp").hidden = vomHomeBildschirm();
  kasten.hidden = false;
  $("#erststart-ok").addEventListener("click", () => {
    merke();
    kasten.hidden = true;
    // Fokus auf die Wortmarke oben – nicht auf den Notfallknopf (kein versehentlicher Start).
    // Mit Mitscrollen, damit der Fokus sichtbar bleibt (Codex R17 Nr. 3).
    $("#start-titel").focus();
  });
}
