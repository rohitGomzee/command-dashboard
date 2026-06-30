/**
 * Voice Activity Detection (VAD) — browser-side energy-based detector
 *
 * Uses Web Audio API to analyze mic input in real time:
 * - Computes RMS amplitude per AudioWorklet frame
 * - Compares against dynamic threshold (rolling noise floor + margin)
 * - Emits speech-start / speech-end events
 *
 * Configuration:
 * - Silence threshold: 800ms of below-threshold audio = speech ended
 * - Min speech duration: 250ms (filters out clicks/breaths)
 * - Pre-speech buffer: 200ms (captures first syllable)
 * - Adaptive noise floor: tracks ambient noise when no speech
 *
 * Returns: AudioBuffer containing the speech segment (16kHz mono PCM)
 */

export interface VADOptions {
  sampleRate?: number;          // default 16000
  silenceMs?: number;           // default 800
  minSpeechMs?: number;         // default 250
  preSpeechMs?: number;         // default 200
  energyThreshold?: number;     // default 0.01 (RMS 0-1)
  noiseFloorMargin?: number;    // default 0.005
  onSpeechStart?: () => void;
  onSpeechEnd?: (audioBuffer: AudioBuffer) => void;
  onVolumeChange?: (rms: number) => void; // 0-1, for UI visualizer
}

export class VoiceActivityDetector {
  private audioContext: AudioContext | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private options: Required<VADOptions>;
  private stream: MediaStream | null = null;
  private isActive = false;
  private isSpeech = false;
  private speechStartTime = 0;
  private lastSoundTime = 0;
  private noiseFloor = 0.005;
  private currentThreshold = 0.01;
  private preSpeechBuffer: Float32Array[] = [];
  private speechFrames: Float32Array[] = [];
  private maxPreSpeechFrames: number;
  private workletCode = `
    class VADProcessor extends AudioWorkletProcessor {
      process(inputs) {
        if (inputs.length > 0 && inputs[0].length > 0) {
          const channel = inputs[0][0];
          this.port.postMessage(channel);
        }
        return true;
      }
    }
    registerProcessor('vad-processor', VADProcessor);
  `;

  constructor(options: VADOptions = {}) {
    this.options = {
      sampleRate: options.sampleRate ?? 16000,
      silenceMs: options.silenceMs ?? 800,
      minSpeechMs: options.minSpeechMs ?? 250,
      preSpeechMs: options.preSpeechMs ?? 200,
      energyThreshold: options.energyThreshold ?? 0.01,
      noiseFloorMargin: options.noiseFloorMargin ?? 0.005,
      onSpeechStart: options.onSpeechStart ?? (() => {}),
      onSpeechEnd: options.onSpeechEnd ?? (() => {}),
      onVolumeChange: options.onVolumeChange ?? (() => {}),
    };
    this.maxPreSpeechFrames = Math.ceil(
      (this.options.preSpeechMs / 1000) * this.options.sampleRate / 128 // 128 samples per frame
    );
  }

  async start(stream: MediaStream): Promise<void> {
    if (this.isActive) return;

    this.stream = stream;
    this.audioContext = new AudioContext({ sampleRate: this.options.sampleRate });
    this.sourceNode = this.audioContext.createMediaStreamSource(stream);

    // Add AudioWorklet (VAD processor)
    const blob = new Blob([this.workletCode], { type: 'application/javascript' });
    const url = URL.createObjectURL(blob);
    await this.audioContext.audioWorklet.addModule(url);

    this.workletNode = new AudioWorkletNode(this.audioContext, 'vad-processor');
    this.sourceNode.connect(this.workletNode);

    this.workletNode.port.onmessage = (e: MessageEvent) => {
      this.processFrame(e.data as Float32Array);
    };

    this.isActive = true;
    this.isSpeech = false;
    this.preSpeechBuffer = [];
    this.speechFrames = [];
  }

  stop(): void {
    if (!this.isActive) return;
    this.isActive = false;

    if (this.sourceNode) this.sourceNode.disconnect();
    if (this.workletNode) this.workletNode.disconnect();
    if (this.audioContext && this.audioContext.state !== 'closed') {
      this.audioContext.close();
    }

    this.audioContext = null;
    this.sourceNode = null;
    this.workletNode = null;

    // Final speech if active
    if (this.isSpeech) {
      this.finalizeSpeech();
    }
  }

