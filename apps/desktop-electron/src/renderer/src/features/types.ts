import type { StrictGamePack } from "@shared/schema";
import type { GamePreferences } from "@shared/engine";

export type AppMode = "host" | "display" | "buzzer";
export type RoundKey = "round1" | "round2" | "bonusScripture" | "final" | "lightning";

export type SettingsTab =
  | "core"
  | "teams"
  | "layout"
  | "dailyFinal"
  | "youth"
  | "theme"
  | "importExport";

export type ThemeConfig = {
  primary: string;
  secondary: string;
  accent: string;
  bg1: string;
  bg2: string;
  bg3: string;
  fontFamily: "ibm" | "manrope";
  buttonStyle: "rounded" | "pill" | "sharp";
  highContrast: boolean;
  gameTitle: string;
  logoDataUrl: string | null;
  labels: Record<string, string>;
};

export type CluePointer = {
  round: "round1" | "round2";
  categoryIndex: number;
  clueIndex: number;
};

export type FinalEntry = {
  teamId: string;
  wager: number;
  response: string;
  correct: boolean | null;
};

export type HypeLevel = "off" | "low" | "medium" | "high";
export type SoundPack = "classic" | "youth" | "silent";

export type YouthConfig = {
  youthNightMode: boolean;
  hypeLevel: HypeLevel;
  soundPack: SoundPack;
  volume: number;
  muteAll: boolean;
  reducedMotion: boolean;
  bonusPlacement: "off" | "afterRound1" | "afterRound2" | "both";
  bonusQuestionCount: number;
  bonusMode: "buzz" | "rotation";
  bonusSubtractIncorrect: boolean;
  bonusShowReference: boolean;
  lightningDurationSec: number;
  lightningAnswerMode: "buzz" | "hostPick";
  lightningRebuzzAfterWrong: boolean;
  lightningCorrectPoints: number;
  lightningWrongPoints: number;
  lightningPassEnabled: boolean;
  spotlightVerses: string[];
};

export type BonusQuestionState = {
  index: number;
  usedHint: boolean;
  usedHintIndices: Record<number, true>;
  rotationTeamIndex: number;
  returnRound: "round2" | "final";
};

export type LightningState = {
  running: boolean;
  endAt: number | null;
  currentPrompt: string;
  currentResponse: string;
  currentPoints: number;
  streakByTeam: Record<string, number>;
  activeTeamId: string | null;
};

export type LiveGameState = {
  saveId?: string;
  pack: StrictGamePack;
  preferences: GamePreferences;
  mode: AppMode;
  currentRound: RoundKey;
  currentPickerTeamId: string;
  scores: Record<string, number>;
  usedClues: Record<string, true>;
  dailyDoubleClues: Record<string, true>;
  currentClue: CluePointer | null;
  revealStage:
    | "board"
    | "clue"
    | "buzz"
    | "judged"
    | "dailyDouble"
    | "finalWager"
    | "finalResponse"
    | "finalReveal"
    | "bonusQuestion"
    | "bonusReveal"
    | "lightning";
  buzzWindowSeconds: number;
  finalResponseSeconds: number;
  buzzWindowEndsAt: number | null;
  buzzedTeamId: string | null;
  attemptedTeams: string[];
  finalEntries: FinalEntry[];
  youth: YouthConfig;
  bonus: BonusQuestionState;
  lightning: LightningState;
  shoutoutTeamId: string | null;
  hypePulseNonce: number;
  spotlightVerse: string | null;
  freezeTimers: boolean;
  selectedSettingsTab: SettingsTab;
  theme: ThemeConfig;
  sound: {
    buzz: boolean;
    correct: boolean;
    wrong: boolean;
    timeUp: boolean;
  };
  mappingMode: "auto" | "category";
};

