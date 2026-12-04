// Voix du compteur : Vosk dans la page (bibliothèque vosk-browser, version Lichess 0.0.3, Apache-2.0),
// modèle français vosk-model-small-fr-0.22 (Apache-2.0), le même qu'Adèle. Rien ne quitte l'appareil.
// La reconnaissance n'entend QUE la liste de mots ci-dessous (comme le comptage d'Adèle sans son nom).
import { createVoskClient } from "./vosk/vosk.wasm.js";

export const MOTS = ["plus", "moins", "augmentation", "diminution", "zéro", "annule", "rang", "terminé", "suivant", "maille", "encore",
  "un", "une", "deux", "trois", "quatre", "cinq", "six", "sept", "huit", "neuf", "dix", "onze", "douze", "treize",
  "quatorze", "quinze", "seize", "vingt", "trente", "quarante", "cinquante", "soixante", "cent", "et", "pause",
  "crochet", "demi", "virgule", "saute", "sauter", "jusqu'à", "à", "remise", "remets",
  "reprends", "reprend", "continue", "reprise"];
const CONFIANCE = 0.70;                       // en dessous, le mot est ignoré (bruit, télé, autre conversation) — comme Adèle
const MODELE = new URL("modele/vosk-model-small-fr-0.22.tar.gz", location.href).href;
const CACHE_MODELE = "compteur-modele";       // copie le temps de l'installation (le service worker la sert au moteur)
const DEJA = "compteur-mailles-modele-ok";    // le modèle est déjà installé dans l'appareil
export const POIDS_MO = 41;

export const dejaInstalle = () => { try { return localStorage.getItem(DEJA) === "1"; } catch { return false; } };
export const possible = () => typeof AudioWorkletNode === "function" && typeof WebAssembly === "object"
  && !!navigator.mediaDevices?.getUserMedia && typeof Worker === "function";

// Télécharge le modèle avec la progression, quand le service worker peut le servir ensuite au moteur.
async function precharger(progres) {
  if (!navigator.serviceWorker?.controller || !("caches" in window)) return false;
  const cache = await caches.open(CACHE_MODELE);
  if (await cache.match(MODELE)) return true;
  const r = await fetch(MODELE, { cache: "no-store" });
  if (!r.ok || !r.body) throw new Error("Téléchargement impossible (" + r.status + ")");
  const total = +r.headers.get("content-length") || POIDS_MO * 1024 * 1024;
  const lecteur = r.body.getReader(), morceaux = [];
  let recu = 0;
  for (;;) {
    const { done, value } = await lecteur.read();
    if (done) break;
    morceaux.push(value); recu += value.length;
    progres(Math.min(1, recu / total));
  }
  await cache.put(MODELE, new Response(new Blob(morceaux), { headers: { "content-type": "application/gzip" } }));
  return true;
}

let client = null, reconnaisseur = null, ctx = null, flux = null;

// onMots(texte) reçoit les mots compris (ex. « plus trois »). onEtat(message) : étapes à afficher. onProgres(0..1).
export async function activer({ onMots, onEtat, onProgres }) {
  if (reconnaisseur) return;
  onEtat("Autorisation du micro…");
  flux = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
  ctx = new AudioContext();
  if (ctx.state === "suspended") await ctx.resume();
  if (!client) {
    const premier = !dejaInstalle();
    if (premier) {
      onEtat("Téléchargement de la voix (" + POIDS_MO + " Mo)…");
      try { await precharger(onProgres); } catch (e) { console.warn(e); }
    }
    onEtat(premier ? "Installation de la voix dans l'appareil…" : "Chargement de la voix…");
    client = await createVoskClient({
      modelUrl: MODELE,
      workerUrl: new URL("vosk/vosk.worker.js", location.href).href,
      wasmUrl: new URL("vosk/vosk.wasm", location.href).href,
      logLevel: -1,
    });
    try { localStorage.setItem(DEJA, "1"); } catch {}
    try { await (await caches.open(CACHE_MODELE)).delete(MODELE); } catch {}   // le moteur l'a gardé de son côté
    try { await navigator.storage?.persist?.(); } catch {}
  }
  reconnaisseur = new client.KaldiRecognizer(ctx.sampleRate, JSON.stringify([...MOTS, "[unk]"]));
  reconnaisseur.setWords(true);
  reconnaisseur.on("result", m => {
    const mots = (m.result?.result || []).filter(w => w.word !== "[unk]" && MOTS.includes(w.word) && (w.conf ?? 1) >= CONFIANCE).map(w => w.word);
    if (!mots.length || (mots.length === 1 && mots[0] === "et")) return;
    onMots(mots.join(" "));
  });
  await ctx.audioWorklet.addModule(new URL("capture.js", location.href).href);
  const source = ctx.createMediaStreamSource(flux);
  const noeud = new AudioWorkletNode(ctx, "capture");
  noeud.port.onmessage = ev => { try { reconnaisseur?.acceptWaveformFloat(ev.data, ctx.sampleRate); } catch (e) { console.warn(e); } };
  source.connect(noeud);
  onEtat("");
}

export function arreter() {
  try { reconnaisseur?.remove(); } catch {}
  reconnaisseur = null;
  flux?.getTracks().forEach(t => t.stop()); flux = null;
  ctx?.close().catch(() => {}); ctx = null;
}

export const active = () => !!reconnaisseur;