  private processFrame(samples: Float32Array): void {
    if (!this.isActive) return;

    // Compute RMS
    let sum = 0;
    for (let i = 0; i < samples.length; i++) {
      sum += samples[i] * samples[i];
    }
    const rms = Math.sqrt(sum / samples.length);
    const now = Date.now();

    // Emit volume for UI
    this.options.onVolumeChange(Math.min(1, rms * 5));

    // Adaptive noise floor tracking (slow decay, fast update on silence)
    if (rms < this.noiseFloor + this.options.noiseFloorMargin) {
      // Likely silence — update noise floor
      this.noiseFloor = this.noiseFloor * 0.95 + rms * 0.05;
    }
    this.currentThreshold = Math.max(
      this.options.energyThreshold,
      this.noiseFloor + this.options.noiseFloorMargin
    );

    const isAboveThreshold = rms > this.currentThreshold;

    if (isAboveThreshold) {
      this.lastSoundTime = now;

      if (!this.isSpeech) {
        // Check if we've been above threshold long enough
        if (this.speechStartTime === 0) {
          this.speechStartTime = now;
          // Don't start yet — wait to confirm
        } else if (now - this.speechStartTime >= 50) {
          // 50ms confirmation
          this.isSpeech = true;
          // Add pre-speech buffer
          this.speechFrames = [...this.preSpeechBuffer];
          this.preSpeechBuffer = [];
          this.options.onSpeechStart();
        }
      }

      if (this.isSpeech) {
        this.speechFrames.push(samples);
      }
    } else {
      // Below threshold
      if (this.isSpeech) {
        this.speechFrames.push(samples); // include trailing samples
        // Check if silence long enough → end speech
        if (now - this.lastSoundTime >= this.options.silenceMs) {
          this.finalizeSpeech();
        }
      } else {
        // Maintain pre-speech buffer
        this.preSpeechBuffer.push(samples);
        if (this.preSpeechBuffer.length > this.maxPreSpeechFrames) {
          this.preSpeechBuffer.shift();
        }
      }
    }
  }

  private finalizeSpeech(): void {
    if (!this.audioContext) return;

    const totalSamples = this.speechFrames.reduce((sum, f) => sum + f.length, 0);
    const durationMs = (totalSamples / this.options.sampleRate) * 1000;

    if (durationMs < this.options.minSpeechMs) {
      // Too short — likely a click or breath. Discard.
      this.isSpeech = false;
      this.speechStartTime = 0;
      this.speechFrames = [];
      return;
    }

    // Concatenate all frames
    const combined = new Float32Array(totalSamples);
    let offset = 0;
    for (const frame of this.speechFrames) {
      combined.set(frame, offset);
      offset += frame.length;
    }

    // Create AudioBuffer
    const buffer = this.audioContext.createBuffer(1, totalSamples, this.options.sampleRate);
    buffer.copyToChannel(combined, 0);

    this.options.onSpeechEnd(buffer);

    // Reset state
    this.isSpeech = false;
    this.speechStartTime = 0;
    this.speechFrames = [];
  }

  get active(): boolean { return this.isActive; }
  get speaking(): boolean { return this.isSpeech; }
  get currentThresholdValue(): number { return this.currentThreshold; }
  get currentNoiseFloor(): number { return this.noiseFloor; }
}

/**
 * Encode AudioBuffer (Float32) to WAV (16-bit PCM) Blob.
 * Useful for sending captured speech to the server.
 */
export function audioBufferToWav(buffer: AudioBuffer): Blob {
  const numChannels = 1;
  const sampleRate = buffer.sampleRate;
  const samples = buffer.getChannelData(0);
  const bitsPerSample = 16;

  const blockAlign = numChannels * (bitsPerSample / 8);
  const byteRate = sampleRate * blockAlign;
  const dataLength = samples.length * blockAlign;
  const headerLength = 44;
  const totalLength = headerLength + dataLength;

  const arrayBuffer = new ArrayBuffer(totalLength);
  const view = new DataView(arrayBuffer);

  // RIFF header
  writeString(view, 0, 'RIFF');
  view.setUint32(4, totalLength - 8, true);
  writeString(view, 8, 'WAVE');

  // fmt chunk
  writeString(view, 12, 'fmt ');
  view.setUint32(16, 16, true);          // PCM chunk size
  view.setUint16(20, 1, true);           // PCM format
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);

  // data chunk
  writeString(view, 36, 'data');
  view.setUint32(40, dataLength, true);

  // Convert Float32 → Int16 PCM
  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7FFF, true);
    offset += 2;
  }

  return new Blob([arrayBuffer], { type: 'audio/wav' });
}

function writeString(view: DataView, offset: number, str: string) {
  for (let i = 0; i < str.length; i++) {
    view.setUint8(offset + i, str.charCodeAt(i));
  }
}
