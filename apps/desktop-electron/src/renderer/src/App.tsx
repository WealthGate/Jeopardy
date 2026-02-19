import { useEffect, useState } from "react";
import { Dialog } from "@headlessui/react";
import { AnimatePresence, motion } from "framer-motion";
import { useShallow } from "zustand/react/shallow";
import { dailyDoubleWagerBounds, finalWagerBounds } from "@shared/engine";
import { csvRowsToFlatPack, parseCsv } from "@shared/importers";
import { useGameStore, applyThemeVars, strictQuestionError } from "./features/gameStore";
import { playTone } from "./features/audio";
import { renderSafeMarkdown } from "./features/markdown";
import type { LiveGameState, SettingsTab } from "./features/types";

const viewParam = new URLSearchParams(window.location.search).get("view");
const isPresentationView = viewParam === "presentation";

function extractLiveStateSnapshot(state: ReturnType<typeof useGameStore.getState>): LiveGameState {
  return Object.fromEntries(Object.entries(state).filter(([, value]) => typeof value !== "function")) as LiveGameState;
}

function TeamScoreStrip() {
  const { pack, scores, currentPickerTeamId, youth, theme } = useGameStore(useShallow((s) => ({
    pack: s.pack,
    scores: s.scores,
    currentPickerTeamId: s.currentPickerTeamId,
    youth: s.youth,
    theme: s.theme
  })));
  const [displayed, setDisplayed] = useState(scores);

  useEffect(() => {
    const id = window.setInterval(() => {
      setDisplayed((prev) => {
        let changed = false;
        const next = { ...prev };
        for (const key of Object.keys(scores)) {
          const cur = prev[key] ?? 0;
          const target = scores[key] ?? 0;
          if (cur !== target) {
            changed = true;
            const step = Math.sign(target - cur) * Math.max(1, Math.ceil(Math.abs(target - cur) / 8));
            const cand = cur + step;
            next[key] = target > cur ? Math.min(cand, target) : Math.max(cand, target);
          }
        }
        return changed ? next : prev;
      });
    }, 35);
    return () => window.clearInterval(id);
  }, [scores]);

  return (
    <div className="fixed bottom-3 left-3 right-3 z-50 grid gap-2 md:grid-cols-3 xl:grid-cols-6">
      {pack.settings.teams.map((team) => {
        const active = team.id === currentPickerTeamId;
        return (
          <div key={team.id} className={`rounded-lg border px-3 py-2 ${active ? "shadow-[0_0_22px_rgba(255,255,255,0.35)]" : ""}`} style={{ borderColor: active ? theme.secondary : "rgba(255,255,255,0.2)", background: "rgba(10,16,32,0.45)" }}>
            <div className="truncate text-sm font-semibold">{team.name}</div>
            <div className="text-sm text-slate-100">{theme.labels.score}: ${displayed[team.id] ?? 0}</div>
          </div>
        );
      })}
    </div>
  );
}

