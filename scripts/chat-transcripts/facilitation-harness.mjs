// A transcript harness for Ask Slatebox's action router: say a message, read the reply and the card, press a
// card's button, and see exactly which registry actions were called (and which local page hooks ran). The
// actions are fakes: an answer (or a function of the input) per action id; any other call fails the test, so
// a transcript proves both what runs and that nothing else does (a Cancel calls nothing).
// (U5 added this harness because the U1 router had not landed yet: U1's harness takes its place.)
import { matchFacilitationIntent as matchChatIntent } from "../../web/app/imports/api/common/chat-intents/facilitation-match.mjs";
import { cardForPending, pressCard, startIntent } from "../../web/app/imports/api/common/chat-intents/facilitation-run.mjs";

export class ActionError extends Error {
  constructor(error, reason) { super(reason); this.error = error; this.reason = reason; }
}

export function makeChat({ shareId = "slate-1", slate = {}, actions = {}, now = new Date("2026-12-04T15:00:00Z"), selection = null, typed = true, removesOthers } = {}) {
  const calls = [];
  const local = [];
  let card = null;
  const ctx = {
    shareId,
    typed,
    ...(removesOthers && { removesOthers }),
    now: () => now,
    selection,
    slate: { name: "Launch plan", nodes: [], projectId: null, options: {}, ...slate },
    call: async (actionId, input) => {
      calls.push({ actionId, input });
      if (!Object.hasOwn(actions, actionId)) throw new Error(`unexpected call: ${actionId}`);
      const answer = actions[actionId];
      return typeof answer === "function" ? answer(input, calls) : structuredClone(answer);
    },
    local: {
      undo: () => { local.push("undo"); return true; },
      redo: () => { local.push("redo"); return true; },
      applySettings: (changes) => { local.push({ applySettings: changes }); },
      leaveSlate: () => { local.push("leaveSlate"); },
    },
  };
  return {
    calls,
    local,
    get card() { return card; },
    /** What was called, as action ids, in order. */
    get called() { return calls.map((c) => c.actionId); },
    async say(message) {
      const found = matchChatIntent(message);
      if (!found) return { route: "drawing", reply: null, card: null };
      const out = await startIntent(found, ctx);
      card = out.card ?? null;
      return { route: "intent", intent: found.intent, actionId: found.actionId, mcpTool: found.mcpTool, ...out };
    },
    async press(button, values) {
      if (!card) throw new Error("no card to press");
      const out = await pressCard(card, { button, values }, ctx);
      card = out.card ?? null;
      return out;
    },
    async pending(pendingCard) {
      const out = await cardForPending(pendingCard, ctx);
      card = out.card ?? null;
      return out;
    },
  };
}
