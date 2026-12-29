/**
 * Zero-dependency procedural Web Audio synthesizer for GTA VII: Solaris.
 * Synthesizes dynamic engine RPM, helicopter rotor chop, tire drift screech,
 * police sirens, footsteps, gunfire, crashes, mission chimes, and coastal synthwave radio.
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

  public readonly stations = ['Radio Off', 'Solaris FM · Sunset Synth', 'Vice Pulse · Deep Bass'];

  public unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.34;
      this.masterGain.connect(this.ctx.destination);

      // Shared white-noise buffer for gunfire, tire screech, footsteps, crashes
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
    drifting: boolean;
    wantedStars: number;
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

    // Engine / Helicopter Rotor sound
    if (params.inVehicle) {
      if (params.isHeli) {
        const chop = 0.5 + 0.5 * Math.sin(now * 62);
        this.engineOsc1.frequency.setTargetAtTime(34 + params.speedRatio * 18, now, 0.08);
        this.engineOsc2.frequency.setTargetAtTime(68 + params.speedRatio * 24, now, 0.08);
        this.engineFilter.frequency.setTargetAtTime(190 + chop * 180, now, 0.04);
        this.engineGain.gain.setTargetAtTime(0.14 + chop * 0.08, now, 0.05);
      } else {
        const gearCycle = (params.speedRatio * 4.2) % 1;
        const rpmFreq = 46 + gearCycle * 88 + params.speedRatio * 45;
        this.engineOsc1.frequency.setTargetAtTime(rpmFreq, now, 0.06);
        this.engineOsc2.frequency.setTargetAtTime(rpmFreq * 1.98, now, 0.06);
        this.engineFilter.frequency.setTargetAtTime(220 + params.speedRatio * 680, now, 0.08);
        this.engineGain.gain.setTargetAtTime(0.08 + params.speedRatio * 0.09, now, 0.06);
      }
    } else {
      this.engineGain.gain.setTargetAtTime(0, now, 0.08);
    }

    // Tire Screech
    if (this.driftGain) {
      this.driftGain.gain.setTargetAtTime(params.inVehicle && !params.isHeli && params.drifting ? 0.1 : 0, now, 0.05);
    }

    // Police Siren Wail
    if (this.sirenGain && this.sirenOsc) {
      if (params.wantedStars > 0) {
        this.sirenPhase += params.dt * (2.6 + params.wantedStars * 0.35);
        const freq = 620 + Math.sin(this.sirenPhase) * 230;
        this.sirenOsc.frequency.setTargetAtTime(freq, now, 0.04);
        this.sirenGain.gain.setTargetAtTime(0.045, now, 0.12);
      } else {
        this.sirenGain.gain.setTargetAtTime(0, now, 0.15);
      }
    }

    // Procedural Chill Synthwave Radio Arpeggio
    if (this.radioIndex > 0) {
      this.radioTimer += params.dt;
      const stepTime = this.radioIndex === 1 ? 0.24 : 0.18;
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
    const freq = (station === 1 ? scale1 : scale2)[step % 8];

    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = station === 1 ? 'triangle' : 'sawtooth';
    osc.frequency.setValueAtTime(freq, now);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(station === 1 ? 750 : 520, now);

    g.gain.setValueAtTime(0.06, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.21);

    osc.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.22);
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
    gain.gain.setValueAtTime(heavy ? 0.34 : 0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.17);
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
