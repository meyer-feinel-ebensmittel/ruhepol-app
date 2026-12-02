/*
  Ruhepol – Sicherung des Koffers als Datei (Bauschritt 10, Freigabe Marco 30.11.2026)

  Sichern:   Eine lesbare JSON-Datei mit der eigenen Aufnahme (als Base64) und den Einstellungen
             (Stimmwahl, Begleitung, Rhythmus, Klang, Lautstärke, Ablauf, Farbwelt).
             Sie wird schon vor dem Tipp vorbereitet (Öffnen der Einstellungen und nach jeder
             Änderung am Koffer): Das iPhone öffnet das Teilen-Menü nur direkt im Tipp.
             Geteilt wird mit Web Share (Dateien), sonst wird heruntergeladen. Ruhepol sendet
             nichts von selbst – wohin die Datei geht, entscheidet der Mensch im Teilen-Menü
             (Marco, 30.11.2026). Lässt sich die Aufnahme nicht lesen, gibt es keine Sicherung
             ohne sie, sondern einen Hinweis (Codex R25 Nr. 6).
  Einlesen:  Die Datei kommt von außen und wird streng geprüft:
               - höchstens 5 MB, gültiges JSON mit Kennung „ruhepol-sicherung“, Version 1,
               - nur bekannte Felder als Text (typeof "string") aus festen Listen; Ablauf über
                 einst.pruefeAblauf; Fehler in der Prüfung werden abgefangen (Codex R25 Nr. 7),
               - Aufnahme nur als Audio-Format, das ein Browser selbst aufnimmt, höchstens 60 s,
                 und erst nach erfolgreichem Probe-Entschlüsseln – immer nur eine Prüfung zugleich
                 (Codex R25 Nr. 3),
               - kein Text aus der Datei wird als HTML oder Code eingesetzt (nur textContent).
             Nur die neueste Dateiwahl darf die Rückfrage zeigen; Verlassen der Seite macht sie
             ungültig (Codex R25 Nr. 2). Übernommen wird erst nach „Ja, Koffer ersetzen“ – und nur,
             wenn sich die Aufnahme im Gerät seit der Rückfrage nicht geändert hat (Codex R25 Nr. 1).
             Scheitert das Speichern der Aufnahme, wird nichts weiter geändert (Codex R25 Nr. 4).
  Nicht gesichert: der Merker für den Erststart-Hinweis.
*/

import * as einst from "./einstellungen.js";
import * as stimme from "./stimme.js";
import * as ton from "./ton.js";

const $ = (sel) => document.querySelector(sel);

const FORMAT = "ruhepol-sicherung";
const VERSION = 1;
// Gemeinsame Grenze für Sichern und Einlesen (Codex R27 Nr. 5): 60 s brauchen meist unter 1 MB,
// selbst unkomprimiert (WAV, Mono, 48 kHz) unter 6 MB. Die Datei ist durch Base64 etwa 4/3 so groß.
const MAX_AUFNAHME_BYTES = stimme.MAX_AUFNAHME_BYTES;
const MAX_BYTES = 9 * 1024 * 1024;     // Datei
const HINWEIS_MS = 20000;              // dauert Prüfen oder Einlesen länger: Hinweis (Sperre bleibt, Codex R27 Nr. 1 und 2)
const MAX_AUFNAHME_SEK = 60;            // wie beim Aufnehmen (js/koffer.js)
const SPIELRAUM_SEK = 0.5;              // Rundung beim Entschlüsseln
// Audio-Formate, die ein iPhone (oder ein anderer Browser) beim Aufnehmen erzeugt
const AUDIO_TYP = /^audio\/(mp4|aac|x-m4a|webm|mpeg|wav|ogg)(;\s*codecs="?[\w.,\s-]{1,40}"?)?$/i;
const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;

const NAMEN = {
  stimme: { eigene: "eigene Aufnahme", frau: "Frauenstimme", mann: "Männerstimme" },
  begleitung: { begleitend: "Begleitend", dezent: "Dezent", aus: "Aus" },
  rhythmus: { ruhig: "Ruhig 4–6", box: "Box 4-4-4-4", tief: "Tief 4-7-8" },
  klang: { regen: "Regen", meer: "Meer", wald: "Wald" },
};

