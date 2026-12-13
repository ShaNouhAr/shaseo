import type { WakeDictationStart } from "@/shaseo/speech/wake/dictation-session"; // SHASEO(wake-word)
export interface DictationAudioSourceConfig {
  onPcmSegment: (pcm16Base64: string) => void;
  onError?: (error: Error) => void;
  onInterruption?: () => void;
}

export interface DictationAudioSource {
  start: (initial?: WakeDictationStart) => Promise<void>; // SHASEO(wake-word)
  stop: () => Promise<void>;
  volume: number;
  isPaused: boolean;
}
