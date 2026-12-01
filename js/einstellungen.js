/*
  Ruhepol – Einstellungen aus dem Koffer (Bauschritt 6)

  Was hier liegt (nur im Gerät, localStorage – nichts verlässt das Gerät):
    ruhepol-begleitung   Stimm-Begleitung: "begleitend" (Standard) | "dezent" | "aus"
    ruhepol-rhythmus     Atemrhythmus: "ruhig" 4–6 (Standard) | "box" 4-4-4-4 | "tief" 4-7-8
    ruhepol-klang        Naturklang: "regen" (Standard) | "meer" | "wald"   (liest js/ton.js)
    ruhepol-lautstaerke  Klang-Lautstärke in dB um den Grundwert: −6 … +6, Standard 0
    ruhepol-ablauf       Reihenfolge und Dauer von Atmen und Erden (JSON, siehe ABLAUF_STANDARD)
    ruhepol-vibration    Vibration im Atemtakt: "an" (Standard) | "aus" – nur, wo das Gerät vibrieren kann

  Jeder Wert wird beim Lesen geprüft. Unbekannte oder kaputte Werte gelten nicht – dann gilt still
  die Grundeinstellung. Lässt das Gerät nichts speichern (privates Fenster), gilt sie ebenfalls.
*/

export const BEGLEITUNGEN = ["begleitend", "dezent", "aus"];

/** Atemrhythmen: Sekunden für ein, halten, aus, halten. */
export const RHYTHMEN = {
  ruhig: { ein: 4, halten: 0, aus: 6, pause: 0 },
  box: { ein: 4, halten: 4, aus: 4, pause: 4 },
  tief: { ein: 4, halten: 7, aus: 8, pause: 0 },
};

export const LAUT_MIN = -6;
export const LAUT_MAX = 6;

/** Erlaubte Dauern in Minuten. */
export const DAUERN = { atmen: [1, 2, 3, 5], erden: [1, 2] };

export const ABLAUF_STANDARD = Object.freeze({
  reihenfolge: ["atmen", "erden"],
  atmen: { an: true, minuten: 2 },
  erden: { an: true, minuten: 1 },
});

const S = {
  begleitung: "ruhepol-begleitung",
  rhythmus: "ruhepol-rhythmus",
  klang: "ruhepol-klang",
  laut: "ruhepol-lautstaerke",
  ablauf: "ruhepol-ablauf",
  vibration: "ruhepol-vibration",
};

function lies(schluessel) {
  try {
    return localStorage.getItem(schluessel);
  } catch {
    return null;
  }
}

/** Speichert. false, wenn das Gerät es nicht zulässt. */
function schreibe(schluessel, wert) {
  try {
    if (wert === null) localStorage.removeItem(schluessel);
    else localStorage.setItem(schluessel, wert);
    return true;
  } catch {
    return false;
  }
}

/* ---------------- Stimm-Begleitung ---------------- */

export function begleitung() {
  const w = lies(S.begleitung);
  return BEGLEITUNGEN.includes(w) ? w : "begleitend";
}
export function setzeBegleitung(w) {
  return BEGLEITUNGEN.includes(w) && schreibe(S.begleitung, w);
}

/* ---------------- Atemrhythmus ---------------- */

/* Übungen (Bauschritt 8): Ein Rhythmus kann für einen einzigen Start geliehen werden.
   Er liegt nur im Arbeitsspeicher, wird nie gespeichert und ändert den Koffer nicht. */
let geliehen = null;

/** Führt fn mit einem geliehenen Rhythmus aus (null = der aus dem Koffer). Danach gilt wieder der Koffer. */
export function mitRhythmus(name, fn) {
  geliehen = Object.hasOwn(RHYTHMEN, name ?? "") ? name : null;
  try {
    return fn();
  } finally {
    geliehen = null;
  }
}

