(() => {
  "use strict";

  const CHAT_URL = "https://gen.pollinations.ai/v1/chat/completions";
  const EMBED_URL = "https://gen.pollinations.ai/v1/embeddings";
  const CHAT_MODEL = "openai/gpt-5.4-nano";
  const EMBED_MODEL = "openai/text-embedding-3-small";

  const $ = (id) => document.getElementById(id);
  const connect = document.querySelector("polli-connect");
  const banner = $("connectBanner");

  // ---------- question pool ----------
  // Open questions: many answers are valid, and the obvious ones are obvious.
  const POOL = [
    "Name a country that starts with the letter S.",
    "Name a colour you would never paint a bedroom.",
    "Name something you would find in a kitchen drawer.",
    "Name a job that did not exist thirty years ago.",
    "Name a fruit that is annoying to eat in public.",
    "Name a city people visit for the food alone.",
    "Name something you would pack for a week at the beach.",
    "Name a word that sounds like a compliment but is not.",
    "Name an animal that would be a terrible house pet.",
    "Name a song everyone knows the first line of.",
    "Name something that is always cold.",
    "Name a smell that instantly reminds people of childhood.",
    "Name a film that is better than the book.",
    "Name an object that is useless without its other half.",
    "Name a place you would go to be alone.",
    "Name something people collect but never use.",
    "Name a sport that looks easy and is not.",
    "Name a food that is better cold than hot.",
    "Name a word people always misspell.",
    "Name something you can hear from a kilometre away.",
    "Name a fictional character everyone would recognise.",
    "Name something you do every morning without thinking.",
    "Name a machine that is surprisingly old.",
    "Name a tree that looks wrong in a city.",
    "Name a drink that splits a room.",
    "Name something that is always in the last place you look.",
    "Name a game children invent on the spot.",
    "Name a texture people either love or hate.",
    "Name a building you would show a first-time visitor.",
    "Name something that gets worse the more you clean it.",
    "Name an insect people forgive for being in the house.",
    "Name a phrase that only makes sense in one language.",
    "Name something you would never buy second-hand.",
    "Name a sound that means something is about to go wrong.",
    "Name a food that tastes better with the wrong sauce.",
    "Name something everyone pretends to enjoy.",
    "Name a shape that appears in nature more than people expect.",
    "Name a tool that has barely changed in a century.",
    "Name a word that sounds like what it means.",
    "Name something you would rescue from your home in a fire.",
  ];

  const dayIndex = () => {
    const d = new Date();
    return Math.floor(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) / 86400000);
  };
  const dayKey = () => {
    const d = new Date();
    return d.getUTCFullYear() + "-" + String(d.getUTCMonth() + 1).padStart(2, "0") + "-" + String(d.getUTCDate()).padStart(2, "0");
  };

  // Deterministic shuffle: same questions for everyone on the same UTC day.
  function pickQuestions(seed, n) {
    const idx = POOL.map((_, i) => i);
    let s = seed >>> 0 || 1;
    const rnd = () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
    for (let i = idx.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [idx[i], idx[j]] = [idx[j], idx[i]];
    }
    return idx.slice(0, n).map((i) => POOL[i]);
  }

  // ---------- state ----------
  let apiKey = null;
  let questions = [];
  let answers = [];      // {text, result:null|cache}
  let scored = false;
  let busy = false;

  const storeKey = () => "rarest-answer:" + dayKey();

  function load() {
    try {
      const raw = localStorage.getItem(storeKey());
      if (!raw) return;
      const j = JSON.parse(raw);
      if (!Array.isArray(j) || j.length !== answers.length) return;
      j.forEach((item, i) => {
        answers[i].text = String(item.text || "");
        answers[i].result = item.result || null;
      });
      scored = j.some((x) => x && x.result);
    } catch (_) {}
  }
  function save() {
    try {
      localStorage.setItem(storeKey(), JSON.stringify(answers.map((a) => ({ text: a.text, result: a.result }))));
    } catch (_) {}
  }

  // ---------- connection ----------
  const setConnected = (on) => {
    banner.classList.toggle("hide", on);
    const pill = $("connPill");
    if (pill) pill.hidden = !on;
    syncButtons();
    if (!on) setStatus("Connect with Pollinations to answer and score.", "");
  };
  const readKey = () => {
    const next = (connect && connect.apiKey) || null;
    if (next === apiKey) return;
    apiKey = next;
    setConnected(!!apiKey);
  };
  if (connect) {
    connect.addEventListener("change", readKey);
    // The widget does not always emit `change` (session restore on reload),
    // so poll the public property as a cheap fallback.
    setInterval(readKey, 1000);
    readKey();
  } else {
    setStatus("Could not load the Pollinations connect widget. Check your connection and reload.", "err");
  }

  // ---------- http ----------
  async function describeError(res) {
    let detail = "";
    try {
      const j = await res.json();
      const e = j && j.error;
      detail = e ? String(e.message || e) : JSON.stringify(j).slice(0, 180);
    } catch (_) {}
    if (res.status === 401) return "Pollinations rejected the session. Reconnect and try again.";
    if (res.status === 402 || res.status === 403) return "This needs credits. Add a little Pollen to your balance, or lower the budget in the sign-in panel.";
    if (res.status === 429) return "Rate limited. Wait a few seconds and try again.";
    return "Request failed (" + res.status + ")" + (detail ? ": " + detail : ".");
  }

  async function chat(messages, opts) {
    if (!apiKey) throw new Error("Not connected to Pollinations.");
    const o = opts || {};
    const res = await fetch(CHAT_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + apiKey },
      body: JSON.stringify({
        model: CHAT_MODEL,
        messages,
        temperature: o.temperature == null ? 0.3 : o.temperature,
        max_tokens: o.max_tokens || 400,
      }),
    });
    if (!res.ok) throw new Error(await describeError(res));
    const data = await res.json();
    const m = data.choices && data.choices[0] && data.choices[0].message;
    return (m && m.content ? m.content : "").trim();
  }

  async function embed(texts) {
    if (!apiKey) throw new Error("Not connected to Pollinations.");
    const res = await fetch(EMBED_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + apiKey },
      body: JSON.stringify({ model: EMBED_MODEL, input: texts }),
    });
    if (!res.ok) throw new Error(await describeError(res));
    const data = await res.json();
    const rows = (data.data || []).map((d) => d.embedding).filter(Boolean);
    if (rows.length !== texts.length) throw new Error("Unexpected embedding response.");
    return rows;
  }

  const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };
  const cosine = (a, b) => {
    const d = Math.sqrt(dot(a, a)) * Math.sqrt(dot(b, b));
    return d === 0 ? 0 : dot(a, b) / d;
  };

  function parseJSON(text) {
    if (!text) return null;
    let s = text.trim();
    const fence = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fence) s = fence[1].trim();
    const start = s.indexOf("{");
    const end = s.lastIndexOf("}");
    if (start === -1 || end === -1 || end <= start) return null;
    try { return JSON.parse(s.slice(start, end + 1)); } catch (_) { return null; }
  }

  // Ask the model to judge validity and to list the answers most people give.
  async function judge(question, answer) {
    const sys = [
      "You grade answers to open trivia questions.",
      "Return strict JSON only, with this shape:",
      '{"valid": true|false, "reason": "one short sentence", "common": ["answer", "..."]}',
      "`valid` is true when the answer is a plausible, correct answer to the question.",
      "Be generous with phrasing, synonyms and regional variants; reject only answers that miss the question.",
      "`common` lists the 8 answers that most people would give, in order from most to least obvious.",
      "Each entry is 1 to 4 words, lowercase, no numbering, no punctuation at the end.",
      "Never include the player's answer in `common`.",
    ].join(" ");
    const usr = "Question: " + question + "\nPlayer answer: " + answer;
    const raw = await chat([{ role: "system", content: sys }, { role: "user", content: usr }], { temperature: 0.2, max_tokens: 320 });
    const j = parseJSON(raw);
    if (!j || typeof j.valid !== "boolean" || !Array.isArray(j.common)) return null;
    const common = j.common.map((x) => String(x).trim().toLowerCase()).filter((x) => x && x.length < 40).slice(0, 10);
    return { valid: j.valid, reason: String(j.reason || "").slice(0, 160), common };
  }

  // ---------- rendering ----------
  function setStatus(text, kind) {
    const el = $("status");
    el.textContent = text || "";
    el.className = "status" + (kind ? " " + kind : "");
  }

  function syncButtons() {
    const on = !!apiKey && !busy;
    $("scoreBtn").disabled = !on;
    $("revealBtn").disabled = !on;
    $("clearBtn").disabled = busy;
    document.querySelectorAll("input[data-q]").forEach((inp) => {
      inp.disabled = !apiKey || busy || scored;
    });
  }

  function renderQuestions() {
    const list = $("qList");
    list.innerHTML = "";
    questions.forEach((q, i) => {
      const li = document.createElement("li");
      const head = document.createElement("div");
      head.className = "qhead";
      const num = document.createElement("span");
      num.className = "qn";
      num.textContent = String(i + 1);
      const qt = document.createElement("p");
      qt.className = "qtext";
      qt.textContent = q;
      head.appendChild(num);
      head.appendChild(qt);
      li.appendChild(head);

      const body = document.createElement("div");
      body.className = "qbody";
      const lab = document.createElement("label");
      lab.className = "sr";
      lab.setAttribute("for", "ans" + i);
      lab.textContent = "Your answer to question " + (i + 1);
      const inp = document.createElement("input");
      inp.type = "text";
      inp.id = "ans" + i;
      inp.dataset.q = String(i);
      inp.autocomplete = "off";
      inp.spellcheck = false;
      inp.maxLength = 60;
      inp.placeholder = "One or two words";
      inp.value = answers[i].text || "";
      inp.addEventListener("input", () => {
        answers[i].text = inp.value;
        if (scored) {
          scored = false;
          answers[i].result = null;
          $("scoreBox").hidden = true;
        }
        save();
        syncButtons();
      });
      inp.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          const next = document.getElementById("ans" + (i + 1));
          if (next) next.focus();
        }
      });
      body.appendChild(lab);
      body.appendChild(inp);
      li.appendChild(body);

      const res = document.createElement("div");
      res.className = "result hide";
      res.id = "res" + i;
      li.appendChild(res);

      list.appendChild(li);
      if (answers[i].result) paintResult(i, answers[i].result);
    });
    syncButtons();
  }

  function paintResult(i, r) {
    const box = $("res" + i);
    if (!box) return;
    box.classList.remove("hide");
    box.innerHTML = "";
    const v = document.createElement("div");
    v.className = "verdict " + (r.valid ? "ok" : "no");
    v.textContent = r.valid
      ? "Valid answer · " + r.rarity + "% rare"
      : "Not an answer to this question";
    box.appendChild(v);

    if (r.valid) {
      const bar = document.createElement("div");
      bar.className = "bar";
      const fill = document.createElement("span");
      fill.style.width = Math.max(2, Math.min(100, r.rarity)) + "%";
      bar.appendChild(fill);
      box.appendChild(bar);
      const meta = document.createElement("div");
      meta.className = "meta";
      const left = document.createElement("span");
      left.textContent = "closest obvious answer: " + (r.closest || "—");
      const pts = document.createElement("span");
      pts.className = "pts";
      pts.textContent = "+" + r.points + " pts";
      meta.appendChild(left);
      meta.appendChild(pts);
      box.appendChild(meta);
    }
    if (r.reason) {
      const p = document.createElement("p");
      p.className = "why";
      p.textContent = r.reason;
      box.appendChild(p);
    }
    if (r.common && r.common.length) {
      const chips = document.createElement("div");
      chips.className = "chips";
      r.common.slice(0, 8).forEach((c) => {
        const chip = document.createElement("span");
        chip.className = "chip";
        chip.textContent = c;
        chips.appendChild(chip);
      });
      box.appendChild(chips);
    }
  }

  function paintScore() {
    const done = answers.filter((a) => a.result && a.result.valid);
    const total = done.reduce((s, a) => s + a.result.points, 0);
    const rar = done.length ? Math.round(done.reduce((s, a) => s + a.result.rarity, 0) / done.length) : 0;
    $("scoreBox").hidden = false;
    $("totalPts").innerHTML = total + '<small> / 100</small>';
    $("validCount").innerHTML = done.length + '<small> / 5</small>';
    $("rarityAvg").innerHTML = rar + '<small>%</small>';
  }

  function paintDay() {
    const d = new Date();
    $("dayLabel").textContent = d.toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" });
    $("dayNote").textContent = "Five questions for everyone · resets at midnight UTC.";
  }

  // ---------- actions ----------
  async function scoreAll() {
    if (busy) return;
    const filled = answers.filter((a) => a.text.trim());
    if (filled.length < questions.length) {
      setStatus("Answer all five questions first — you answered " + filled.length + ".", "err");
      return;
    }
    busy = true;
    syncButtons();
    setStatus("Judging your answers with " + CHAT_MODEL + "…", "");
    try {
      const judged = [];
      for (let i = 0; i < questions.length; i++) {
        setStatus("Judging answer " + (i + 1) + " of " + questions.length + "…", "");
        const r = await judge(questions[i], answers[i].text.trim());
        if (!r) throw new Error("The model returned an unreadable judgement. Try again.");
        judged.push(r);
      }

      // One embedding call for every answer and every obvious answer.
      const texts = [];
      const groups = judged.map((r, i) => {
        const start = texts.length;
        texts.push(answers[i].text.trim());
        r.common.forEach((c) => texts.push(c));
        return { start, count: r.common.length + 1 };
      });
      setStatus("Comparing your answers with the most obvious ones…", "");
      const vecs = await embed(texts);

      judged.forEach((r, i) => {
        const g = groups[i];
        const mine = vecs[g.start];
        let best = -1;
        let closest = "";
        for (let k = 0; k < r.common.length; k++) {
          const c = cosine(mine, vecs[g.start + 1 + k]);
          if (c > best) { best = c; closest = r.common[k]; }
        }
        const rarity = r.valid && best >= 0
          ? Math.max(0, Math.min(100, Math.round((1 - best) * 100)))
          : 0;
        const points = Math.round((rarity / 100) * 20);
        answers[i].result = {
          valid: r.valid,
          reason: r.reason,
          common: r.common,
          closest,
          rarity,
          points,
        };
        paintResult(i, answers[i].result);
      });

      scored = true;
      paintScore();
      save();
      syncButtons();
      setStatus("Scored. Edit an answer to try for a rarer one.", "ok");
    } catch (err) {
      setStatus(err.message || String(err), "err");
    } finally {
      busy = false;
      syncButtons();
    }
  }

  async function revealObvious() {
    if (busy) return;
    busy = true;
    syncButtons();
    try {
      for (let i = 0; i < questions.length; i++) {
        setStatus("Finding the obvious answers for question " + (i + 1) + "…", "");
        const r = await judge(questions[i], answers[i].text.trim() || "no answer yet");
        const box = $("res" + i);
        box.classList.remove("hide");
        box.innerHTML = "";
        const p = document.createElement("p");
        p.className = "why";
        p.textContent = "Most people answer:";
        box.appendChild(p);
        const chips = document.createElement("div");
        chips.className = "chips";
        (r && r.common && r.common.length ? r.common : ["the model sent nothing back"]).slice(0, 8).forEach((c) => {
          const chip = document.createElement("span");
          chip.className = "chip";
          const you = answers[i].text.trim().toLowerCase() === c;
          if (you) chip.className += " you";
          chip.textContent = c;
          chips.appendChild(chip);
        });
        box.appendChild(chips);
        answers[i].common = r ? r.common : null;
      }
      setStatus("Pick something none of those answers say.", "ok");
    } catch (err) {
      setStatus(err.message || String(err), "err");
    } finally {
      busy = false;
      syncButtons();
    }
  }

  function clearAll() {
    answers = questions.map(() => ({ text: "", result: null }));
    scored = false;
    $("scoreBox").hidden = true;
    try { localStorage.removeItem(storeKey()); } catch (_) {}
    renderQuestions();
    setStatus("Cleared. Today's questions are still the same.", "");
  }

  // ---------- boot ----------
  questions = pickQuestions(dayIndex() + 7, 5);
  answers = questions.map(() => ({ text: "", result: null }));
  paintDay();
  load();
  renderQuestions();
  if (scored) paintScore();
  setConnected(!!apiKey);

  $("scoreBtn").addEventListener("click", scoreAll);
  $("revealBtn").addEventListener("click", revealObvious);
  $("clearBtn").addEventListener("click", clearAll);

  // Test hook: the harness reads this instead of guessing at internals.
  window.__app = {
    get questions() { return questions.slice(); },
    get answers() { return answers.map((a) => ({ text: a.text, result: a.result })); },
    get scored() { return scored; },
    get apiKey() { return apiKey; },
    setAnswer(i, text) { answers[i].text = text; },
    judge,
    cosine,
    pickQuestions,
  };
})();
