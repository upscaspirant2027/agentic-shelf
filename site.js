// Mounts the assistant inside the existing page. Load it with:
//   <script type="module" src="site.js"></script>
import { App } from "./script.js";

export class AssistantMount {
  static GREETING = "I can walk you through the seven UPSC revision kits, quiz you with their drill banks, and pull up the traps each kit warns about. Ask me which kit to start with, or say \"drill me on economy\".";

  // No irreversible actions on this site: every state change is a drill session the
  // visitor can clear and restart. So DIALOGS stays empty.
  static DIALOGS = {};

  static async start() {
    const status = document.querySelector("#assistant-status");
    const siteBase = new URL("./", import.meta.url).href;
    try {
      const { boot } = await import("./runtime/index.js");
      const booted = await boot("#agent-app", {
        originUrl: siteBase,
        sandboxWorkerUrl: new URL("runtime/sandbox-worker.js", siteBase).href,
      });
      AssistantMount.engine = booted.engine;
      AssistantMount.defaultReview = booted.engine.onActionConfirm;
      booted.engine.onActionConfirm = AssistantMount.review;
      AssistantMount.defaultConsent = booted.engine.onConsent;
      booted.engine.onConsent = AssistantMount.consent;
      const needsKey = AssistantMount.needsKey(booted.engine);
      status.textContent = needsKey
        ? "Assistant needs your AI provider key. Add it in AI model settings below."
        : "Assistant connected to this page.";
      if (!needsKey) {
        AssistantMount.greet();
      }
      return booted.engine;
    } catch (error) {
      status.textContent = "The assistant could not load (" + (error && error.message ? error.message : String(error)) + "). You can still use the page directly.";
      console.error("Assistant startup failed", error);
      return null;
    }
  }

  static needsKey(engine) {
    return !engine.mockLLM
      && !engine.publisherFundedLLM
      && (!engine.byokKey || engine.byokKey === "demo");
  }

  static greet() {
    const first = document.querySelector("#ns-msgs .ns-msg.bot");
    if (first) {
      first.textContent = AssistantMount.GREETING;
    }
  }

  static async review(items) {
    let confirmed = false;
    const pageOrigin = new URL(document.URL).origin;
    if (items.length > 1) {
      for (const item of items) {
        if (item.origin === pageOrigin && Object.hasOwn(AssistantMount.DIALOGS, item.action)) {
          throw new Error(`Nothing ran. "${AssistantMount.DIALOGS[item.action].confirm}" needs its own confirmation, so ask the assistant to do that on its own.`);
        }
      }
    }
    const own = items.length === 1 && items[0].origin === pageOrigin;
    if (own && Object.hasOwn(AssistantMount.DIALOGS, items[0].action)) {
      const content = AssistantMount.dialogContent(items[0]);
      if (content.refusal) {
        throw new Error(content.refusal);
      }
      confirmed = await new Promise(AssistantMount.openDialog.bind(null, content));
    } else {
      confirmed = await AssistantMount.defaultReview(items);
    }
    AssistantMount.keepFocusInChat();
    return confirmed;
  }

  static async consent(info) {
    const answer = AssistantMount.defaultConsent(info);
    AssistantMount.keepFocusInChat();
    return answer;
  }

  static dialogContent(item) {
    const dialog = AssistantMount.DIALOGS[item.action];
    const reviewDetails = AssistantMount.reviewDetails;
    if (!reviewDetails) {
      return { refusal: "This action needs a review that could not be built." };
    }
    return reviewDetails(item, dialog);
  }

  static reviewDetails(item, dialog) {
    return dialog;
  }

  static openDialog(content, resolve) {
    const overlay = document.createElement("div");
    overlay.className = "assistant-dialog-overlay";
    const box = document.createElement("div");
    box.className = "assistant-dialog";
    const title = document.createElement("h3");
    title.textContent = content.title || "Confirm";
    title.id = "assistant-dialog-title";
    title.tabIndex = -1;
    const sentence = document.createElement("p");
    sentence.textContent = content.sentence || "";
    const row = document.createElement("div");
    row.className = "assistant-dialog-row";
    const yes = document.createElement("button");
    yes.textContent = content.confirm || "Confirm";
    yes.addEventListener("click", () => { close(true); });
    const no = document.createElement("button");
    no.textContent = content.decline || "Cancel";
    no.className = "ghost";
    no.addEventListener("click", () => { close(false); });
    const close = (value) => { overlay.remove(); resolve(value); };
    row.appendChild(no); row.appendChild(yes);
    box.appendChild(title); box.appendChild(sentence); box.appendChild(row);
    overlay.appendChild(box);
    document.body.appendChild(overlay);
    title.focus();
  }

  static keepFocusInChat() {
    const input = document.querySelector("#ns-input");
    if (input) input.focus();
  }
}

AssistantMount.start();
