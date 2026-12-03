/*
  Ruhepol – Service Worker (Offline-Kopie)

  Was er tut:
    - Beim Einrichten legt er alle Dateien der App im Gerät ab.
    - Danach beantwortet er jede Anfrage aus dieser Ablage ("Cache zuerst").
      So öffnet Ruhepol auch im Flugmodus.
    - Fremde Adressen beantwortet er nicht – Ruhepol fragt keine an.
  Wird eine Datei geändert: VERSION hochzählen (und BUILD in js/app.js),
  dann wird die Ablage erneuert und die alte gelöscht.

  Neue Version (Befund Codex Runde 2, Nr. 2):
    Sie wird im Hintergrund vollständig abgelegt und wartet dann. Übernommen wird
    sie erst, wenn die App „uebernehmen“ schickt – das tut sie nur beim Öffnen, bevor
    jemand tippt (Codex Runde 3). Danach lädt die App einmal neu – aber nie, wenn schon
    getippt wurde; dann gilt die neue Version ab dem nächsten Öffnen.
*/
"use strict";

// Präfix schützt Ablagen anderer Seiten derselben Adresse (z. B. des Technik-Tests).
const PRAEFIX = "ruhepol-";
const VERSION = `${PRAEFIX}s13-v1`;
// Liegt erst in der Ablage, wenn alle Dateien drin sind – die App liest daran „startklar“ ab.
const MARKE = "./offline-bereit";
const DATEIEN = [
  "./",
  "./index.html",
  "./css/ruhepol.css",
  "./js/farbwelt-frueh.js",
  "./js/app.js",
  "./js/akut.js",
  "./js/ton.js",
  "./js/stimme.js",
  "./js/koffer.js",
  "./js/koffer-wahl.js", // Bauschritt 6
  "./js/einstellungen.js",
  "./js/begleitung.js",
  "./js/erststart.js", // Bauschritt 7
  "./js/ueben.js", // Bauschritt 8
  "./js/fahrt.js", // Bauschritt 9
  "./js/sicherung.js", // Bauschritt 10
  "./js/einschlafen.js", // Baustein Einschlafen
  "./stimmen/ankommen-frau.wav", // mitgelieferte Stimmen (Bauschritt 4)
  "./stimmen/ankommen-mann.wav",
  "./klaenge/regen.mp3", // Naturklänge (Bauschritt 5), je 94 s
  "./klaenge/meer.mp3",
  "./klaenge/wald.mp3",
  "./klaenge/bergbach.mp3", // nur beim Einschlafen
  "./klaenge/aria.mp3", // Musik, nur beim Einschlafen
  "./klaenge/satie.mp3",
  "./schrift/Manrope-Variable.ttf",
  "./manifest.webmanifest",
  "./icon-180.png",
  "./icon-512.png",
];
// Begleitsätze (Bauschritt 6): je Stimme 29 kurze Dateien, Liste wie in js/begleitung.js
const SAETZE = ["K1", "K2", "K3", "K4", "R1", "R2", "R3", "T1", "T2", "T3", "T4", "T5", "T6",
  "A3", "A5", "A6", "A7", "A8", "E1", "E2", "E3", "E4", "E5", "E6", "E7", "H1", "H2", "H3", "S1",
  "F1", "F2", "F3", "F4", "F5", // F1–F5: Fahrmodus (Bauschritt 9)
  "N1", "N2", "N3", "N4", "N5"]; // N1–N5: Einschlafen
const AUS_ANKOMMEN = ["K1", "K2"];
for (const art of ["frau", "mann"]) {
  for (const nr of SAETZE) {
    DATEIEN.push(`./stimmen/begleitung/${art}/${nr}.${AUS_ANKOMMEN.includes(nr) ? "wav" : "mp3"}`);
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const ablage = await caches.open(VERSION);
      // cache: "reload" = frisch vom Server, nicht aus dem Zwischenspeicher des Browsers.
      // Scheitert eine Datei, scheitert alles – dann gibt es auch keine Marke.
      await ablage.addAll(DATEIEN.map((d) => new Request(d, { cache: "reload" })));
      // Die Marke nennt alle Dateien – die App prüft damit, ob die Ablage noch vollständig ist (Codex R37 Nr. 1)
      await ablage.put(MARKE, new Response(JSON.stringify(DATEIEN), { headers: { "Content-Type": "application/json" } }));
    })(),
  );
});

// Die App gibt das Zeichen, wenn ein ruhiger Moment ist. Nur Nachrichten der eigenen Seiten.
self.addEventListener("message", (event) => {
  if (!event.source?.url?.startsWith(self.registration.scope)) return;
  if (event.data === "uebernehmen") self.skipWaiting();
  // Welche Version steuert die Seite? Die App zeigt „startklar“ nur, wenn es ihre ist (Codex R41 Nr. 1)
  if (event.data === "version" && event.ports?.[0]) event.ports[0].postMessage(VERSION);
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) {
        if (name.startsWith(PRAEFIX) && name !== VERSION) await caches.delete(name);
      }
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const anfrage = event.request;
  // Nur eigene Dateien und nur Lesen. Alles andere geht unverändert durch.
  if (anfrage.method !== "GET" || new URL(anfrage.url).origin !== self.location.origin) return;

  event.respondWith(
    (async () => {
      let treffer;
      try {
        const ablage = await caches.open(VERSION);
        // Aufruf der App selbst (auch mit #… oder ?…): immer die abgelegte Startseite.
        treffer = anfrage.mode === "navigate"
          ? await ablage.match("./index.html")
          : await ablage.match(anfrage, { ignoreSearch: true });
      } catch {
        treffer = undefined; // Speicherfehler: dann wie ohne Ablage übers Netz (Codex R37 Nr. 3)
      }
      return treffer ?? fetch(anfrage);
    })(),
  );
});
