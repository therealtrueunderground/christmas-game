import { sounds, type SoundId } from './assets/manifest';

type MusicId = 'bgm-workshop' | 'bgm-boss';
type Track = { source: AudioBufferSourceNode; volume: GainNode };
const CROSSFADE_SECONDS = 1.35;
const bass = [73, 69, 65, 55] as const;

export class WorkshopAudio {
  private context: AudioContext | null = null;
  private output: GainNode | null = null;
  private readonly clips = new Map<SoundId, Promise<AudioBuffer>>();
  private music: Track | null = null;
  private retiring: Track | null = null;
  private selection: MusicId | null = null;
  private musicVersion = 0;
  private cueVersion = 0;
  private enableVersion = 0;
  private paused = false;
  private readonly playing = new Set<AudioBufferSourceNode>();
  enabled = false;

  constructor(private readonly recordings: ReadonlyMap<SoundId, ArrayBuffer>) {}

  setEnabled(on: boolean) {
    const version = ++this.enableVersion;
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
      void (this.paused ? this.context.suspend() : this.context.resume()).catch(() => {
        if (this.enableVersion === version) this.setEnabled(false);
      });
    } catch { this.enabled = false; }
  }

  loop(id: MusicId) {
    if (!this.enabled || this.selection === id) return;
    this.selection = id;
    const version = ++this.musicVersion;
    void this.buffer(id).then(buffer => {
      if (!this.enabled || version !== this.musicVersion || !this.context) return;
      const previous = this.music;
      const next = this.playBuffer(id, buffer, true, 1, previous ? 0 : sounds[id].gain);
      if (!next) return;
      this.music = next;
      if (!previous) return;
      this.retiring?.source.stop();
      this.retiring = previous;
      const now = this.context.currentTime;
      const end = now + CROSSFADE_SECONDS;
      const gain = previous.volume.gain;
      const start = gain.value;
      gain.cancelScheduledValues(now);
      gain.setValueAtTime(start, now);
      gain.linearRampToValueAtTime(0, end);
      next.volume.gain.setValueAtTime(0, now);
      next.volume.gain.linearRampToValueAtTime(sounds[id].gain, end);
      // The audio clock freezes with ESC, so the ramp and the stop stay in sync.
      previous.source.stop(end);
      previous.source.addEventListener('ended', () => {
        if (this.retiring === previous) this.retiring = null;
      }, { once: true });
    }).catch(() => { if (version === this.musicVersion) this.selection = null; });
  }

  stopMusic() {
    this.musicVersion++;
    this.selection = null;
    this.music?.source.stop();
    this.retiring?.source.stop();
    this.music = this.retiring = null;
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
      const clip = this.playBuffer(id, buffer, false, pitch);
      if (clip) this.playing.add(clip.source);
    }).catch(() => {});
  }

  private playBuffer(id: SoundId, buffer: AudioBuffer, loop: boolean, pitch: number, gain: number = sounds[id].gain): Track | null {
    if (!this.context || !this.output) return null;
    const player = this.context.createBufferSource();
    const volume = this.context.createGain();
    volume.gain.value = gain;
    player.buffer = buffer;
    player.playbackRate.value = pitch;
    player.loop = loop;
    player.connect(volume).connect(this.output);
    player.addEventListener('ended', () => { this.playing.delete(player); player.disconnect(); volume.disconnect(); }, { once: true });
    player.start();
    return { source: player, volume };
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
  const texture = id === 'sfx-steam' ? 'bright' : id === 'sfx-snow-roll' || id === 'sfx-drop-part' || id === 'sfx-drift' ? 'soft'
    : id === 'sfx-pickup' || id === 'sfx-thaw' || id === 'sfx-slip' ? 'mixed' : null;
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
        low += (noise - low) * (texture === 'bright' ? .14 : .035);
        sample = texture === 'bright' ? .70 * (noise - low) + .09 * tone : texture === 'mixed' ? low * 1.6 + tone * .63 : low * 2.3 + tone * .18;
      }
      if (id === 'bgm-boss') sample = tone * .62 + Math.sin(phase * 4 * Math.PI) * .12 +
        Math.sin(frame * bass[Math.floor(note / 4) % bass.length]! / context.sampleRate * 2 * Math.PI) * .26;
      samples[note * frames + frame] = sample * envelope;
    }
  });
  return buffer;
}
