// UPSC Prep Shelf - page logic. The same operations the manual UI uses are
// exposed to the site's assistant through site-actions.js.

const state = {
  kits: null,              // index array
  data: {},                // kit id -> full data
  view: "shelf",           // shelf | kit | quiz
  currentKit: null,
  quiz: null,              // {kit, items:[{id,q,options,answer}], idx, answers:{id:choice}, done}
  recall: null,            // {kit, items, idx, revealed:{}}
  scorecard: [],           // finished quizzes
};

async function loadJSON(url) {
  if (typeof process !== "undefined" && process.versions && process.versions.node) {
    // The site's own tests run in Node, where fetch cannot read a file: URL.
    const { readFile } = await import("node:fs/promises");
    const { fileURLToPath } = await import("node:url");
    return JSON.parse(await readFile(fileURLToPath(url), "utf8"));
  }
  const r = await fetch(url);
  if (!r.ok) throw new Error(`HTTP ${r.status} for ${url}`);
  return r.json();
}

async function loadKits() {
  if (!state.kits) {
    const j = await loadJSON(new URL("./data/kits.json", import.meta.url));
    state.kits = j.kits;
  }
  return state.kits;
}

async function loadKit(id) {
  if (!state.data[id]) {
    try {
      state.data[id] = await loadJSON(new URL(`./data/${encodeURIComponent(id)}.json`, import.meta.url));
    } catch (e) {
      return null;
    }
  }
  return state.data[id];
}

// Build one drill bank per kit from whatever the kit carries.
function drillBank(d, kitId) {
  const items = [];
  (d.mcq_drills || []).forEach(q => items.push({
    id: `${kitId}-mcq-${q.num}`, q: q.q, options: (q.options || []).map(o => `${o.letter}) ${o.text}`),
    answer: q.answer, type: "mcq",
  }));
  (d.passages || []).forEach(p => p.questions.forEach(q => items.push({
    id: `${kitId}-passage-${p.label}-${q.num}`,
    q: `Passage ${p.label} (${p.style}): ${q.q}`,
    passage: (p.text || "").trim(),
    options: (q.options || []).map(o => `${o.letter}) ${o.text}`),
    answer: q.answer, type: "mcq",
  })));
  (d.recall_drills || []).forEach(q => items.push({
    id: `${kitId}-recall-${q.num}`, q: q.q, options: null, answer: q.answer, type: "recall",
  }));
  return items;
}

function shufflePick(arr, n) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a.slice(0, n);
}

