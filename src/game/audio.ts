// Sound. Recordings live in public/assets/audio/ (sources and licenses in README). The files are
// already trimmed and levelled, so `gain` only balances them against each other. If a file is
// missing, the sound falls back to a short synthesized placeholder built from `notes`. Sounds with
// no `path` are always synthesized: small cues that need no recording.
import { assetUrl } from './assets';

type SoundSpec = { path?: string; notes: readonly number[]; beat: number; gain: number; wave: OscillatorType; music?: true };

export const SOUNDS = {
  'music-workshop': { path: 'audio/music-workshop.mp3', notes: [262, 330, 392, 0, 349, 330, 294, 0, 262, 349, 392, 0, 330, 294, 262, 0], beat: .34, gain: 1, wave: 'sine', music: true },
  'music-king': { path: 'audio/music-king.mp3', notes: [147, 0, 147, 175, 139, 0, 110, 131], beat: .26, gain: 1, wave: 'triangle', music: true },
  roll: { path: 'audio/roll.mp3', notes: [220, 280, 390], beat: .06, gain: .6, wave: 'triangle' },
  throw: { path: 'audio/throw.mp3', notes: [510, 310, 160], beat: .055, gain: .8, wave: 'triangle' },
  hit: { path: 'audio/hit.mp3', notes: [178, 94, 0, 520], beat: .065, gain: 1, wave: 'triangle' },
  steam: { path: 'audio/steam.mp3', notes: [730, 678, 590], beat: .095, gain: .7, wave: 'sine' },
  freeze: { path: 'audio/freeze.mp3', notes: [1320, 1760, 2093], beat: .05, gain: .8, wave: 'sine' },
  pack: { path: 'audio/pack.mp3', notes: [330, 440, 660], beat: .1, gain: .9, wave: 'sine' },
  'beat-tick': { notes: [1568], beat: .04, gain: .7, wave: 'sine' },
  'pack-miss': { notes: [150, 100], beat: .07, gain: 1, wave: 'triangle' },
  'pack-done': { notes: [784, 988, 1319], beat: .06, gain: 1, wave: 'sine' },
  pickup: { path: 'audio/pickup.mp3', notes: [178, 120], beat: .041, gain: .7, wave: 'triangle' },
  deliver: { path: 'audio/deliver.mp3', notes: [390, 495, 580, 780], beat: .115, gain: 1, wave: 'triangle' },
  fail: { path: 'audio/fail.mp3', notes: [330, 262, 196], beat: .14, gain: .9, wave: 'triangle' },
  king: { path: 'audio/king-laugh.mp3', notes: [230, 170, 0, 205, 145, 0, 170, 110], beat: .075, gain: 1, wave: 'triangle' },
  /** A trophy: a quick bright arpeggio that rings like a chord. */
  trophy: { notes: [1047, 1319, 1568, 2093], beat: .045, gain: 1, wave: 'triangle' },
  win: { path: 'audio/win.mp3', notes: [523, 659, 784, 1047], beat: .16, gain: 1, wave: 'sine' },
} as const satisfies Record<string, SoundSpec>;

/** Music sits under the effects. Settings sliders scale these. */
const BUS_LEVEL = { music: .7, effects: 1 };
/** Synthesized placeholders are full-scale tones, far louder than the recordings, so they are turned down. */
const PLACEHOLDER_LEVEL = { music: .07, effects: .12 };

export type SoundId = keyof typeof SOUNDS;

export class GameAudio {
  private context: AudioContext | null = null;
  private musicBus: GainNode | null = null;
  private effectsBus: GainNode | null = null;
  private readonly clips = new Map<SoundId, Promise<AudioBuffer>>();
  private music: AudioBufferSourceNode | null = null;
  private track: SoundId | null = null;
  private musicVersion = 0;
  private volumes = { music: .6, effects: .8 };

