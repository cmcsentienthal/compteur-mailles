// Compteur de mailles (cap555.eu) — repris du compteur d'Adèle (04/12/2026).
// Tout reste dans l'appareil : l'état dans localStorage, les photos dans IndexedDB.
import * as Voix from "./voix.js";

const CLE = "compteur-mailles-v1";
const SAUT_MAX = 2, REDIT_DELAI = 20000;      // couche qui corrige : mêmes règles qu'Adèle
const $ = s => document.querySelector(s);
const el = (tag, props = {}, ...enfants) => { const e = Object.assign(document.createElement(tag), props); e.append(...enfants.flat().filter(x => x != null && x !== false)); return e; };
const aujourdhui = (an = true) => { const d = new Date(), j = String(d.getDate()).padStart(2, "0"), m = String(d.getMonth() + 1).padStart(2, "0"); return an ? `${j}/${m}/${d.getFullYear()}` : `${j}/${m}`; };
const id = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

// ---------------------------------------------------------------- état
let S = lire();
function lire() {
  try { const s = JSON.parse(localStorage.getItem(CLE)); if (s && s.ouvrages) return s; } catch {}
  return { actif: null, ouvrages: {} };
}
function ecrire() { try { localStorage.setItem(CLE, JSON.stringify(S)); } catch { entendu("Impossible d'enregistrer dans cet appareil."); } }
const ouvrage = () => S.ouvrages[S.actif] || null;
const enCours = () => Object.values(S.ouvrages).filter(o => !o.fin);
const finis = () => Object.values(S.ouvrages).filter(o => o.fin);

const pile = [];                               // pour « annule » : l'état avant chaque geste
function photo() { pile.push(JSON.stringify(S)); if (pile.length > 100) pile.shift(); }
function annuler() {
  if (!pile.length) return ["Il n'y a rien à annuler.", "erreur"];
  S = JSON.parse(pile.pop()); ecrire(); return ["Annulé.", "ok"];
}

function nouvelOuvrage(titre) {
  photo();
  const o = { id: id(), titre, debut: aujourdhui(), fin: null, crochet: [], laine: [], modele: "", notes: [], photos: [], rangs: [],
    encours: { n: 1, point: "ms", couleur: "", mailles: 0, aug: 0, dim: 0, depart: 0 } };
  S.ouvrages[o.id] = o; S.actif = o.id; ecrire();
}

const variation = (a, d) => [a ? "+" + a : "", d ? "-" + d : ""].filter(Boolean).join(" ");

function finirRang(o) {
  const e = o.encours;
  const prec = o.rangs.filter(r => +r[0] < e.n);
  const coulPrec = prec.length ? prec[prec.length - 1][4].replace("→", "").trim() : "";
  let couleur = e.couleur;
  if (couleur && coulPrec && couleur.toLowerCase() !== coulPrec.toLowerCase()) couleur = "→ " + couleur;
  const ligne = [String(e.n), aujourdhui(false), e.point, variation(e.aug, e.dim) || "—", couleur, String(e.mailles)];
  o.rangs = [...o.rangs.filter(r => r[0] !== String(e.n)), ligne].sort((a, b) => +a[0] - +b[0]);
  let remarque = "";
  if (e.depart) { const att = e.depart + e.aug - e.dim; if (att !== e.mailles) remarque = ` J'en attendais ${att}.`; }
  const phrase = `Rang ${e.n} terminé : ${e.mailles} maille${e.mailles > 1 ? "s" : ""}.${remarque}`;
  o.encours = { n: e.n + 1, point: e.point, couleur: e.couleur, mailles: 0, aug: 0, dim: 0, depart: e.mailles };
  return phrase;
}

// Un geste de comptage → [phrase, bip] ; bip ∈ ok, fin, erreur
function geste(type, n = 1) {
  if (type === "annule") return annuler();
  const o = ouvrage();
  if (!o) return ["Commence d'abord un ouvrage.", "erreur"];
  const e = o.encours;
  photo();
  if (type === "fin") { const p = finirRang(o); ecrire(); return [p, "fin"]; }
  if (type === "plus") e.mailles += n;
  else if (type === "moins") e.mailles = Math.max(0, e.mailles - n);
  else if (type === "aug") { e.aug += n; e.mailles += 2 * n; }
  else if (type === "dim") { e.dim += n; e.mailles += n; }
  else if (type === "zero") Object.assign(e, { mailles: 0, aug: 0, dim: 0 });
  else if (type === "nombre") e.mailles = Math.max(0, n);
  else { pile.pop(); return ["", "erreur"]; }
  ecrire();
  return ["", "ok"];
}

// ---------------------------------------------------------------- mots dits (repris de compteur.py)
const sansAccents = t => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const NOMBRES = { zero: 0, un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10, onze: 11,
  douze: 12, treize: 13, quatorze: 14, quinze: 15, seize: 16, vingt: 20, vingts: 20, trente: 30, quarante: 40, cinquante: 50, soixante: 60 };
