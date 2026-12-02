// audio.js — every sound is synthesized with WebAudio: no audio files.
//
// An engine hum whose pitch follows speed, a filtered-noise skid, a beep for
// the start lights and a short fanfare for the finish. The context is created
// on the first user gesture, so autoplay rules never block the game.

export function createAudio() {
  let ctx = null;
  let engineOsc = null;
  let engineGain = null;
  let skidSource = null;
  let skidGain = null;
  let skidFilter = null;
  let muted = false;

  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended') void ctx.resume();
      return true;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
    } catch {
      return false;
    }
    // Engine: two detuned sawtooths through a low-pass filter.
    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc.frequency.value = 60;
    const engineOsc2 = ctx.createOscillator();
    engineOsc2.type = 'square';
    engineOsc2.frequency.value = 31;
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 420;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engineOsc.connect(engineFilter);
    engineOsc2.connect(engineFilter);
    engineFilter.connect(engineGain);
    engineGain.connect(ctx.destination);
    engineOsc.start();
    engineOsc2.start();
    engineOsc._mate = engineOsc2;
    // Skid: looped white noise through a band-pass.
    const len = ctx.sampleRate;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    skidSource = ctx.createBufferSource();
    skidSource.buffer = buffer;
    skidSource.loop = true;
    skidFilter = ctx.createBiquadFilter();
    skidFilter.type = 'bandpass';
    skidFilter.frequency.value = 900;
    skidFilter.Q.value = 1.4;
    skidGain = ctx.createGain();
    skidGain.gain.value = 0;
    skidSource.connect(skidFilter);
    skidFilter.connect(skidGain);
    skidGain.connect(ctx.destination);
    skidSource.start();
    return true;
  }

  function beep(freq, when, dur, vol, type = 'sine') {
    if (!ctx || muted) return;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = freq;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, when);
    gain.gain.linearRampToValueAtTime(vol, when + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, when + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(when);
    osc.stop(when + dur + 0.05);
  }

  return {
    /** Call from any click or keypress; safe to call often. */
    unlock() {
      ensure();
    },
    setMuted(value) {
      muted = value;
      if (engineGain) engineGain.gain.value = 0;
      if (skidGain) skidGain.gain.value = 0;
    },
    isMuted() {
      return muted;
    },
    /** Engine and skid follow the car; call every frame while racing. */
    update(speed, topSpeed, drifting, offTrack, racing) {
      if (!ctx || muted) return;
      const t = ctx.currentTime;
      const ratio = Math.min(Math.abs(speed) / topSpeed, 1);
      const targetEngine = racing ? 0.02 + ratio * 0.055 : 0;
      engineGain.gain.setTargetAtTime(targetEngine, t, 0.08);
      const freq = 55 + ratio * 165 + (drifting ? 18 : 0);
      engineOsc.frequency.setTargetAtTime(freq, t, 0.06);
      engineOsc._mate.frequency.setTargetAtTime(freq / 2 + 3, t, 0.06);
      const skidTarget = drifting || offTrack ? 0.05 + ratio * 0.05 : 0;
      skidGain.gain.setTargetAtTime(racing ? skidTarget : 0, t, 0.05);
    },
    /** One of the three start-light beeps; `go` is the green light. */
    countBeep(go) {
      if (!ensure() || muted) return;
      beep(go ? 880 : 440, ctx.currentTime, go ? 0.5 : 0.22, 0.16, go ? 'triangle' : 'sine');
    },
    /** Short two-note fanfare for crossing the line. */
    fanfare() {
      if (!ensure() || muted) return;
      const t0 = ctx.currentTime;
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
        beep(f, t0 + i * 0.11, 0.34, 0.14, 'triangle');
      });
    },
    /** Dull thud when the car clips the barrier. */
    thud() {
      if (!ensure() || muted) return;
      beep(90, ctx.currentTime, 0.18, 0.2, 'sine');
    },
  };
}
