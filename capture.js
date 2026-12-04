// Micro → morceaux de son pour la reconnaissance (AudioWorklet). Regroupe ~0,1 s de son avant d'envoyer.
class Capture extends AudioWorkletProcessor {
  constructor() { super(); this.tampon = new Float32Array(4096); this.n = 0; }
  process(entrees) {
    const canal = entrees[0] && entrees[0][0];
    if (canal) {
      for (let i = 0; i < canal.length; i++) {
        this.tampon[this.n++] = canal[i];
        if (this.n === this.tampon.length) { this.port.postMessage(this.tampon); this.tampon = new Float32Array(4096); this.n = 0; }
      }
    }
    return true;
  }
}
registerProcessor("capture", Capture);