const s = {
  datei: null,        // vorbereitete Sicherungsdatei (File)
  lesefehler: false,  // die Aufnahme ließ sich beim Vorbereiten nicht lesen
  zuGross: false,     // die Aufnahme ist größer als MAX_AUFNAHME_BYTES
  vorbereitung: 0,    // nur die neueste Vorbereitung zählt
  pruefNr: 0,         // nur die neueste Dateiwahl darf die Rückfrage zeigen
  prueftGerade: false, // eine Prüfung läuft (nie zwei Entschlüsselungen zugleich)
  uebernimmt: false,  // „Ja, Koffer ersetzen“ läuft – keine weiteren Importe
  langsam: false,     // ein Vorgang dauert schon länger als HINWEIS_MS
  geprueft: null,     // geprüfte Sicherung, wartet auf „Ja, Koffer ersetzen“
  farbwelt: null,     // { aktuell(), setze(wert) → boolean, namen } aus js/app.js
};

/* ---------------- Hilfen ---------------- */

function zuBase64(bytes) {
  const u8 = new Uint8Array(bytes);
  let text = "";
  for (let i = 0; i < u8.length; i += 0x8000) text += String.fromCharCode(...u8.subarray(i, i + 0x8000));
  return btoa(text);
}

function ausBase64(text) {
  if (typeof text !== "string" || text.length % 4 !== 0 || !BASE64.test(text)) return null;
  try {
    const roh = atob(text);
    const u8 = new Uint8Array(roh.length);
    for (let i = 0; i < roh.length; i++) u8[i] = roh.charCodeAt(i);
    return u8.buffer;
  } catch {
    return null;
  }
}

/** Nur Text aus einer festen Liste – Arrays oder Objekte zählen nie (Codex R25 Nr. 7). */
function aus(wert, erlaubt) {
  return typeof wert === "string" && Object.hasOwn(erlaubt, wert) ? wert : null;
}

function zeit(sekunden) {
  const x = Math.max(0, Math.round(sekunden));
  return `${Math.floor(x / 60)}:${String(x % 60).padStart(2, "0")}`;
}