function nombreFr(texte) {
  const t = sansAccents(texte), d = t.match(/\d+/);
  if (d) return +d[0];
  let total = 0, cur = 0, trouve = false, prec = null;
  for (const w of t.replace(/[-,.!?]/g, " ").split(/\s+/).filter(Boolean)) {
    if (w === "et" && trouve) { prec = w; continue; }
    if (w === "cent" || w === "cents") { cur = (cur || 1) * 100; trouve = true; }
    else if (w === "mille") { total += (cur || 1) * 1000; cur = 0; trouve = true; }
    else if (w in NOMBRES) { cur += (w.startsWith("vingt") && prec === "quatre") ? 76 : NOMBRES[w]; trouve = true; }
    else if (trouve) break;
    prec = w;
  }
  return trouve ? total + cur : null;
}

function lireCommande(texte) {
  const t = " " + sansAccents(texte).replace(/[-,.!?]/g, " ").replace(/\s+/g, " ").trim() + " ";
  const n = nombreFr(t);
  if (/annul|oups|erreur/.test(t)) return { type: "annule" };
  if (/fin du rang|rang suivant|rang termine|rang fini|termine le rang|nouveau rang /.test(t)) return { type: "fin" };
  if (/^ rang /.test(t) && n !== null) return { type: "rang", n };                      // « rang douze » : on passe au rang 12
  if (t.includes("augment")) return { type: "aug", n: n || 1 };
  if (t.includes("diminu")) return { type: "dim", n: n || 1 };
  if (/ (?:remise|remet\w*) (?:a )?zero /.test(t)) return { type: "zero" };           // Vosk avale souvent « à »
  if (t.includes(" zero ")) return { type: "zero_seul" };                               // « zéro » seul : bip d'erreur
  if (/ saut\w* /.test(t)) return n !== null ? { type: "saute", n } : { type: "inconnu" };
  if (/ (plus|maille|encore|suivante?) /.test(t)) return { type: "plus", n: n || 1 };
  if (t.includes(" moins ")) return { type: "moins", n: n || 1 };
  if (n !== null) return { type: "nombre", n };
  return { type: "inconnu" };
}

// Couche qui corrige (04/12, règles de Christine) : un nombre seul est pris s'il avance de 1 ou 2 mailles ;
// sinon bip d'erreur ; redit juste après (≤ 20 s), il est pris ; le nombre où l'on est déjà : rien.
let refuse = null;
function parLaVoix(c) {
  const attente = refuse; refuse = null;
  if (c.type === "zero_seul") return ["", "erreur"];
  if (c.type === "saute") return geste("nombre", c.n);
  if (c.type === "rang") { const o = ouvrage(); if (!o) return ["", "erreur"]; photo(); o.encours.n = c.n; ecrire(); return [`Rang ${c.n}.`, "ok"]; }
  if (c.type === "nombre") {
    const o = ouvrage();
    if (o) {
      const cur = o.encours.mailles;
      if (c.n === cur) return null;                                    // déjà là : rien
      const redit = attente && attente.n === c.n && Date.now() - attente.t <= REDIT_DELAI;
      if (!(cur < c.n && c.n <= cur + SAUT_MAX) && !redit) { refuse = { n: c.n, t: Date.now() }; return ["", "erreur"]; }
    }
  }
  return geste(c.type, c.n);
}

// Taille du crochet dite à la voix : « crochet quatre », « crochet quatre et demi », « crochet trois virgule cinq »
function tailleCrochet(texte) {
  const t = sansAccents(texte).replace(/^.*?crochet\s*/, "");
  const v = t.match(/^(.+?) virgule (.+)$/);
  if (v && nombreFr(v[1]) !== null && nombreFr(v[2]) !== null) return `${nombreFr(v[1])},${nombreFr(v[2])} mm`;
  const n = nombreFr(t.replace(/\b(?:et )?demi\b/, ""));
  if (n === null) return null;
  return /\bdemi\b/.test(t) ? `${n},5 mm` : `${n} mm`;
}

// Crochet ou laine : changement en cours de route, noté avec le rang
function changer(cle, valeur) {
  const o = ouvrage(); if (!o || !valeur) return ["", "erreur"];
  photo();
  const et = o[cle], n = o.encours.n;
  if (et.length && et[et.length - 1].rang >= n) et[et.length - 1].v = valeur;          // même rang : on corrige
  else if (!et.length || et[et.length - 1].v.toLowerCase() !== valeur.toLowerCase()) et.push({ v: valeur, rang: et.length ? n : 1 });
  ecrire();
  return [(cle === "crochet" ? "Crochet" : "Laine") + " : " + valeur + (et.length > 1 ? `, à partir du rang ${et[et.length - 1].rang}.` : "."), "ok"];
}

