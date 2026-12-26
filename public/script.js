"use strict";

const $ = (id) => document.getElementById(id);

/* ------------------------------------------------------------------ *
 * State
 * ------------------------------------------------------------------ */
const state = { user: null, notes: [], cards: [], tasks: [], quizCount: 0 };

const VIEW_TITLES = {
  dashboard: "Overview",
  notes: "My notes",
  quiz: "Quiz studio",
  flashcards: "Flashcards",
  planner: "Study planner",
};

/* ------------------------------------------------------------------ *
 * Small helpers
 * ------------------------------------------------------------------ */
let toastTimer;
function toast(message) {
  const el = $("toast");
  el.textContent = message;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 2600);
}

// Wraps a handler so a failed request shows a message instead of breaking the page.
const guarded =
  (fn) =>
  async (...args) => {
    try {
      await fn(...args);
    } catch (err) {
      toast(err.message);
    }
  };

async function api(path, { method = "GET", body } = {}) {
  const options = { method, credentials: "same-origin", headers: {} };
  if (method !== "GET") {
    options.headers["Content-Type"] = "application/json";
    options.body = JSON.stringify(body ?? {});
  }

  let res;
  try {
    res = await fetch("/api" + path, options);
  } catch {
    throw new Error("Can't reach the server. Check your connection and try again.");
  }

  let data = null;
  try {
    data = await res.json();
  } catch {
    /* empty or non-JSON response */
  }

  if (!res.ok) {
    const err = new Error((data && data.error) || "Something went wrong. Please try again.");
    err.status = res.status;
    if (res.status === 401 && !path.startsWith("/auth/")) handleSessionExpired();
    throw err;
  }
  return data;
}

/* ------------------------------------------------------------------ *
 * Auth screen
 * ------------------------------------------------------------------ */
let authMode = "login";

function setAuthMode(mode) {
  authMode = mode;
  const signup = mode === "signup";
  document.querySelectorAll(".auth-tab").forEach((tab) => {
    const active = tab.dataset.auth === mode;
    tab.classList.toggle("active", active);
    tab.setAttribute("aria-selected", String(active));
  });
  $("nameField").classList.toggle("hidden", !signup);
  $("authTitle").innerHTML = (signup ? "Create your account" : "Welcome back") + '<span class="accent">.</span>';
  $("authSubtitle").textContent = signup
    ? "Sign up to save your notes, flashcards and plans."
    : "Log in to open your study space.";
  $("authSubmit").textContent = signup ? "Create account" : "Log in";
  $("authPassword").autocomplete = signup ? "new-password" : "current-password";
  showAuthError("");
}

function showAuthError(message) {
  const el = $("authError");
  el.textContent = message;
  el.classList.toggle("hidden", !message);
}

document.querySelectorAll(".auth-tab").forEach((tab) =>
  tab.addEventListener("click", () => setAuthMode(tab.dataset.auth))
);

$("authForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  showAuthError("");

  const name = $("authName").value.trim();
  const email = $("authEmail").value.trim();
  const password = $("authPassword").value;

  if (authMode === "signup" && !name) return showAuthError("Please enter your name.");
  if (!email || !email.includes("@")) return showAuthError("Please enter a valid email address.");
  if (!password) return showAuthError("Please enter your password.");
  if (authMode === "signup" && password.length < 8) {
    return showAuthError("Your password must be at least 8 characters.");
  }

  const button = $("authSubmit");
  button.disabled = true;
  try {
    const payload = authMode === "signup" ? { name, email, password } : { email, password };
    const { user } = await api("/auth/" + authMode, { method: "POST", body: payload });
    $("authPassword").value = "";
    await enterApp(user);
  } catch (err) {
    showAuthError(err.message);
  } finally {
    button.disabled = false;
  }
});

function showAuth(message) {
  state.user = null;
  state.notes = [];
  state.cards = [];
  state.tasks = [];
  state.quizCount = 0;
  $("appShell").classList.add("hidden");
  $("authScreen").classList.remove("hidden");
  $("quizArea").innerHTML = "";
  $("summaryResult").classList.add("hidden");
  setAuthMode("login");
  if (message) showAuthError(message);
}

function handleSessionExpired() {
  if (state.user) showAuth("Your session expired. Please log in again.");
}

async function enterApp(user) {
  state.user = user;
  const data = await api("/data");
  Object.assign(state, data);

  $("profileName").textContent = user.name;
  $("profileEmail").textContent = user.email;
  const initial = (user.name || "S").trim().charAt(0).toUpperCase() || "S";
  $("profileAvatar").textContent = initial;
  $("topAvatar").textContent = initial;

  $("authScreen").classList.add("hidden");
  $("appShell").classList.remove("hidden");
  renderAll();
  setView("dashboard");
}

