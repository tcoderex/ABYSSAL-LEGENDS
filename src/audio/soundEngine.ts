import type { SkillVfxType } from '../types/game';

// Procedural studio-grade Web Audio API synthesizer with ConvolverNode cavern reverb,
// DynamicsCompressorNode master bus, dark-fantasy ambient soundscape, tactile UI foley,
// and multi-layered elemental combat audio.

class SoundEngine {
  private ctx: AudioContext | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;
  private dryBus: GainNode | null = null;
  private reverbBus: GainNode | null = null;
  private convolver: ConvolverNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private volume = 0.7; // 0..1
  private ambientEnabled = true;
  private ambientScene: 'menu' | 'battle' | 'off' = 'off';
  private ambientGain: GainNode | null = null;
  private ambientNodes: AudioNode[] = [];
  private ambientOscs: OscillatorNode[] = [];
  private ambientNoiseSrc: AudioBufferSourceNode | null = null;
  private gestureHooked = false;

  private hookGesture(): void {
    if (typeof window === 'undefined' || this.gestureHooked) return;
    this.gestureHooked = true;
    const unlock = () => {
      const ctx = this.ensureContext();
      if (ctx && ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      if (this.ambientEnabled && this.ambientScene !== 'off' && this.ambientOscs.length === 0) {
        this.startAmbientInternal();
      }
    };
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    this.hookGesture();

    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;

      const ctx = new AudioCtx();
      this.ctx = ctx;

      // Master compressor -> masterGain -> destination
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -16;
      compressor.knee.value = 18;
      compressor.ratio.value = 6;
      compressor.attack.value = 0.004;
      compressor.release.value = 0.18;

      const masterGain = ctx.createGain();
      masterGain.gain.value = this.volume * 0.55;

      const dryBus = ctx.createGain();
      dryBus.gain.value = 0.9;

      const reverbBus = ctx.createGain();
      reverbBus.gain.value = 0.34;

      const convolver = ctx.createConvolver();
      convolver.buffer = this.createCavernImpulse(ctx, 2.2, 2.8);

      dryBus.connect(compressor);
      reverbBus.connect(convolver);
      convolver.connect(compressor);
      compressor.connect(masterGain);
      masterGain.connect(ctx.destination);

      this.compressor = compressor;
      this.masterGain = masterGain;
      this.dryBus = dryBus;
      this.reverbBus = reverbBus;
      this.convolver = convolver;
      this.noiseBuffer = this.createNoiseBuffer(ctx, 2.5);
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }

    return this.ctx;
  }