// ---------------------------------------------------------------- bips (synthétisés, aucun fichier) — les mêmes qu'Adèle
let actx = null;
function note(f, debut, duree, volume = 0.07) {
  const o = actx.createOscillator(), o2 = actx.createOscillator(), g = actx.createGain(), g2 = actx.createGain(), t = actx.currentTime + debut;
  o.type = o2.type = "sine"; o.frequency.value = f; o2.frequency.value = f * 2; g2.gain.value = 0.18;
  o.connect(g); o2.connect(g2); g2.connect(g); g.connect(actx.destination);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(volume, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + duree);
  o.start(t); o2.start(t); o.stop(t + duree + 0.02); o2.stop(t + duree + 0.02);
}
function bip(sorte) {
  try {
    actx ||= new AudioContext();
    if (actx.state === "suspended") actx.resume();
    if (sorte === "ok") note(880, 0, 0.22);
    else if (sorte === "fin") { note(784, 0, 0.18); note(988, 0.12, 0.18); note(1319, 0.24, 0.4); }
    else if (sorte === "erreur") note(330, 0, 0.25, 0.05);
    else if (sorte === "pause") { note(880, 0, 0.18); note(587, 0.14, 0.3); }
    else if (sorte === "reprise") { note(587, 0, 0.18); note(880, 0.14, 0.3); }
  } catch {}
}

// ---------------------------------------------------------------- écran allumé pendant le comptage
let verrou = null;
async function garderEcran() {
  if (!("wakeLock" in navigator) || verrou || document.visibilityState !== "visible" || !ouvrage()) return;
  try { verrou = await navigator.wakeLock.request("screen"); verrou.addEventListener("release", () => { verrou = null; }); } catch {}
}
document.addEventListener("visibilitychange", garderEcran);

// ---------------------------------------------------------------- photos (IndexedDB)
const base = new Promise((ok, ko) => {
  const r = indexedDB.open("compteur-mailles", 1);
  r.onupgradeneeded = () => r.result.createObjectStore("photos");
  r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error);
});
async function idb(mode, fn) {
  const db = await base;
  return new Promise((ok, ko) => { const tx = db.transaction("photos", mode), q = fn(tx.objectStore("photos")); tx.oncomplete = () => ok(q?.result); tx.onerror = () => ko(tx.error); });
}
async function reduire(fichier) {                    // photo de téléphone (plusieurs Mo) → JPEG de 1600 px au plus
  try {
    const img = await createImageBitmap(fichier, { imageOrientation: "from-image" });
    const k = Math.min(1, 1600 / Math.max(img.width, img.height));
    const c = new OffscreenCanvas(Math.round(img.width * k), Math.round(img.height * k));
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    return await c.convertToBlob({ type: "image/jpeg", quality: 0.85 });
  } catch { return fichier; }
}
const urls = new Map();
async function urlPhoto(pid) {
  if (!urls.has(pid)) { const b = await idb("readonly", s => s.get(pid)); urls.set(pid, b ? URL.createObjectURL(b) : ""); }
  return urls.get(pid);
}

// ---------------------------------------------------------------- dessin
const panneau = $("#compteur");
let enPause = false, menuOuvert = false, dernier = null, etatVoix = "", progres = -1, erreurVoix = "";
const bouton = (texte, fn, cls = "") => el("button", { type: "button", className: "k-btn " + cls, textContent: texte, onclick: fn });

function pelote() {
  const sp = el("span", { className: "k-pelote", ariaHidden: "true" });
  sp.innerHTML = `<svg viewBox="0 0 40 40" width="36" height="36">
    <defs><radialGradient id="gPelote" cx=".38" cy=".34" r=".7"><stop offset="0" stop-color="#FFC24A"/><stop offset=".5" stop-color="#F28C0F"/><stop offset="1" stop-color="#C85A00"/></radialGradient></defs>
    <path d="M33 30 Q37 35 31 37 Q27 38 29 34" fill="none" stroke="#F28C0F" stroke-width="1.6" stroke-linecap="round"/>
    <circle cx="19" cy="19" r="15" fill="url(#gPelote)"/>
    <g fill="none" stroke="#8F3E00" stroke-width="1.3" stroke-linecap="round" opacity=".75">
      <path d="M7 13 Q19 9 31 15"/><path d="M5.5 19.5 Q19 14 33.5 21"/><path d="M7 26 Q19 20 32 27"/>
      <path d="M13 6 Q8 19 14 32"/><path d="M20 4.5 Q14 19 21 33.5"/>
    </g>
    <ellipse cx="14" cy="12" rx="4" ry="2.2" fill="#FFF3C4" opacity=".55" transform="rotate(-25 14 12)"/>
  </svg>`;
  return sp;
}

const etapes = et => et.length ? et[et.length - 1].v + (et.length > 1 ? ` (depuis le rang ${et[et.length - 1].rang})` : "") : "";
function ficheMenu(o) {
  const lignes = [];
  for (const [cle, nom] of [["crochet", "Crochet"], ["laine", "Laine"]]) {
    const et = o[cle]; if (!et.length) continue;
    lignes.push(el("div", { className: "k-fiche-ligne" }, el("b", { textContent: nom + " : " }), etapes(et),
      et.length > 1 ? el("div", { className: "k-fiche-avant", textContent: "avant : " + et.slice(0, -1).map(x => x.v).join(" → ") }) : null));
  }
  if (o.modele) lignes.push(el("div", { className: "k-fiche-ligne" }, el("b", { textContent: "Modèle : " }), o.modele));
  for (const [d, t] of o.notes) lignes.push(el("div", { className: "k-fiche-ligne" }, el("b", { textContent: d + " : " }), t));
  if (!lignes.length) lignes.push(el("div", { className: "k-fiche-avant", textContent: "Rien de noté. Bouton « Fiche » pour noter le crochet, la laine, le modèle, des notes et des photos." }));
  return el("section", {}, el("div", { className: "k-titre", textContent: "Fiche : " + o.titre }), lignes);
}

