/* =========================================================
   js/soundscape.js — Offline Web Audio Focus Soundscape
   Rain (Pink Noise) · Deep Brown Noise · Warm Studio Drone
   ========================================================= */

export const SOUNDSCAPE_MODES = Object.freeze(['off', 'rain', 'brown', 'drone']);
const VALID_MODE_SET = new Set(SOUNDSCAPE_MODES);

export function normalizeSoundscapeMode(nextMode) {
  const key = String(nextMode || '').trim().toLowerCase();
  return VALID_MODE_SET.has(key) ? key : 'off';
}

export function clampSoundscapeVolume(v, fallback = 0.25) {
  if (v === '' || v === null || v === undefined) return fallback;
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(1, n));
}

export function generateSeamlessNoiseSamples(type, length, rng = Math.random) {
  const len = Math.max(1, Math.floor(length));
  const fadeLen = len > 8 ? Math.min(Math.floor(len * 0.05), 4096) : 0;
  const totalLen = len + fadeLen;
  const raw = new Float32Array(totalLen);
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  let lastOut = 0;

  for (let i = 0; i < totalLen; i++) {
    const white = rng() * 2 - 1;
    let sample;
    if (type === 'brown') {
      lastOut = (lastOut + 0.02 * white) / 1.02;
      sample = lastOut * 2.4;
    } else {
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.950 * b2 + white * 0.048;
      sample = (b0 + b1 + b2 + white * 0.015) * 1.4;
    }
    // Soft-clamp to prevent digital clipping
    raw[i] = Math.max(-0.95, Math.min(0.95, sample));
  }

  const data = raw.subarray(0, len);
  // Overlap-crossfade the extra tail into the head so data[len - 1] -> data[0] is continuous
  if (fadeLen > 1) {
    for (let i = 0; i < fadeLen; i++) {
      const t = i / (fadeLen - 1);
      const tailWeight = 0.5 * (1 + Math.cos(Math.PI * t));
      const headWeight = 1 - tailWeight;
      data[i] = raw[len + i] * tailWeight + data[i] * headWeight;
    }
  }

  return data;
}