  private createNoiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      // Pink-ish noise via simple 3-tap filter for warm dark-fantasy texture
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + white * 0.029;
        b1 = 0.985 * b1 + white * 0.032;
        b2 = 0.95 * b2 + white * 0.048;
        data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.18) * 1.4));
      }
    }
    return buffer;
  }

  private createCavernImpulse(ctx: AudioContext, duration: number, decay: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * duration);
    const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < length; i++) {
        const t = i / length;
        const env = Math.pow(1 - t, decay);
        const raw = (Math.random() * 2 - 1) * env;
        // Darken tail with gentle lowpass
        lp = lp * 0.55 + raw * 0.45;
        data[i] = lp;
      }
    }
    return impulse;
  }

  private connectOut(node: AudioNode, wetSend = 0.4): void {
    if (!this.dryBus || !this.reverbBus || !this.ctx) return;
    node.connect(this.dryBus);
    if (wetSend > 0) {
      const send = this.ctx.createGain();
      send.gain.value = wetSend;
      node.connect(send);
      send.connect(this.reverbBus);
    }
  }

  public setVolume(percent: number): void {
    this.volume = Math.max(0, Math.min(100, percent)) / 100;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.volume * 0.55, this.ctx.currentTime, 0.03);
    }
    if (this.ambientGain && this.ctx) {
      const target = this.ambientEnabled && this.ambientScene !== 'off' ? 0.18 : 0;
      this.ambientGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.12);
    }
  }

  public setAmbientEnabled(enabled: boolean): void {
    this.ambientEnabled = enabled;
    if (!enabled) {
      this.stopAmbientInternal();
    } else if (this.ambientScene !== 'off' && this.ctx) {
      this.startAmbientInternal();
    }
  }

  public setAmbientScene(scene: 'menu' | 'battle' | 'off'): void {
    this.hookGesture();
    if (this.ambientScene === scene) return;
    this.ambientScene = scene;
    if (scene === 'off' || !this.ambientEnabled) {
      this.stopAmbientInternal();
      return;
    }
    if (this.ctx) {
      this.startAmbientInternal();
    }
  }

  private stopAmbientInternal(): void {
    for (const osc of this.ambientOscs) {
      try {
        osc.stop();
      } catch {
        // Ignore stopped oscillator
      }
    }
    if (this.ambientNoiseSrc) {
      try {
        this.ambientNoiseSrc.stop();
      } catch {
        // Ignore
      }
      this.ambientNoiseSrc = null;
    }
    for (const node of this.ambientNodes) {
      try {
        node.disconnect();
      } catch {
        // Ignore
      }
    }
    this.ambientOscs = [];
    this.ambientNodes = [];
    this.ambientGain = null;
  }

  private startAmbientInternal(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.dryBus || !this.noiseBuffer) return;
    if (ctx.state === 'suspended') return; // Wait for first user gesture

    this.stopAmbientInternal();

    const now = ctx.currentTime;
    const ambGain = ctx.createGain();
    ambGain.gain.setValueAtTime(0.0001, now);
    ambGain.gain.exponentialRampToValueAtTime(0.18, now + 1.4);
    this.connectOut(ambGain, 0.65);
    this.ambientGain = ambGain;
    this.ambientNodes.push(ambGain);

    // Low-pass filter for dark cavern sub-bass pad
    const droneFilter = ctx.createBiquadFilter();
    droneFilter.type = 'lowpass';
    droneFilter.frequency.value = this.ambientScene === 'battle' ? 195 : 155;
    droneFilter.Q.value = 1.6;
    droneFilter.connect(ambGain);
    this.ambientNodes.push(droneFilter);

    // Slow LFO modulating drone cutoff
    const lfo = ctx.createOscillator();
    const lfoDepth = ctx.createGain();
    lfo.type = 'sine';
    lfo.frequency.value = 0.12;
    lfoDepth.gain.value = 55;
    lfo.connect(lfoDepth);
    lfoDepth.connect(droneFilter.frequency);
    lfo.start(now);
    this.ambientOscs.push(lfo);
    this.ambientNodes.push(lfoDepth);

    // 55Hz - 110Hz detuned dark fantasy saw/triangle pads
    const baseFreq = this.ambientScene === 'battle' ? 61.74 : 55; // B1 / A1
    const voices: { freq: number; type: OscillatorType; gain: number }[] = [
      { freq: baseFreq, type: 'sawtooth', gain: 0.24 },
      { freq: baseFreq * 1.007, type: 'sawtooth', gain: 0.22 },
      { freq: baseFreq * 2, type: 'triangle', gain: 0.18 },
      { freq: baseFreq * 1.498, type: 'triangle', gain: 0.1 }, // Fifth overtone
    ];
    for (const v of voices) {
      const osc = ctx.createOscillator();
      const vg = ctx.createGain();
      osc.type = v.type;
      osc.frequency.value = v.freq;
      vg.gain.value = v.gain;
      osc.connect(vg);
      vg.connect(droneFilter);
      osc.start(now);
      this.ambientOscs.push(osc);
      this.ambientNodes.push(vg);
    }

    // Subtle cavern wind / ember crackle bed
    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = this.noiseBuffer;
    noiseSrc.loop = true;

    const windBp = ctx.createBiquadFilter();
    windBp.type = 'bandpass';
    windBp.frequency.value = 340;
    windBp.Q.value = 1.4;

    const windGain = ctx.createGain();
    windGain.gain.value = 0.08;

    const windLfo = ctx.createOscillator();
    const windLfoDepth = ctx.createGain();
    windLfo.type = 'sine';
    windLfo.frequency.value = 0.07;
    windLfoDepth.gain.value = 140;
    windLfo.connect(windLfoDepth);
    windLfoDepth.connect(windBp.frequency);
    windLfo.start(now);

    noiseSrc.connect(windBp);
    windBp.connect(windGain);
    windGain.connect(ambGain);
    noiseSrc.start(now);

    this.ambientNoiseSrc = noiseSrc;
    this.ambientOscs.push(windLfo);
    this.ambientNodes.push(windBp, windGain, windLfoDepth);
  }

  private playFilteredNoise(
    startTime: number,
    duration: number,
    filterType: BiquadFilterType,
    freqStart: number,
    freqEnd: number,
    q: number,
    gainPeak: number,
    wet = 0.35
  ): void {
    const ctx = this.ctx;
    if (!ctx || !this.noiseBuffer) return;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(Math.max(30, freqStart), startTime);
    filter.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), startTime + duration);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, startTime);
    g.gain.linearRampToValueAtTime(gainPeak, startTime + Math.min(0.025, duration * 0.2));
    g.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

    src.connect(filter);
    filter.connect(g);
    this.connectOut(g, wet);

    src.start(startTime, Math.random() * 0.8, duration + 0.05);
  }

  public playClick(): void {
    const ctx = this.ensureContext();
    if (!ctx || this.volume <= 0.01) return;
    const now = ctx.currentTime;

    // Tactile bronze/stone latch thud + crisp metallic click
    const thud = ctx.createOscillator();
    const thudGain = ctx.createGain();
    thud.type = 'triangle';
    thud.frequency.setValueAtTime(145, now);
    thud.frequency.exponentialRampToValueAtTime(46, now + 0.075);
    thudGain.gain.setValueAtTime(0.32, now);
    thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
    thud.connect(thudGain);
    this.connectOut(thudGain, 0.22);
    thud.start(now);
    thud.stop(now + 0.09);

    this.playFilteredNoise(now, 0.045, 'bandpass', 1400, 750, 2.2, 0.16, 0.2);
  }

  public playHover(): void {
    const ctx = this.ensureContext();
    if (!ctx || this.volume <= 0.01 || ctx.state === 'suspended') return;
    const now = ctx.currentTime;

    [1920, 2860].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.018);
      g.gain.setValueAtTime(0.045, now + i * 0.018);
      g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.018 + 0.09);
      osc.connect(g);
      this.connectOut(g, 0.35);
      osc.start(now + i * 0.018);
      osc.stop(now + i * 0.018 + 0.1);
    });
  }

  public playModalOpen(): void {
    const ctx = this.ensureContext();
    if (!ctx || this.volume <= 0.01) return;
    const now = ctx.currentTime;

    // Heavy stone/metallic thud (120Hz -> 40Hz) + filtered stone slide noise
    const sub = ctx.createOscillator();
    const g = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(120, now);
    sub.frequency.exponentialRampToValueAtTime(40, now + 0.18);
    g.gain.setValueAtTime(0.45, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    sub.connect(g);
    this.connectOut(g, 0.5);
    sub.start(now);
    sub.stop(now + 0.24);

    this.playFilteredNoise(now, 0.14, 'lowpass', 620, 160, 1.1, 0.24, 0.45);
  }

  /** Layered card-draw foley: paper flick + airy whoosh + soft wooden tap. */
  public playCardDraw(): void {
    const ctx = this.ensureContext();
    if (!ctx || this.volume <= 0.01 || ctx.state === 'suspended') return;
    const now = ctx.currentTime;

    // Airy whoosh sweeping up through the arc
    this.playFilteredNoise(now, 0.3, 'bandpass', 520, 2400, 1.5, 0.26, 0.42);

    // Paper flick transient
    this.playFilteredNoise(now + 0.02, 0.07, 'highpass', 2600, 5200, 1.1, 0.22, 0.3);

    // Soft wooden tap as the card leaves the deck
    const tap = ctx.createOscillator();
    const tg = ctx.createGain();
    tap.type = 'triangle';
    tap.frequency.setValueAtTime(220, now);
    tap.frequency.exponentialRampToValueAtTime(90, now + 0.09);
    tg.gain.setValueAtTime(0.18, now);
    tg.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    tap.connect(tg);
    this.connectOut(tg, 0.3);
    tap.start(now);
    tap.stop(now + 0.12);
  }

  /** Gentle settle as a drawn card lands in the hand. */
  public playCardDrawSettle(): void {
    const ctx = this.ensureContext();
    if (!ctx || this.volume <= 0.01 || ctx.state === 'suspended') return;
    const now = ctx.currentTime;

    this.playFilteredNoise(now, 0.09, 'bandpass', 1800, 900, 1.6, 0.1, 0.3);
    const tap = ctx.createOscillator();
    const tg = ctx.createGain();
    tap.type = 'sine';
    tap.frequency.setValueAtTime(180, now);
    tap.frequency.exponentialRampToValueAtTime(120, now + 0.07);
    tg.gain.setValueAtTime(0.1, now);
    tg.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    tap.connect(tg);
    this.connectOut(tg, 0.25);
    tap.start(now);
    tap.stop(now + 0.1);
  }

  public playCardSlam(): void {
    const ctx = this.ensureContext();
    if (!ctx || this.volume <= 0.01 || ctx.state === 'suspended') return;
    const now = ctx.currentTime;

    const sub = ctx.createOscillator();
    const g = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(124, now);
    sub.frequency.exponentialRampToValueAtTime(34, now + 0.22);
    g.gain.setValueAtTime(0.58, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    sub.connect(g);
    this.connectOut(g, 0.52);
    sub.start(now);
    sub.stop(now + 0.28);

    this.playFilteredNoise(now, 0.18, 'bandpass', 480, 120, 1.2, 0.32, 0.4);
  }

  public playToggle(on: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx || this.volume <= 0.01) return;
    const now = ctx.currentTime;

    const freqs = on ? [1820, 2440, 3180] : [2280, 1620];
    freqs.forEach((f, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now + i * 0.032);
      g.gain.setValueAtTime(0.11, now + i * 0.032);
      g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.032 + 0.16);
      osc.connect(g);
      this.connectOut(g, 0.45);
      osc.start(now + i * 0.032);
      osc.stop(now + i * 0.032 + 0.18);
    });
    this.playClick();
  }

  public playCardOverlay(): void {
    const ctx = this.ensureContext();
    if (!ctx || this.volume <= 0.01) return;
    const now = ctx.currentTime;

    // Crisp metallic bell shimmer (1800Hz - 3200Hz)
    [1840, 2460, 3160].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.025);
      g.gain.setValueAtTime(0.09, now + i * 0.025);
      g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.025 + 0.22);
      osc.connect(g);
      this.connectOut(g, 0.55);
      osc.start(now + i * 0.025);
      osc.stop(now + i * 0.025 + 0.24);
    });
  }

  public playSkillCharge(kind: SkillVfxType): void {
    const ctx = this.ensureContext();
    if (!ctx || this.volume <= 0.01) return;
    const now = ctx.currentTime;

    // 0.25s anticipation swell
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = kind === 'dark' || kind === 'skull' || kind === 'void' ? 'sawtooth' : 'sine';
    const f0 = kind === 'lightning' ? 280 : kind === 'shield' ? 210 : 140;
    const f1 = kind === 'lightning' ? 920 : kind === 'shield' ? 420 : 480;
    osc.frequency.setValueAtTime(f0, now);
    osc.frequency.exponentialRampToValueAtTime(f1, now + 0.24);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(900, now);

    g.gain.setValueAtTime(0.001, now);
    g.gain.exponentialRampToValueAtTime(0.18, now + 0.22);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.26);

    osc.connect(lp);
    lp.connect(g);
    this.connectOut(g, 0.55);
    osc.start(now);
    osc.stop(now + 0.27);
  }

  public playAbility(kind: SkillVfxType, isCrit = false): void {
    const ctx = this.ensureContext();
    if (!ctx || this.volume <= 0.01) return;
    const now = ctx.currentTime;

    if (kind === 'flame') {
      // Bandpass white/pink noise whoosh sweeping 400Hz -> 2200Hz + crackle + sub boom (90Hz -> 30Hz)
      this.playFilteredNoise(now, 0.42, 'bandpass', 400, 2200, 1.8, 0.42, 0.48);
      this.playFilteredNoise(now + 0.06, 0.28, 'highpass', 2400, 4200, 1.2, 0.18, 0.35);

      const sub = ctx.createOscillator();
      const sg = ctx.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(92, now);
      sub.frequency.exponentialRampToValueAtTime(30, now + 0.36);
      sg.gain.setValueAtTime(0.65, now);
      sg.gain.exponentialRampToValueAtTime(0.001, now + 0.4);
      sub.connect(sg);
      this.connectOut(sg, 0.45);
      sub.start(now);
      sub.stop(now + 0.42);
    } else if (kind === 'lightning') {
      // High-voltage FM crackle burst + sharp electric snap + 60Hz thunder rumble
      const mod = ctx.createOscillator();
      const modGain = ctx.createGain();
      const carrier = ctx.createOscillator();
      const cg = ctx.createGain();
      mod.type = 'square';
      mod.frequency.setValueAtTime(140, now);
      modGain.gain.setValueAtTime(680, now);
      carrier.type = 'sawtooth';
      carrier.frequency.setValueAtTime(980, now);
      carrier.frequency.exponentialRampToValueAtTime(240, now + 0.18);
      cg.gain.setValueAtTime(0.32, now);
      cg.gain.exponentialRampToValueAtTime(0.001, now + 0.2);

      mod.connect(modGain);
      modGain.connect(carrier.frequency);
      carrier.connect(cg);
      this.connectOut(cg, 0.5);
      mod.start(now);
      carrier.start(now);
      mod.stop(now + 0.22);
      carrier.stop(now + 0.22);

      // Thunder rumble tail
      this.playFilteredNoise(now + 0.05, 0.55, 'lowpass', 220, 60, 0.9, 0.48, 0.65);
    } else if (kind === 'dark' || kind === 'skull' || kind === 'void') {
      // Eerie reversed-style swell + dissonant minor-second choir chord + ghostly whisper
      const chord = [146.83, 155.56, 220]; // D3, Eb3 (minor second), A3
      chord.forEach((freq) => {
        const osc = ctx.createOscillator();
        const bp = ctx.createBiquadFilter();
        const g = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, now);
        osc.frequency.linearRampToValueAtTime(freq * 0.96, now + 0.48);
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(640, now);
        bp.Q.value = 1.6;
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(0.16, now + 0.22);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.52);
        osc.connect(bp);
        bp.connect(g);
        this.connectOut(g, 0.68);
        osc.start(now);
        osc.stop(now + 0.54);
      });
      this.playFilteredNoise(now, 0.45, 'bandpass', 1100, 420, 2.6, 0.24, 0.65);
    } else if (kind === 'shield') {
      // Resonant metallic anvil clang via non-integer FM ratios + long reverb tail
      const ratios = [1, 1.414, 2.756];
      const base = 360;
      ratios.forEach((r, idx) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = idx === 0 ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(base * r, now);
        g.gain.setValueAtTime(idx === 0 ? 0.34 : 0.18, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + (idx === 0 ? 0.52 : 0.38));
        osc.connect(g);
        this.connectOut(g, 0.72);
        osc.start(now);
        osc.stop(now + 0.55);
      });
      this.playFilteredNoise(now, 0.08, 'highpass', 1800, 900, 1.5, 0.24, 0.45);
    } else if (kind === 'poison' || kind === 'blood') {
      // Resonant bubbling / crimson siphon sweep + sub pulse
      this.playFilteredNoise(now, 0.35, 'bandpass', 260, 1180, 4.2, 0.3, 0.5);
      const sub = ctx.createOscillator();
      const sg = ctx.createGain();
      sub.type = 'triangle';
      sub.frequency.setValueAtTime(140, now);
      sub.frequency.exponentialRampToValueAtTime(42, now + 0.3);
      sg.gain.setValueAtTime(0.42, now);
      sg.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
      sub.connect(sg);
      this.connectOut(sg, 0.4);
      sub.start(now);
      sub.stop(now + 0.34);
    } else {
      // Slash / physical strike
      this.playFilteredNoise(now, 0.16, 'bandpass', 2400, 620, 1.4, 0.36, 0.4);
    }

    // Extra Critical Impact Layer: punchy transient + sub-drop (110Hz -> 25Hz) + shatter noise
    if (isCrit || kind === 'slash') {
      const drop = ctx.createOscillator();
      const dg = ctx.createGain();
      drop.type = 'sine';
      drop.frequency.setValueAtTime(112, now);
      drop.frequency.exponentialRampToValueAtTime(25, now + 0.32);
      dg.gain.setValueAtTime(isCrit ? 0.72 : 0.52, now);
      dg.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
      drop.connect(dg);
      this.connectOut(dg, 0.5);
      drop.start(now);
      drop.stop(now + 0.36);

      if (isCrit) {
        this.playFilteredNoise(now + 0.02, 0.24, 'bandpass', 3600, 1400, 1.8, 0.32, 0.6);
      }
    }
  }

  public playVictory(): void {
    const ctx = this.ensureContext();
    if (!ctx || this.volume <= 0.01) return;
    const now = ctx.currentTime;
    const notes = [293.66, 369.99, 440, 587.33]; // D major heroic brass fanfare
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const lp = ctx.createBiquadFilter();
      const g = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, now + i * 0.11);
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1600, now + i * 0.11);
      g.gain.setValueAtTime(0.22, now + i * 0.11);
      g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.11 + 0.65);
      osc.connect(lp);
      lp.connect(g);
      this.connectOut(g, 0.65);
      osc.start(now + i * 0.11);
      osc.stop(now + i * 0.11 + 0.7);
    });
  }

  public playDefeat(): void {
    const ctx = this.ensureContext();
    if (!ctx || this.volume <= 0.01) return;
    const now = ctx.currentTime;
    const notes = [293.66, 261.63, 220, 155.56];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const lp = ctx.createBiquadFilter();
      const g = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, now + i * 0.15);
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(880, now + i * 0.15);
      g.gain.setValueAtTime(0.18, now + i * 0.15);
      g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.15 + 0.6);
      osc.connect(lp);
      lp.connect(g);
      this.connectOut(g, 0.7);
      osc.start(now + i * 0.15);
      osc.stop(now + i * 0.15 + 0.65);
    });
  }
}

export const soundEngine = new SoundEngine();