function contenuMenu() {
  const o = ouvrage();
  return [
    o ? ficheMenu(o) : null,
    el("section", {}, el("div", { className: "k-titre", textContent: "Ce que fait le compteur" }),
      el("p", { textContent: "Il compte tes mailles à ta place, à la voix ou aux boutons, et garde chaque rang terminé dans la fiche de l'ouvrage. Si tu es interrompue, le compte t'attend : tu reprends où tu en étais." }),
      el("p", { textContent: "Tout reste dans ton téléphone ou ton ordinateur : rien n'est envoyé sur internet, pas même ta voix." })),
    el("section", {}, el("div", { className: "k-titre", textContent: "Marche à suivre" }),
      el("ol", {},
        el("li", { textContent: "« Nouvel ouvrage » : donne-lui un nom." }),
        el("li", { textContent: "« Activer la voix » : la première fois, l'appli télécharge la voix (41 Mo, une seule fois) et demande le micro." }),
        el("li", { textContent: "Compte en disant les nombres à voix haute (« un, deux, trois… ») ou « plus »." }),
        el("li", { textContent: "En fin de rang, dis « rang terminé » : le rang est noté dans la fiche et le compte repart à zéro." }),
        el("li", { textContent: "Quelqu'un te parle ? Dis « pause », puis « reprends »." }),
        el("li", { textContent: "Ouvrage fini : bouton « ✔ Terminé », il va dans « Mes œuvres finies »." }))),
    // 04/12 : comment accepter le micro (sa demande)
    el("section", {}, el("div", { className: "k-titre", textContent: "Autoriser le micro" }),
      el("ol", {},
        el("li", { textContent: "Appuie sur « 🎙 Activer la voix »." }),
        el("li", { textContent: "Le navigateur te demande s'il peut utiliser le micro (en haut ou en bas de l'écran ; les mots exacts changent d'un navigateur à l'autre)." }),
        el("li", { textContent: "Choisis « Autoriser » (ou « Lors de l'utilisation du site »). Le compteur affiche alors « Je t'écoute »." }),
        el("li", { textContent: "Refusé par erreur ? Appuie sur le petit cadenas ou l'icône de réglages à gauche de l'adresse, ouvre « Autorisations » (ou « Paramètres du site »), mets « Micro » sur « Autoriser », puis recharge la page." }),
        el("li", { textContent: "Sur téléphone, le navigateur lui-même doit aussi avoir le droit d'utiliser le micro : Paramètres du téléphone → Applications → ton navigateur (Brave, Chrome…) → Autorisations → Micro → Autoriser." }),
        el("li", { textContent: "Si l'écoute s'arrête (téléphone verrouillé, autre appli ouverte), reviens sur le compteur et appuie de nouveau sur « Activer la voix »." }))),
    el("section", {}, el("div", { className: "k-titre", textContent: "Ce qu'on peut dire" }),
      el("ul", {},
        el("li", {}, el("b", { textContent: "« douze » " }), "(le nombre lui-même) : pris s'il avance de 1 ou 2 mailles ; sinon bip d'erreur, et redit juste après, il est pris."),
        el("li", {}, el("b", { textContent: "« plus », « plus trois », « maille », « encore »" }), " ; ", el("b", { textContent: "« moins », « moins deux »" })),
        el("li", {}, el("b", { textContent: "« saute jusqu'à quarante »" }), " (ou « saute à quarante ») : grand saut."),
        el("li", {}, el("b", { textContent: "« augmentation », « diminution »" }), " (une augmentation compte 2 mailles)."),
        el("li", {}, el("b", { textContent: "« rang terminé »" }), " (ou « rang suivant ») ; ", el("b", { textContent: "« rang douze »" }), " : on passe au rang 12."),
        el("li", {}, el("b", { textContent: "« annule »" }), " : défait le dernier geste."),
        el("li", {}, el("b", { textContent: "« remise à zéro »" }), " (« zéro » seul ne fait rien, par sécurité)."),
        el("li", {}, el("b", { textContent: "« crochet quatre et demi »" }), " : change de crochet en cours de route."),
        el("li", {}, el("b", { textContent: "« pause »" }), " puis ", el("b", { textContent: "« reprends »" }), " (ou « continue »).")),
      el("p", { className: "k-fiche-avant", textContent: "Le nom de l'ouvrage, la laine, le modèle et les notes s'écrivent au clavier (ou avec le micro du clavier du téléphone)." })),
  ];
}