function heute() {
  const d = new Date();
  const zwei = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${zwei(d.getMonth() + 1)}-${zwei(d.getDate())}`;
}

function sage(text) {
  $("#sicherung-status").textContent = text;
}

/** Kennzeichen der Aufnahme im Gerät (siehe stimme.kennzeichen). Wirft bei Lesefehler. */
async function aufnahmeJetzt() {
  return stimme.kennzeichen(await stimme.lade());
}

/**
 * Dauert ein Vorgang ungewöhnlich lange, nur einen Hinweis zeigen. Die Sperre bleibt, bis er
 * wirklich fertig ist – sonst könnte er nach Ablauf einer Frist doch noch schreiben oder parallel
 * entschlüsseln (Codex R27 Nr. 1 und 2). Ein Neustart der App löst jeden Hänger.
 */
const TEXT_LANGSAM = "Das dauert ungewöhnlich lange. Geht es nicht weiter, schließ Ruhepol und öffne es neu.";

async function mitHinweis(versprechen) {
  const wecker = setTimeout(() => {
    s.langsam = true;
    sage(TEXT_LANGSAM);
  }, HINWEIS_MS);
  try {
    return await versprechen;
  } finally {
    clearTimeout(wecker);
    s.langsam = false;
  }
}

/**
 * Passt der Inhalt wirklich zum angegebenen Audio-Format? Geprüft werden die ersten Bytes
 * (Dateikennung) – vor dem Entschlüsseln (Codex R26 Nr. 3).
 */
function passtZumTyp(bytes, typ) {
  const b = new Uint8Array(bytes, 0, Math.min(12, bytes.byteLength));
  const text = (von, bis) => String.fromCharCode(...b.subarray(von, bis));
  const art = typ.toLowerCase().split(";")[0].trim();
  if (art === "audio/mp4" || art === "audio/x-m4a") return text(4, 8) === "ftyp";
  if (art === "audio/aac") return text(4, 8) === "ftyp" || (b[0] === 0xff && (b[1] & 0xf6) === 0xf0);
  if (art === "audio/wav") return text(0, 4) === "RIFF" && text(8, 12) === "WAVE";
  if (art === "audio/webm") return b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3;
  if (art === "audio/ogg") return text(0, 4) === "OggS";
  if (art === "audio/mpeg") return text(0, 3) === "ID3" || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0);
  return false;
}

/* ---------------- Sichern ---------------- */

/** Liest den jetzigen Koffer und baut daraus die Datei. */
export async function bereite() {
  const nr = ++s.vorbereitung;
  s.datei = null;
  if (s.uebernimmt) return; // während des Einlesens keinen Zwischenstand sichern (Codex R26 Nr. 6)
  s.lesefehler = false;
  s.zuGross = false;
  let aufnahme = null;
  try {
    const eintrag = await stimme.lade();
    if (eintrag?.bytes?.byteLength > MAX_AUFNAHME_BYTES) {
      // Nie eine Sicherung anbieten, die Ruhepol selbst nicht wieder einlesen könnte (Codex R27 Nr. 5)
      if (nr === s.vorbereitung) s.zuGross = true;
      return;
    }
    if (eintrag?.bytes) aufnahme = { typ: eintrag.typ, dauer: eintrag.dauer, daten: zuBase64(eintrag.bytes) };
  } catch {
    // Nicht still ohne Aufnahme sichern (Codex R25 Nr. 6)
    if (nr === s.vorbereitung) s.lesefehler = true;
    return;
  }
  if (nr !== s.vorbereitung) return;
  const inhalt = {
    format: FORMAT,
    version: VERSION,
    erstellt: new Date().toISOString(),
    einstellungen: {
      stimme: stimme.gewaehlt(),
      begleitung: einst.begleitung(),
      rhythmus: einst.rhythmusName(),
      klang: ton.gewaehlterKlang(),
      lautstaerke: einst.lautstaerke(),
      ablauf: einst.ablauf(),
      farbwelt: s.farbwelt?.aktuell() ?? null,
    },
    aufnahme,
  };
  s.datei = new File([JSON.stringify(inhalt, null, 1)], `ruhepol-sicherung-${heute()}.json`, {
    type: "application/json",
  });
}

/** Tipp auf „Koffer als Datei sichern“: Teilen-Menü (direkt im Tipp), sonst herunterladen. */
async function sichere() {
  if (s.uebernimmt) {
    sage("Einen Moment – dein Koffer wird gerade eingelesen.");
    return;
  }
  if (!s.datei && s.zuGross) {
    sage("Deine Aufnahme ist zu groß für eine Sicherung. Nimm sie im Koffer bitte neu auf.");
    return;
  }
  if (!s.datei) {
    sage(s.lesefehler
      ? "Deine Aufnahme ließ sich gerade nicht lesen. Die Sicherung wird neu vorbereitet – tippe gleich noch einmal."
      : "Die Sicherung wird noch vorbereitet. Tippe gleich noch einmal.");
    bereite();
    return;
  }
  const datei = s.datei;
  // Manche Geräte teilen JSON nicht – dieselbe Datei als Text versuchen.
  const kandidaten = [datei, new File([datei], datei.name, { type: "text/plain" })];
  const teilbar = navigator.canShare ? kandidaten.find((f) => navigator.canShare({ files: [f] })) : null;
  if (teilbar && navigator.share) {
    try {
      await navigator.share({ files: [teilbar], title: "Ruhepol-Sicherung" });
      sage("Sicherung erstellt. Bewahre die Datei gut auf.");
    } catch (e) {
      if (e?.name === "AbortError") sage(""); // im Teilen-Menü abgebrochen – nichts passiert
      else lade(datei);
    }
    return;
  }
  lade(datei);
}

/** Ersatzweg: Datei herunterladen. */
function lade(datei) {
  const url = URL.createObjectURL(datei);
  const a = document.createElement("a");
  a.href = url;
  a.download = datei.name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  sage("Sicherung heruntergeladen. Bewahre die Datei gut auf.");
}

/* ---------------- Einlesen ---------------- */

/**
 * Prüft den Inhalt einer Sicherung. Ergebnis: { einstellungen, aufnahme, erstellt } mit nur
 * geprüften Werten – oder ein Fehlertext (string).
 */
async function pruefe(text) {
  let roh;
  try {
    roh = JSON.parse(text);
  } catch {
    return "Das ist keine Ruhepol-Sicherung.";
  }
  if (!roh || typeof roh !== "object" || roh.format !== FORMAT) return "Das ist keine Ruhepol-Sicherung.";
  if (roh.version !== VERSION) return "Diese Sicherung stammt aus einer anderen Version von Ruhepol.";
  // Ohne Einstellungen ist die Datei unvollständig – nicht halb einlesen (Codex R44 Nr. 3)
  if (!roh.einstellungen || typeof roh.einstellungen !== "object" || Array.isArray(roh.einstellungen)) {
    return "Diese Sicherung ist unvollständig. Es wurde nichts geändert.";
  }
  const e = roh.einstellungen;
  const laut = Number.isInteger(e.lautstaerke) && e.lautstaerke >= einst.LAUT_MIN && e.lautstaerke <= einst.LAUT_MAX
    ? e.lautstaerke
    : null;
  const einstellungen = {
    stimme: aus(e.stimme, NAMEN.stimme),
    begleitung: aus(e.begleitung, NAMEN.begleitung),
    rhythmus: aus(e.rhythmus, NAMEN.rhythmus),
    klang: aus(e.klang, NAMEN.klang),
    lautstaerke: laut,
    ablauf: einst.pruefeAblauf(e.ablauf),
    farbwelt: s.farbwelt ? aus(e.farbwelt, s.farbwelt.namen) : null,
  };
  // Das Feld muss da sein: fehlt es, ist die Datei unvollständig – nie deshalb die jetzige Aufnahme
  // löschen (Codex R36 Nr. 4). „Keine Aufnahme“ steht in Ruhepol-Sicherungen immer als null drin.
  if (!("aufnahme" in roh)) return "Diese Sicherung ist unvollständig. Es wurde nichts geändert.";
  let aufnahme = null;
  if (roh.aufnahme !== null) {
    const a = roh.aufnahme;
    const typ = typeof a?.typ === "string" && a.typ.length <= 80 && AUDIO_TYP.test(a.typ) ? a.typ : null;
    if (!typ) return "Die Aufnahme in der Sicherung hat kein erlaubtes Format. Es wurde nichts geändert.";
    if (typeof a.daten !== "string" || a.daten.length > Math.ceil(MAX_AUFNAHME_BYTES / 3) * 4) {
      return "Die Aufnahme in der Sicherung ist zu groß. Es wurde nichts geändert.";
    }
    const bytes = ausBase64(a.daten);
    if (!bytes || bytes.byteLength === 0) return "Die Aufnahme in der Sicherung ist beschädigt. Es wurde nichts geändert.";
    if (!passtZumTyp(bytes, typ)) return "Die Aufnahme in der Sicherung ist beschädigt. Es wurde nichts geändert.";
    let dauer;
    try {
      dauer = await ton.pruefeAufnahme(bytes);
    } catch {
      return "Die Aufnahme in der Sicherung lässt sich nicht abspielen. Es wurde nichts geändert.";
    }
    if (!(dauer > 0) || dauer > MAX_AUFNAHME_SEK + SPIELRAUM_SEK) {
      return "Die Aufnahme in der Sicherung ist länger als 60 Sekunden. Es wurde nichts geändert.";
    }
    aufnahme = { typ, dauer: Math.round(Math.min(dauer, MAX_AUFNAHME_SEK) * 10) / 10, bytes };
  }
  return { einstellungen, aufnahme, erstellt: typeof roh.erstellt === "string" ? roh.erstellt : "" };
}

/** Zusammenfassung zum Bestätigen – nur reiner Text. */
function zusammenfassung(g, hatJetzt) {
  const e = g.einstellungen;
  const teile = [];
  const datum = /^\d{4}-\d{2}-\d{2}/.test(g.erstellt) ? g.erstellt.slice(0, 10).split("-").reverse().join(".") : "";
  teile.push(g.aufnahme ? `eigene Aufnahme (${zeit(g.aufnahme.dauer)})` : "keine eigene Aufnahme");
  if (e.stimme) teile.push(`Stimme: ${NAMEN.stimme[e.stimme]}`);
  if (e.begleitung) teile.push(`Begleitung: ${NAMEN.begleitung[e.begleitung]}`);
  if (e.rhythmus) teile.push(`Rhythmus: ${NAMEN.rhythmus[e.rhythmus]}`);
  if (e.klang) teile.push(`Klang: ${NAMEN.klang[e.klang]}`);
  if (e.lautstaerke !== null) teile.push(`Lautstärke: ${e.lautstaerke > 0 ? "+" : ""}${e.lautstaerke} dB`);
  if (e.ablauf) {
    const teil = (n) => (e.ablauf[n].an ? `${n === "atmen" ? "Atmen" : "Erden"} ${e.ablauf[n].minuten} Min.` : null);
    teile.push(`Ablauf: ${e.ablauf.reihenfolge.map(teil).filter(Boolean).join(", dann ")}`);
  }
  if (e.farbwelt) teile.push(`Farbwelt: ${s.farbwelt.namen[e.farbwelt]}`);
  let text = `${datum ? `Sicherung vom ${datum}` : "Sicherung"}: ${teile.join(" · ")}.`;
  text += " Das ersetzt deinen jetzigen Koffer.";
  if (!g.aufnahme && hatJetzt) text += " Deine jetzige eigene Aufnahme wird dabei gelöscht.";
  return text;
}

async function dateiGewaehlt(feld) {
  const datei = feld.files?.[0];
  feld.value = ""; // dieselbe Datei darf noch einmal gewählt werden
  if (!datei) return;
  if (s.uebernimmt) {
    sage("Einen Moment – die vorige Sicherung wird gerade eingelesen.");
    return;
  }
  if (s.prueftGerade) {
    // Der Neustart-Hinweis hat Vorrang (Codex R29 Nr. 4)
    sage(s.langsam ? TEXT_LANGSAM : "Einen Moment – die vorige Datei wird noch geprüft. Wähle danach noch einmal.");
    return;
  }
  verwerfe();
  const nr = ++s.pruefNr;
  if (datei.size > MAX_BYTES) {
    sage("Die Datei ist zu groß für eine Ruhepol-Sicherung. Es wurde nichts geändert.");
    return;
  }
  sage("Die Sicherung wird geprüft …");
  s.prueftGerade = true;
  let ergebnis;
  let jetzt;
  try {
    ergebnis = await mitHinweis((async () => {
      const r = await pruefe(await datei.text());
      if (typeof r !== "string") jetzt = await aufnahmeJetzt();
      return r;
    })());
  } catch {
    // Lesefehler der Datei, unerwarteter Fehler in der Prüfung oder in der Ablage:
    // nie still weiter, nie „wird geprüft …“ stehen lassen (Codex R25 Nr. 1 und 7)
    ergebnis = "Die Sicherung ließ sich gerade nicht prüfen. Es wurde nichts geändert.";
  } finally {
    s.prueftGerade = false;
  }
  if (nr !== s.pruefNr) {
    // inzwischen andere Datei oder Seite verlassen (Codex R25 Nr. 2): keine Rückfrage – aber einen
    // stehengebliebenen „wird noch geprüft“-Hinweis wegnehmen (Codex R29 Nr. 4)
    // Nur einen Prüf-Hinweis entfernen, keine neuere Meldung (Codex R30 Nr. 4)
    const anzeige = $("#sicherung-status").textContent;
    if (!s.uebernimmt && (anzeige === TEXT_LANGSAM || anzeige.startsWith("Die vorige Datei wird noch geprüft")
      || anzeige === "Die Sicherung wird geprüft …")) sage("");
    return;
  }
  if (typeof ergebnis === "string") {
    sage(ergebnis);
    return;
  }
  s.geprueft = { ...ergebnis, nr, jetzt };
  sage("");
  const inhalt = $("#sicherung-inhalt");
  inhalt.textContent = zusammenfassung(ergebnis, jetzt !== null);
  $("#sicherung-frage").hidden = false;
  inhalt.focus(); // zuerst die Zusammenfassung samt Löschhinweis (Codex R25 Nr. 8)
}

function verwerfe() {
  s.geprueft = null;
  $("#sicherung-frage").hidden = true;
}

/** „Ja, Koffer ersetzen“: alles über die vorhandenen Prüf-Funktionen übernehmen. */
async function uebernimm() {
  const g = s.geprueft;
  if (!g || g.nr !== s.pruefNr || s.uebernimmt) return;
  verwerfe();
  $("#sicherung-einlesen").focus();
  s.uebernimmt = true;
  s.datei = null; // keine alte Datei mehr anbieten (Codex R26 Nr. 6)
  s.vorbereitung += 1;
  sage("Dein Koffer wird eingelesen …");
  try {
    // Zuerst die Aufnahme samt endgültiger Stimmwahl – in einem Schreibvorgang mit der Prüfung,
    // ob sie seit der Rückfrage unverändert ist (Codex R25 Nr. 1, R26 Nr. 1 und 4).
    // Scheitert das, bleibt alles andere, wie es ist (Codex R25 Nr. 4).
    // Ohne Frist: erst wenn die Datenbank Abschluss oder Abbruch meldet, geht es weiter (Codex R27 Nr. 1)
    let r;
    try {
      r = await mitHinweis(stimme.ersetzeAusSicherung(g.jetzt, g.aufnahme, g.einstellungen.stimme));
    } catch {
      sage("Die Aufnahme ließ sich nicht speichern. Es wurde nichts weiter geändert.");
      return;
    }
    if (r === "geaendert") {
      sage("Dein Koffer hat sich inzwischen geändert. Wähle die Sicherung bitte noch einmal.");
      return;
    }
    const e = g.einstellungen;
    const fehlt = [];
    const pruef = (ok, name) => {
      if (!ok) fehlt.push(name);
    };
    if (e.stimme) pruef(r.wahlGemerkt, "Stimmwahl");
    if (e.begleitung) pruef(einst.setzeBegleitung(e.begleitung), "Begleitung");
    if (e.rhythmus) pruef(einst.setzeRhythmus(e.rhythmus), "Rhythmus");
    if (e.klang) pruef(ton.waehleKlang(e.klang), "Klang");
    if (e.lautstaerke !== null) pruef(einst.setzeLautstaerke(e.lautstaerke), "Lautstärke");
    if (e.ablauf) pruef(einst.setzeAblauf(e.ablauf), "Ablauf");
    if (e.farbwelt) pruef(s.farbwelt.setze(e.farbwelt), "Farbwelt");
    document.dispatchEvent(new CustomEvent("ruhepol-stimme-geaendert"));
    document.dispatchEvent(new CustomEvent("ruhepol-gespeichert")); // um dauerhaften Speicher bitten
    sage(fehlt.length
      ? `Dein Koffer ist eingelesen. Nicht speichern ließ sich auf diesem Gerät: ${fehlt.join(", ")}.`
      : "Dein Koffer ist eingelesen.");
  } finally {
    s.uebernimmt = false;
    bereite();
  }
}

/* ---------------- Einrichten ---------------- */

/** farbwelt: { aktuell(), setze(wert) → boolean, namen } aus js/app.js (dort liegt die Farbwelt). */
export function richteEin(farbwelt) {
  s.farbwelt = farbwelt;
  $("#sicherung-sichern").addEventListener("click", sichere);
  $("#sicherung-einlesen").addEventListener("click", () => {
    if (s.uebernimmt) return;
    $("#sicherung-datei").click();
  });
  $("#sicherung-datei").addEventListener("change", (ev) => dateiGewaehlt(ev.currentTarget));
  $("#sicherung-ja").addEventListener("click", uebernimm);
  $("#sicherung-nein").addEventListener("click", () => {
    verwerfe();
    sage("Abgebrochen. Dein Koffer ist unverändert.");
    $("#sicherung-einlesen").focus(); // Fokus nicht im Nichts lassen (Codex R25 Nr. 8)
  });
  // Nach jeder abgeschlossenen Änderung am Koffer (auch aus einem zweiten Fenster) neu
  // vorbereiten, damit die Datei nie veraltet ist (Codex R25 Nr. 6)
  const neu = () => {
    if (!$("#einstellungen").hidden && !s.uebernimmt) bereite();
  };
  for (const name of ["ruhepol-gespeichert", "ruhepol-stimme-geaendert"]) document.addEventListener(name, neu);
  // Aufnahme in einem zweiten Fenster geändert: alte Datei sofort verwerfen (Codex R27 Nr. 4)
  document.addEventListener("ruhepol-aufnahme-anders", () => {
    s.datei = null;
    neu();
  });
  // Einstellungen aus einem zweiten Fenster (z. B. Farbwelt) – der Browser meldet sie hier (Codex R26 Nr. 5)
  window.addEventListener("storage", (ev) => {
    if (ev.key === null || ev.key.startsWith("ruhepol-")) neu();
  });
}

/** Beim Öffnen der Einstellungen: Datei vorbereiten, alte Meldungen und Rückfragen weg. */
export function zeigeSeite() {
  s.pruefNr += 1; // eine noch laufende Prüfung darf keine Rückfrage mehr zeigen
  verwerfe();
  // Läuft noch etwas, das beim Zurückkommen sagen – nicht still leer (Codex R28 Nr. 2)
  if (s.langsam) sage(TEXT_LANGSAM);
  else if (s.uebernimmt) sage("Dein Koffer wird eingelesen …");
  else if (s.prueftGerade) sage("Die vorige Datei wird noch geprüft …");
  else sage("");
  bereite();
}

/** Die Einstellungen werden verlassen: offene Rückfragen und laufende Prüfungen ungültig. */
export function verlasse() {
  s.pruefNr += 1;
  verwerfe();
}
