// Registers this website's operations with the agent runtime.
// agent-manifest.json loads this module through "actions.module". Only the names in
// "actions.agentTools" become model tools, called website_<name>.
//
// Every action wraps a function the page already uses (App.page in script.js), so the
// assistant and the manual UI share one set of rules. Operations return
// {ok: false, reason} when they refuse input, before changing anything, and throw only
// on unexpected failures. All state changes here are reversible with website_clear_drill.
import { App } from "./script.js";

class SiteActions {
  static registerActions(actions) {
    actions.register(SiteActions.listKitsAction());
    actions.register(SiteActions.getKitAction());
    actions.register(SiteActions.getTrapsAction());
    actions.register(SiteActions.getDrillsAction());
    actions.register(SiteActions.startDrillAction());
    actions.register(SiteActions.submitAnswerAction());
    actions.register(SiteActions.revealAnswerAction());
    actions.register(SiteActions.startRecallAction());
    actions.register(SiteActions.clearDrillAction());
  }

  static listKitsAction() {
    return {
      name: "list_kits",
      description: "List every revision kit on this shelf with its title, section, what it covers, what is inside it, and download links. Call it before answering anything about which kit to use.",
      effect: "read",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: () => App.page.listKits(),
    };
  }

  static getKitAction() {
    return {
      name: "get_kit",
      description: "Read one kit's full data: its traps list, one-liner tables, recurring themes, practice questions and passages. Call it before quoting any fact from a kit. kit_id must be a value returned by website_list_kits.",
      effect: "read",
      inputSchema: {
        type: "object",
        properties: { kit_id: { type: "string", description: "Kit id from website_list_kits, e.g. economy." } },
        required: ["kit_id"],
        additionalProperties: false,
      },
      execute: ({ kit_id }) => App.page.getKit(kit_id),
    };
  }

  static getTrapsAction() {
    return {
      name: "get_traps",
      description: "Read the list of traps UPSC loves for one kit: the mistakes the kit warns against. kit_id must be a value returned by website_list_kits.",
      effect: "read",
      inputSchema: {
        type: "object",
        properties: { kit_id: { type: "string", description: "Kit id from website_list_kits." } },
        required: ["kit_id"],
        additionalProperties: false,
      },
      execute: ({ kit_id }) => App.page.getTraps(kit_id),
    };
  }

  static getDrillsAction() {
    return {
      name: "get_drills",
      description: "Read up to ten practice questions from one kit, without answers. Recall-type drills are answered with website_reveal_answer after the visitor has tried them. kit_id must be a value returned by website_list_kits.",
      effect: "read",
      inputSchema: {
        type: "object",
        properties: {
          kit_id: { type: "string", description: "Kit id from website_list_kits." },
          count: { type: "number", description: "How many drills, 1 to 10. Optional; defaults to the whole bank capped at 10." },
        },
        required: ["kit_id"],
        additionalProperties: false,
      },
      execute: ({ kit_id, count }) => App.page.getDrills(kit_id, count),
    };
  }

  static startDrillAction() {
    return {
      name: "start_drill",
      description: "Start a multiple-choice drill session on this page from one kit's question bank: one open question at a time, scored. The visitor sees it on the page. kit_id must be a value returned by website_list_kits.",
      effect: "write",
      inputSchema: {
        type: "object",
        properties: {
          kit_id: { type: "string", description: "Kit id from website_list_kits." },
          count: { type: "number", description: "How many questions, 1 to 10. Optional; defaults to 5." },
        },
        required: ["kit_id"],
        additionalProperties: false,
      },
      execute: ({ kit_id, count }) => App.page.startQuiz(kit_id, count),
    };
  }

  static submitAnswerAction() {
    return {
      name: "submit_answer",
      description: "Submit the visitor's answer choice for the drill question currently open on this page, and get the verdict, the correct answer and the running score. Requires an open drill: call website_start_drill first, then use the question id from its result or from website_get_drill_state.",
      effect: "write",
      inputSchema: {
        type: "object",
        properties: {
          question_id: { type: "string", description: "The id of the open question, e.g. economy-mcq-3." },
          choice: { type: "string", description: "The option letter, A, B, C or D." },
        },
        required: ["question_id", "choice"],
        additionalProperties: false,
      },
      execute: ({ question_id, choice }) => App.page.submitAnswer(question_id, choice),
    };
  }

  static revealAnswerAction() {
    return {
      name: "reveal_answer",
      description: "Reveal the answer to the recall-type drill question currently open on this page, after the visitor has tried it themselves. Requires an open recall drill: call website_start_recall first.",
      effect: "write",
      inputSchema: {
        type: "object",
        properties: { question_id: { type: "string", description: "The id of the open recall question, e.g. geography-recall-4." } },
        required: ["question_id"],
        additionalProperties: false,
      },
      execute: ({ question_id }) => App.page.revealAnswer(question_id),
    };
  }

  static startRecallAction() {
    return {
      name: "start_recall",
      description: "Start a recall drill session on this page from one kit's recall bank (geography-style: answer from memory, then reveal). The visitor sees it on the page. kit_id must be a value returned by website_list_kits.",
      effect: "write",
      inputSchema: {
        type: "object",
        properties: {
          kit_id: { type: "string", description: "Kit id from website_list_kits." },
          count: { type: "number", description: "How many questions, 1 to 10. Optional; defaults to 5." },
        },
        required: ["kit_id"],
        additionalProperties: false,
      },
      execute: ({ kit_id, count }) => App.page.startRecall(kit_id, count),
    };
  }

  static clearDrillAction() {
    return {
      name: "clear_drill",
      description: "Close the drill or recall session running on this page and return to the shelf. Reversible by starting another drill.",
      effect: "write",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: () => App.page.clearQuiz(),
    };
  }
}

export { SiteActions };

// The runtime's action loader (runtime/action-transport.js loadActionModule) imports this
// module and calls a top-level registerActions; the SiteActions class is the registry body.
export async function registerActions(actions) {
  SiteActions.registerActions(actions);
}