$("logoutBtn").addEventListener(
  "click",
  guarded(async () => {
    await api("/auth/logout", { method: "POST" });
    showAuth();
  })
);

/* ------------------------------------------------------------------ *
 * Navigation
 * ------------------------------------------------------------------ */
function setView(name) {
  document.querySelectorAll(".view").forEach((v) => v.classList.remove("active-view"));
  $(name + "View").classList.add("active-view");
  document
    .querySelectorAll(".nav-item")
    .forEach((b) => b.classList.toggle("active", b.dataset.view === name));
  $("crumb").textContent = VIEW_TITLES[name];
  $("sidebar").classList.remove("open");
  window.scrollTo({ top: 0, behavior: "smooth" });
  if (name === "quiz") fillQuizOptions();
}

document.querySelectorAll("[data-view]").forEach((b) =>
  b.addEventListener("click", () => setView(b.dataset.view))
);
document.querySelectorAll("[data-go]").forEach((b) =>
  b.addEventListener("click", () => setView(b.dataset.go))
);
$("menuToggle").addEventListener("click", () => $("sidebar").classList.toggle("open"));
$("todayLabel").textContent = new Intl.DateTimeFormat(undefined, {
  weekday: "short",
  month: "short",
  day: "numeric",
}).format(new Date());

/* ------------------------------------------------------------------ *
 * Rendering
 * ------------------------------------------------------------------ */
function renderAll() {
  renderNotes();
  renderCards();
  renderTasks();
  fillQuizOptions();
  updateStats();
}

function updateStats() {
  $("notesCount").textContent = state.notes.length;
  $("quizCount").textContent = state.quizCount;
  $("cardCount").textContent = state.cards.length;
  $("flashcardCount").textContent = state.cards.length + (state.cards.length === 1 ? " card" : " cards");
  const empty = !state.notes.length && !state.cards.length && !state.tasks.length;
  $("sampleBanner").classList.toggle("hidden", !empty);
}

/* ------------------------------------------------------------------ *
 * Sample data
 * ------------------------------------------------------------------ */
$("loadSample").addEventListener(
  "click",
  guarded(async () => {
    const data = await api("/seed", { method: "POST" });
    state.notes = data.notes;
    state.cards = data.cards;
    state.tasks = data.tasks;
    renderAll();
    toast("Sample data added. Try the quiz studio next!");
  })
);

/* ------------------------------------------------------------------ *
 * Notes and summary
 * ------------------------------------------------------------------ */
function renderNotes() {
  const host = $("savedNotes");
  host.innerHTML = "";

  if (!state.notes.length) {
    host.innerHTML = '<div class="empty-state">Your saved notes will appear here.</div>';
    return;
  }

  state.notes.forEach((note) => {
    const item = document.createElement("div");
    item.className = "saved-item";

    const info = document.createElement("div");
    const title = document.createElement("strong");
    title.textContent = note.title;
    const meta = document.createElement("small");
    meta.textContent = new Date(note.created).toLocaleDateString() + " · " + note.content.length + " characters";
    info.append(title, meta);

    const remove = document.createElement("button");
    remove.textContent = "Delete";
    remove.addEventListener(
      "click",
      guarded(async () => {
        await api("/notes/" + note.id, { method: "DELETE" });
        state.notes = state.notes.filter((n) => n.id !== note.id);
        renderNotes();
        fillQuizOptions();
        updateStats();
        toast("Note deleted");
      })
    );

    item.append(info, remove);
    host.append(item);
  });
}

$("saveNote").addEventListener(
  "click",
  guarded(async () => {
    const title = $("noteTitle").value.trim();
    const content = $("noteContent").value.trim();
    if (!title || !content) return toast("Add a title and some notes first");

    const { note } = await api("/notes", { method: "POST", body: { title, content } });
    state.notes.unshift(note);
    renderNotes();
    fillQuizOptions();
    updateStats();
    $("noteTitle").value = "";
    $("noteContent").value = "";
    toast("Your notes have been saved");
  })
);

const STOP_WORDS = new Set(
  ("about after again also among because before being between could every first from have into more most " +
    "other over same should some such than that their them then there these they this through under very " +
    "what when where which while with would your").split(" ")
);

function splitSentences(text) {
  return (text.replace(/\s+/g, " ").match(/[^.!?]+[.!?]?/g) || []).map((s) => s.trim()).filter(Boolean);
}