  /** Browsers only allow sound after a click or a key press, so the context is created lazily. */
  private start() {
    if (this.context) return this.context;
    try {
      this.context = new AudioContext();
      this.musicBus = this.context.createGain();
      this.effectsBus = this.context.createGain();
      this.musicBus.connect(this.context.destination);
      this.effectsBus.connect(this.context.destination);
      this.applyVolumes();
    } catch { this.context = null; }
    return this.context;
  }

  setVolumes(music: number, effects: number) {
    this.volumes = { music, effects };
    this.applyVolumes();
  }

  private applyVolumes() {
    if (this.musicBus) this.musicBus.gain.value = this.volumes.music * BUS_LEVEL.music;
    if (this.effectsBus) this.effectsBus.gain.value = this.volumes.effects * BUS_LEVEL.effects;
  }

  setPaused(paused: boolean) {
    if (this.context) void (paused ? this.context.suspend() : this.context.resume()).catch(() => {});
  }

  playMusic(id: SoundId) {
    if (this.track === id || !this.start()) return;
    this.stopMusic();
    this.track = id;
    const version = this.musicVersion;
    void this.buffer(id).then(buffer => {
      if (version === this.musicVersion) this.music = this.play(id, buffer, 1);
    }).catch(() => {});
  }

  stopMusic() {
    this.musicVersion++;
    this.track = null;
    this.music?.stop();
    this.music = null;
  }

  cue(id: SoundId, pitch = 1) {
    if (!this.start() || this.context?.state !== 'running') return;
    void this.buffer(id).then(buffer => this.play(id, buffer, pitch)).catch(() => {});
  }

  private play(id: SoundId, buffer: AudioBuffer, pitch: number) {
    const spec: SoundSpec = SOUNDS[id];
    const bus = spec.music ? this.musicBus : this.effectsBus;
    if (!this.context || !bus) return null;
    const source = this.context.createBufferSource();
    const volume = this.context.createGain();
    volume.gain.value = spec.gain;
    source.buffer = buffer;
    source.loop = Boolean(spec.music);
    source.playbackRate.value = pitch;
    source.connect(volume).connect(bus);
    source.addEventListener('ended', () => { source.disconnect(); volume.disconnect(); }, { once: true });
    source.start();
    return source;
  }

  private buffer(id: SoundId): Promise<AudioBuffer> {
    const cached = this.clips.get(id);
    if (cached) return cached;
    const context = this.context;
    if (!context) return Promise.reject(new Error('no audio'));
    const spec: SoundSpec = SOUNDS[id];
    if (!spec.path) {
      const synthesized = Promise.resolve(synthesize(context, spec));
      this.clips.set(id, synthesized);
      return synthesized;
    }
    const result = fetch(assetUrl(spec.path))
      .then(response => (response.ok ? response.arrayBuffer() : Promise.reject(new Error(response.statusText))))
      .then(data => context.decodeAudioData(data))
      .catch(() => synthesize(context, spec));
    this.clips.set(id, result);
    return result;
  }
}

/** A placeholder tone sequence: one note per beat with a soft attack and decay. */
function synthesize(context: AudioContext, { notes, beat, wave, music }: SoundSpec): AudioBuffer {
  const level = music ? PLACEHOLDER_LEVEL.music : PLACEHOLDER_LEVEL.effects;
  const frames = Math.max(1, Math.round(beat * context.sampleRate));
  const buffer = context.createBuffer(1, notes.length * frames, context.sampleRate);
  const samples = buffer.getChannelData(0);
  notes.forEach((frequency, note) => {
    if (!frequency) return;
    for (let frame = 0; frame < frames; frame++) {
      const phase = (frame * frequency / context.sampleRate) % 1;
      const position = frame / frames;
      const envelope = Math.min(position * 20, 1) * (1 - position) ** 2;
      const tone = wave === 'triangle' ? 1 - 4 * Math.abs(phase - .5) : Math.sin(phase * Math.PI * 2);
      samples[note * frames + frame] = tone * envelope * level;
    }
  });
  return buffer;
}