export const App = {
  page: {
    // ---- read operations (shared by UI and assistant) ----
    async listKits() { const k = await loadKits(); return { ok: true, kits: k }; },

    async getKit(id) {
      const kits = await loadKits();
      const meta = kits.find(k => k.id === id);
      if (!meta) return { ok: false, reason: `No kit with id "${id}". Valid ids: ${kits.map(k => k.id).join(", ")}.` };
      const d = await loadKit(id);
      return { ok: true, kit: meta, data: d };
    },

    async getTraps(id) {
      const d = await loadKit(id);
      if (!d) return { ok: false, reason: `Unknown kit id "${id}".` };
      return { ok: true, kit: id, traps: d.traps || [] };
    },

    async getDrills(id, count) {
      const kits = await loadKits();
      if (!kits.find(k => k.id === id)) return { ok: false, reason: `Unknown kit id "${id}".` };
      const d = await loadKit(id);
      const bank = drillBank(d, id);
      if (!bank.length) return { ok: false, reason: `Kit "${id}" has no drill bank on this site. Its downloads carry the practice material.` };
      const n = Math.max(1, Math.min(count || bank.length, bank.length, 10));
      return { ok: true, kit: id, count: n, total: bank.length,
               drills: shufflePick(bank, n).map(x => ({ id: x.id, q: x.q, options: x.options, type: x.type, passage: x.passage })) };
    },

    // ---- quiz operations (change page state) ----
    async startQuiz(id, count) {
      const kits = await loadKits();
      if (!kits.find(k => k.id === id)) return { ok: false, reason: `Unknown kit id "${id}".` };
      const d = await loadKit(id);
      const mcq = drillBank(d, id).filter(x => x.type === "mcq");
      if (!mcq.length) return { ok: false, reason: `Kit "${id}" has no multiple-choice bank; its drills are recall style. Use get_drills instead.` };
      const n = Math.max(1, Math.min(count || 5, mcq.length, 10));
      const items = shufflePick(mcq, n);
      state.quiz = { kit: id, items, idx: 0, answers: {}, done: false };
      state.view = "quiz";
      render();
      return { ok: true, quiz: quizState() };
    },

    async submitAnswer(id, choice) {
      if (!state.quiz || state.quiz.done) return { ok: false, reason: "No drill running. Start one with start_drill first." };
      const qz = state.quiz;
      const item = qz.items[qz.idx];
      if (!item) return { ok: false, reason: "No drill running." };
      if (item.id !== id) return { ok: false, reason: `The open question is ${item.id}, not ${id}. Answer it first.` };
      const letter = String(choice || "").trim().toUpperCase().replace(/[^A-D]/g, "");
      if (!"ABCD".includes(letter) || !item.options) return { ok: false, reason: "Give the option letter A, B, C or D." };
      qz.answers[item.id] = letter;
      const right = letter === item.answer;
      qz.idx += 1;
      if (qz.idx >= qz.items.length) { qz.done = true; state.scorecard.push(quizState()); }
      render();
      return { ok: true, question: item.id, your_choice: letter, correct_answer: item.answer, verdict: right ? "correct" : "wrong",
               next: qz.done ? null : qz.items[qz.idx].id, score: quizState() };
    },

    async revealAnswer(id) {
      if (!state.recall) return { ok: false, reason: "No recall drill open. Start one with start_recall first." };
      const r = state.recall;
      const item = r.items[r.idx];
      if (!item || item.id !== id) return { ok: false, reason: `The open recall question is ${item ? item.id : "none"}, not ${id}.` };
      r.revealed[item.id] = true;
      render();
      return { ok: true, question: item.id, answer: item.answer };
    },

    async startRecall(id, count) {
      const kits = await loadKits();
      if (!kits.find(k => k.id === id)) return { ok: false, reason: `Unknown kit id "${id}".` };
      const d = await loadKit(id);
      const rec = drillBank(d, id).filter(x => x.type === "recall");
      if (!rec.length) return { ok: false, reason: `Kit "${id}" has no recall drills.` };
      const n = Math.max(1, Math.min(count || 5, rec.length, 10));
      state.recall = { kit: id, items: shufflePick(rec, n), idx: 0, revealed: {} };
      state.view = "quiz";
      render();
      return { ok: true, recall: recallState() };
    },

    async clearQuiz() {
      state.quiz = null; state.recall = null; state.view = "shelf"; render();
      return { ok: true, note: "Drill cleared. The shelf is back." };
    },

    getState() {
      return {
        view: state.view,
        currentKit: state.currentKit,
        kits_count: state.kits ? state.kits.length : null,
        drill: state.quiz ? quizState() : null,
        recall: state.recall ? recallState() : null,
        scorecard: state.scorecard,
      };
    },
  },
};

function quizState() {
  const qz = state.quiz;
  if (!qz) return null;
  const answered = Object.keys(qz.answers).length;
  const right = qz.items.filter(i => qz.answers[i.id] && qz.answers[i.id] === i.answer).length;
  return {
    kit: qz.kit, total: qz.items.length, answered, right,
    score: `${right}/${answered}`,
    done: qz.done,
    open_question: qz.done ? null : {
      id: qz.items[qz.idx].id, q: qz.items[qz.idx].q, options: qz.items[qz.idx].options,
      passage: qz.items[qz.idx].passage || null, type: qz.items[qz.idx].type,
    },
  };
}

function recallState() {
  const r = state.recall;
  if (!r) return null;
  return {
    kit: r.kit, total: r.items.length, revealed: Object.keys(r.revealed).length,
    open_question: r.items[r.idx] ? {
      id: r.items[r.idx].id, q: r.items[r.idx].q, type: "recall",
      answer_shown: !!r.revealed[r.items[r.idx].id],
    } : null,
    done: r.idx >= r.items.length,
  };
}

// ---------- rendering ----------
const $ = sel => document.querySelector(sel);

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

