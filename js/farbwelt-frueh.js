/*
  Ruhepol – Farbwelt früh setzen.
  Läuft im <head>, bevor die Seite gezeichnet wird. So erscheint die gewählte
  Farbwelt sofort – ohne kurzes Aufblitzen der Standardfarben.
  Zweite Aufgabe (Codex R39 Nr. 1): einen Tipp auf den Notfallknopf merken, der kommt, bevor
  app.js geladen ist. app.js startet den Ablauf dann sofort nach dem Laden.
  Alles andere steht in app.js.
*/
"use strict";
(function () {
  var ERLAUBT = { nachtblau: "#0D1522", sand: "#F7F0E4", wald: "#12201A" };
  var wahl = "nachtblau";
  try {
    var gespeichert = localStorage.getItem("ruhepol-farbwelt");
    if (gespeichert && Object.prototype.hasOwnProperty.call(ERLAUBT, gespeichert)) wahl = gespeichert;
  } catch (e) {
    /* Speicher gesperrt (z. B. privater Modus): Standard bleibt */
  }
  document.documentElement.setAttribute("data-farbwelt", wahl);
  var meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", ERLAUBT[wahl]);
  document.addEventListener("click", function (e) {
    if (window.__ruhepolBereit) return; // ab jetzt reagiert der Knopf selbst
    window.__ruhepolFruehBedient = true; // schon getippt: kein Update-Neuladen mehr (Codex R47 Nr. 1)
    var ziel = e.target && e.target.closest ? e.target.closest("#ruhe-knopf, a[href]") : null;
    if (!ziel) return;
    // Notfallknopf merken; jeder spätere Link (z. B. „Hilfe“) verwirft ihn wieder (Codex R40 Nr. 2)
    window.__ruhepolFrueherTipp = ziel.id === "ruhe-knopf";
  }, true);
})();
