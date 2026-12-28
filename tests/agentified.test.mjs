// Checks that the agentified site's network, manifest and actions work together.
// Run: node --test "<site>/tests/*.test.mjs"   (Node 22 does not accept a bare folder.)
// These tests load the real network, manifest and page code. They do not call an LLM
// provider: they drive the site's own actions directly.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { AgentNetwork, validateNetwork } from "../runtime/kernel.js";
import { ActionRegistry } from "../runtime/actions.js";

const NETWORK_NAME = "upsc_prep_shelf";
const BASE = "http://localhost:8080";

const config = JSON.parse(await readFile(new URL(`../${NETWORK_NAME}.network.json`, import.meta.url), "utf8"));
const manifest = JSON.parse(await readFile(new URL("../agent-manifest.json", import.meta.url), "utf8"));

test("network validates against the runtime", () => {
  const network = new AgentNetwork(config, NETWORK_NAME);
  assert.doesNotThrow(() => validateNetwork(network, manifest));
});

test("manifest lists every action the site registers", async () => {
  const registry = new ActionRegistry();
  const scope = { base: BASE, network: NETWORK_NAME };
  const { SiteActions } = await import("../site-actions.js");
  SiteActions.registerActions({
    register: (definition) => registry.register(scope, definition),
  });
  const registered = registry.catalog(scope).map(a => a.name);
  for (const name of manifest.actions.agentTools) {
    assert.ok(registered.includes(name), `action ${name} not registered`);
  }
});

test("list_kits returns all seven kits", async () => {
  const { App } = await import("../script.js");
  const res = await App.page.listKits();
  assert.equal(res.ok, true);
  assert.equal(res.kits.length, 7);
  for (const k of res.kits) {
    assert.ok(k.title && k.section && k.downloads.pdf.startsWith("https://github.com/upscaspirant2027/"));
  }
});

test("get_kit refuses an unknown id and serves a known one", async () => {
  const { App } = await import("../script.js");
  const bad = await App.page.getKit("ballet");
  assert.equal(bad.ok, false);
  assert.match(bad.reason, /No kit/);
  const good = await App.page.getKit("economy");
  assert.equal(good.ok, true);
  assert.equal(good.kit.id, "economy");
});

test("economy drill session scores a right and a wrong answer", async () => {
  const { App } = await import("../script.js");
  const start = await App.page.startQuiz("economy", 2);
  assert.equal(start.ok, true);
  const q1 = start.quiz.open_question;
  assert.ok(q1 && q1.options && q1.options.length === 4);
  // find the correct answer by reading the kit's own key
  const kit = await App.page.getKit("economy");
  const item = kit.data.mcq_drills.find(m => `economy-mcq-${m.num}` === q1.id);
  const letters = q1.options.map(o => o.slice(0, 1));
  const right = item.answer;
  const wrong = letters.find(l => l !== right);
  const a1 = await App.page.submitAnswer(q1.id, wrong);
  assert.equal(a1.ok, true);
  assert.equal(a1.verdict, "wrong");
  assert.equal(a1.correct_answer, right);
  const q2 = a1.next;
  const a2 = await App.page.submitAnswer(q2, right);
  assert.equal(a2.ok, true);
  assert.equal(a2.verdict, "correct");
  assert.equal(a2.score.done, true);
  assert.equal(a2.score.right, 1);
});

test("submit_answer refuses without an open drill", async () => {
  const { App } = await import("../script.js");
  await App.page.clearQuiz();
  const res = await App.page.submitAnswer("economy-mcq-1", "A");
  assert.equal(res.ok, false);
  assert.match(res.reason, /No drill running/);
});

test("geography recall drill reveals answers one at a time", async () => {
  const { App } = await import("../script.js");
  const start = await App.page.startRecall("geography", 2);
  assert.equal(start.ok, true);
  const id = start.recall.open_question.id;
  const reveal = await App.page.revealAnswer(id);
  assert.equal(reveal.ok, true);
  assert.ok(reveal.answer.length > 3);
  const wrongId = await App.page.revealAnswer("geography-recall-99");
  assert.equal(wrongId.ok, false);
  await App.page.clearQuiz();
});

test("clear_drill returns the page to the shelf", async () => {
  const { App } = await import("../script.js");
  const res = await App.page.clearQuiz();
  assert.equal(res.ok, true);
  const st = App.page.getState();
  assert.equal(st.view, "shelf");
  assert.equal(st.drill, null);
});
