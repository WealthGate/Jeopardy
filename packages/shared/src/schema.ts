import { z } from "zod";

const TeamSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1)
});

const DateTimeSchema = z.string().datetime({ offset: true });

const RoundSettingsSchema = z.object({
  categories: z.number().int().min(3).max(8),
  rows: z.number().int().min(3).max(6),
  values: z.array(z.number().int().min(1)).min(3).max(6),
  dailyDoubles: z.number().int().min(0).max(4)
}).superRefine((value, ctx) => {
  if (value.values.length !== value.rows) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "values length must match rows",
      path: ["values"]
    });
  }
});

const ClueSchema = z.object({
  value: z.number().int().min(1),
  clue: z.string().min(1),
  response: z.string().min(1),
  notes: z.string().optional().default(""),
  media: z.string().nullable().optional().default(null)
});

const CategorySchema = z.object({
  category: z.string().min(1),
  clues: z.array(ClueSchema).min(3).max(6)
});

const FinalSchema = z.object({
  category: z.string().min(1),
  clue: z.string().min(1),
  response: z.string().min(1),
  notes: z.string().optional().default("")
});

const MediaSchema = z.object({
  type: z.enum(["image", "audio", "video"]),
  path: z.string().min(1)
});

const BonusScriptureQuestionSchema = z.object({
  prompt: z.string().min(1),
  response: z.string().min(1),
  reference: z.string().min(1).optional().default(""),
  points: z.number().int().min(0).default(200),
  type: z.enum(["finishVerse", "reference", "theme"]).default("reference"),
  media: MediaSchema.optional()
});

const LightningQuestionSchema = z.object({
  prompt: z.string().min(1),
  response: z.string().min(1),
  points: z.number().int().min(0).default(100),
  media: MediaSchema.optional()
});

const FunSettingsSchema = z.object({
  youthNightMode: z.boolean().default(false)
}).default({ youthNightMode: false });

export const StrictPackSchema = z.object({
  meta: z.object({
    title: z.string().min(1).default("Quiz Board"),
    organization: z.string().optional().default(""),
    logoPath: z.string().nullable().optional().default(null),
    rulesPreset: z.string().default("standard"),
    createdAt: DateTimeSchema
  }),
  settings: z.object({
    teams: z.array(TeamSchema).min(2).max(6),
    round1: RoundSettingsSchema,
    round2: RoundSettingsSchema,
    final: z.object({
      enabled: z.boolean().default(true)
    }),
    strictQuestionForm: z.boolean().default(false),
    fun: FunSettingsSchema
  }),
  rounds: z.object({
    round1: z.array(CategorySchema),
    round2: z.array(CategorySchema),
    final: FinalSchema,
    bonusScripture: z.array(BonusScriptureQuestionSchema).optional().default([]),
    lightningPool: z.array(LightningQuestionSchema).optional().default([])
  })
}).superRefine((pack, ctx) => {
  if (pack.rounds.round1.length !== pack.settings.round1.categories) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "round1 category count does not match settings.round1.categories",
      path: ["rounds", "round1"]
    });
  }
  if (pack.rounds.round2.length !== pack.settings.round2.categories) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "round2 category count does not match settings.round2.categories",
      path: ["rounds", "round2"]
    });
  }

  for (const [roundKey, categories, config] of [
    ["round1", pack.rounds.round1, pack.settings.round1] as const,
    ["round2", pack.rounds.round2, pack.settings.round2] as const
  ]) {
    categories.forEach((cat, catIdx) => {
      if (cat.clues.length !== config.rows) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${roundKey} category ${cat.category} must have ${config.rows} clues`,
          path: ["rounds", roundKey, catIdx, "clues"]
        });
      }
      cat.clues.forEach((clue, clueIdx) => {
        const expectedValue = config.values[clueIdx];
        if (clue.value !== expectedValue) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `clue value ${clue.value} does not match expected value ${expectedValue}`,
            path: ["rounds", roundKey, catIdx, "clues", clueIdx, "value"]
          });
        }
      });
    });
  }
});

const FlatQuestionSchema = z.object({
  question: z.string().min(1),
  answer: z.string().min(1),
  category: z.string().optional(),
  notes: z.string().optional(),
  media: z.string().nullable().optional()
});

export const FlatPackSchema = z.object({
  meta: z.object({
    title: z.string().min(1).default("Quiz Board"),
    organization: z.string().optional().default(""),
    logoPath: z.string().nullable().optional().default(null),
    rulesPreset: z.string().default("standard"),
    createdAt: DateTimeSchema
  }),
  settings: z.object({
    teams: z.array(TeamSchema).min(2).max(6),
    round1: RoundSettingsSchema,
    round2: RoundSettingsSchema,
    final: z.object({
      enabled: z.boolean().default(true)
    }),
    strictQuestionForm: z.boolean().default(false),
    fun: FunSettingsSchema
  }),
  flatQuestions: z.array(FlatQuestionSchema).min(1),
  final: FinalSchema.optional(),
  bonusScripture: z.array(BonusScriptureQuestionSchema).optional().default([]),
  lightningPool: z.array(LightningQuestionSchema).optional().default([])
});

export const GamePackSchema = z.union([StrictPackSchema, FlatPackSchema]);

export type StrictGamePack = z.infer<typeof StrictPackSchema>;
export type FlatGamePack = z.infer<typeof FlatPackSchema>;
export type GamePack = z.infer<typeof GamePackSchema>;

export function formatZodError(error: z.ZodError): string[] {
  return error.issues.map((issue) => {
    const field = issue.path.length ? issue.path.join(".") : "root";
    return `${field}: ${issue.message}`;
  });
}

export function validatePack(input: unknown): { ok: true; data: GamePack } | { ok: false; errors: string[] } {
  const parsed = GamePackSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, errors: formatZodError(parsed.error) };
  }
  return { ok: true, data: parsed.data };
}