function wordFrequencies(text) {
  const freq = {};
  (text.toLowerCase().match(/[a-z]{4,}/g) || []).forEach((w) => {
    if (!STOP_WORDS.has(w)) freq[w] = (freq[w] || 0) + 1;
  });
  return freq;
}

function makeSummary(text) {
  const sentences = splitSentences(text);
  if (sentences.length <= 3) return sentences.join(" ");

  const freq = wordFrequencies(text);
  const scored = sentences.map((sentence, index) => ({
    sentence,
    index,
    score: (sentence.toLowerCase().match(/[a-z]{4,}/g) || []).reduce((sum, w) => sum + (freq[w] || 0), 0),
  }));

  const keep = Math.min(4, Math.ceil(sentences.length / 3));
  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, keep)
    .sort((a, b) => a.index - b.index)
    .map((x) => x.sentence)
    .join(" ");
}

$("summariseBtn").addEventListener("click", () => {
  const content = $("noteContent").value.trim();
  if (!content) return toast("Paste some notes to summarise");
  $("summaryText").textContent = makeSummary(content);
  $("summaryResult").classList.remove("hidden");
});

$("copySummary").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText($("summaryText").textContent);
    toast("Summary copied");
  } catch {
    toast("Copy is not available in this browser");
  }
});

/* ------------------------------------------------------------------ *
 * Quiz studio: fill-in-the-blank questions built from the note
 * ------------------------------------------------------------------ */
function fillQuizOptions() {
  const select = $("quizSource");
  const current = select.value;
  select.innerHTML = '<option value="">Select a note...</option>';
  state.notes.forEach((note) => {
    const option = document.createElement("option");
    option.value = note.id;
    option.textContent = note.title;
    select.append(option);
  });
  if (state.notes.some((n) => String(n.id) === current)) select.value = current;
}