async function renderShelf() {
  const kits = await loadKits();
  const grid = $("#kit-grid");
  grid.innerHTML = "";
  kits.forEach(k => {
    const c = el("div", "card");
    c.appendChild(el("div", "section", k.section));
    c.appendChild(el("h3", null, k.title));
    c.appendChild(el("p", null, k.description));
    c.appendChild(el("div", "contents", k.contents.join(" · ")));
    const acts = el("div", "actions");
    const openBtn = el("button", "small", "Open kit");
    openBtn.addEventListener("click", () => openKit(k.id));
    acts.appendChild(openBtn);
    if (k.has_quiz) {
      const quizBtn = el("button", "small ghost", "Drill me");
      quizBtn.addEventListener("click", () => quickDrill(k.id));
      acts.appendChild(quizBtn);
    }
    const dl = el("a", "plain small", "PDF");
    dl.href = k.downloads.pdf; dl.target = "_blank"; dl.rel = "noopener";
    acts.appendChild(dl);
    c.appendChild(acts);
    grid.appendChild(c);
  });
}

async function openKit(id) {
  const kits = await loadKits();
  const meta = kits.find(k => k.id === id);
  if (!meta) return;
  const d = await loadKit(id);
  state.view = "kit"; state.currentKit = id;
  $("#shelf-view").hidden = true; $("#quiz-view").hidden = true;
  $("#kit-view").hidden = false;
  const head = $("#kit-head"); head.innerHTML = "";
  head.appendChild(el("div", "section", meta.section));
  head.appendChild(el("h2", null, meta.title));
  head.appendChild(el("p", "muted", meta.description));
  const dl = el("div", "actions");
  const a1 = el("a", "plain", "Download the PDF"); a1.href = meta.downloads.pdf; a1.target = "_blank"; a1.rel = "noopener";
  const a2 = el("a", "plain", "Download the docx"); a2.href = meta.downloads.docx; a2.target = "_blank"; a2.rel = "noopener";
  dl.appendChild(a1); dl.appendChild(el("span", "muted", " · ")); dl.appendChild(a2);
  head.appendChild(dl);
  if (meta.has_quiz) {
    const acts = el("div", "actions");
    const b = el("button", "small", "Drill me from this kit");
    b.addEventListener("click", () => quickDrill(id));
    acts.appendChild(b); head.appendChild(acts);
  }

  const body = $("#kit-body"); body.innerHTML = "";
  if (d.traps && d.traps.length) {
    const blk = el("div", "block"); blk.appendChild(el("h3", null, "Traps UPSC loves"));
    const ul = el("ul");
    d.traps.forEach(t => ul.appendChild(el("li", null, t)));
    blk.appendChild(ul); body.appendChild(blk);
  }
  (d.tables || []).forEach(rows => {
    const blk = el("div", "block");
    const tbl = el("table");
    rows.forEach((r, i) => {
      const tr = el("tr");
      r.forEach(cell => { const c = el(i === 0 ? "th" : "td", null, cell); tr.appendChild(c); });
      tbl.appendChild(tr);
    });
    blk.appendChild(tbl); body.appendChild(blk);
  });
  if (d.themes && d.themes.length) {
    const blk = el("div", "block"); blk.appendChild(el("h3", null, "Recurring themes"));
    const ul = el("ul");
    d.themes.forEach(t => ul.appendChild(el("li", null, `${t.paper === "paper1" ? "Paper I: " : "Paper II: "}${t.theme}`)));
    blk.appendChild(ul); body.appendChild(blk);
  }
  if (d.practice_questions && d.practice_questions.length) {
    const blk = el("div", "block"); blk.appendChild(el("h3", null, "Practice questions"));
    const ol = el("ol");
    d.practice_questions.forEach(t => ol.appendChild(el("li", null, t.q)));
    blk.appendChild(ol); body.appendChild(blk);
  }
  if (d.recall_drills && d.recall_drills.length) {
    const blk = el("div", "block"); blk.appendChild(el("h3", null, "Recall drills"));
    const ol = el("ol");
    d.recall_drills.forEach(q => ol.appendChild(el("li", null, q.q)));
    blk.appendChild(ol);
    const note = el("p", "muted", "Answers sit in the kit's own answer section - use Drill me, or the assistant, to be quizzed on these.");
    blk.appendChild(note); body.appendChild(blk);
  }
  window.scrollTo({ top: 0 });
}

