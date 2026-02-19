import { create } from "zustand";
import { convertFlatToStrict } from "@shared/importers";
import { dailyDoubleWagerBounds, defaultPreferences, finalWagerBounds, getLowestScoreTeam, isQuestionForm } from "@shared/engine";
import { validatePack, type FlatGamePack, type StrictGamePack } from "@shared/schema";
import { defaultPack } from "./defaultPack";
import type { CluePointer, LiveGameState, ThemeConfig } from "./types";

const defaultLabels = {
  category: "Category",
  clue: "Clue",
  response: "Response",
  dailyDouble: "Daily Double",
  finalRound: "Final Round",
  score: "Score",
  buzz: "Buzz"
};

const defaultTheme: ThemeConfig = {
  primary: "#00a7d1",
  secondary: "#ffb703",
  accent: "#19f0c1",
  bg1: "#071126",
  bg2: "#14264b",
  bg3: "#17396f",
  fontFamily: "ibm",
  buttonStyle: "rounded",
  highContrast: false,
  gameTitle: "Quiz Board",
  logoDataUrl: null,
  labels: defaultLabels
};

type GameActions = {
  hydrateTheme: () => Promise<void>;
  setTheme: (updates: Partial<ThemeConfig>) => Promise<void>;
  setMode: (mode: LiveGameState["mode"]) => void;
  newGameFromPack: (pack: StrictGamePack) => void;
  importFlexiblePack: (pack: unknown) => { ok: boolean; errors?: string[] };
  listSaves: () => Promise<Array<{ id: string; title: string; updatedAt: string; size: number }>>;
  loadSave: (id: string) => Promise<void>;
  selectClue: (pointer: CluePointer) => void;
  nextStage: () => void;
  buzz: (teamId: string) => void;
  markCorrect: () => void;
  markIncorrect: () => void;
  markNoAnswer: () => void;
  setDailyDoubleWager: (amount: number) => void;
  setBuzzWindowSeconds: (value: number) => void;
  setFinalResponseSeconds: (value: number) => void;
  setMinDailyDoubleWager: (value: number) => void;
  setDailyDoubleWagerRule: (rule: LiveGameState["preferences"]["dailyDoubleWagerRule"]) => void;
  setReopenAfterIncorrect: (enabled: boolean) => void;
  setLockoutAfterIncorrect: (enabled: boolean) => void;
  setRound2StarterRule: (rule: LiveGameState["preferences"]["round2StarterRule"]) => void;
  setFinalRequiresPositiveScore: (enabled: boolean) => void;
  setRevealFinalLowestToHighest: (enabled: boolean) => void;
  setStrictQuestionForm: (enabled: boolean) => void;
  setMappingMode: (mode: "auto" | "category") => void;
  setCurrentPicker: (teamId: string) => void;
  renameTeam: (teamId: string, name: string) => void;
  setYouthNightMode: (enabled: boolean) => void;
  setHypeLevel: (level: LiveGameState["youth"]["hypeLevel"]) => void;
  setSoundPack: (pack: LiveGameState["youth"]["soundPack"]) => void;
  setMasterVolume: (volume: number) => void;
  setMuteAll: (enabled: boolean) => void;
  setReducedMotion: (enabled: boolean) => void;
  setBonusPlacement: (placement: LiveGameState["youth"]["bonusPlacement"]) => void;
  setBonusMode: (mode: LiveGameState["youth"]["bonusMode"]) => void;
  setBonusQuestionCount: (count: number) => void;
  setBonusSubtractIncorrect: (enabled: boolean) => void;
  setBonusShowReference: (enabled: boolean) => void;
  setLightningDurationSec: (seconds: number) => void;
  setLightningAnswerMode: (mode: LiveGameState["youth"]["lightningAnswerMode"]) => void;
  setLightningRebuzzAfterWrong: (enabled: boolean) => void;
  setLightningCorrectPoints: (points: number) => void;
  setLightningWrongPoints: (points: number) => void;
  setLightningPassEnabled: (enabled: boolean) => void;
  setSpotlightVerses: (verses: string[]) => void;
  triggerHype: () => void;
  toggleFreezeTimers: () => void;
  triggerTeamShoutout: (teamId: string | null) => void;
  triggerSpotlightVerse: () => void;
  startBonusRound: () => void;
  markBonusCorrect: () => void;
  markBonusIncorrect: () => void;
  nextBonusQuestion: () => void;
  useGraceHint: () => void;
  skipBonusRound: () => void;
  startLightningRound: () => void;
  nextLightningQuestion: () => void;
  markLightningCorrect: (teamId?: string) => void;
  markLightningWrong: (teamId?: string) => void;
  passLightningQuestion: () => void;
  endLightningRound: () => void;
  setLightningActiveTeam: (teamId: string | null) => void;
  setSettingsTab: (tab: LiveGameState["selectedSettingsTab"]) => void;
  startRound2: () => void;
  startFinalRound: () => void;
  setFinalWager: (teamId: string, wager: number) => void;
  setFinalResponse: (teamId: string, response: string) => void;
  markFinalCorrectness: (teamId: string, correct: boolean) => void;
  applyFinalScores: () => void;
  moveClue: (round: "round1" | "round2", from: CluePointer, to: CluePointer) => void;
  updateClueText: (round: "round1" | "round2", categoryIndex: number, clueIndex: number, clue: string, response: string) => void;
};

