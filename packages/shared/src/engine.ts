import type { FlatGamePack, StrictGamePack } from "./schema";

export type TeamScore = {
  teamId: string;
  score: number;
};

export type WagerRule = "playerOrHighest" | "playerOnly" | "highestOnly";

export type GamePreferences = {
  minDailyDoubleWager: number;
  dailyDoubleWagerRule: WagerRule;
  reopenAfterIncorrect: boolean;
  lockoutAfterIncorrect: boolean;
  round2StarterRule: "lowestScore" | "previousPicker" | "hostChoice";
  finalRequiresPositiveScore: boolean;
  revealFinalLowestToHighest: boolean;
};

export const defaultPreferences: GamePreferences = {
  minDailyDoubleWager: 5,
  dailyDoubleWagerRule: "playerOrHighest",
  reopenAfterIncorrect: true,
  lockoutAfterIncorrect: true,
  round2StarterRule: "lowestScore",
  finalRequiresPositiveScore: true,
  revealFinalLowestToHighest: true
};

export function isQuestionForm(text: string): boolean {
  const normalized = text.trim().toLowerCase();
  if (!normalized) return false;
  const starts = [
    "what is",
    "what are",
    "who is",
    "who are",
    "where is",
    "where are",
    "when is",
    "when are",
    "why is",
    "why are",
    "how is",
    "how are",
    "is it",
    "are they",
    "could it be",
    "would it be"
  ];

  return starts.some((prefix) => normalized.startsWith(prefix));
}

export function dailyDoubleWagerBounds(
  score: number,
  highestValueRemaining: number,
  minWager: number,
  rule: WagerRule
): { min: number; max: number } {
  const safeScore = Math.max(0, score);
  const safeHighest = Math.max(0, highestValueRemaining);

  let max = safeScore;
  if (rule === "playerOrHighest") {
    max = Math.max(safeScore, safeHighest);
  }
  if (rule === "highestOnly") {
    max = safeHighest;
  }

  return {
    min: Math.max(0, minWager),
    max: Math.max(Math.max(0, minWager), max)
  };
}

export function finalWagerBounds(score: number): { min: number; max: number } {
  return { min: 0, max: Math.max(0, score) };
}

export function normalizeForMatch(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/^what\s+is\s+|^what\s+are\s+|^who\s+is\s+|^who\s+are\s+|^where\s+is\s+|^where\s+are\s+|^when\s+is\s+|^when\s+are\s+|^is\s+it\s+/g, "")
    .replace(/[?.,!"']/g, "")
    .replace(/\s+/g, " ");
}

export function isResponseCorrect(expected: string, response: string): boolean {
  return normalizeForMatch(expected) === normalizeForMatch(response);
}

export function getLowestScoreTeam(teamScores: TeamScore[]): string | null {
  if (!teamScores.length) return null;
  const sorted = [...teamScores].sort((a, b) => a.score - b.score);
  return sorted[0]?.teamId ?? null;
}

export function chunk<T>(items: T[], size: number): T[][] {
  const output: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    output.push(items.slice(i, i + size));
  }
  return output;
}

export function shuffle<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j]!, copy[i]!];
  }
  return copy;
}

export function generateStrictPackFromFlat(flat: FlatGamePack, mode: "auto" | "category"): StrictGamePack {
  const { settings } = flat;
  const questions = shuffle(flat.flatQuestions);

  const round1Slots = settings.round1.categories * settings.round1.rows;
  const round2Slots = settings.round2.categories * settings.round2.rows;
  const needed = round1Slots + round2Slots;

  const padded = [...questions];
  while (padded.length < needed) {
    padded.push({
      question: "Placeholder clue",
      answer: "Placeholder response",
      category: "General",
      notes: "Generated placeholder because question list was too short.",
      media: null
    });
  }

  const selected = padded.slice(0, needed);

  const toRound = (startIdx: number, categories: number, rows: number, values: number[]) => {
    const result: StrictGamePack["rounds"]["round1"] = [];

    if (mode === "category") {
      const byCategory = new Map<string, typeof selected>();
      selected.forEach((entry, idx) => {
        if (idx < startIdx || idx >= startIdx + categories * rows) return;
        const key = entry.category?.trim() || "General";
        const bucket = byCategory.get(key) ?? [];
        bucket.push(entry);
        byCategory.set(key, bucket);
      });

      const labels = [...byCategory.keys()];
      for (let categoryIndex = 0; categoryIndex < categories; categoryIndex += 1) {
        const categoryName = labels[categoryIndex] ?? `Category ${categoryIndex + 1}`;
        const entries = byCategory.get(categoryName) ?? [];
        const clues = Array.from({ length: rows }, (_, rowIndex) => {
          const item = entries[rowIndex] ?? {
            question: "Placeholder clue",
            answer: "Placeholder response",
            notes: "",
            media: null
          };
          return {
            value: values[rowIndex] ?? values[values.length - 1] ?? 200,
            clue: item.question,
            response: item.answer,
            notes: item.notes ?? "",
            media: item.media ?? null
          };
        });
        result.push({ category: categoryName, clues });
      }
      return result;
    }

    const grouped = chunk(selected.slice(startIdx, startIdx + categories * rows), rows);
    grouped.forEach((group, categoryIndex) => {
      const clues = Array.from({ length: rows }, (_, rowIndex) => {
        const item = group[rowIndex] ?? {
          question: "Placeholder clue",
          answer: "Placeholder response",
          notes: "",
          media: null
        };
        return {
          value: values[rowIndex] ?? values[values.length - 1] ?? 200,
          clue: item.question,
          response: item.answer,
          notes: item.notes ?? "",
          media: item.media ?? null
        };
      });

      result.push({
        category: group[0]?.category || `Category ${categoryIndex + 1}`,
        clues
      });
    });
    return result;
  };

  const round1 = toRound(0, settings.round1.categories, settings.round1.rows, settings.round1.values);
  const round2 = toRound(round1Slots, settings.round2.categories, settings.round2.rows, settings.round2.values);

  return {
    meta: flat.meta,
    settings: {
      ...flat.settings,
      fun: {
        youthNightMode: flat.settings.fun?.youthNightMode ?? false
      }
    },
    rounds: {
      round1,
      round2,
      final: flat.final ?? {
        category: "Final Round",
        clue: "This central figure appears in all four Gospels.",
        response: "Who is Jesus?",
        notes: ""
      },
      bonusScripture: flat.bonusScripture ?? [],
      lightningPool: flat.lightningPool ?? []
    }
  };
}