export function rhythmusName() {
  if (geliehen) return geliehen;
  const w = lies(S.rhythmus);
  return Object.hasOwn(RHYTHMEN, w ?? "") ? w : "ruhig";
}
export function rhythmus() {
  return RHYTHMEN[rhythmusName()];
}
export function setzeRhythmus(w) {
  return Object.hasOwn(RHYTHMEN, w ?? "") && schreibe(S.rhythmus, w);
}

/* ---------------- Klang-Lautstärke ---------------- */

/** Lautstärke in ganzen dB, −6 … +6. */
export function lautstaerke() {
  const w = lies(S.laut);
  if (w === null || !/^-?\d{1,2}$/.test(w)) return 0;
  const n = Number(w);
  return n >= LAUT_MIN && n <= LAUT_MAX ? n : 0;
}
export function setzeLautstaerke(db) {
  const n = Math.round(Number(db));
  return Number.isFinite(n) && n >= LAUT_MIN && n <= LAUT_MAX && schreibe(S.laut, String(n));
}

/* ---------------- Vibration im Atemtakt (Bauschritt 11) ---------------- */

/* Nur auf Geräten mit navigator.vibrate (z. B. Android). Safari auf dem iPhone kennt es nicht –
   dort erscheint der Schalter gar nicht. Standard: an. Gilt nie im Fahrmodus (js/akut.js).
   Nicht Teil des Koffers: Grundeinstellung und Sicherung lassen sie unberührt. */
export function vibrationMoeglich() {
  return typeof navigator.vibrate === "function";
}
let vibrationSitzung = null; // gilt bis zum Schließen, falls das Gerät nichts speichern lässt
export function vibration() {
  return vibrationSitzung ?? lies(S.vibration) !== "aus";
}
/** Ergebnis: dauerhaft gespeichert? (Die Wahl gilt in jedem Fall bis zum Schließen.) */
export function setzeVibration(an) {
  if (typeof an !== "boolean") return false;
  vibrationSitzung = an;
  return schreibe(S.vibration, an ? "an" : "aus");
}

/* ---------------- Ablauf und Dauer ---------------- */

function kopie(a) {
  return {
    reihenfolge: [...a.reihenfolge],
    atmen: { ...a.atmen },
    erden: { ...a.erden },
  };
}

/** Prüft einen Ablauf vollständig. Ergebnis: der Ablauf oder null. (Auch für js/sicherung.js) */
export function pruefeAblauf(a) {
  if (!a || typeof a !== "object") return null;
  const r = a.reihenfolge;
  if (!Array.isArray(r) || r.length !== 2 || !r.includes("atmen") || !r.includes("erden")) return null;
  const teil = (name) => {
    const t = a[name];
    if (!t || typeof t !== "object" || typeof t.an !== "boolean") return null;
    if (!DAUERN[name].includes(t.minuten)) return null;
    return { an: t.an, minuten: t.minuten };
  };
  const atmen = teil("atmen");
  const erden = teil("erden");
  if (!atmen || !erden || (!atmen.an && !erden.an)) return null; // nie beide aus
  return { reihenfolge: [r[0], r[1]], atmen, erden };
}

export function ablauf() {
  const roh = lies(S.ablauf);
  if (!roh || roh.length > 300) return kopie(ABLAUF_STANDARD);
  try {
    return pruefeAblauf(JSON.parse(roh)) ?? kopie(ABLAUF_STANDARD);
  } catch {
    return kopie(ABLAUF_STANDARD);
  }
}
/** Speichert einen geprüften Ablauf. false bei ungültigem Ablauf oder ohne Speicher. */
export function setzeAblauf(a) {
  const geprueft = pruefeAblauf(a);
  return Boolean(geprueft) && schreibe(S.ablauf, JSON.stringify(geprueft));
}

/* ---------------- Grundeinstellung ---------------- */

/** Alles aus dem Koffer zurück auf die Grundeinstellung. Die Stimmwahl und die eigene Aufnahme bleiben. */
export function zuruecksetzen() {
  return [S.begleitung, S.rhythmus, S.klang, S.laut, S.ablauf].map((s) => schreibe(s, null)).every(Boolean);
}