function dessiner() {
  const o = ouvrage();
  const menu = el("div", { className: "k-menu" + (menuOuvert ? " ouvert" : ""), id: "k-menu" }, contenuMenu());
  const burger = el("button", { type: "button", className: "k-burger", textContent: "☰", ariaLabel: "Mode d'emploi et ce qu'on peut dire",
    ariaExpanded: String(menuOuvert), onclick: ev => { ev.stopPropagation(); menuOuvert = !menuOuvert; dessiner(); } });
  burger.setAttribute("aria-controls", "k-menu");
  const haut = el("div", { className: "k-haut" }, pelote(),
    el("h1", {}, o ? o.titre : "Compteur de mailles", o ? el("small", { className: "k-debut", textContent: "Commencé le " + o.debut }) : null),
    el("div", { className: "k-droite" }, burger, menu));

  if (!o) {
    panneau.replaceChildren(haut, el("div", { className: "k-vide" },
      el("p", { textContent: enCours().length ? "Choisis un ouvrage en cours, ou commence-en un nouveau." : "Aucun ouvrage en cours." }),
      bouton("Nouvel ouvrage", nouveau, "k-orange"), listeOuvrages(), boutonFinis()), el("div"));
    return;
  }
  const e = o.encours;
  const centre = el("div", { className: "k-centre" },
    el("div", { className: "k-rang-n", textContent: "Rang " + e.n + (e.point ? " · " + e.point : "") + (e.couleur ? " · " + e.couleur : "") }),
    el("div", { className: "k-grand", textContent: e.mailles, ariaLive: "polite" }));
  if (e.depart && e.mailles > e.depart + e.aug - e.dim)
    centre.append(el("div", { className: "k-ecart", textContent: `Attendu ${e.depart + e.aug - e.dim} (${e.depart} + ${e.aug} − ${e.dim})` }));
  centre.append(
    enPause ? el("button", { type: "button", className: "k-pause en-pause", textContent: "Reprendre", title: "Ou dis « reprends »", onclick: () => pauser(false) })
            : el("button", { type: "button", className: "k-pause", textContent: "Pause", title: "Ou dis « pause »", onclick: () => pauser(true) }),
    el("div", { className: "k-plusmoins" },
      el("button", { type: "button", className: "k-pm", textContent: "−", ariaLabel: "Une maille de moins", onclick: () => faire(geste("moins")) }),
      el("button", { type: "button", className: "k-pm", textContent: "+", ariaLabel: "Une maille de plus", onclick: () => faire(geste("plus")) })),
    blocVoix(),
    el("div", { className: "k-entendu", role: "status" }));
  panneau.classList.toggle("k-en-pause", enPause);

  const rangs = o.rangs.slice(-12).reverse();
  const gauche = el("div", { className: "k-col" },
    rangs.length ? el("div", { className: "k-carte k-carte-rangs" }, el("div", { className: "k-titre", textContent: "Derniers rangs" }),
      el("table", { className: "k-rangs" },
        el("thead", {}, el("tr", {}, ["Rang", "Point", "Aug./dim.", "Mailles"].map(t => el("th", { textContent: t })))),
        el("tbody", {}, rangs.map(r => el("tr", {}, el("td", {}, el("b", { textContent: r[0] })), el("td", { textContent: r[2] + (r[4] ? " · " + r[4] : "") }),
          el("td", { textContent: r[3] }), el("td", {}, el("b", { textContent: r[5] }))))))) : null,
    el("div", { className: "k-nouvel" }, bouton("Nouvel ouvrage", nouveau, "k-sapin")));
  const droite = el("div", { className: "k-col" },
    el("div", { className: "k-termine" }, bouton("✔ Terminé", terminer, "k-plein")), listeOuvrages(), boutonFinis());
  const bas = el("div", { className: "k-bas" },
    bouton("+ aug.", () => faire(geste("aug"))), bouton("+ dim.", () => faire(geste("dim"))),
    bouton("↶ Annuler", () => faire(geste("annule"))),
    bouton("Rang terminé ✓", () => faire(geste("fin")), "k-plein"),
    bouton("Modifier le rang", modifier),
    bouton("Fiche", () => fiche(o.id), "k-sapin"),
    bouton("✔ Terminé", terminer));
  panneau.replaceChildren(haut, el("div", { className: "k-milieu" }, gauche, centre, droite), bas);
  if (dernier !== null && dernier !== e.mailles) { const g = $(".k-grand"); g.classList.add("pop"); setTimeout(() => g.classList.remove("pop"), 120); }
  dernier = e.mailles;
}

function blocVoix() {
  const b = el("div", { className: "k-voix" });
  if (Voix.active()) { b.append(el("div", { className: "k-voix-etat" }, el("span", { className: "k-micro", ariaHidden: "true" }), enPause ? "Voix en pause" : "Je t'écoute")); return b; }
  if (!Voix.possible()) { b.append(el("div", { className: "k-voix-etat", textContent: "La voix ne marche pas dans ce navigateur. Les boutons restent là." })); return b; }
  if (etatVoix) {
    b.append(el("div", { className: "k-voix-etat", textContent: etatVoix }));
    if (progres >= 0) b.append(el("div", { className: "k-barre", role: "progressbar", ariaValueNow: String(Math.round(progres * 100)), ariaValueMin: "0", ariaValueMax: "100" },
      el("div", { style: `width:${Math.round(progres * 100)}%` })));
    return b;
  }
  b.append(bouton(Voix.dejaInstalle() ? "🎙 Activer la voix" : `🎙 Activer la voix (${Voix.POIDS_MO} Mo)`, activerVoix, "k-sapin"));
  if (erreurVoix) b.append(el("div", { className: "k-voix-etat erreur", textContent: erreurVoix }));
  else if (!Voix.dejaInstalle()) b.append(el("div", { className: "k-voix-etat", textContent: "Téléchargée une seule fois, puis gardée dans l'appareil. Rien ne part sur internet." }));
  return b;
}