function BoardGrid() {
  const { pack, currentRound, usedClues, selectClue, theme, mode } = useGameStore(useShallow((s) => ({
    pack: s.pack,
    currentRound: s.currentRound,
    usedClues: s.usedClues,
    selectClue: s.selectClue,
    theme: s.theme,
    mode: s.mode
  })));

  if (currentRound === "final" || currentRound === "bonusScripture" || currentRound === "lightning") return null;
  const round = pack.rounds[currentRound];

  return (
    <div className="panel h-full p-4 md:p-5">
      <div className="mb-4 grid gap-3" style={{ gridTemplateColumns: `repeat(${round.length}, minmax(0, 1fr))` }}>
        {round.map((cat, idx) => <div key={cat.category + idx} className="tile px-2 py-3 text-center font-display text-sm md:text-base uppercase tracking-wide">{cat.category}</div>)}
      </div>
      <div className="grid gap-3" style={{ gridTemplateColumns: `repeat(${round.length}, minmax(0, 1fr))` }}>
        {round.map((cat, catIndex) => (
          <div key={`col-${catIndex}`} className="grid gap-3">
            {cat.clues.map((clue, clueIndex) => {
              const key = `${currentRound}-${catIndex}-${clueIndex}`;
              const used = Boolean(usedClues[key]);
              return (
                <motion.button key={key} type="button" whileHover={{ scale: 1.03 }} whileTap={{ scale: 0.98 }} disabled={used || mode === "display"} onClick={() => selectClue({ round: currentRound, categoryIndex: catIndex, clueIndex })} className="tile min-h-20 px-2 py-3 text-xl md:text-2xl font-display font-bold disabled:opacity-35 disabled:cursor-not-allowed" style={{ color: theme.secondary }}>
                  {used ? "" : `$${clue.value}`}
                </motion.button>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
function ClueModal() {
  const { pack, currentClue, revealStage, nextStage, buzz, buzzedTeamId, setDailyDoubleWager, currentPickerTeamId, scores, markCorrect, markIncorrect, markNoAnswer, attemptedTeams, buzzWindowEndsAt, buzzWindowSeconds, dailyDoubleClues, preferences, sound, youth, theme } = useGameStore(useShallow((s) => ({ pack: s.pack, currentClue: s.currentClue, revealStage: s.revealStage, nextStage: s.nextStage, buzz: s.buzz, buzzedTeamId: s.buzzedTeamId, setDailyDoubleWager: s.setDailyDoubleWager, currentPickerTeamId: s.currentPickerTeamId, scores: s.scores, markCorrect: s.markCorrect, markIncorrect: s.markIncorrect, markNoAnswer: s.markNoAnswer, attemptedTeams: s.attemptedTeams, buzzWindowEndsAt: s.buzzWindowEndsAt, buzzWindowSeconds: s.buzzWindowSeconds, dailyDoubleClues: s.dailyDoubleClues, preferences: s.preferences, sound: s.sound, youth: s.youth, theme: s.theme })));
  const [remaining, setRemaining] = useState(0);
  const [dailyWager, setDailyWager] = useState("500");

  useEffect(() => {
    if (!buzzWindowEndsAt || revealStage !== "buzz" || useGameStore.getState().freezeTimers) return;
    const id = window.setInterval(() => {
      if (useGameStore.getState().freezeTimers) return;
      const seconds = Math.max(0, Math.ceil((buzzWindowEndsAt - Date.now()) / 1000));
      setRemaining(seconds);
      if (seconds === 0) playTone("timeup", { enabled: sound.timeUp, pack: youth.soundPack, muteAll: youth.muteAll, volume: youth.volume });
    }, 180);
    return () => window.clearInterval(id);
  }, [buzzWindowEndsAt, revealStage, sound.timeUp, youth.soundPack, youth.muteAll, youth.volume]);

  if (!currentClue) return null;
  const clue = pack.rounds[currentClue.round][currentClue.categoryIndex]!.clues[currentClue.clueIndex]!;
  const key = `${currentClue.round}-${currentClue.categoryIndex}-${currentClue.clueIndex}`;
  const dailyDoubleActive = Boolean(dailyDoubleClues[key]);
  const pickerName = pack.settings.teams.find((t) => t.id === currentPickerTeamId)?.name ?? "Selecting team";
  const highestRemaining = Math.max(...pack.rounds[currentClue.round].flatMap((category) => category.clues.map((item) => item.value)));
  const bounds = dailyDoubleWagerBounds(scores[currentPickerTeamId] ?? 0, highestRemaining, preferences.minDailyDoubleWager, preferences.dailyDoubleWagerRule);

  return (
    <Dialog open={revealStage !== "board" && !revealStage.startsWith("final") && !revealStage.startsWith("bonus") && revealStage !== "lightning"} onClose={() => undefined} className="relative z-20">
      <div className="fixed inset-0 bg-black/55 backdrop-blur-sm" />
      <div className="fixed inset-0 flex items-center justify-center p-4">
        <Dialog.Panel className="panel w-full max-w-5xl p-6 md:p-10">
          {revealStage === "dailyDouble" ? (
            <div>
              <h2 className="font-display text-4xl md:text-6xl font-bold" style={{ color: theme.secondary }}>{theme.labels.dailyDouble}</h2>
              <p className="mt-2 text-lg text-slate-100">{pickerName} wagers now.</p>
              {!isPresentationView && <div className="mt-5 flex items-center gap-3">
                <input value={dailyWager} onChange={(e) => setDailyWager(e.target.value)} type="number" min={bounds.min} max={bounds.max} className="rounded-xl border border-slate-400/50 bg-slate-900/65 px-3 py-2 text-xl" />
                <button type="button" onClick={() => setDailyDoubleWager(Number(dailyWager || bounds.min))} className="rounded-xl px-4 py-2 font-semibold text-slate-900" style={{ background: theme.secondary }}>Confirm Wager</button>
              </div>}
            </div>
          ) : (
            <div>
              <div className="text-sm uppercase tracking-wide text-slate-300">{pack.rounds[currentClue.round][currentClue.categoryIndex]!.category}</div>
              <div className="mt-3 min-h-44 text-3xl md:text-5xl font-display leading-snug" dangerouslySetInnerHTML={{ __html: renderSafeMarkdown(clue.clue) }} />
              {revealStage === "clue" && !isPresentationView && <button type="button" className="mt-8 rounded-xl px-5 py-3 text-xl font-semibold text-slate-900" style={{ background: theme.accent }} onClick={nextStage}>Open Buzz ({buzzWindowSeconds}s)</button>}
              {revealStage === "buzz" && (
                <div className="mt-8">
                  <div className="mb-4 text-2xl">{theme.labels.buzz} Window: {remaining}s</div>
                  {dailyDoubleActive ? <div className="rounded-xl border border-slate-100/20 bg-slate-900/50 p-4 text-lg">Only {pickerName} may answer this Daily Double.</div> : !isPresentationView && (
                    <div className="grid grid-cols-3 gap-3">{pack.settings.teams.map((team, idx) => <button key={team.id} type="button" onClick={() => buzz(team.id)} disabled={preferences.lockoutAfterIncorrect && attemptedTeams.includes(team.id)} className="rounded-xl border border-slate-100/20 bg-slate-900/50 p-4 text-lg disabled:opacity-35">{idx + 1}. {team.name}</button>)}</div>
                  )}
                  <div className="mt-5 text-lg text-slate-100">Active: {pack.settings.teams.find((team) => team.id === buzzedTeamId)?.name ?? (dailyDoubleActive ? pickerName : "None")}</div>
                  {!isPresentationView && <div className="mt-4 flex flex-wrap gap-3">
                    <button type="button" onClick={() => { markCorrect(); playTone("correct", { enabled: sound.correct, pack: youth.soundPack, muteAll: youth.muteAll, volume: youth.volume }); }} className="rounded-xl bg-emerald-500 px-4 py-2 font-semibold text-slate-950">C Correct</button>
                    <button type="button" onClick={() => { markIncorrect(); playTone("wrong", { enabled: sound.wrong, pack: youth.soundPack, muteAll: youth.muteAll, volume: youth.volume }); }} className="rounded-xl bg-rose-500 px-4 py-2 font-semibold text-white">I Incorrect</button>
                    <button type="button" onClick={markNoAnswer} className="rounded-xl border border-slate-300/40 px-4 py-2">N No Answer</button>
                  </div>}
                </div>
              )}
              {revealStage === "judged" && <div className="mt-8 space-y-4"><div className="text-2xl text-slate-100">Expected response:</div><div className="rounded-xl bg-slate-900/50 p-4 text-xl">{clue.response}</div>{!isPresentationView && <button type="button" onClick={nextStage} className="rounded-xl px-4 py-2 font-semibold text-slate-950" style={{ background: theme.secondary }}>Continue</button>}</div>}
            </div>
          )}
        </Dialog.Panel>
      </div>
    </Dialog>
  );
}

function BonusRoundPanel() {
  const { currentRound, revealStage, pack, youth, bonus, buzzedTeamId, buzz, markBonusCorrect, markBonusIncorrect, nextBonusQuestion, useGraceHint, skipBonusRound } = useGameStore(useShallow((s) => ({
    currentRound: s.currentRound,
    revealStage: s.revealStage,
    pack: s.pack,
    youth: s.youth,
    bonus: s.bonus,
    buzzedTeamId: s.buzzedTeamId,
    buzz: s.buzz,
    markBonusCorrect: s.markBonusCorrect,
    markBonusIncorrect: s.markBonusIncorrect,
    nextBonusQuestion: s.nextBonusQuestion,
    useGraceHint: s.useGraceHint,
    skipBonusRound: s.skipBonusRound
  })));
  if (currentRound !== "bonusScripture") return null;
  const questions = (pack.rounds.bonusScripture ?? []).slice(0, youth.bonusQuestionCount);
  const q = questions[bonus.index];
  if (!q) return null;
  const activeRotationTeam = pack.settings.teams[bonus.rotationTeamIndex % pack.settings.teams.length];
  const hinted = Boolean(bonus.usedHintIndices[bonus.index]);
  const points = hinted ? Math.floor((q.points ?? 200) * 0.5) : (q.points ?? 200);
  return (
    <div className="panel p-5">
      <div className="flex items-center justify-between"><h2 className="text-2xl font-display">Scripture Bonus Round</h2><div className="text-sm text-slate-300">{bonus.index + 1}/{questions.length}</div></div>
      <div className="mt-3 text-lg" dangerouslySetInnerHTML={{ __html: renderSafeMarkdown(q.prompt) }} />
      <div className="mt-2 text-sm text-slate-300">Type: {q.type} | Points: {points}</div>
      {youth.bonusMode === "rotation" ? (
        <div className="mt-3 rounded-lg border border-slate-100/20 bg-slate-900/35 px-3 py-2">
          Rotation Team: {activeRotationTeam?.name ?? "N/A"}
        </div>
      ) : (
        !isPresentationView && <div className="mt-3 grid grid-cols-3 gap-2">
          {pack.settings.teams.map((team, idx) => (
            <button key={team.id} type="button" className="rounded-lg border border-slate-100/20 px-3 py-2" onClick={() => buzz(team.id)}>
              {idx + 1}. {team.name}
            </button>
          ))}
        </div>
      )}
      {youth.bonusMode === "buzz" && <div className="mt-2 text-sm text-slate-300">Buzzed: {pack.settings.teams.find((t) => t.id === buzzedTeamId)?.name ?? "None"}</div>}
      {!isPresentationView && <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" className="rounded-lg bg-emerald-500 px-3 py-2 text-slate-950" onClick={markBonusCorrect}>Correct</button>
        <button type="button" className="rounded-lg bg-rose-500 px-3 py-2" onClick={markBonusIncorrect}>Incorrect</button>
        <button type="button" className="rounded-lg border border-slate-100/30 px-3 py-2" onClick={nextBonusQuestion}>Next</button>
        <button type="button" className="rounded-lg border border-slate-100/30 px-3 py-2" onClick={useGraceHint} disabled={bonus.usedHint}>Grace Hint</button>
        <button type="button" className="rounded-lg border border-slate-100/30 px-3 py-2" onClick={skipBonusRound}>Skip</button>
      </div>}
      {revealStage === "bonusReveal" && (
        <div className="mt-3 rounded-lg bg-slate-900/45 p-3">
          {youth.bonusShowReference && <div className="mb-1 text-xs uppercase tracking-wide text-slate-300">{q.reference || "Reference not set"}</div>}
          <div className="font-semibold">Response</div>
          <div>{q.response}</div>
        </div>
      )}
    </div>
  );
}
function LightningRoundPanel() {
  const { currentRound, youth, lightning, freezeTimers, pack, setLightningActiveTeam, markLightningCorrect, markLightningWrong, passLightningQuestion, nextLightningQuestion, endLightningRound, buzz, theme } = useGameStore(useShallow((s) => ({ currentRound: s.currentRound, youth: s.youth, lightning: s.lightning, freezeTimers: s.freezeTimers, pack: s.pack, setLightningActiveTeam: s.setLightningActiveTeam, markLightningCorrect: s.markLightningCorrect, markLightningWrong: s.markLightningWrong, passLightningQuestion: s.passLightningQuestion, nextLightningQuestion: s.nextLightningQuestion, endLightningRound: s.endLightningRound, buzz: s.buzz, theme: s.theme })));
  const [remaining, setRemaining] = useState(0);
  useEffect(() => {
    if (currentRound !== "lightning" || !lightning.running || !lightning.endAt) return;
    const id = window.setInterval(() => {
      if (freezeTimers) return;
      const seconds = Math.max(0, Math.ceil((lightning.endAt! - Date.now()) / 1000));
      setRemaining(seconds);
      if (seconds === 0) endLightningRound();
    }, 200);
    return () => window.clearInterval(id);
  }, [currentRound, lightning.running, lightning.endAt, freezeTimers, endLightningRound]);
  if (currentRound !== "lightning") return null;
  const pct = lightning.endAt ? Math.max(0, Math.min(100, ((lightning.endAt - Date.now()) / (youth.lightningDurationSec * 1000)) * 100)) : 0;
  return (
    <div className="panel p-5">
      <div className="flex items-center justify-between"><h2 className="text-2xl font-display">Lightning Round</h2><div className="text-2xl" style={{ color: remaining <= 10 ? "#ff7b7b" : theme.secondary }}>{remaining}s</div></div>
      <div className="mt-2 h-2 rounded bg-slate-900/50"><motion.div className="h-full rounded" style={{ background: theme.accent, width: `${pct}%` }} animate={{ opacity: remaining <= 10 ? [1, 0.4, 1] : 1 }} transition={{ repeat: remaining <= 10 ? Infinity : 0, duration: 0.8 }} /></div>
      <div className="mt-3 text-xl" dangerouslySetInnerHTML={{ __html: renderSafeMarkdown(lightning.currentPrompt || "No question loaded") }} />
      {!isPresentationView && <div className="mt-3 grid gap-2 md:grid-cols-3"><select value={lightning.activeTeamId ?? ""} onChange={(e) => setLightningActiveTeam(e.target.value || null)} className="rounded-lg bg-slate-900/60 px-2 py-2">{pack.settings.teams.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}</select><button type="button" className="rounded-lg bg-emerald-500 px-3 py-2 text-slate-950" onClick={() => markLightningCorrect()}>Correct</button><button type="button" className="rounded-lg bg-rose-500 px-3 py-2" onClick={() => markLightningWrong()}>Wrong</button></div>}
      {!isPresentationView && youth.lightningAnswerMode === "buzz" && <div className="mt-3 grid grid-cols-3 gap-2">{pack.settings.teams.map((team, idx) => <button key={team.id} type="button" className="rounded-lg border border-slate-100/20 px-2 py-2" onClick={() => buzz(team.id)}>{idx + 1}. {team.name}</button>)}</div>}
      {!isPresentationView && <div className="mt-3 flex flex-wrap gap-2"><button type="button" className="rounded-lg border border-slate-100/30 px-3 py-2" onClick={nextLightningQuestion}>Next</button><button type="button" className="rounded-lg border border-slate-100/30 px-3 py-2" onClick={passLightningQuestion} disabled={!youth.lightningPassEnabled}>Pass</button><button type="button" className="rounded-lg border border-slate-100/30 px-3 py-2" onClick={endLightningRound}>End</button></div>}
    </div>
  );
}

function FinalRoundPanel() {
  const { revealStage, pack, finalEntries, scores, setFinalWager, setFinalResponse, markFinalCorrectness, nextStage, applyFinalScores, finalResponseSeconds, preferences, youth, theme } = useGameStore(useShallow((s) => ({ revealStage: s.revealStage, pack: s.pack, finalEntries: s.finalEntries, scores: s.scores, setFinalWager: s.setFinalWager, setFinalResponse: s.setFinalResponse, markFinalCorrectness: s.markFinalCorrectness, nextStage: s.nextStage, applyFinalScores: s.applyFinalScores, finalResponseSeconds: s.finalResponseSeconds, preferences: s.preferences, youth: s.youth, theme: s.theme })));
  const [timer, setTimer] = useState(finalResponseSeconds);
  useEffect(() => {
    if (revealStage !== "finalResponse") return;
    setTimer(finalResponseSeconds);
    const id = window.setInterval(() => {
      if (useGameStore.getState().freezeTimers) return;
      setTimer((v) => {
        if (v <= 1) {
          window.clearInterval(id);
          return 0;
        }
        return v - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [revealStage, finalResponseSeconds]);
  useEffect(() => {
    if (revealStage === "finalWager") playTone("final", { enabled: true, pack: youth.soundPack, muteAll: youth.muteAll, volume: youth.volume });
  }, [revealStage, youth.soundPack, youth.muteAll, youth.volume]);
  if (!revealStage.startsWith("final")) return null;
  const ordered = [...finalEntries].sort((a, b) => preferences.revealFinalLowestToHighest ? (scores[a.teamId] ?? 0) - (scores[b.teamId] ?? 0) : (scores[b.teamId] ?? 0) - (scores[a.teamId] ?? 0));
  return (
    <div className="panel mt-4 p-4">
      <div className="text-xl font-display">{pack.rounds.final.category}</div><div className="mt-2 text-sm text-slate-300">{pack.rounds.final.clue}</div>
      {revealStage === "finalWager" && <div className="mt-4 grid gap-3 md:grid-cols-3">{finalEntries.map((entry) => { const bounds = finalWagerBounds(scores[entry.teamId] ?? 0); return <div key={entry.teamId} className="rounded-xl border border-slate-100/20 bg-slate-900/45 p-3"><div>{pack.settings.teams.find((t) => t.id === entry.teamId)?.name}</div>{!isPresentationView ? <input className="mt-2 w-full rounded-lg bg-slate-950/60 px-2 py-1" type="number" min={bounds.min} max={bounds.max} value={entry.wager} onChange={(e) => setFinalWager(entry.teamId, Number(e.target.value || 0))} /> : <div className="mt-2 text-slate-200">Wager hidden</div>}</div>; })}</div>}
      {revealStage === "finalResponse" && <div className="mt-4"><div className="mb-3 text-2xl" style={{ color: theme.secondary }}>Timer: {timer}s</div><div className="grid gap-3 md:grid-cols-3">{finalEntries.map((entry) => { const strictError = strictQuestionError(pack.settings.strictQuestionForm, entry.response); return <div key={entry.teamId} className="rounded-xl border border-slate-100/20 bg-slate-900/45 p-3"><div>{pack.settings.teams.find((t) => t.id === entry.teamId)?.name}</div>{!isPresentationView ? <><textarea value={entry.response} onChange={(e) => setFinalResponse(entry.teamId, e.target.value)} className="mt-2 h-24 w-full rounded-lg bg-slate-950/70 p-2" />{strictError && <div className="mt-1 text-xs text-rose-300">{strictError}</div>}</> : <div className="mt-2 text-slate-200">Response hidden</div>}</div>; })}</div></div>}
      {revealStage === "finalReveal" && <div className="mt-4 space-y-3">{ordered.map((entry) => <div key={entry.teamId} className="rounded-xl border border-slate-100/15 bg-slate-900/45 p-3"><div className="font-semibold">{pack.settings.teams.find((t) => t.id === entry.teamId)?.name}</div><div className="mt-1 text-slate-200">Wager: ${entry.wager}</div><div className="mt-1 text-slate-200">Response: {entry.response || "(blank)"}</div>{!isPresentationView && <div className="mt-2 flex gap-2"><button type="button" className="rounded-lg bg-emerald-500 px-3 py-1 text-slate-950" onClick={() => markFinalCorrectness(entry.teamId, true)}>Correct</button><button type="button" className="rounded-lg bg-rose-500 px-3 py-1" onClick={() => markFinalCorrectness(entry.teamId, false)}>Incorrect</button></div>}</div>)}{!isPresentationView && <button type="button" className="rounded-xl px-4 py-2 font-semibold text-slate-950" style={{ background: theme.secondary }} onClick={applyFinalScores}>Apply Final Scores</button>}</div>}
      {revealStage !== "finalReveal" && !isPresentationView && <button type="button" className="mt-4 rounded-xl border border-slate-100/25 px-3 py-2" onClick={nextStage}>Space Continue</button>}
    </div>
  );
}
function Sidebar() {
  const s = useGameStore();
  const [backTabs, setBackTabs] = useState<SettingsTab[]>([]);
  const [forwardTabs, setForwardTabs] = useState<SettingsTab[]>([]);
  const [presentationStatus, setPresentationStatus] = useState<{ open: boolean; fullscreen: boolean; focused: boolean }>({
    open: false,
    fullscreen: false,
    focused: false
  });
  const [importErrors, setImportErrors] = useState<string[]>([]);
  const [saves, setSaves] = useState<Array<{ id: string; title: string; updatedAt: string; size: number }>>([]);
  const [teamEdit, setTeamEdit] = useState<{ id: string; name: string } | null>(null);
  const [spotlightDraft, setSpotlightDraft] = useState("");
  const [presentationFullscreen, setPresentationFullscreen] = useState(false);
  const tabs: Array<{ id: SettingsTab; label: string }> = [
    { id: "core", label: "Core Rules" }, { id: "teams", label: "Teams" }, { id: "layout", label: "Board Layout" },
    { id: "dailyFinal", label: "Daily Double / Final" }, { id: "youth", label: "Youth Night Mode" },
    { id: "theme", label: "Themes & Branding" }, { id: "importExport", label: "Import/Export" }
  ];
  useEffect(() => { void s.listSaves().then(setSaves); }, []);
  useEffect(() => {
    let alive = true;
    const refresh = async () => {
      const status = await window.desktopApi.getPresentationStatus();
      if (!alive) return;
      setPresentationStatus(status);
      setPresentationFullscreen(status.fullscreen);
    };
    void refresh();
    const id = window.setInterval(() => void refresh(), 1000);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, []);

  async function importPack() {
    setImportErrors([]);
    const picked = await window.desktopApi.importJson();
    if (picked.canceled) return;
    const raw = picked.raw.replace(/^\uFEFF/, "");
    try {
      if (picked.format === "csv") {
        const result = s.importFlexiblePack(csvRowsToFlatPack(parseCsv(raw)));
        if (!result.ok) setImportErrors(result.errors ?? ["Import failed"]);
      } else {
        const result = s.importFlexiblePack(JSON.parse(raw));
        if (!result.ok) setImportErrors(result.errors ?? ["Import failed"]);
      }
    } catch (error) {
      setImportErrors([`Import failed: ${(error as Error).message}`]);
    }
  }

  function navigateToTab(nextTab: SettingsTab) {
    const currentTab = s.selectedSettingsTab;
    if (nextTab === currentTab) return;
    setBackTabs((prev) => [...prev, currentTab]);
    setForwardTabs([]);
    s.setSettingsTab(nextTab);
  }

  function goBackTab() {
    if (!backTabs.length) return;
    const currentTab = s.selectedSettingsTab;
    const previousTab = backTabs[backTabs.length - 1]!;
    setBackTabs((prev) => prev.slice(0, -1));
    setForwardTabs((prev) => [currentTab, ...prev]);
    s.setSettingsTab(previousTab);
  }

  function goForwardTab() {
    if (!forwardTabs.length) return;
    const currentTab = s.selectedSettingsTab;
    const nextTab = forwardTabs[0]!;
    setForwardTabs((prev) => prev.slice(1));
    setBackTabs((prev) => [...prev, currentTab]);
    s.setSettingsTab(nextTab);
  }

  function goHomeTab() {
    navigateToTab("core");
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!event.altKey) return;
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        goBackTab();
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        goForwardTab();
      } else if (event.key === "Home") {
        event.preventDefault();
        goHomeTab();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [backTabs, forwardTabs, s.selectedSettingsTab]);

  return (
    <aside className="panel h-full overflow-auto p-4">
      <div className="mb-3 grid grid-cols-3 gap-2">
        <button type="button" className="rounded-lg border border-slate-100/20 px-2 py-1 text-xs disabled:opacity-40" onClick={goBackTab} disabled={!backTabs.length}>Back</button>
        <button type="button" className="rounded-lg border border-slate-100/20 px-2 py-1 text-xs" onClick={goHomeTab}>Home</button>
        <button type="button" className="rounded-lg border border-slate-100/20 px-2 py-1 text-xs disabled:opacity-40" onClick={goForwardTab} disabled={!forwardTabs.length}>Forward</button>
      </div>
      <div className="mb-3 grid grid-cols-3 gap-2">
        <button
          type="button"
          className="rounded-lg border border-slate-100/20 px-2 py-1 text-xs"
          onClick={async () => {
            await window.desktopApi.openPresentationWindow();
            setPresentationStatus(await window.desktopApi.getPresentationStatus());
          }}
        >
          Open View
        </button>
        <button
          type="button"
          className="rounded-lg border border-slate-100/20 px-2 py-1 text-xs"
          onClick={async () => {
            await window.desktopApi.closePresentationWindow();
            setPresentationStatus(await window.desktopApi.getPresentationStatus());
          }}
        >
          Close View
        </button>
        <button
          type="button"
          className="rounded-lg border border-slate-100/20 px-2 py-1 text-xs"
          onClick={async () => {
            const next = !presentationFullscreen;
            setPresentationFullscreen(next);
            await window.desktopApi.setPresentationFullscreen(next);
            setPresentationStatus(await window.desktopApi.getPresentationStatus());
          }}
        >
          {presentationFullscreen ? "Windowed" : "Fullscreen"}
        </button>
      </div>
      <div className="mb-3 rounded-lg border border-slate-100/20 bg-slate-900/35 px-3 py-2 text-xs">
        <div className="font-semibold">Presentation Status</div>
        <div className="mt-1 text-slate-200">Window: {presentationStatus.open ? "Open" : "Closed"}</div>
        <div className="text-slate-200">Mode: {presentationStatus.fullscreen ? "Fullscreen" : "Windowed"}</div>
        <div className="text-slate-200">Focus: {presentationStatus.focused ? "Focused" : "Background"}</div>
      </div>
      <div className="mb-3 flex flex-wrap gap-2">{(["host", "display", "buzzer"] as const).map((m) => <button key={m} type="button" onClick={() => s.setMode(m)} className="rounded-lg px-3 py-1 text-sm capitalize" style={{ background: s.mode === m ? s.theme.secondary : "rgba(255,255,255,0.15)", color: s.mode === m ? "#0b1020" : "white" }}>{m}</button>)}</div>
      <div className="mb-3 grid grid-cols-2 gap-2">{tabs.map((tab) => <button key={tab.id} type="button" onClick={() => navigateToTab(tab.id)} className="rounded-lg px-2 py-2 text-xs" style={{ background: s.selectedSettingsTab === tab.id ? s.theme.secondary : "rgba(255,255,255,0.1)", color: s.selectedSettingsTab === tab.id ? "#0b1020" : "white" }}>{tab.label}</button>)}</div>

      {s.selectedSettingsTab === "core" && <div className="grid grid-cols-2 gap-2"><button type="button" onClick={s.startRound2} className="rounded-lg border border-slate-100/20 px-3 py-2 text-sm">Start Round 2</button><button type="button" onClick={s.startFinalRound} className="rounded-lg border border-slate-100/20 px-3 py-2 text-sm">Start Final</button><button type="button" onClick={s.startBonusRound} className="rounded-lg border border-slate-100/20 px-3 py-2 text-sm">Start Bonus</button><button type="button" onClick={s.startLightningRound} className="rounded-lg border border-slate-100/20 px-3 py-2 text-sm">Start Lightning</button></div>}

      {s.selectedSettingsTab === "teams" && <div className="space-y-2">{s.pack.settings.teams.map((team) => <div key={team.id} className="rounded-lg border border-slate-100/20 p-2"><div className="flex items-center justify-between"><div>{team.name}</div><button type="button" className="rounded border border-slate-100/30 px-2 py-1 text-xs" onClick={() => setTeamEdit({ id: team.id, name: team.name })}>Edit</button></div>{teamEdit?.id === team.id && <div className="mt-2 flex gap-2"><input className="w-full rounded bg-slate-900/60 px-2 py-1" value={teamEdit.name} onChange={(e) => setTeamEdit({ ...teamEdit, name: e.target.value })} /><button type="button" className="rounded bg-sky-400 px-2 py-1 text-slate-950" onClick={() => { s.renameTeam(team.id, teamEdit.name); setTeamEdit(null); }}>Save</button></div>}</div>)}</div>}

      {s.selectedSettingsTab === "layout" && <div className="space-y-2"><label className="block text-sm">Buzz Window<input type="number" min={1} className="mt-1 w-full rounded bg-slate-900/60 px-2 py-1" value={s.buzzWindowSeconds} onChange={(e) => s.setBuzzWindowSeconds(Number(e.target.value || 5))} /></label><label className="block text-sm">Final Timer<input type="number" min={5} className="mt-1 w-full rounded bg-slate-900/60 px-2 py-1" value={s.finalResponseSeconds} onChange={(e) => s.setFinalResponseSeconds(Number(e.target.value || 30))} /></label><div className="text-xs text-slate-300">Round 1: {s.pack.settings.round1.categories}x{s.pack.settings.round1.rows}</div><div className="text-xs text-slate-300">Round 2: {s.pack.settings.round2.categories}x{s.pack.settings.round2.rows}</div></div>}

      {s.selectedSettingsTab === "dailyFinal" && <div className="space-y-2"><label className="block text-sm">Daily Double Min Wager<input type="number" min={0} className="mt-1 w-full rounded bg-slate-900/60 px-2 py-1" value={s.preferences.minDailyDoubleWager} onChange={(e) => s.setMinDailyDoubleWager(Number(e.target.value || 0))} /></label><label className="block text-sm">Daily Double Max Rule<select value={s.preferences.dailyDoubleWagerRule} onChange={(e) => s.setDailyDoubleWagerRule(e.target.value as typeof s.preferences.dailyDoubleWagerRule)} className="mt-1 w-full rounded bg-slate-900/60 px-2 py-1"><option value="playerOrHighest">Player score or highest clue</option><option value="playerOnly">Player only</option><option value="highestOnly">Highest clue only</option></select></label><label className="block text-sm">Round 2 Starter<select value={s.preferences.round2StarterRule} onChange={(e) => s.setRound2StarterRule(e.target.value as typeof s.preferences.round2StarterRule)} className="mt-1 w-full rounded bg-slate-900/60 px-2 py-1"><option value="lowestScore">Lowest Score</option><option value="previousPicker">Previous Picker</option><option value="hostChoice">Host Choice</option></select></label><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={s.preferences.reopenAfterIncorrect} onChange={(e) => s.setReopenAfterIncorrect(e.target.checked)} />Reopen buzz</label><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={s.preferences.lockoutAfterIncorrect} onChange={(e) => s.setLockoutAfterIncorrect(e.target.checked)} />Lockout</label><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={s.preferences.finalRequiresPositiveScore} onChange={(e) => s.setFinalRequiresPositiveScore(e.target.checked)} />Final requires positive score</label><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={s.preferences.revealFinalLowestToHighest} onChange={(e) => s.setRevealFinalLowestToHighest(e.target.checked)} />Reveal low to high</label><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={s.pack.settings.strictQuestionForm} onChange={(e) => s.setStrictQuestionForm(e.target.checked)} />Strict question form</label></div>}

      {s.selectedSettingsTab === "youth" && <div className="space-y-2"><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={s.youth.youthNightMode} onChange={(e) => s.setYouthNightMode(e.target.checked)} />Youth Night Mode</label><label className="block text-sm">Hype<select value={s.youth.hypeLevel} onChange={(e) => s.setHypeLevel(e.target.value as typeof s.youth.hypeLevel)} className="mt-1 w-full rounded bg-slate-900/60 px-2 py-1"><option value="off">Off</option><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option></select></label><label className="block text-sm">Sound Pack<select value={s.youth.soundPack} onChange={(e) => s.setSoundPack(e.target.value as typeof s.youth.soundPack)} className="mt-1 w-full rounded bg-slate-900/60 px-2 py-1"><option value="classic">Classic</option><option value="youth">Youth Hype</option><option value="silent">Silent</option></select></label><label className="block text-sm">Volume<input type="range" min={0} max={1} step={0.01} value={s.youth.volume} onChange={(e) => s.setMasterVolume(Number(e.target.value))} className="mt-1 w-full" /></label><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={s.youth.muteAll} onChange={(e) => s.setMuteAll(e.target.checked)} />Mute all</label><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={s.youth.reducedMotion} onChange={(e) => s.setReducedMotion(e.target.checked)} />Reduced Motion</label><label className="block text-sm">Bonus Placement<select value={s.youth.bonusPlacement} onChange={(e) => s.setBonusPlacement(e.target.value as typeof s.youth.bonusPlacement)} className="mt-1 w-full rounded bg-slate-900/60 px-2 py-1"><option value="off">Off</option><option value="afterRound1">After Round 1</option><option value="afterRound2">After Round 2</option><option value="both">Both</option></select></label><label className="block text-sm">Bonus Questions<input type="number" min={5} max={10} className="mt-1 w-full rounded bg-slate-900/60 px-2 py-1" value={s.youth.bonusQuestionCount} onChange={(e) => s.setBonusQuestionCount(Number(e.target.value || 5))} /></label><label className="block text-sm">Bonus Mode<select value={s.youth.bonusMode} onChange={(e) => s.setBonusMode(e.target.value as typeof s.youth.bonusMode)} className="mt-1 w-full rounded bg-slate-900/60 px-2 py-1"><option value="buzz">Buzz</option><option value="rotation">Rotation</option></select></label><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={s.youth.bonusSubtractIncorrect} onChange={(e) => s.setBonusSubtractIncorrect(e.target.checked)} />Subtract on incorrect bonus</label><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={s.youth.bonusShowReference} onChange={(e) => s.setBonusShowReference(e.target.checked)} />Show reference on reveal</label><label className="block text-sm">Lightning Duration<input type="number" min={60} max={180} className="mt-1 w-full rounded bg-slate-900/60 px-2 py-1" value={s.youth.lightningDurationSec} onChange={(e) => s.setLightningDurationSec(Number(e.target.value || 90))} /></label><label className="block text-sm">Lightning Mode<select value={s.youth.lightningAnswerMode} onChange={(e) => s.setLightningAnswerMode(e.target.value as typeof s.youth.lightningAnswerMode)} className="mt-1 w-full rounded bg-slate-900/60 px-2 py-1"><option value="buzz">Buzz</option><option value="hostPick">Host Pick Team</option></select></label><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={s.youth.lightningRebuzzAfterWrong} onChange={(e) => s.setLightningRebuzzAfterWrong(e.target.checked)} />Rebuzz after wrong</label><label className="block text-sm">Lightning + Points<input type="number" className="mt-1 w-full rounded bg-slate-900/60 px-2 py-1" value={s.youth.lightningCorrectPoints} onChange={(e) => s.setLightningCorrectPoints(Number(e.target.value || 100))} /></label><label className="block text-sm">Lightning - Points<input type="number" className="mt-1 w-full rounded bg-slate-900/60 px-2 py-1" value={s.youth.lightningWrongPoints} onChange={(e) => s.setLightningWrongPoints(Number(e.target.value || -50))} /></label><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={s.youth.lightningPassEnabled} onChange={(e) => s.setLightningPassEnabled(e.target.checked)} />Enable Pass</label><button type="button" className="rounded border border-slate-100/30 px-3 py-2 text-sm" onClick={s.toggleFreezeTimers}>{s.freezeTimers ? "Unfreeze" : "Freeze"}</button><button type="button" className="rounded border border-slate-100/30 px-3 py-2 text-sm" onClick={s.triggerHype}>Hype Button</button><button type="button" className="rounded border border-slate-100/30 px-3 py-2 text-sm" onClick={s.triggerSpotlightVerse}>Spotlight Verse</button><div className="grid grid-cols-2 gap-1">{s.pack.settings.teams.map((team) => <button key={team.id} type="button" className="rounded border border-slate-100/20 px-2 py-1 text-xs" onClick={() => s.triggerTeamShoutout(team.id)}>Shoutout {team.name}</button>)}</div><textarea className="w-full rounded bg-slate-900/60 p-2 text-xs" placeholder="Spotlight verses, one per line" value={spotlightDraft} onChange={(e) => setSpotlightDraft(e.target.value)} onBlur={() => s.setSpotlightVerses(spotlightDraft.split(/\r?\n/).map((v) => v.trim()).filter(Boolean))} /></div>}

      {s.selectedSettingsTab === "theme" && <div className="space-y-2"><label className="block text-sm">Built-in Theme<select className="mt-1 w-full rounded bg-slate-900/60 px-2 py-1" onChange={(e) => { if (e.target.value === "neon") void s.setTheme({ bg1: "#09091d", bg2: "#19153f", bg3: "#211d57", primary: "#31d9ff", secondary: "#ffdb57", accent: "#7dffb3" }); if (e.target.value === "clean") void s.setTheme({ bg1: "#0f172a", bg2: "#1e293b", bg3: "#334155", primary: "#60a5fa", secondary: "#f8fafc", accent: "#22d3ee" }); if (e.target.value === "gold") void s.setTheme({ bg1: "#2b1f14", bg2: "#4a3421", bg3: "#6d4b2f", primary: "#d7b56d", secondary: "#f2d58a", accent: "#ffe8b0" }); }}><option value="">Custom</option><option value="neon">Neon Night</option><option value="clean">Clean Modern</option><option value="gold">Church Gold</option></select></label><label className="block text-sm">Game title<input className="mt-1 w-full rounded bg-slate-900/60 px-2 py-1" value={s.theme.gameTitle} onChange={(e) => void s.setTheme({ gameTitle: e.target.value })} /></label><div className="grid grid-cols-3 gap-2"><label className="text-xs">Primary<input type="color" className="mt-1 h-8 w-full" value={s.theme.primary} onChange={(e) => void s.setTheme({ primary: e.target.value })} /></label><label className="text-xs">Secondary<input type="color" className="mt-1 h-8 w-full" value={s.theme.secondary} onChange={(e) => void s.setTheme({ secondary: e.target.value })} /></label><label className="text-xs">Accent<input type="color" className="mt-1 h-8 w-full" value={s.theme.accent} onChange={(e) => void s.setTheme({ accent: e.target.value })} /></label></div><label className="block text-sm">Font<select value={s.theme.fontFamily} onChange={(e) => void s.setTheme({ fontFamily: e.target.value as typeof s.theme.fontFamily })} className="mt-1 w-full rounded bg-slate-900/60 px-2 py-1"><option value="ibm">IBM Plex Sans</option><option value="manrope">Manrope</option></select></label><label className="block text-sm">Button Style<select value={s.theme.buttonStyle} onChange={(e) => void s.setTheme({ buttonStyle: e.target.value as typeof s.theme.buttonStyle })} className="mt-1 w-full rounded bg-slate-900/60 px-2 py-1"><option value="rounded">Rounded</option><option value="pill">Pill</option><option value="sharp">Sharp</option></select></label><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={s.theme.highContrast} onChange={(e) => void s.setTheme({ highContrast: e.target.checked })} />High Contrast</label></div>}

      {s.selectedSettingsTab === "importExport" && <div className="space-y-2"><button type="button" onClick={importPack} className="rounded-lg bg-sky-400 px-3 py-1 text-sm text-slate-950">Import JSON/CSV</button><button type="button" onClick={() => window.desktopApi.exportJson((s.theme.gameTitle || "quiz-board").replace(/\s+/g, "-"), JSON.stringify(s.pack, null, 2))} className="rounded-lg border border-slate-100/25 px-3 py-1 text-sm">Export JSON</button>{importErrors.map((err) => <div key={err} className="text-xs text-rose-300">{err}</div>)}<div className="max-h-40 overflow-auto space-y-1">{saves.map((save) => <button key={save.id} type="button" onClick={() => void s.loadSave(save.id)} className="w-full rounded border border-slate-100/20 bg-slate-900/45 p-2 text-left text-xs"><div className="truncate">{save.title}</div></button>)}</div></div>}
    </aside>
  );
}

export function App() {
  const { theme, hydrateTheme, revealStage, nextStage, pack, buzz, markCorrect, markIncorrect, markNoAnswer, mode, youth, shoutoutTeamId, triggerTeamShoutout, freezeTimers, spotlightVerse, hypePulseNonce } = useGameStore(useShallow((s) => ({ theme: s.theme, hydrateTheme: s.hydrateTheme, revealStage: s.revealStage, nextStage: s.nextStage, pack: s.pack, buzz: s.buzz, markCorrect: s.markCorrect, markIncorrect: s.markIncorrect, markNoAnswer: s.markNoAnswer, mode: s.mode, youth: s.youth, shoutoutTeamId: s.shoutoutTeamId, triggerTeamShoutout: s.triggerTeamShoutout, freezeTimers: s.freezeTimers, spotlightVerse: s.spotlightVerse, hypePulseNonce: s.hypePulseNonce })));
  const [showHype, setShowHype] = useState(false);
  const [showSpotlight, setShowSpotlight] = useState<string | null>(null);
  useEffect(() => { applyThemeVars(theme); }, [theme]);
  useEffect(() => {
    document.body.classList.toggle("presentation-view", isPresentationView);
    return () => document.body.classList.remove("presentation-view");
  }, []);
  useEffect(() => { void hydrateTheme(); }, [hydrateTheme]);
  useEffect(() => {
    if (isPresentationView) return;
    const onKey = (event: KeyboardEvent) => { if (event.code === "Space") { event.preventDefault(); nextStage(); } if (/^[1-6]$/.test(event.key)) { const idx = Number(event.key) - 1; const team = pack.settings.teams[idx]; if (team) buzz(team.id); } if (event.key.toLowerCase() === "c") markCorrect(); if (event.key.toLowerCase() === "i") markIncorrect(); if (event.key.toLowerCase() === "n") markNoAnswer(); if (event.key === "Escape" && revealStage !== "board") nextStage(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [nextStage, revealStage, pack.settings.teams, buzz, markCorrect, markIncorrect, markNoAnswer]);
  useEffect(() => {
    if (isPresentationView) {
      void window.desktopApi.getPresentationState().then((state) => {
        if (state && typeof state === "object") {
          useGameStore.setState(state as Partial<LiveGameState>);
        }
      });
      return window.desktopApi.onPresentationState((state) => {
        if (state && typeof state === "object") {
          useGameStore.setState(state as Partial<LiveGameState>);
        }
      });
    }

    const publish = () => void window.desktopApi.publishPresentationState(extractLiveStateSnapshot(useGameStore.getState()));
    publish();
    const unsubscribe = useGameStore.subscribe(() => publish());
    return unsubscribe;
  }, []);
  useEffect(() => { if (!shoutoutTeamId) return; const id = window.setTimeout(() => triggerTeamShoutout(null), 1800); return () => window.clearTimeout(id); }, [shoutoutTeamId, triggerTeamShoutout]);
  useEffect(() => { const reduceFromOs = window.matchMedia("(prefers-reduced-motion: reduce)").matches; document.documentElement.classList.toggle("reduced-motion", youth.reducedMotion || reduceFromOs); }, [youth.reducedMotion]);
  useEffect(() => {
    if (hypePulseNonce <= 0) return;
    setShowHype(true);
    playTone("hype", { enabled: true, pack: youth.soundPack, muteAll: youth.muteAll, volume: youth.volume });
    const id = window.setTimeout(() => setShowHype(false), 1300);
    return () => window.clearTimeout(id);
  }, [hypePulseNonce, youth.soundPack, youth.muteAll, youth.volume]);
  useEffect(() => {
    if (!spotlightVerse) return;
    setShowSpotlight(spotlightVerse);
    const id = window.setTimeout(() => setShowSpotlight(null), 5000);
    return () => window.clearTimeout(id);
  }, [spotlightVerse]);
  const isControlVisible = !isPresentationView && mode !== "display";
  const shoutoutName = pack.settings.teams.find((t) => t.id === shoutoutTeamId)?.name;
  return (
    <div className="h-full p-4 pb-28 md:p-6 md:pb-32">
      <header className="mb-4 panel px-5 py-4 md:px-6 md:py-5"><div className="flex items-center justify-between gap-4"><div className="flex items-center gap-3 min-w-0">{theme.logoDataUrl && <img src={theme.logoDataUrl} alt="Logo" className="h-12 w-12 rounded-lg object-contain bg-white/10 p-1" />}<div className="min-w-0"><h1 className="truncate text-2xl md:text-3xl font-display font-bold">{theme.gameTitle || "Quiz Board"}</h1><div className="text-xs text-slate-300">White-label quiz board desktop app</div></div></div>{!isPresentationView && <div className="text-xs text-right text-slate-300">Shortcuts: Space, 1-6, C, I, N, Esc</div>}</div></header>
      {freezeTimers && <div className="mb-4 rounded-lg border border-amber-300/30 bg-amber-400/15 px-4 py-2.5 text-sm text-amber-100">Timers are currently frozen.</div>}
      <AnimatePresence>{shoutoutName && <motion.div initial={{ opacity: 0, y: -16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -16 }} className="pointer-events-none fixed left-1/2 top-8 z-40 -translate-x-1/2 rounded-xl border border-sky-200/40 bg-sky-500/25 px-6 py-3 text-xl font-display">Team Shoutout: {shoutoutName}</motion.div>}</AnimatePresence>
      <AnimatePresence>{showHype && <motion.div initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 1.1 }} className="pointer-events-none fixed left-1/2 top-24 z-40 -translate-x-1/2 rounded-xl border border-emerald-200/40 bg-emerald-500/25 px-6 py-3 text-xl font-display">Hype!</motion.div>}</AnimatePresence>
      <AnimatePresence>{showSpotlight && <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="pointer-events-none fixed bottom-6 left-1/2 z-40 w-[min(760px,90vw)] -translate-x-1/2 rounded-xl border border-amber-200/40 bg-amber-500/20 px-5 py-3 text-center text-base font-medium">{showSpotlight}</motion.div>}</AnimatePresence>
      <div className={`grid h-[calc(100%-96px)] gap-4 ${isControlVisible ? "grid-cols-1 xl:grid-cols-[1fr_380px]" : "grid-cols-1"}`}><main className="min-h-0 space-y-4"><BoardGrid /><BonusRoundPanel /><LightningRoundPanel /><FinalRoundPanel /></main>{isControlVisible && <Sidebar />}</div>
      <ClueModal />
      <TeamScoreStrip />
    </div>
  );
}
