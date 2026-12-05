import { sounds, type SoundId } from './assets/manifest';

export class WorkshopAudio {
  private context: AudioContext | null = null;
  private output: GainNode | null = null;
  private readonly clips = new Map<SoundId, Promise<AudioBuffer>>();
  private music: AudioBufferSourceNode | null = null;
  private selection: SoundId | null = null;
  private musicVersion = 0;
  private cueVersion = 0;
  private paused = false;
  private readonly playing = new Set<AudioBufferSourceNode>();
  enabled = false;

  constructor(private readonly recordings: ReadonlyMap<SoundId, ArrayBuffer>) {}

  setEnabled(on: boolean) {
    if (!on) {
      this.enabled = false;
      this.stopRound();
      if (this.output) this.output.gain.value = 0;
      return;
    }
    try {
      if (!this.context) {
        this.context = new AudioContext();
        this.output = this.context.createGain();
        this.output.connect(this.context.destination);
      }
      if (this.output) this.output.gain.value = 1;
      this.enabled = true;
      void (this.paused ? this.context.suspend() : this.context.resume()).catch(() => this.setEnabled(false));
    } catch { this.enabled = false; }
  }

  loop(id: SoundId) {
    if (!this.enabled || this.selection === id) return;
    this.stopMusic();
    this.selection = id;
    const version = this.musicVersion;
    void this.buffer(id).then(buffer => {
      if (this.enabled && version === this.musicVersion) this.music = this.playBuffer(id, buffer, true);
    }).catch(() => { if (version === this.musicVersion) this.stopMusic(); });
  }

  stopMusic() {
    this.musicVersion++;
    this.selection = null;
    this.music?.stop();
    this.music = null;
  }

  stopRound() {
    this.stopMusic();
    this.cueVersion++;
    for (const source of this.playing) source.stop();
    this.playing.clear();
  }

  setPaused(paused: boolean) {
    this.paused = paused;
    if (this.context && this.enabled) void (paused ? this.context.suspend() : this.context.resume()).catch(() => {});
  }

  cue(id: SoundId, pitch = 1) {
    if (!this.enabled || this.paused) return;
    const version = this.cueVersion;
    void this.buffer(id).then(buffer => {
      if (!this.enabled || this.paused || version !== this.cueVersion) return;
      const source = this.playBuffer(id, buffer, false, pitch);
      if (source) this.playing.add(source);
    }).catch(() => {});
  }

  private playBuffer(id: SoundId, buffer: AudioBuffer, loop: boolean, pitch = 1) {
    if (!this.context || !this.output) return null;
    const player = this.context.createBufferSource();
    const volume = this.context.createGain();
    volume.gain.value = sounds[id].gain;
    player.buffer = buffer;
    player.playbackRate.value = pitch;
    player.loop = loop;
    player.connect(volume).connect(this.output);
    player.addEventListener('ended', () => { this.playing.delete(player); player.disconnect(); volume.disconnect(); }, { once: true });
    player.start();
    return player;
  }

  private buffer(id: SoundId): Promise<AudioBuffer> {
    const cached = this.clips.get(id);
    if (cached) return cached;
    const context = this.context;
    if (!context) return Promise.reject(new Error('Audio is disabled'));
    const recording = this.recordings.get(id);
    const result = recording
      ? context.decodeAudioData(recording.slice(0)).catch(() => synthesize(context, id))
      : Promise.resolve().then(() => synthesize(context, id));
    this.clips.set(id, result);
    return result;
  }
}

function synthesize(context: AudioContext, id: SoundId): AudioBuffer {
  const { notes, beat, wave } = sounds[id];
  const frames = Math.max(1, Math.round(beat * context.sampleRate));
  if (id === 'sfx-gold-deliver') {
    const chord = context.createBuffer(1, frames, context.sampleRate);
    const pcm = chord.getChannelData(0);
    for (let i = 0; i < frames; i++) {
      const u = i / frames;
      const gain = Math.min(u * 48, 1) * (1 - u) ** 2;
      pcm[i] = gain * notes.reduce<number>((sum, frequency) => sum + Math.sin(i * frequency * 2 * Math.PI / context.sampleRate), 0) / notes.length;
    }
    return chord;
  }
  const buffer = context.createBuffer(1, notes.length * frames, context.sampleRate);
  const samples = buffer.getChannelData(0);
  let seed = 83, low = 0;
  const texture = id === 'sfx-steam' || id === 'sfx-snow-roll' || id === 'sfx-pickup';
  notes.forEach((frequency, note) => {
    if (!frequency) return;
    for (let frame = 0; frame < frames; frame++) {
      const phase = (frame * frequency / context.sampleRate) % 1;
      const position = frame / frames;
      const envelope = Math.min(position * 20, 1) * (1 - position) ** 2;
      const tone = wave === 'triangle' ? 1 - 4 * Math.abs(phase - .5) : Math.sin(phase * Math.PI * 2);
      let sample = tone;
      if (texture) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        const noise = seed / 0x80000000 - 1;
        low += (noise - low) * (id === 'sfx-steam' ? .14 : .035);
        sample = id === 'sfx-steam' ? .70 * (noise - low) + .09 * tone : id === 'sfx-pickup' ? low * 1.6 + tone * .63 : low * 2.3 + tone * .18;
      }
      samples[note * frames + frame] = sample * envelope;
    }
  });
  return buffer;
}
