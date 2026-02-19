import { FlatPackSchema, StrictPackSchema, type FlatGamePack, type GamePack, type StrictGamePack } from "./schema";
import { generateStrictPackFromFlat } from "./engine";

export type MappingMode = "auto" | "category";

export function parseJsonPack(jsonText: string): GamePack {
  const parsed = JSON.parse(jsonText);
  const strictTry = StrictPackSchema.safeParse(parsed);
  if (strictTry.success) return strictTry.data;

  const flatTry = FlatPackSchema.safeParse(parsed);
  if (flatTry.success) return flatTry.data;

  throw strictTry.error;
}

export function convertFlatToStrict(flat: FlatGamePack, mappingMode: MappingMode): StrictGamePack {
  return generateStrictPackFromFlat(flat, mappingMode === "category" ? "category" : "auto");
}

export type CsvQuestionRow = {
  question: string;
  answer: string;
  category?: string;
  notes?: string;
  media?: string | null;
};

export function parseCsv(csvText: string): CsvQuestionRow[] {
  const normalizedCsv = csvText.replace(/^\uFEFF/, "");
  const lines = normalizedCsv
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  if (!lines.length) return [];

  const normalizeHeader = (value: string) => value.toLowerCase().replace(/[\s_-]+/g, "");
  const headers = splitCsvLine(lines[0]!).map(normalizeHeader);
  const findHeader = (...candidates: string[]) => headers.findIndex((h) => candidates.includes(h));
  let qIdx = findHeader("question", "clue", "prompt", "q");
  let aIdx = findHeader("answer", "response", "a");
  let cIdx = findHeader("category", "cat", "topic", "column");
  let nIdx = findHeader("notes", "note", "comments", "comment", "hint");
  let mIdx = findHeader("media", "url", "link", "image", "audio", "video");
  let dataLines = lines.slice(1);

  if (qIdx < 0 || aIdx < 0) {
    const firstCols = splitCsvLine(lines[0]!);
    if (firstCols.length >= 2) {
      qIdx = 0;
      aIdx = 1;
      cIdx = 2;
      nIdx = 3;
      mIdx = 4;
      dataLines = lines;
    } else {
      throw new Error("CSV must include question/clue and answer/response columns.");
    }
  }

  return dataLines.map((line, rowIndex) => {
    const cols = splitCsvLine(line);
    const question = cols[qIdx]?.trim();
    const answer = cols[aIdx]?.trim();

    if (!question || !answer) {
      throw new Error(`Row ${rowIndex + 2}: question/clue and answer/response are required.`);
    }

    return {
      question,
      answer,
      category: cIdx >= 0 ? cols[cIdx]?.trim() : undefined,
      notes: nIdx >= 0 ? cols[nIdx]?.trim() : undefined,
      media: mIdx >= 0 ? cols[mIdx]?.trim() || null : null
    };
  });
}

function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const char = line[i]!;
    if (char === '"') {
      const next = line[i + 1];
      if (inQuotes && next === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }

    if (char === "," && !inQuotes) {
      out.push(current);
      current = "";
      continue;
    }

    current += char;
  }

  out.push(current);
  return out;
}

export function csvRowsToFlatPack(rows: CsvQuestionRow[]): FlatGamePack {
  return {
    meta: {
      title: "Quiz Board",
      organization: "",
      logoPath: null,
      rulesPreset: "standard",
      createdAt: new Date().toISOString()
    },
    settings: {
      teams: [
        { id: "t1", name: "Team 1" },
        { id: "t2", name: "Team 2" },
        { id: "t3", name: "Team 3" }
      ],
      round1: { categories: 6, rows: 5, values: [200, 400, 600, 800, 1000], dailyDoubles: 1 },
      round2: { categories: 6, rows: 5, values: [400, 800, 1200, 1600, 2000], dailyDoubles: 2 },
      final: { enabled: true },
      strictQuestionForm: false,
      fun: { youthNightMode: false }
    },
    flatQuestions: rows,
    bonusScripture: [],
    lightningPool: []
  };
}