export function createSoundscape(options = {}) {
  const fadeOutMs = Math.max(0, Number(options.fadeOutMs ?? 120) || 0);
  const fadeInMs = Math.max(0, Number(options.fadeInMs ?? 180) || 0);
  const customAudioCtx = options.AudioContextClass || null;

  let ctx = null;
  let masterGain = null;
  let activeScene = null;
  let bufferCache = new Map();
  let mode = 'off';
  let volume = clampSoundscapeVolume(options.defaultVolume, 0.25);
  let suspendTimer = null;

  function clearSuspendTimer() {
    if (suspendTimer) {
      clearTimeout(suspendTimer);
      suspendTimer = null;
    }
  }

  function scheduleSuspend() {
    clearSuspendTimer();
    if (!ctx || ctx.state !== 'running' || typeof ctx.suspend !== 'function') return;
    const delay = fadeOutMs > 0 ? fadeOutMs + 50 : 0;
    const doSuspend = () => {
      suspendTimer = null;
      if (mode === 'off' && ctx && ctx.state === 'running') {
        Promise.resolve(ctx.suspend()).catch(() => {});
      }
    };
    if (delay === 0) {
      doSuspend();
      return;
    }
    suspendTimer = setTimeout(doSuspend, delay);
    if (typeof suspendTimer.unref === 'function') suspendTimer.unref();
  }

  function teardownScene(scene) {
    if (!scene) return;
    if (scene.cleanupTimer) {
      clearTimeout(scene.cleanupTimer);
      scene.cleanupTimer = null;
    }
    scene.nodes.forEach(n => {
      try { n.stop && n.stop(); } catch {}
      try { n.disconnect && n.disconnect(); } catch {}
    });
    scene.nodes = [];
    try { scene.gain && scene.gain.disconnect && scene.gain.disconnect(); } catch {}
  }

  function stopActiveScene({ immediate = false } = {}) {
    if (!activeScene) return;
    const scene = activeScene;
    activeScene = null;

    const canRamp =
      !immediate &&
      fadeOutMs > 0 &&
      ctx &&
      ctx.state !== 'closed' &&
      scene.gain &&
      scene.gain.gain &&
      typeof scene.gain.gain.linearRampToValueAtTime === 'function';

    if (!canRamp) {
      teardownScene(scene);
      return;
    }

    const now = ctx.currentTime || 0;
    const fadeSec = fadeOutMs / 1000;
    try {
      scene.gain.gain.cancelScheduledValues && scene.gain.gain.cancelScheduledValues(now);
      scene.gain.gain.setValueAtTime && scene.gain.gain.setValueAtTime(scene.gain.gain.value, now);
      scene.gain.gain.linearRampToValueAtTime(0, now + fadeSec);
    } catch {
      teardownScene(scene);
      return;
    }

    scene.nodes.forEach(n => {
      if (typeof n.stop === 'function') {
        try { n.stop(now + fadeSec + 0.02); } catch {}
      }
    });

    scene.cleanupTimer = setTimeout(() => {
      scene.cleanupTimer = null;
      teardownScene(scene);
    }, fadeOutMs + 40);
    if (typeof scene.cleanupTimer.unref === 'function') scene.cleanupTimer.unref();
  }

  function ensureContext() {
    if (ctx && ctx.state === 'closed') {
      ctx = null;
      masterGain = null;
      bufferCache.clear();
    }
    if (!ctx) {
      const AudioCtx =
        customAudioCtx ||
        (typeof globalThis !== 'undefined' && (globalThis.AudioContext || globalThis.webkitAudioContext));
      if (!AudioCtx) return false;
      try {
        ctx = new AudioCtx();
        masterGain = ctx.createGain();
        masterGain.gain.value = volume;
        masterGain.connect(ctx.destination);
      } catch {
        ctx = null;
        masterGain = null;
        return false;
      }
    }
    if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      Promise.resolve(ctx.resume()).catch(() => {});
    }
    return true;
  }

  function getNoiseBuffer(type) {
    if (bufferCache.has(type)) return bufferCache.get(type);
    const sampleRate = ctx.sampleRate || 44100;
    const len = sampleRate * 3;
    const buf = ctx.createBuffer(1, len, sampleRate);
    const data = buf.getChannelData(0);
    const samples = generateSeamlessNoiseSamples(type, len);
    data.set(samples);
    bufferCache.set(type, buf);
    return buf;
  }

  function setMode(nextMode) {
    const normalized = normalizeSoundscapeMode(nextMode);

    // Clicking the already-playing mode keeps audio seamless instead of restarting with a gap
    if (normalized !== 'off' && normalized === mode && activeScene && ctx && ctx.state !== 'closed') {
      clearSuspendTimer();
      if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
        Promise.resolve(ctx.resume()).catch(() => {});
      }
      return mode;
    }

    clearSuspendTimer();
    stopActiveScene();

    if (normalized === 'off') {
      mode = 'off';
      scheduleSuspend();
      return mode;
    }

    if (!ensureContext()) {
      mode = 'off';
      return mode;
    }

    const sceneGain = ctx.createGain();
    const now = ctx.currentTime || 0;
    if (fadeInMs > 0 && sceneGain.gain && typeof sceneGain.gain.linearRampToValueAtTime === 'function') {
      sceneGain.gain.setValueAtTime && sceneGain.gain.setValueAtTime(0, now);
      sceneGain.gain.value = 0;
      sceneGain.gain.linearRampToValueAtTime(1, now + fadeInMs / 1000);
    } else if (sceneGain.gain) {
      sceneGain.gain.value = 1;
    }
    sceneGain.connect(masterGain);

    const nodes = [];
    if (normalized === 'rain' || normalized === 'brown') {
      const src = ctx.createBufferSource();
      src.buffer = getNoiseBuffer(normalized === 'brown' ? 'brown' : 'pink');
      src.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = normalized === 'brown' ? 320 : 1150;

      src.connect(filter);
      filter.connect(sceneGain);
      src.start();
      nodes.push(src, filter);
    } else if (normalized === 'drone') {
      const voices = [
        { freq: 110, type: 'sine', gain: 0.18, detune: 0 },
        { freq: 164.81, type: 'triangle', gain: 0.07, detune: -3 },
        { freq: 220, type: 'triangle', gain: 0.06, detune: 3 }
      ]; // A2, E3, A3 warm studio fifth with subtle detune
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 420;
      filter.connect(sceneGain);
      nodes.push(filter);

      voices.forEach(v => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = v.type;
        osc.frequency.value = v.freq;
        if (osc.detune) osc.detune.value = v.detune;
        g.gain.value = v.gain;
        osc.connect(g);
        g.connect(filter);
        osc.start();
        nodes.push(osc, g);
      });
    }

    activeScene = { gain: sceneGain, nodes, cleanupTimer: null };
    mode = normalized;
    return mode;
  }

  function setVolume(v) {
    volume = clampSoundscapeVolume(v, volume);
    if (masterGain && ctx && ctx.state !== 'closed') {
      const now = ctx.currentTime || 0;
      masterGain.gain.cancelScheduledValues && masterGain.gain.cancelScheduledValues(now);
      if (typeof masterGain.gain.setTargetAtTime === 'function') {
        masterGain.gain.setTargetAtTime(volume, now, 0.05);
      } else {
        masterGain.gain.value = volume;
      }
    }
    return volume;
  }

  function dispose() {
    clearSuspendTimer();
    stopActiveScene({ immediate: true });
    mode = 'off';
    bufferCache.clear();
    try { masterGain && masterGain.disconnect && masterGain.disconnect(); } catch {}
    if (ctx && ctx.state !== 'closed' && typeof ctx.close === 'function') {
      Promise.resolve(ctx.close()).catch(() => {});
    }
    ctx = null;
    masterGain = null;
  }

  function syncDom() {
    if (typeof document === 'undefined' || typeof document.querySelector !== 'function') return;
    const bar = document.querySelector('#flow-popover .soundscape-bar');
    if (bar) {
      bar.setAttribute('data-sound-active', mode !== 'off' ? 'true' : 'false');
      if (!bar.querySelector('.sound-wave-bars') && typeof document.createElement === 'function') {
        const wave = document.createElement('span');
        wave.className = 'sound-wave-bars';
        wave.setAttribute('aria-hidden', 'true');
        wave.innerHTML = '<i></i><i></i><i></i><i></i><i></i>';
        const lbl = bar.querySelector('.sound-label');
        if (lbl && lbl.parentNode) lbl.parentNode.insertBefore(wave, lbl.nextSibling);
      }
      bar.querySelectorAll('.sound-pill').forEach(btn => {
        const active = btn.getAttribute('data-sound') === mode;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
    }
    const slider = document.querySelector('#sound-volume');
    if (slider) {
      const max = Number(slider.max) || 0.7;
      const pct = Math.max(0, Math.min(100, Math.round((volume / max) * 100)));
      slider.setAttribute('aria-valuetext', `${pct}%`);
      if (slider.style && typeof slider.style.setProperty === 'function') {
        slider.style.setProperty('--vol-pct', `${pct}%`);
      }
    }
  }

  if (typeof document !== 'undefined' && typeof document.querySelector === 'function') {
    const slider = document.querySelector('#sound-volume');
    if (slider && !slider.dataset.waveWired) {
      slider.dataset.waveWired = '1';
      const onVolChange = () => {
        setVolume(slider.value);
      };
      slider.addEventListener('input', onVolChange);
      slider.addEventListener('change', onVolChange);
    }
    syncDom();
  }

  return {
    setMode: (nextMode) => {
      const res = setMode(nextMode);
      syncDom();
      return res;
    },
    setVolume: (v) => {
      const res = setVolume(v);
      syncDom();
      return res;
    },
    getMode: () => mode,
    getVolume: () => volume,
    isPlaying: () => mode !== 'off' && Boolean(activeScene),
    dispose
  };
}