export type GameStore = LiveGameState & GameActions;

function teamIds(pack: StrictGamePack): string[] {
  return pack.settings.teams.map((team) => team.id);
}

function chooseDailyDoubleKeys(pack: StrictGamePack): Record<string, true> {
  const out: Record<string, true> = {};
  const choose = (round: "round1" | "round2", count: number) => {
    const keys: string[] = [];
    pack.rounds[round].forEach((_, catIndex) => {
      pack.rounds[round][catIndex]!.clues.forEach((_clue, clueIndex) => {
        keys.push(`${round}-${catIndex}-${clueIndex}`);
      });
    });

    for (let i = keys.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [keys[i], keys[j]] = [keys[j]!, keys[i]!];
    }

    keys.slice(0, count).forEach((key) => {
      out[key] = true;
    });
  };

  choose("round1", pack.settings.round1.dailyDoubles);
  choose("round2", pack.settings.round2.dailyDoubles);
  return out;
}

function baseState(pack = defaultPack): LiveGameState {
  return {
    saveId: undefined,
    pack,
    preferences: defaultPreferences,
    mode: "host",
    currentRound: "round1",
    currentPickerTeamId: pack.settings.teams[0]!.id,
    scores: Object.fromEntries(pack.settings.teams.map((team) => [team.id, 0])),
    usedClues: {},
    dailyDoubleClues: chooseDailyDoubleKeys(pack),
    currentClue: null,
    revealStage: "board",
    buzzWindowSeconds: 5,
    finalResponseSeconds: 30,
    buzzWindowEndsAt: null,
    buzzedTeamId: null,
    attemptedTeams: [],
    finalEntries: pack.settings.teams.map((team) => ({
      teamId: team.id,
      wager: 0,
      response: "",
      correct: null
    })),
    theme: { ...defaultTheme, gameTitle: pack.meta.title || "Quiz Board" },
    sound: {
      buzz: true,
      correct: true,
      wrong: true,
      timeUp: true
    },
    youth: {
      youthNightMode: pack.settings.fun?.youthNightMode ?? false,
      hypeLevel: "low",
      soundPack: "classic",
      volume: 0.7,
      muteAll: false,
      reducedMotion: false,
      bonusPlacement: "off",
      bonusQuestionCount: 5,
      bonusMode: "buzz",
      bonusSubtractIncorrect: true,
      bonusShowReference: true,
      lightningDurationSec: 90,
      lightningAnswerMode: "buzz",
      lightningRebuzzAfterWrong: true,
      lightningCorrectPoints: 100,
      lightningWrongPoints: -50,
      lightningPassEnabled: true,
      spotlightVerses: []
    },
    bonus: {
      index: 0,
      usedHint: false,
      usedHintIndices: {},
      rotationTeamIndex: 0,
      returnRound: "round2"
    },
    lightning: {
      running: false,
      endAt: null,
      currentPrompt: "",
      currentResponse: "",
      currentPoints: 0,
      streakByTeam: {},
      activeTeamId: null
    },
    shoutoutTeamId: null,
    hypePulseNonce: 0,
    spotlightVerse: null,
    freezeTimers: false,
    selectedSettingsTab: "core",
    mappingMode: "auto"
  };
}

