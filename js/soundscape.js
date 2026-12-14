/* =========================================================
   js/soundscape.js — Offline Web Audio Focus Soundscape
   Rain (Pink Noise) · Deep Brown Noise · Warm Studio Drone
   ========================================================= */

export function createSoundscape() {
  let ctx = null;
  let masterGain = null;
  let activeNodes = [];
  let mode = 'off';
  let volume = 0.25;

  function stopNodes() {
    activeNodes.forEach(n => {
      try { n.stop && n.stop(); } catch {}
      try { n.disconnect && n.disconnect(); } catch {}
    });
    activeNodes = [];
  }

  function ensureContext() {
    if (!ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return false;
      ctx = new AudioCtx();
      masterGain = ctx.createGain();
      masterGain.gain.value = volume;
      masterGain.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume();
    return true;
  }

  function makeNoiseBuffer(type) {
    const sampleRate = ctx.sampleRate;
    const len = sampleRate * 3;
    const buf = ctx.createBuffer(1, len, sampleRate);
    const data = buf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, lastOut = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      if (type === 'brown') {
        lastOut = (lastOut + 0.02 * white) / 1.02;
        data[i] = lastOut * 2.4;
      } else {
        b0 = 0.997 * b0 + white * 0.029;
        b1 = 0.985 * b1 + white * 0.032;
        b2 = 0.950 * b2 + white * 0.048;
        data[i] = (b0 + b1 + b2 + white * 0.015) * 1.4;
      }
    }
    return buf;
  }

  function setMode(nextMode) {
    stopNodes();
    mode = nextMode || 'off';
    if (mode === 'off') return mode;
    if (!ensureContext()) return 'off';

    if (mode === 'rain' || mode === 'brown') {
      const src = ctx.createBufferSource();
      src.buffer = makeNoiseBuffer(mode === 'brown' ? 'brown' : 'pink');
      src.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = mode === 'brown' ? 320 : 1150;

      src.connect(filter);
      filter.connect(masterGain);
      src.start();
      activeNodes = [src, filter];
    } else if (mode === 'drone') {
      const freqs = [110, 164.81, 220]; // A2, E3, A3 warm studio fifth
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 420;
      filter.connect(masterGain);
      activeNodes.push(filter);

      freqs.forEach((f, idx) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = idx === 0 ? 'sine' : 'triangle';
        osc.frequency.value = f;
        g.gain.value = idx === 0 ? 0.18 : 0.07;
        osc.connect(g);
        g.connect(filter);
        osc.start();
        activeNodes.push(osc, g);
      });
    }
    return mode;
  }

  function setVolume(v) {
    volume = Math.max(0, Math.min(1, Number(v) || 0));
    if (masterGain && ctx) {
      masterGain.gain.setTargetAtTime(volume, ctx.currentTime, 0.05);
    }
  }

  return {
    setMode,
    setVolume,
    getMode: () => mode
  };
}