function shuffle(items) {
  const copy = items.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Picks the most important-looking word in a sentence: frequent in the note and fairly long.
function pickKeyword(sentence, freq, used) {
  const words = sentence.match(/[A-Za-z]{5,}/g) || [];
  let best = null;
  let bestScore = -Infinity;
  words.forEach((word) => {
    const lower = word.toLowerCase();
    if (STOP_WORDS.has(lower)) return;
    const score = (freq[lower] || 0) * 3 + word.length - (used.has(lower) ? 20 : 0);
    if (score > bestScore) {
      best = word;
      bestScore = score;
    }
  });
  return best;
}

function buildBlankQuestions(text, count) {
  const freq = wordFrequencies(text);
  const used = new Set();

  const candidates = splitSentences(text)
    .map((sentence, index) => ({ sentence, index }))
    .filter(({ sentence }) => {
      const words = sentence.split(/\s+/).length;
      return words >= 6 && words <= 40;
    });

  const chosen = shuffle(candidates).slice(0, count).sort((a, b) => a.index - b.index);

  const questions = [];
  chosen.forEach(({ sentence }) => {
    const answer = pickKeyword(sentence, freq, used);
    if (!answer) return;
    used.add(answer.toLowerCase());
    const pattern = new RegExp("\\b" + escapeRegExp(answer) + "\\b", "i");
    questions.push({ prompt: sentence.replace(pattern, "_____"), answer });
  });
  return questions;
}

function makeCard(title) {
  const card = document.createElement("div");
  card.className = "question-card";
  const heading = document.createElement("strong");
  heading.textContent = title;
  const feedback = document.createElement("p");
  feedback.className = "feedback";
  feedback.setAttribute("aria-live", "polite");
  card.append(heading);
  const mark = (right, message) => {
    feedback.className = "feedback " + (right ? "good" : "try");
    feedback.textContent = message;
    return right;
  };
  return { card, feedback, mark };
}

function renderChoiceQuestion(question, number) {
  const { card, feedback, mark } = makeCard(number + ". " + question.question);
  let picked = -1;
  const buttons = question.options.map((option, i) => {
    const row = document.createElement("div");
    row.className = "answer-row";
    const choice = document.createElement("button");
    choice.type = "button";
    choice.className = "secondary-btn";
    choice.textContent = "○ " + option;
    choice.setAttribute("aria-pressed", "false");
    choice.addEventListener("click", () => {
      picked = i;
      buttons.forEach((other, j) => {
        other.textContent = (j === i ? "● " : "○ ") + question.options[j];
        other.setAttribute("aria-pressed", String(j === i));
      });
    });
    row.append(choice);
    card.append(row);
    return choice;
  });
  card.append(feedback);
  card.answered = () => picked >= 0;
  card.grade = () => {
    buttons.forEach((button) => (button.disabled = true));
    const right = picked === question.answerIndex;
    const answer = right ? "✓ Correct! " : "✗ The answer is: " + question.options[question.answerIndex] + ". ";
    return mark(right, answer + question.explanation);
  };
  return card;
}

function renderQuestion(question, number) {
  const { card, feedback, mark } = makeCard(number + ". Fill in the blank:");
  const prompt = document.createElement("p");
  prompt.textContent = question.prompt;
  const input = document.createElement("input");
  input.className = "text-input";
  input.placeholder = "Your answer";
  input.setAttribute("aria-label", "Answer for question " + number);
  input.autocomplete = "off";
  card.append(prompt, input, feedback);
  card.answered = () => input.value.trim() !== "";
  card.grade = () => {
    input.disabled = true;
    const right = input.value.trim().toLowerCase() === question.answer.toLowerCase();
    return mark(right, right ? "✓ Correct!" : "✗ The answer is: " + question.answer);
  };
  return card;
}

function addSubmit(host, cards) {
  const submit = document.createElement("button");
  submit.type = "button";
  submit.className = "primary-btn";
  submit.textContent = "Submit quiz";
  const score = document.createElement("p");
  score.setAttribute("role", "status");
  submit.addEventListener("click", () => {
    const left = cards.filter((card) => !card.answered()).length;
    if (left) return (score.textContent = "Answer all questions first (" + left + " left).");
    const right = cards.filter((card) => card.grade()).length;
    score.textContent = "You scored " + right + " out of " + cards.length + ".";
    submit.disabled = true;
  });
  host.append(submit, score);
}

$("generateQuiz").addEventListener(
  "click",
  guarded(async () => {
    const note = state.notes.find((n) => String(n.id) === $("quizSource").value);
    if (!note) return toast("Choose a saved note first");

    const count = Number($("quizCountSelect").value);
    const button = $("generateQuiz");
    let questions = [];
    let render = renderQuestion;
    let message = "Practice questions created";
    button.disabled = true;
    try {
      if ($("useAi").checked) {
        try {
          ({ questions } = await api("/quiz/ai", { method: "POST", body: { noteId: note.id, count } }));
          render = renderChoiceQuestion;
          message = "AI quiz created. Check answers against your notes.";
        } catch (error) {
          message = error.message + " Showing a fill-in-the-blank quiz instead.";
        }
      }
      if (!questions.length) questions = buildBlankQuestions(note.content, count);
      if (!questions.length) return toast("Add a few longer, complete sentences to your note");

      const host = $("quizArea");
      host.innerHTML = '<div class="eyebrow">PRACTICE QUESTIONS</div>';
      const cards = questions.map((q, i) => render(q, i + 1));
      host.append(...cards);
      addSubmit(host, cards);
      if (questions.length < count) message = "Only " + questions.length + " questions could be made from this note.";
      toast(message);
    } finally {
      button.disabled = false;
    }

    await api("/quizzes", { method: "POST", body: { noteId: note.id } });
    state.quizCount += 1;
    updateStats();
  })
);

/* ------------------------------------------------------------------ *
 * Flashcards
 * ------------------------------------------------------------------ */
function renderCards() {
  const host = $("flashcardGrid");
  host.innerHTML = "";

  if (!state.cards.length) {
    host.innerHTML = '<div class="empty-state">Your flashcards will appear here.</div>';
    return;
  }

  state.cards.forEach((card) => {
    const button = document.createElement("button");
    button.className = "flashcard";
    let flipped = false;

    const label = document.createElement("span");
    label.className = "card-label";
    label.textContent = "QUESTION";
    const body = document.createElement("strong");
    body.textContent = card.front;
    const hint = document.createElement("small");
    hint.textContent = "Tap to reveal answer";
    button.append(label, body, hint);

    button.addEventListener("click", () => {
      flipped = !flipped;
      button.classList.toggle("flipped", flipped);
      label.textContent = flipped ? "ANSWER" : "QUESTION";
      body.textContent = flipped ? card.back : card.front;
      hint.textContent = flipped ? "Tap to see question" : "Tap to reveal answer";
    });

    host.append(button);
  });
}

$("addCard").addEventListener(
  "click",
  guarded(async () => {
    const front = $("cardFront").value.trim();
    const back = $("cardBack").value.trim();
    if (!front || !back) return toast("Add both a question and an answer");

    const { card } = await api("/cards", { method: "POST", body: { front, back } });
    state.cards.unshift(card);
    renderCards();
    updateStats();
    $("cardFront").value = "";
    $("cardBack").value = "";
    toast("Flashcard added");
  })
);

/* ------------------------------------------------------------------ *
 * Study planner
 * ------------------------------------------------------------------ */
function sortTasks() {
  state.tasks.sort((a, b) => {
    if (a.date && b.date) return a.date.localeCompare(b.date) || a.id - b.id;
    if (a.date) return -1;
    if (b.date) return 1;
    return a.id - b.id;
  });
}

function renderTasks() {
  const host = $("taskList");
  host.innerHTML = "";

  if (!state.tasks.length) {
    host.innerHTML = '<div class="empty-state">Your planned sessions will appear here.</div>';
    return;
  }

  sortTasks();
  state.tasks.forEach((task) => {
    const item = document.createElement("div");
    item.className = "task-item" + (task.done ? " done" : "");

    const check = document.createElement("input");
    check.type = "checkbox";
    check.className = "task-check";
    check.checked = task.done;
    check.setAttribute("aria-label", "Mark " + task.name + " as done");
    check.addEventListener(
      "change",
      guarded(async () => {
        try {
          const { task: updated } = await api("/tasks/" + task.id, {
            method: "PATCH",
            body: { done: check.checked },
          });
          task.done = updated.done;
        } catch (err) {
          check.checked = task.done;
          throw err;
        }
        renderTasks();
      })
    );

    const info = document.createElement("div");
    const title = document.createElement("strong");
    title.textContent = task.name;
    const date = document.createElement("small");
    date.textContent = task.date
      ? new Date(task.date + "T12:00:00").toLocaleDateString(undefined, {
          weekday: "short",
          month: "short",
          day: "numeric",
        })
      : "No date";
    info.append(title, date);

    const remove = document.createElement("button");
    remove.textContent = "Remove";
    remove.addEventListener(
      "click",
      guarded(async () => {
        await api("/tasks/" + task.id, { method: "DELETE" });
        state.tasks = state.tasks.filter((t) => t.id !== task.id);
        renderTasks();
        updateStats();
      })
    );

    item.append(check, info, remove);
    host.append(item);
  });
}

$("addTask").addEventListener(
  "click",
  guarded(async () => {
    const name = $("taskName").value.trim();
    const date = $("taskDate").value;
    if (!name) return toast("Add a study goal first");

    const { task } = await api("/tasks", { method: "POST", body: { name, date } });
    state.tasks.push(task);
    renderTasks();
    updateStats();
    $("taskName").value = "";
    toast("Study session added");
  })
);

/* ------------------------------------------------------------------ *
 * Start: restore the session if there is one
 * ------------------------------------------------------------------ */
let resetToken = new URLSearchParams(location.hash.slice(1)).get("reset");

function openReset() {
  const choosing = Boolean(resetToken);
  $("authForm").classList.add("hidden");
  document.querySelector(".auth-tabs").classList.add("hidden");
  $("forgotLink").textContent = "Back to log in";
  $("resetForm").classList.remove("hidden");
  $("authTitle").textContent = "Reset password";
  $("authSubtitle").textContent = choosing ? "Choose a new password." : "We'll email you a reset link.";
  $("resetLabel").textContent = choosing ? "New password" : "Email";
  $("resetInput").type = choosing ? "password" : "email";
  $("resetInput").autocomplete = choosing ? "new-password" : "email";
  $("resetSubmit").textContent = choosing ? "Save new password" : "Send reset link";
}

$("forgotLink").addEventListener("click", () => {
  if ($("resetForm").classList.contains("hidden")) return openReset();
  location.href = location.pathname;
});

$("resetForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const value = $("resetInput").value;
  $("resetSubmit").disabled = true;
  try {
    const body = resetToken ? { token: resetToken, password: value } : { email: value.trim() };
    const { message } = await api(resetToken ? "/auth/reset" : "/auth/forgot", { method: "POST", body });
    $("resetStatus").textContent = message;
    $("resetInput").value = "";
    if (resetToken) history.replaceState(null, "", location.pathname);
  } catch (err) {
    $("resetStatus").textContent = err.message;
  } finally {
    $("resetSubmit").disabled = false;
  }
});

(async function boot() {
  if (resetToken) {
    showAuth();
    return openReset();
  }
  try {
    const { user } = await api("/auth/me");
    await enterApp(user);
  } catch {
    showAuth();
  }
})();
