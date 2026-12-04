import { sounds, type SoundId } from './assets/manifest';

export class WorkshopAudio {
  private context: AudioContext | null = null;
  private output: GainNode | null = null;
  private readonly clips = new Map<SoundId, Promise<AudioBuffer>>();
  private music: AudioBufferSourceNode | null = null;
  private selection: SoundId | null = null;
  private musicVersion = 0;
  enabled = false;

  constructor(private readonly recordings: ReadonlyMap<SoundId, ArrayBuffer>) {}

  setEnabled(on: boolean) {
    if (!on) {
      this.enabled = false;
      this.stopMusic();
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
      void this.context.resume().catch(() => this.setEnabled(false));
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

  cue(id: SoundId) {
    if (!this.enabled) return;
    void this.buffer(id).then(buffer => { if (this.enabled) this.playBuffer(id, buffer, false); }).catch(() => {});
  }

  private playBuffer(id: SoundId, buffer: AudioBuffer, loop: boolean) {
    if (!this.context || !this.output) return null;
    const player = this.context.createBufferSource();
    const volume = this.context.createGain();
    volume.gain.value = sounds[id].gain;
    player.buffer = buffer;
    player.loop = loop;
    player.connect(volume).connect(this.output);
    player.addEventListener('ended', () => { player.disconnect(); volume.disconnect(); }, { once: true });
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
  const buffer = context.createBuffer(1, notes.length * frames, context.sampleRate);
  const samples = buffer.getChannelData(0);
  notes.forEach((frequency, note) => {
    if (!frequency) return;
    for (let frame = 0; frame < frames; frame++) {
      const phase = (frame * frequency / context.sampleRate) % 1;
      const position = frame / frames;
      const envelope = Math.min(position * 20, 1) * (1 - position) ** 2;
      const sample = wave === 'triangle' ? 1 - 4 * Math.abs(phase - .5) : Math.sin(phase * Math.PI * 2);
      samples[note * frames + frame] = sample * envelope;
    }
  });
  return buffer;
}