function isDailyDoubleClue(state: LiveGameState): boolean {
  if (!state.currentClue) return false;
  const { round, categoryIndex, clueIndex } = state.currentClue;
  return Boolean(state.dailyDoubleClues[`${round}-${categoryIndex}-${clueIndex}`]);
}

function bonusPool(state: LiveGameState) {
  return state.pack.rounds.bonusScripture ?? [];
}

function nextLightningFromPool(state: LiveGameState): { prompt: string; response: string; points: number } | null {
  const lightningPool = state.pack.rounds.lightningPool ?? [];
  if (lightningPool.length) {
    const idx = Math.floor(Math.random() * lightningPool.length);
    const item = lightningPool[idx]!;
    return { prompt: item.prompt, response: item.response, points: item.points ?? state.youth.lightningCorrectPoints };
  }

  const fromBoard = state.currentRound === "round1" || state.currentRound === "round2"
    ? state.pack.rounds[state.currentRound]
    : [...state.pack.rounds.round1, ...state.pack.rounds.round2];

  const candidates = fromBoard.flatMap((cat, categoryIndex) =>
    cat.clues.map((clue, clueIndex) => ({
      key: `${categoryIndex}-${clueIndex}`,
      clue
    }))
  );
  if (!candidates.length) return null;
  const pick = candidates[Math.floor(Math.random() * candidates.length)]!;
  return {
    prompt: pick.clue.clue,
    response: pick.clue.response,
    points: state.youth.lightningCorrectPoints
  };
}

async function autosave(state: LiveGameState) {
  const saved = await window.desktopApi.saveGame({
    id: state.saveId,
    title: state.theme.gameTitle,
    data: {
      ...state,
      saveId: undefined
    }
  });
  if (!state.saveId && saved?.id) {
    useGameStore.setState({ saveId: saved.id });
  }
}

