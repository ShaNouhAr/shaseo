export interface AudioEngineCallbacks {
  onCaptureData(pcm: Uint8Array): void;
  onVolumeLevel(level: number): void;
  onInterruption?(): void;
  onCaptureAvailabilityChange?(available: boolean): void;
}

export interface AudioPlaybackSource {
  shaseoBackgroundPlayback?: boolean; // SHASEO(speech): output ownership, never recording permission.
  arrayBuffer(): Promise<ArrayBuffer>;
  size: number;
  type: string;
}

// SHASEO(wake-word): a one-shot handoff cannot reopen expired capture as manual dictation.
export interface AudioCaptureOptions {
  shaseoWakeWordHandoff?: boolean;
}
export interface AudioEngine {
  initialize(): Promise<void>;
  destroy(): Promise<void>;

  startCapture(options?: AudioCaptureOptions): Promise<void>; // SHASEO(wake-word)
  stopCapture(): Promise<void>;
  toggleMute(): boolean;
  isMuted(): boolean;

  play(audio: AudioPlaybackSource, signal?: AbortSignal): Promise<number>;
  stop(): void;
  clearQueue(): void;
  isPlaying(): boolean;
}

export interface AudioEngineOptions {
  traceLabel?: string;
  captureMode?: "conversation" | "dictation";
}

export type AudioCaptureStartFailure =
  | "permissionDenied"
  | "insecureContext"
  | "unsupported"
  | "noMicrophone"
  | "startFailed";

export class AudioCaptureStartError extends Error {
  constructor(
    readonly reason: AudioCaptureStartFailure,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = "AudioCaptureStartError";
  }
}
