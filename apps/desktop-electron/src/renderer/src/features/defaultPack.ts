import type { StrictGamePack } from "@shared/schema";

export const defaultPack: StrictGamePack = {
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
  rounds: {
    round1: Array.from({ length: 6 }, (_, categoryIndex) => ({
      category: `Category ${categoryIndex + 1}`,
      clues: [200, 400, 600, 800, 1000].map((value) => ({
        value,
        clue: `Sample clue ${categoryIndex + 1}-${value}`,
        response: `What is sample ${categoryIndex + 1}-${value}?`,
        notes: "",
        media: null
      }))
    })),
    round2: Array.from({ length: 6 }, (_, categoryIndex) => ({
      category: `Double ${categoryIndex + 1}`,
      clues: [400, 800, 1200, 1600, 2000].map((value) => ({
        value,
        clue: `Double sample clue ${categoryIndex + 1}-${value}`,
        response: `What is double sample ${categoryIndex + 1}-${value}?`,
        notes: "",
        media: null
      }))
    })),
    final: {
      category: "Final",
      clue: "This city is known as the city of seven hills.",
      response: "What is Rome?",
      notes: ""
    },
    bonusScripture: [
      {
        prompt: "For God so loved the world that He gave His one and only Son, that whoever believes in Him shall not perish but _____.",
        response: "have eternal life",
        reference: "John 3:16",
        points: 200,
        type: "finishVerse"
      }
    ],
    lightningPool: []
  }
};

