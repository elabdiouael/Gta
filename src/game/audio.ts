/**
 * Zero-dependency procedural Web Audio synthesizer for GTA VII: Solaris.
 * Synthesizes dynamic 6-gear engine RPM, turbo exhaust backfire pops, helicopter rotor chop,
 * tire drift screech, dual-tone car horns, police bullhorn & sirens, tactical dispatch radio squelch,
 * footsteps, gunfire, crashes, mission chimes, and 4 coastal/Maghreb synthwave radio stations.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineOsc1: OscillatorNode | null = null;
  private engineOsc2: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;

  private sirenOsc: OscillatorNode | null = null;
  private sirenGain: GainNode | null = null;

  private driftNoise: AudioBufferSourceNode | null = null;
  private driftGain: GainNode | null = null;

  private muted = false;
  private radioIndex = 0;
  private radioTimer = 0;
  private radioStep = 0;
  private sirenPhase = 0;
  private noiseBuffer: AudioBuffer | null = null;

  public readonly stations = [
    'Radio Off',
    'Solaris FM · Sunset Synth',
    'Vice Pulse · Deep Bass',
    'Atlas Beats · Maghreb Drive',
  ];

  public unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    try {
      const AudioCtx =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.34;
      this.masterGain.connect(this.ctx.destination);

      const sampleRate = this.ctx.sampleRate;
      this.noiseBuffer = this.ctx.createBuffer(1, sampleRate * 2, sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) {
        data[i] = Math.random() * 2 - 1;
      }

      // Engine continuous synth
      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0;
      this.engineFilter = this.ctx.createBiquadFilter();
      this.engineFilter.type = 'lowpass';
      this.engineFilter.frequency.value = 260;

      this.engineOsc1 = this.ctx.createOscillator();
      this.engineOsc1.type = 'sawtooth';
      this.engineOsc1.frequency.value = 55;

      this.engineOsc2 = this.ctx.createOscillator();
      this.engineOsc2.type = 'triangle';
      this.engineOsc2.frequency.value = 110;

      this.engineOsc1.connect(this.engineFilter);
      this.engineOsc2.connect(this.engineFilter);
      this.engineFilter.connect(this.engineGain);
      this.engineGain.connect(this.masterGain);
      this.engineOsc1.start();
      this.engineOsc2.start();

      // Police siren synth
      this.sirenGain = this.ctx.createGain();
      this.sirenGain.gain.value = 0;
      this.sirenOsc = this.ctx.createOscillator();
      this.sirenOsc.type = 'triangle';
      this.sirenOsc.frequency.value = 640;
      this.sirenOsc.connect(this.sirenGain);
      this.sirenGain.connect(this.masterGain);
      this.sirenOsc.start();

      // Drift tire screech loop
      this.driftGain = this.ctx.createGain();
      this.driftGain.gain.value = 0;
      const driftFilter = this.ctx.createBiquadFilter();
      driftFilter.type = 'bandpass';
      driftFilter.frequency.value = 1450;
      driftFilter.Q.value = 6;
      this.driftNoise = this.ctx.createBufferSource();
      this.driftNoise.buffer = this.noiseBuffer;
      this.driftNoise.loop = true;
      this.driftNoise.connect(driftFilter);
      driftFilter.connect(this.driftGain);
      this.driftGain.connect(this.masterGain);
      this.driftNoise.start();
    } catch {
      // Headless or restricted audio contexts fail silently
    }
  }

  public setMuted(mute: boolean) {
    this.muted = mute;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(mute ? 0 : 0.34, this.ctx.currentTime, 0.04);
    }
  }

  public isMuted() {
    return this.muted;
  }

  public cycleRadio(): string {
    this.radioIndex = (this.radioIndex + 1) % this.stations.length;
    return this.stations[this.radioIndex];
  }

  public getRadioStation(): string {
    return this.stations[this.radioIndex];
  }

  public updateContinuous(params: {
    inVehicle: boolean;
    isHeli: boolean;
    speedRatio: number;
    rpmRatio?: number;
    drifting: boolean;
    wantedStars: number;
    playerSirenActive?: boolean;
    paused: boolean;
    dt: number;
  }) {
    if (!this.ctx || !this.engineGain || !this.engineOsc1 || !this.engineOsc2 || !this.engineFilter) return;
    const now = this.ctx.currentTime;

    if (params.paused || this.muted) {
      this.engineGain.gain.setTargetAtTime(0, now, 0.05);
      this.sirenGain?.gain.setTargetAtTime(0, now, 0.05);
      this.driftGain?.gain.setTargetAtTime(0, now, 0.05);
      return;
    }

    if (params.inVehicle) {
      if (params.isHeli) {
        const chop = 0.5 + 0.5 * Math.sin(now * 62);
        this.engineOsc1.frequency.setTargetAtTime(34 + params.speedRatio * 18, now, 0.08);
        this.engineOsc2.frequency.setTargetAtTime(68 + params.speedRatio * 24, now, 0.08);
        this.engineFilter.frequency.setTargetAtTime(190 + chop * 180, now, 0.04);
        this.engineGain.gain.setTargetAtTime(0.14 + chop * 0.08, now, 0.05);
      } else {
        const rpm = params.rpmRatio ?? (params.speedRatio * 4.2) % 1;
        const rpmFreq = 44 + rpm * 102 + params.speedRatio * 38;
        this.engineOsc1.frequency.setTargetAtTime(rpmFreq, now, 0.05);
        this.engineOsc2.frequency.setTargetAtTime(rpmFreq * 1.98, now, 0.05);
        this.engineFilter.frequency.setTargetAtTime(210 + rpm * 520 + params.speedRatio * 340, now, 0.06);
        this.engineGain.gain.setTargetAtTime(0.08 + params.speedRatio * 0.09, now, 0.06);
      }
    } else {
      this.engineGain.gain.setTargetAtTime(0, now, 0.08);
    }

    if (this.driftGain) {
      this.driftGain.gain.setTargetAtTime(params.inVehicle && !params.isHeli && params.drifting ? 0.11 : 0, now, 0.05);
    }

    // Police Siren Wail (active during police pursuit OR when player toggles stolen cruiser siren!)
    const sirenOn = params.wantedStars > 0 || Boolean(params.playerSirenActive);
    if (this.sirenGain && this.sirenOsc) {
      if (sirenOn) {
        const rate = params.playerSirenActive ? 4.2 : 2.6 + params.wantedStars * 0.38;
        this.sirenPhase += params.dt * rate;
        const freq = 640 + Math.sin(this.sirenPhase) * 245;
        this.sirenOsc.frequency.setTargetAtTime(freq, now, 0.04);
        this.sirenGain.gain.setTargetAtTime(params.playerSirenActive ? 0.06 : 0.045, now, 0.1);
      } else {
        this.sirenGain.gain.setTargetAtTime(0, now, 0.15);
      }
    }

    if (this.radioIndex > 0) {
      this.radioTimer += params.dt;
      const stepTime = this.radioIndex === 1 ? 0.24 : this.radioIndex === 2 ? 0.18 : 0.2;
      if (this.radioTimer >= stepTime) {
        this.radioTimer -= stepTime;
        this.playRadioNote(this.radioStep++, this.radioIndex);
      }
    }
  }

  private playRadioNote(step: number, station: number) {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const scale1 = [130.81, 155.56, 196.0, 233.08, 261.63, 196.0, 174.61, 155.56];
    const scale2 = [98.0, 98.0, 116.54, 130.81, 146.83, 116.54, 98.0, 174.61];
    // Phrygian dominant Maghreb / Mediterranean synth scale (D - Eb - F# - G - A - Bb - G - F#)
    const scale3 = [146.83, 155.56, 185.0, 196.0, 220.0, 233.08, 196.0, 185.0];
    const scale = station === 1 ? scale1 : station === 2 ? scale2 : scale3;
    const freq = scale[step % 8];

    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = station === 1 ? 'triangle' : 'sawtooth';
    osc.frequency.setValueAtTime(freq, now);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(station === 1 ? 750 : station === 2 ? 520 : 840, now);

    g.gain.setValueAtTime(0.06, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.21);

    osc.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.22);
  }

  public playHorn(isPolice = false) {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;

    if (isPolice) {
      // Authoritative SC-PD Tactical Bullhorn / Air-Horn Yelp!
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(420, now);
      osc.frequency.linearRampToValueAtTime(780, now + 0.11);
      osc.frequency.linearRampToValueAtTime(340, now + 0.24);
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 1600;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.18, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
      osc.connect(filter);
      filter.connect(g);
      g.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.27);
      return;
    }

    // Classic Dual-Tone Automotive Chord Horn (F4 + A4)
    for (const freq of [349.23, 440.0]) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, now);
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 1350;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.11, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
      osc.connect(filter);
      filter.connect(g);
      g.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.28);
    }
  }

  public playBackfirePop() {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(220, now);
    filter.Q.value = 2.4;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.22, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.09);
  }

  public playPoliceRadioDispatch() {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;

    // 2-tone police Motorola dispatch chirp + radio squelch burst
    [1220, 1580].forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      const t = now + idx * 0.075;
      osc.frequency.setValueAtTime(freq, t);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.09, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.065);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.07);
    });

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1850;
    bp.Q.value = 3.5;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.055, now + 0.15);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.27);
    src.connect(bp);
    bp.connect(ng);
    ng.connect(this.masterGain);
    src.start(now + 0.15);
    src.stop(now + 0.28);
  }

  public playFootstep(surface: 'asphalt' | 'sand' | 'water') {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    const pitchJitter = 0.92 + Math.random() * 0.16;
    filter.frequency.value = (surface === 'water' ? 520 : surface === 'sand' ? 980 : 320) * pitchJitter;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(surface === 'water' ? 0.08 : 0.045, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.08);
  }

  public playGunshot(heavy: boolean) {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(heavy ? 1850 : 2400, now);
    filter.frequency.exponentialRampToValueAtTime(220, now + 0.14);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(heavy ? 0.36 : 0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.19);
  }

  public playCrash(intensity: number) {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const clamped = Math.min(1, Math.max(0.15, intensity));

    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(115, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.22);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.28 * clamped, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);

    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.25);
  }

  public playChime(type: 'checkpoint' | 'mission' | 'pickup' | 'melee') {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;

    if (type === 'melee') {
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(180, now);
      osc.frequency.exponentialRampToValueAtTime(55, now + 0.09);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.18, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.11);
      return;
    }

    const notes = type === 'mission' ? [523.25, 659.25, 783.99, 1046.5] : type === 'checkpoint' ? [587.33, 880] : [440, 660];
    notes.forEach((n, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      const t = now + idx * 0.075;
      osc.frequency.setValueAtTime(n, t);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.14, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.25);
    });
  }

  public dispose() {
    try {
      this.engineOsc1?.stop();
      this.engineOsc2?.stop();
      this.sirenOsc?.stop();
      this.driftNoise?.stop();
      this.ctx?.close();
    } catch {
      // ignore
    }
    this.ctx = null;
  }
}