async function activerVoix() {
  erreurVoix = ""; progres = -1;
  bip("ok");
  try {
    await Voix.activer({
      onMots: entendre,
      onEtat: t => { etatVoix = t; if (!t.startsWith("Téléchargement")) progres = -1; dessiner(); },
      onProgres: p => { progres = p; const d = $(".k-barre div"); if (d) d.style.width = Math.round(p * 100) + "%"; else dessiner(); },
    });
  } catch (e) {
    console.warn(e); Voix.arreter();
    erreurVoix = e?.name === "NotAllowedError" ? "Le micro a été refusé. Autorise-le dans les réglages du site, puis réessaie."
      : e?.name === "NotFoundError" ? "Aucun micro trouvé." : "La voix n'a pas pu démarrer. Vérifie la connexion (la première fois) et réessaie.";
  }
  etatVoix = ""; progres = -1;
  garderEcran(); dessiner();
}

let effacer = null;
function entendu(t) {
  const z = $(".k-entendu"); if (!z) return;
  z.textContent = t; clearTimeout(effacer); effacer = setTimeout(() => { z.textContent = ""; }, 6000);
}
function faire(r, dit = "") {
  if (!r) return;
  const [phrase, b] = r;
  if (b) bip(b);
  dessiner();
  if (phrase) entendu(phrase); else if (dit) entendu("« " + dit + " »");
  garderEcran();
}
function pauser(oui) { enPause = oui; bip(oui ? "pause" : "reprise"); refuse = null; dessiner(); }

// Mots compris par la voix
function entendre(texte) {
  const t = sansAccents(texte);
  if (enPause) { if (/\b(reprends?|continue|reprise)\b/.test(t)) pauser(false); return; }
  if (/\bpause\b/.test(t)) return pauser(true);
  if (/\b(reprends?|continue|reprise)\b/.test(t)) return;
  if (/\bcrochet\b/.test(t)) { const v = tailleCrochet(t); return faire(v ? changer("crochet", v) : ["Je n'ai pas compris la taille du crochet.", "erreur"], texte); }
  const c = lireCommande(texte);
  if (c.type === "inconnu") return;
  faire(parLaVoix(c), texte);
}

function listeOuvrages() {
  const autres = enCours().filter(x => x.id !== S.actif);
  if (!autres.length) return null;
  return el("div", { className: "k-carte k-autres" }, el("div", { className: "k-titre", textContent: ouvrage() ? "Autres ouvrages en cours" : "Ouvrages en cours" }),
    el("ul", { className: "k-liste" }, autres.map(x => el("li", {}, bouton(x.titre, () => { S.actif = x.id; ecrire(); refuse = null; dessiner(); garderEcran(); })))));
}
function boutonFinis() {
  const f = finis(); if (!f.length) return null;
  return el("div", { className: "k-autres", style: "margin-top:12px" }, bouton(`Mes œuvres finies (${f.length})`, mesOeuvres));
}
document.addEventListener("click", ev => { if (menuOuvert && !ev.target.closest(".k-menu")) { menuOuvert = false; dessiner(); } });
document.addEventListener("keydown", ev => { if (ev.key === "Escape" && menuOuvert) { menuOuvert = false; dessiner(); } });

// ---------------------------------------------------------------- fenêtres (dialog)
function fenetre(titre, contenu, { large = false } = {}) {
  const d = el("dialog", { ariaLabel: titre }, el("h1", { textContent: titre }), contenu);
  d.setAttribute("closedby", "any");
  if (large) d.style.width = "min(760px, calc(100vw - 24px))";
  d.addEventListener("close", () => d.remove());
  document.body.append(d); d.showModal();
  return d;
}
function formulaire(titre, champs, valider, libelle = "Valider") {
  const f = el("form", { method: "dialog" },
    champs.map(c => el("label", {}, c.label, c.aide ? el("small", { textContent: c.aide }) : null,
      el(c.multi ? "textarea" : "input", { name: c.nom, value: c.valeur ?? "", type: c.type || "text", required: !!c.requis, autocomplete: "off",
        inputMode: c.type === "number" ? "numeric" : undefined, min: c.type === "number" ? "0" : undefined }))),
    el("div", { className: "k-bas" }, el("button", { type: "button", className: "k-btn", textContent: "Annuler", onclick: ev => ev.target.closest("dialog").close() }),   // pas « submit » : Entrée doit valider
      el("button", { type: "submit", value: "oui", className: "k-btn k-plein", textContent: libelle })));
  const d = fenetre(titre, f);
  d.addEventListener("close", () => { if (d.returnValue === "oui") valider(Object.fromEntries(new FormData(f))); });
  f.querySelector("input, textarea")?.focus();
}