function renderQuiz() {
  $("#kit-view").hidden = true; $("#shelf-view").hidden = true;
  $("#quiz-view").hidden = false;
  const head = $("#quiz-head"); const body = $("#quiz-body"); const card = $("#quiz-scorecard");
  head.innerHTML = ""; body.innerHTML = ""; card.innerHTML = "";
  const qz = state.quiz, rec = state.recall;
  if (rec) {
    head.appendChild(el("h2", null, "Recall drill"));
    const item = rec.items[rec.idx];
    if (!item) {
      body.appendChild(el("p", null, "Recall drill finished. Open a kit to start another."));
      return;
    }
    head.appendChild(el("p", "muted", `Kit: ${rec.kit} - question ${rec.idx + 1} of ${rec.items.length}`));
    body.appendChild(el("p", "drill-q", item.q));
    const b = el("button", "small", rec.revealed[item.id] ? "Answer below" : "Show answer");
    b.addEventListener("click", async () => { await App.page.revealAnswer(item.id); });
    body.appendChild(b);
    if (rec.revealed[item.id]) body.appendChild(el("p", "verdict ok", item.answer));
    const next = el("button", "small ghost", "Next question");
    next.addEventListener("click", () => { rec.idx += 1; render(); });
    body.appendChild(next);
    return;
  }
  if (!qz) { body.appendChild(el("p", null, "No drill running.")); return; }
  head.appendChild(el("h2", null, "Drill"));
  head.appendChild(el("p", "muted", `Kit: ${qz.kit} - question ${qz.idx + 1} of ${qz.items.length}`));
  if (qz.done) {
    const st = quizState();
    const box = el("div", "score-box");
    box.appendChild(el("p", null, "Drill finished."));
    box.appendChild(el("p", "big", st.score));
    card.appendChild(box);
    const again = el("button", "small", "Another round");
    again.addEventListener("click", () => quickDrill(qz.kit));
    card.appendChild(again);
    return;
  }
  const item = qz.items[qz.idx];
  if (item.passage) { const p = el("div", "passage", item.passage); body.appendChild(p); }
  body.appendChild(el("p", "drill-q", item.q));
  const letters = ["A", "B", "C", "D"];
  item.options.forEach((opt, i) => {
    const b = el("button", "opt", opt);
    b.addEventListener("click", async () => { await App.page.submitAnswer(item.id, letters[i]); });
    body.appendChild(b);
  });
  if (state.view === "quiz") {
    const st = quizState();
    const box = el("div", "score-box muted");
    box.appendChild(el("span", null, `Score so far: ${st.score}`));
    card.appendChild(box);
  }
}

async function quickDrill(id) {
  const kits = await loadKits();
  const meta = kits.find(k => k.id === id);
  const d = await loadKit(id);
  const bank = drillBank(d, id);
  const mcq = bank.filter(x => x.type === "mcq");
  const rec = bank.filter(x => x.type === "recall");
  if (mcq.length && (!rec.length || Math.random() < 0.7)) {
    await App.page.startQuiz(id, Math.min(5, mcq.length));
  } else if (rec.length) {
    await App.page.startRecall(id, Math.min(5, rec.length));
  } else {
    openKit(id);
  }
}

function render() {
  if (!inBrowser) return;
  if (state.view === "kit") { /* kit view is already mounted */ return; }
  if (state.view === "quiz") { renderQuiz(); return; }
  $("#kit-view").hidden = true; $("#quiz-view").hidden = true;
  $("#shelf-view").hidden = false;
}

// Boot the UI only in a browser. In Node (the site's own tests import this module),
// document is undefined and only App is exposed.
const inBrowser = typeof document !== "undefined" && typeof fetch === "function";
if (inBrowser) {
  $("#back-btn").addEventListener("click", () => { state.view = "shelf"; state.currentKit = null; render(); });
  $("#quiz-back-btn").addEventListener("click", async () => { await App.page.clearQuiz(); });
  renderShelf();
  render();
}