export const useGameStore = create<GameStore>((set, get) => ({
  ...baseState(),

  hydrateTheme: async () => {
    const theme = await window.desktopApi.loadTheme();
    if (theme) {
      set((state) => ({
        theme: {
          ...state.theme,
          ...theme,
          fontFamily: theme.fontFamily === "manrope" ? "manrope" : "ibm",
          buttonStyle: theme.buttonStyle === "pill" || theme.buttonStyle === "sharp" ? theme.buttonStyle : "rounded",
          labels: { ...defaultLabels, ...(theme.labels || {}) }
        }
      }));
    }
  },

  setTheme: async (updates) => {
    set((state) => {
      const merged = {
        ...state.theme,
        ...updates,
        labels: { ...state.theme.labels, ...(updates.labels ?? {}) }
      };
      applyThemeVars(merged);
      return { theme: merged };
    });
    await window.desktopApi.saveTheme(get().theme);
  },

  setMode: (mode) => set({ mode }),

  setSettingsTab: (tab) => set({ selectedSettingsTab: tab }),

  renameTeam: (teamId, name) => {
    const nextName = name.trim();
    if (!nextName) return;
    set((state) => ({
      pack: {
        ...state.pack,
        settings: {
          ...state.pack.settings,
          teams: state.pack.settings.teams.map((team) =>
            team.id === teamId ? { ...team, name: nextName } : team
          )
        }
      }
    }));
  },

  setYouthNightMode: (enabled) =>
    set((state) => ({
      youth: { ...state.youth, youthNightMode: enabled },
      pack: {
        ...state.pack,
        settings: {
          ...state.pack.settings,
          fun: { youthNightMode: enabled }
        }
      }
    })),

  setHypeLevel: (level) => set((state) => ({ youth: { ...state.youth, hypeLevel: level } })),
  setSoundPack: (pack) => set((state) => ({ youth: { ...state.youth, soundPack: pack } })),
  setMasterVolume: (volume) => set((state) => ({ youth: { ...state.youth, volume: Math.max(0, Math.min(1, volume)) } })),
  setMuteAll: (enabled) => set((state) => ({ youth: { ...state.youth, muteAll: enabled } })),
  setReducedMotion: (enabled) => set((state) => ({ youth: { ...state.youth, reducedMotion: enabled } })),
  setBonusPlacement: (placement) => set((state) => ({ youth: { ...state.youth, bonusPlacement: placement } })),
  setBonusMode: (mode) => set((state) => ({ youth: { ...state.youth, bonusMode: mode } })),
  setBonusQuestionCount: (count) => set((state) => ({ youth: { ...state.youth, bonusQuestionCount: Math.max(5, Math.min(10, Math.floor(count))) } })),
  setBonusSubtractIncorrect: (enabled) => set((state) => ({ youth: { ...state.youth, bonusSubtractIncorrect: enabled } })),
  setBonusShowReference: (enabled) => set((state) => ({ youth: { ...state.youth, bonusShowReference: enabled } })),
  setLightningDurationSec: (seconds) => set((state) => ({ youth: { ...state.youth, lightningDurationSec: Math.max(60, Math.min(180, Math.floor(seconds))) } })),
  setLightningAnswerMode: (mode) => set((state) => ({ youth: { ...state.youth, lightningAnswerMode: mode } })),
  setLightningRebuzzAfterWrong: (enabled) => set((state) => ({ youth: { ...state.youth, lightningRebuzzAfterWrong: enabled } })),
  setLightningCorrectPoints: (points) => set((state) => ({ youth: { ...state.youth, lightningCorrectPoints: Math.max(0, Math.floor(points)) } })),
  setLightningWrongPoints: (points) => set((state) => ({ youth: { ...state.youth, lightningWrongPoints: Math.floor(points) } })),
  setLightningPassEnabled: (enabled) => set((state) => ({ youth: { ...state.youth, lightningPassEnabled: enabled } })),
  setSpotlightVerses: (verses) => set((state) => ({ youth: { ...state.youth, spotlightVerses: verses } })),
  triggerHype: () => set((state) => ({ hypePulseNonce: state.hypePulseNonce + 1 })),
  toggleFreezeTimers: () => set((state) => ({ freezeTimers: !state.freezeTimers })),
  triggerTeamShoutout: (teamId) => set({ shoutoutTeamId: teamId }),
  triggerSpotlightVerse: () => set((state) => {
    const verses = state.youth.spotlightVerses.filter((v) => v.trim());
    if (!verses.length) return { spotlightVerse: null };
    const picked = verses[Math.floor(Math.random() * verses.length)]!;
    return { spotlightVerse: picked };
  }),

  newGameFromPack: (pack) => set(baseState(pack)),

  importFlexiblePack: (input) => {
    const parsed = validatePack(input);
    if (parsed.ok === false) {
      return { ok: false, errors: parsed.errors };
    }

    if ("flatQuestions" in parsed.data) {
      const strict = convertFlatToStrict(parsed.data as FlatGamePack, get().mappingMode);
      set(baseState(strict));
      return { ok: true };
    }

    set(baseState(parsed.data as StrictGamePack));
    return { ok: true };
  },

  listSaves: async () => window.desktopApi.listGames(),

  loadSave: async (id) => {
    const saved = await window.desktopApi.loadGame(id);
    set((state) => ({
      ...state,
      ...(saved.data as LiveGameState),
      saveId: id,
      theme: {
        ...state.theme,
        ...((saved.data as LiveGameState).theme || {})
      }
    }));
  },

  selectClue: (pointer) => {
    const key = `${pointer.round}-${pointer.categoryIndex}-${pointer.clueIndex}`;
    if (get().usedClues[key]) return;

    set({
      currentClue: pointer,
      revealStage: get().dailyDoubleClues[key] ? "dailyDouble" : "clue",
      buzzedTeamId: null,
      attemptedTeams: [],
      buzzWindowEndsAt: null
    });
  },

  nextStage: () => {
    const state = get();
    if (!state.currentClue && state.revealStage !== "finalWager" && state.revealStage !== "finalResponse") return;
    const dailyDouble = isDailyDoubleClue(state);

    if (state.revealStage === "clue") {
      set({
        revealStage: "buzz",
        buzzWindowEndsAt: Date.now() + state.buzzWindowSeconds * 1000,
        buzzedTeamId: dailyDouble ? state.currentPickerTeamId : null
      });
      return;
    }

    if (state.revealStage === "buzz" || state.revealStage === "judged") {
      set({ revealStage: "board", currentClue: null, buzzedTeamId: null, attemptedTeams: [] });
      void autosave(get());
      return;
    }

    if (state.revealStage === "dailyDouble") {
      set({ revealStage: "clue" });
      return;
    }

    if (state.revealStage === "finalWager") {
      set({ revealStage: "finalResponse" });
      return;
    }

    if (state.revealStage === "finalResponse") {
      set({ revealStage: "finalReveal" });
      return;
    }

    if (state.revealStage === "bonusReveal") {
      get().nextBonusQuestion();
      return;
    }
  },

  buzz: (teamId) => {
    const state = get();
    if (state.currentRound === "bonusScripture") {
      if (state.youth.bonusMode !== "buzz") return;
      if (state.revealStage !== "bonusQuestion") return;
      set({ buzzedTeamId: teamId });
      return;
    }
    if (state.currentRound === "lightning") {
      if (state.youth.lightningAnswerMode !== "buzz") return;
      if (state.revealStage !== "lightning") return;
      set({ buzzedTeamId: teamId, lightning: { ...state.lightning, activeTeamId: teamId } });
      return;
    }
    if (state.revealStage !== "buzz") return;
    if (state.buzzWindowEndsAt && Date.now() > state.buzzWindowEndsAt) return;
    if (state.preferences.lockoutAfterIncorrect && state.attemptedTeams.includes(teamId)) return;
    if (isDailyDoubleClue(state) && teamId !== state.currentPickerTeamId) return;

    set({ buzzedTeamId: teamId });
  },

  markCorrect: () => {
    const state = get();
    const pointer = state.currentClue;
    const teamId = state.buzzedTeamId ?? state.currentPickerTeamId;
    if (!pointer) return;

    const clue = state.pack.rounds[pointer.round][pointer.categoryIndex]!.clues[pointer.clueIndex]!;
    const key = `${pointer.round}-${pointer.categoryIndex}-${pointer.clueIndex}`;

    set({
      scores: {
        ...state.scores,
        [teamId]: (state.scores[teamId] ?? 0) + clue.value
      },
      currentPickerTeamId: teamId,
      revealStage: "judged",
      usedClues: {
        ...state.usedClues,
        [key]: true
      }
    });

    void autosave(get());
  },

  markIncorrect: () => {
    const state = get();
    const pointer = state.currentClue;
    const teamId = state.buzzedTeamId ?? state.currentPickerTeamId;
    if (!pointer) return;

    const clue = state.pack.rounds[pointer.round][pointer.categoryIndex]!.clues[pointer.clueIndex]!;
    const attempted = state.attemptedTeams.includes(teamId) ? state.attemptedTeams : [...state.attemptedTeams, teamId];
    const dailyDouble = isDailyDoubleClue(state);
    const canReopen =
      !dailyDouble &&
      state.preferences.reopenAfterIncorrect &&
      (
        !state.preferences.lockoutAfterIncorrect ||
        attempted.length < state.pack.settings.teams.length
      );

    set({
      scores: {
        ...state.scores,
        [teamId]: (state.scores[teamId] ?? 0) - clue.value
      },
      attemptedTeams: attempted,
      buzzedTeamId: null,
      revealStage: canReopen ? "buzz" : "judged",
      buzzWindowEndsAt: canReopen ? Date.now() + state.buzzWindowSeconds * 1000 : null
    });

    void autosave(get());
  },

  markNoAnswer: () => {
    const state = get();
    const pointer = state.currentClue;
    if (!pointer) return;
    const key = `${pointer.round}-${pointer.categoryIndex}-${pointer.clueIndex}`;

    set({
      usedClues: {
        ...state.usedClues,
        [key]: true
      },
      revealStage: "judged"
    });

    void autosave(get());
  },

  setDailyDoubleWager: (amount) => {
    const state = get();
    const teamId = state.currentPickerTeamId;

    const pointer = state.currentClue;
    if (!pointer) return;

    const values = state.pack.rounds[pointer.round].flatMap((category, categoryIndex) =>
      category.clues
        .map((clue, clueIndex) => ({ clue, key: `${pointer.round}-${categoryIndex}-${clueIndex}` }))
        .filter((entry) => !state.usedClues[entry.key])
        .map((entry) => entry.clue.value)
    );

    const highest = values.length ? Math.max(...values) : 0;

    const bounds = dailyDoubleWagerBounds(
      state.scores[teamId] ?? 0,
      highest,
      state.preferences.minDailyDoubleWager,
      state.preferences.dailyDoubleWagerRule
    );

    const clue = state.pack.rounds[pointer.round][pointer.categoryIndex]!.clues[pointer.clueIndex]!;
    const wager = Math.max(bounds.min, Math.min(bounds.max, amount));

    const updatedPack = structuredClone(state.pack);
    updatedPack.rounds[pointer.round][pointer.categoryIndex]!.clues[pointer.clueIndex]!.value = wager;

    set({ pack: updatedPack, revealStage: "clue" });
    void autosave(get());
  },

  setBuzzWindowSeconds: (value) => set({ buzzWindowSeconds: Math.max(1, value) }),

  setFinalResponseSeconds: (value) => set({ finalResponseSeconds: Math.max(5, value) }),

  setMinDailyDoubleWager: (value) =>
    set((state) => ({
      preferences: {
        ...state.preferences,
        minDailyDoubleWager: Math.max(0, Math.floor(value))
      }
    })),

  setDailyDoubleWagerRule: (rule) =>
    set((state) => ({
      preferences: {
        ...state.preferences,
        dailyDoubleWagerRule: rule
      }
    })),

  setReopenAfterIncorrect: (enabled) =>
    set((state) => ({
      preferences: {
        ...state.preferences,
        reopenAfterIncorrect: enabled
      }
    })),

  setLockoutAfterIncorrect: (enabled) =>
    set((state) => ({
      preferences: {
        ...state.preferences,
        lockoutAfterIncorrect: enabled
      }
    })),

  setRound2StarterRule: (rule) =>
    set((state) => ({
      preferences: {
        ...state.preferences,
        round2StarterRule: rule
      }
    })),

  setFinalRequiresPositiveScore: (enabled) =>
    set((state) => ({
      preferences: {
        ...state.preferences,
        finalRequiresPositiveScore: enabled
      }
    })),

  setRevealFinalLowestToHighest: (enabled) =>
    set((state) => ({
      preferences: {
        ...state.preferences,
        revealFinalLowestToHighest: enabled
      }
    })),

  setStrictQuestionForm: (enabled) => {
    set((state) => ({
      pack: {
        ...state.pack,
        settings: {
          ...state.pack.settings,
          strictQuestionForm: enabled
        }
      }
    }));
  },

  setMappingMode: (mode) => set({ mappingMode: mode }),

  setCurrentPicker: (teamId) => set({ currentPickerTeamId: teamId }),

  startBonusRound: () => {
    const state = get();
    if (!bonusPool(state).length) return;
    set({
      currentRound: "bonusScripture",
      revealStage: "bonusQuestion",
      bonus: {
        index: 0,
        usedHint: false,
        usedHintIndices: {},
        rotationTeamIndex: 0,
        returnRound: state.currentRound === "round2" ? "final" : "round2"
      }
    });
  },

  useGraceHint: () => {
    const state = get();
    if (state.currentRound !== "bonusScripture") return;
    if (state.bonus.usedHint) return;
    const idx = state.bonus.index;
    set({
      bonus: {
        ...state.bonus,
        usedHint: true,
        usedHintIndices: {
          ...state.bonus.usedHintIndices,
          [idx]: true
        }
      }
    });
  },

  markBonusCorrect: () => {
    const state = get();
    if (state.currentRound !== "bonusScripture") return;
    const question = bonusPool(state)[state.bonus.index];
    if (!question) return;
    const teamId = state.youth.bonusMode === "rotation"
      ? state.pack.settings.teams[state.bonus.rotationTeamIndex % state.pack.settings.teams.length]?.id
      : (state.buzzedTeamId ?? state.currentPickerTeamId);
    if (!teamId) return;
    const hinted = Boolean(state.bonus.usedHintIndices[state.bonus.index]);
    const base = question.points ?? 200;
    const points = hinted ? Math.floor(base * 0.5) : base;

    set({
      scores: {
        ...state.scores,
        [teamId]: (state.scores[teamId] ?? 0) + points
      },
      revealStage: "bonusReveal",
      currentPickerTeamId: teamId,
      buzzedTeamId: null
    });
    void autosave(get());
  },

  markBonusIncorrect: () => {
    const state = get();
    if (state.currentRound !== "bonusScripture") return;
    const question = bonusPool(state)[state.bonus.index];
    if (!question) return;
    const teamId = state.youth.bonusMode === "rotation"
      ? state.pack.settings.teams[state.bonus.rotationTeamIndex % state.pack.settings.teams.length]?.id
      : (state.buzzedTeamId ?? state.currentPickerTeamId);
    if (!teamId) return;
    const delta = state.youth.bonusSubtractIncorrect ? -(question.points ?? 200) : 0;

    set({
      scores: {
        ...state.scores,
        [teamId]: (state.scores[teamId] ?? 0) + delta
      },
      revealStage: "bonusReveal",
      buzzedTeamId: null
    });
    void autosave(get());
  },

  nextBonusQuestion: () => {
    const state = get();
    const pool = bonusPool(state).slice(0, state.youth.bonusQuestionCount);
    if (state.currentRound !== "bonusScripture") return;
    const next = state.bonus.index + 1;
    if (next >= pool.length) {
      set({ currentRound: state.bonus.returnRound, revealStage: "board", buzzedTeamId: null });
      return;
    }
    set({
      revealStage: "bonusQuestion",
      buzzedTeamId: null,
      bonus: {
        ...state.bonus,
        index: next,
        rotationTeamIndex: (state.bonus.rotationTeamIndex + 1) % state.pack.settings.teams.length
      }
    });
  },

  skipBonusRound: () => {
    const state = get();
    set({ currentRound: state.bonus.returnRound, revealStage: "board", buzzedTeamId: null });
  },

  startLightningRound: () => {
    const state = get();
    const next = nextLightningFromPool(state);
    if (!next) return;
    set({
      currentRound: "lightning",
      revealStage: "lightning",
      lightning: {
        ...state.lightning,
        running: true,
        endAt: Date.now() + state.youth.lightningDurationSec * 1000,
        currentPrompt: next.prompt,
        currentResponse: next.response,
        currentPoints: next.points,
        activeTeamId: state.pack.settings.teams[0]?.id ?? null
      }
    });
  },

  nextLightningQuestion: () => {
    const state = get();
    if (state.currentRound !== "lightning") return;
    const next = nextLightningFromPool(state);
    if (!next) return;
    set({
      lightning: {
        ...state.lightning,
        currentPrompt: next.prompt,
        currentResponse: next.response,
        currentPoints: next.points
      },
      buzzedTeamId: null
    });
  },

  setLightningActiveTeam: (teamId) => set((state) => ({ lightning: { ...state.lightning, activeTeamId: teamId } })),

  markLightningCorrect: (teamId) => {
    const state = get();
    if (state.currentRound !== "lightning") return;
    const active = teamId ?? state.buzzedTeamId ?? state.lightning.activeTeamId ?? state.currentPickerTeamId;
    const streak = (state.lightning.streakByTeam[active] ?? 0) + 1;
    const multiplier = streak >= 5 ? 2 : streak >= 3 ? 1.5 : 1;
    const gain = Math.floor(state.youth.lightningCorrectPoints * multiplier);

    set({
      scores: {
        ...state.scores,
        [active]: (state.scores[active] ?? 0) + gain
      },
      lightning: {
        ...state.lightning,
        streakByTeam: {
          ...state.lightning.streakByTeam,
          [active]: streak
        }
      },
      currentPickerTeamId: active
    });
    get().nextLightningQuestion();
  },

  markLightningWrong: (teamId) => {
    const state = get();
    if (state.currentRound !== "lightning") return;
    const active = teamId ?? state.buzzedTeamId ?? state.lightning.activeTeamId ?? state.currentPickerTeamId;
    const penalty = state.youth.lightningWrongPoints;
    set({
      scores: {
        ...state.scores,
        [active]: (state.scores[active] ?? 0) + penalty
      },
      lightning: {
        ...state.lightning,
        streakByTeam: {
          ...state.lightning.streakByTeam,
          [active]: 0
        }
      },
      buzzedTeamId: null
    });
    if (!state.youth.lightningRebuzzAfterWrong) {
      get().nextLightningQuestion();
    }
  },

  passLightningQuestion: () => {
    const state = get();
    if (!state.youth.lightningPassEnabled) return;
    if (state.currentRound !== "lightning") return;
    get().nextLightningQuestion();
  },

  endLightningRound: () => {
    set((state) => ({
      currentRound: "final",
      revealStage: "board",
      lightning: {
        ...state.lightning,
        running: false,
        endAt: null
      }
    }));
  },

  startRound2: () => {
    const state = get();
    if (state.youth.youthNightMode && (state.youth.bonusPlacement === "afterRound1" || state.youth.bonusPlacement === "both")) {
      get().startBonusRound();
      return;
    }
    const lowest = getLowestScoreTeam(
      teamIds(state.pack).map((teamId) => ({ teamId, score: state.scores[teamId] ?? 0 }))
    );

    const starter =
      state.preferences.round2StarterRule === "lowestScore" && lowest
        ? lowest
        : state.currentPickerTeamId;

    set({ currentRound: "round2", currentPickerTeamId: starter, revealStage: "board", currentClue: null });
  },

  startFinalRound: () => {
    const state = get();
    if (state.youth.youthNightMode && (state.youth.bonusPlacement === "afterRound2" || state.youth.bonusPlacement === "both")) {
      get().startBonusRound();
      return;
    }
    const entries = state.pack.settings.teams
      .filter((team) => !state.preferences.finalRequiresPositiveScore || (state.scores[team.id] ?? 0) > 0)
      .map((team) => ({
        teamId: team.id,
        wager: 0,
        response: "",
        correct: null
      }));

    set({ currentRound: "final", revealStage: "finalWager", finalEntries: entries });
  },

  setFinalWager: (teamId, wager) => {
    const state = get();
    const bounds = finalWagerBounds(state.scores[teamId] ?? 0);

    set({
      finalEntries: state.finalEntries.map((entry) =>
        entry.teamId === teamId ? { ...entry, wager: Math.max(bounds.min, Math.min(bounds.max, wager)) } : entry
      )
    });
  },

  setFinalResponse: (teamId, response) => {
    const strict = get().pack.settings.strictQuestionForm;
    if (strict && response.trim() && !isQuestionForm(response)) {
      return;
    }

    set((state) => ({
      finalEntries: state.finalEntries.map((entry) => (entry.teamId === teamId ? { ...entry, response } : entry))
    }));
  },

  markFinalCorrectness: (teamId, correct) => {
    set((state) => ({
      finalEntries: state.finalEntries.map((entry) => (entry.teamId === teamId ? { ...entry, correct } : entry))
    }));
  },

  applyFinalScores: () => {
    const state = get();
    const nextScores = { ...state.scores };

    state.finalEntries.forEach((entry) => {
      if (entry.correct == null) return;
      nextScores[entry.teamId] = (nextScores[entry.teamId] ?? 0) + (entry.correct ? entry.wager : -entry.wager);
    });

    set({ scores: nextScores, revealStage: "board" });
    void autosave(get());
  },

  moveClue: (round, from, to) => {
    if (from.round !== round || to.round !== round) return;
    set((state) => {
      const next = structuredClone(state.pack);
      const source = next.rounds[round][from.categoryIndex]!.clues[from.clueIndex]!;
      const target = next.rounds[round][to.categoryIndex]!.clues[to.clueIndex]!;
      next.rounds[round][from.categoryIndex]!.clues[from.clueIndex] = target;
      next.rounds[round][to.categoryIndex]!.clues[to.clueIndex] = source;
      return { pack: next };
    });
  },

  updateClueText: (round, categoryIndex, clueIndex, clue, response) => {
    set((state) => {
      const next = structuredClone(state.pack);
      next.rounds[round][categoryIndex]!.clues[clueIndex]!.clue = clue;
      next.rounds[round][categoryIndex]!.clues[clueIndex]!.response = response;
      return { pack: next };
    });
  }
}));

export function applyThemeVars(theme: ThemeConfig) {
  const root = document.documentElement;
  root.style.setProperty("--qb-primary", theme.primary);
  root.style.setProperty("--qb-secondary", theme.secondary);
  root.style.setProperty("--qb-accent", theme.accent);
  root.style.setProperty("--qb-bg-1", theme.bg1);
  root.style.setProperty("--qb-bg-2", theme.bg2);
  root.style.setProperty("--qb-bg-3", theme.bg3);
  root.style.setProperty("--qb-font", theme.fontFamily === "manrope" ? "\"Manrope\", sans-serif" : "\"IBM Plex Sans\", sans-serif");
  const radius = theme.buttonStyle === "pill" ? "9999px" : theme.buttonStyle === "sharp" ? "4px" : "14px";
  root.style.setProperty("--qb-radius", radius);
  root.classList.toggle("high-contrast", theme.highContrast);
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  root.classList.toggle("reduced-motion", reduceMotion);
}

export function strictQuestionError(enabled: boolean, response: string): string | null {
  if (!enabled) return null;
  if (!response.trim()) return null;
  return isQuestionForm(response) ? null : "Strict mode: response must be phrased like a question.";
}