function nouveau() {
  formulaire("Nouvel ouvrage", [{ label: "Nom de l'ouvrage", nom: "titre", requis: true }], v => {
    const t = v.titre.trim(); if (!t) return;
    nouvelOuvrage(t); refuse = null; bip("fin"); dessiner(); garderEcran();
  }, "Commencer");
}
function modifier() {
  const o = ouvrage(); if (!o) return; const e = o.encours;
  formulaire("Modifier le rang", [
    { label: "Numéro du rang", nom: "n", type: "number", valeur: e.n },
    { label: "Point", nom: "point", valeur: e.point, aide: "ms, ml, bride, demi-bride…" },
    { label: "Couleur", nom: "couleur", valeur: e.couleur },
    { label: "Mailles du rang précédent", nom: "depart", type: "number", valeur: e.depart || 0, aide: "pour vérifier le compte avec les augmentations et diminutions" },
    { label: "Mailles comptées sur ce rang", nom: "mailles", type: "number", valeur: e.mailles },
  ], v => {
    photo();
    e.n = Math.max(1, parseInt(v.n) || e.n); e.point = v.point.trim() || e.point; e.couleur = v.couleur.trim();
    e.depart = Math.max(0, parseInt(v.depart) || 0); e.mailles = Math.max(0, parseInt(v.mailles) || 0);
    ecrire(); refuse = null; faire(["Rang " + e.n + ".", "ok"]);
  });
}
function terminer() {
  const o = ouvrage(); if (!o) return;
  const f = el("form", { method: "dialog" },
    el("p", { textContent: "Il ira dans « Mes œuvres finies », avec la date d'aujourd'hui. Tu pourras le reprendre." }),
    el("div", { className: "k-bas" }, el("button", { type: "submit", value: "non", className: "k-btn", textContent: "Non", autofocus: true }),
      el("button", { type: "submit", value: "oui", className: "k-btn k-plein", textContent: "Oui, ranger" })));
  const d = fenetre(`Ranger « ${o.titre} » ?`, f);
  d.addEventListener("close", () => {
    if (d.returnValue !== "oui") return;
    photo(); o.fin = aujourdhui(); S.actif = enCours()[0]?.id || null; ecrire(); bip("fin"); dessiner();
  });
}
function mesOeuvres() {
  const liste = el("ul", { className: "k-liste" }, finis().map(x => el("li", {}, bouton(`${x.titre} — fini le ${x.fin}`, () => { d.close(); fiche(x.id); }))));
  const d = fenetre("Mes œuvres finies", el("div", {}, liste, el("div", { className: "k-bas" }, bouton("Fermer", () => d.close()))));
}

