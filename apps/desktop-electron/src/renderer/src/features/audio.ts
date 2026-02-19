import type { SoundPack } from "./types";

export type SoundKind = "buzz" | "correct" | "wrong" | "timeup" | "hype" | "dailydouble" | "final";

export type SoundOptions = {
  enabled: boolean;
  volume?: number;
  muteAll?: boolean;
  pack?: SoundPack;
};

let ctx: AudioContext | null = null;

function audioContext(): AudioContext {
  if (!ctx) {
    ctx = new window.AudioContext();
  }
  return ctx;
}

export function playTone(kind: SoundKind, options: SoundOptions) {
  if (!options.enabled || options.muteAll || options.pack === "silent") return;
  const ac = audioContext();
  const osc = ac.createOscillator();
  const gain = ac.createGain();

  const now = ac.currentTime;
  const pack = options.pack ?? "classic";
  const volume = Math.max(0, Math.min(1, options.volume ?? 0.6));
  const youth = pack === "youth";
  osc.type = kind === "wrong" ? "sawtooth" : youth ? "square" : "triangle";

  const freq = (
    kind === "buzz" ? (youth ? 720 : 560) :
    kind === "correct" ? (youth ? 980 : 740) :
    kind === "wrong" ? (youth ? 180 : 210) :
    kind === "hype" ? (youth ? 860 : 650) :
    kind === "dailydouble" ? (youth ? 430 : 320) :
    kind === "final" ? (youth ? 260 : 210) :
    320
  );

  osc.frequency.setValueAtTime(freq, now);
  gain.gain.setValueAtTime(0.001, now);
  gain.gain.exponentialRampToValueAtTime(0.22 * volume, now + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.001, now + (youth ? 0.3 : 0.22));

  osc.connect(gain);
  gain.connect(ac.destination);
  osc.start(now);
  osc.stop(now + (youth ? 0.32 : 0.24));
}