// La fiche complète : crochet, laine, modèle, notes, photos, tous les rangs
async function fiche(oid) {
  const o = S.ouvrages[oid]; if (!o) return;
  const fini = !!o.fin, e = o.encours;
  const corps = el("div");
  const d = fenetre(o.titre, corps, { large: true });
  const remplir = async () => {
    const photos = el("div", { className: "k-photos" });
    for (const p of o.photos) {
      const u = await urlPhoto(p.id);
      const img = el("img", { src: u, alt: `Photo du ${p.date}, rang ${p.rang}`, loading: "lazy", onclick: () => fenetre(`Photo du ${p.date}`, el("div", {}, el("img", { src: u, alt: "", className: "k-grande-photo" }))) });
      photos.append(el("figure", {}, img, el("figcaption", { textContent: `${p.date}, rang ${p.rang}` }),
        el("button", { type: "button", className: "k-suppr", textContent: "×", ariaLabel: "Supprimer cette photo", onclick: () => supprimerPhoto(o, p, remplir) })));
    }
    const choix = el("input", { type: "file", accept: "image/*", hidden: true });
    choix.onchange = async () => {
      const f = choix.files?.[0]; if (!f) return;
      const blob = await reduire(f), pid = id();
      try { await idb("readwrite", s => s.put(blob, pid)); } catch { entendu("Photo non enregistrée (place pleine ?)."); return; }
      o.photos.push({ id: pid, date: aujourdhui(), rang: e.n }); ecrire(); bip("ok"); remplir();
    };
    corps.replaceChildren(
      el("p", { className: "k-fiche-avant", textContent: `Commencé le ${o.debut}` + (fini ? ` · fini le ${o.fin}` : ` · rang en cours : ${e.n}`) }),
      el("h2", { textContent: "Fiche" }),
      ...["crochet", "laine"].map(cle => el("div", { className: "k-fiche-ligne" }, el("b", { textContent: (cle === "crochet" ? "Crochet" : "Laine") + " : " }),
        etapes(o[cle]) || "—", o[cle].length > 1 ? el("div", { className: "k-fiche-avant", textContent: "avant : " + o[cle].slice(0, -1).map(x => `${x.v} (dès le rang ${x.rang})`).join(" → ") }) : null)),
      el("div", { className: "k-fiche-ligne" }, el("b", { textContent: "Modèle : " }), o.modele || "—"),
      fini ? null : el("div", { className: "k-bas", style: "justify-content:flex-start" },
        bouton("Crochet…", () => formulaire("Changer de crochet", [{ label: "Taille", nom: "v", valeur: o.crochet.at(-1)?.v || "", aide: `noté à partir du rang ${e.n}` }],
          v => { const t = v.v.trim(); if (t) { S.actif = o.id; changer("crochet", /^\d+([.,]\d+)?$/.test(t) ? t.replace(".", ",") + " mm" : t); remplir(); dessiner(); } })),
        bouton("Laine…", () => formulaire("Changer de laine", [{ label: "Laine", nom: "v", valeur: o.laine.at(-1)?.v || "", aide: `notée à partir du rang ${e.n}` }],
          v => { const t = v.v.trim(); if (t) { S.actif = o.id; changer("laine", t); remplir(); dessiner(); } })),
        bouton("Modèle…", () => formulaire("Modèle", [{ label: "Modèle suivi", nom: "v", valeur: o.modele }],
          v => { photo(); o.modele = v.v.trim(); ecrire(); remplir(); dessiner(); }))),
      el("h2", { textContent: "Notes" }),
      o.notes.length ? el("ul", { className: "k-notes" }, o.notes.map(([dt, t]) => el("li", {}, el("b", { textContent: dt + " : " }), t))) : el("p", { className: "k-fiche-avant", textContent: "Aucune note." }),
      el("div", { className: "k-bas", style: "justify-content:flex-start" }, bouton("Ajouter une note…", () => formulaire("Nouvelle note", [{ label: "Note", nom: "v", multi: true }],
        v => { const t = v.v.trim(); if (t) { photo(); o.notes.push([aujourdhui(), t[0].toUpperCase() + t.slice(1)]); ecrire(); remplir(); dessiner(); } }))),
      el("h2", { textContent: "Photos" }),
      o.photos.length ? photos : el("p", { className: "k-fiche-avant", textContent: "Aucune photo." }),
      el("div", { className: "k-bas", style: "justify-content:flex-start" }, bouton("Ajouter une photo…", () => choix.click()), choix),
      el("h2", { textContent: "Tous les rangs" }),
      o.rangs.length ? el("div", { className: "k-defile" }, el("table", { className: "k-rangs" },
        el("thead", {}, el("tr", {}, ["Rang", "Date", "Point", "Aug./dim.", "Couleur", "Mailles"].map(t => el("th", { textContent: t })))),
        el("tbody", {}, o.rangs.map(r => el("tr", {}, r.map((c, i) => el("td", {}, i === 0 || i === 5 ? el("b", { textContent: c }) : c)))))))
        : el("p", { className: "k-fiche-avant", textContent: "Aucun rang terminé." }),
      el("div", { className: "k-bas" },
        fini ? bouton("Reprendre cet ouvrage", () => { photo(); o.fin = null; S.actif = o.id; ecrire(); d.close(); bip("ok"); dessiner(); }, "k-plein") : null,
        bouton("Supprimer l'ouvrage…", () => supprimerOuvrage(o, d), "k-danger"),
        bouton("Fermer", () => d.close())));
  };
  await remplir();
}

function confirmer(titre, texte, oui, libelle) {
  const f = el("form", { method: "dialog" }, el("p", { textContent: texte }),
    el("div", { className: "k-bas" }, el("button", { type: "submit", value: "non", className: "k-btn", textContent: "Non", autofocus: true }),
      el("button", { type: "submit", value: "oui", className: "k-btn k-danger", textContent: libelle })));
  const d = fenetre(titre, f);
  d.addEventListener("close", () => { if (d.returnValue === "oui") oui(); });
}
function supprimerPhoto(o, p, apres) {
  confirmer("Supprimer la photo ?", "Elle sera effacée de cet appareil. On ne pourra pas la récupérer.", async () => {
    o.photos = o.photos.filter(x => x.id !== p.id); ecrire();
    try { await idb("readwrite", s => s.delete(p.id)); } catch {}
    URL.revokeObjectURL(urls.get(p.id) || ""); urls.delete(p.id); apres();
  }, "Supprimer");
}
function supprimerOuvrage(o, d) {
  confirmer(`Supprimer « ${o.titre} » ?`, "La fiche, les rangs et les photos seront effacés de cet appareil. On ne pourra pas les récupérer.", async () => {
    for (const p of o.photos) { try { await idb("readwrite", s => s.delete(p.id)); } catch {} }
    delete S.ouvrages[o.id]; if (S.actif === o.id) S.actif = enCours()[0]?.id || null;
    pile.length = 0; ecrire(); d.close(); dessiner();
  }, "Supprimer");
}

addEventListener("storage", ev => { if (ev.key === CLE) { S = lire(); dessiner(); } });   // autre onglet ouvert
try { navigator.storage?.persist?.(); } catch {}
dessiner();
garderEcran();
window.__compteur = { lireCommande, parLaVoix, nombreFr, tailleCrochet, geste, entendre, activerVoix, Voix, get S() { return S; } };   // pour les essais
