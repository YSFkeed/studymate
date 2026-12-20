const express = require("express");
const { pool } = require("../db");

const router = express.Router();

const MAX_INT = 2147483647;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function requireAuth(req, res, next) {
  if (!req.session.userId) {
    return res.status(401).json({ error: "Please log in to continue." });
  }
  next();
}

router.use(requireAuth);

function parseId(value) {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 && id <= MAX_INT ? id : null;
}

function text(value, max) {
  return String(value ?? "").trim().slice(0, max);
}

function validDate(value) {
  if (!DATE_RE.test(value)) return false;
  const d = new Date(value + "T00:00:00Z");
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

const SELECT_NOTES =
  "SELECT id, title, content, created_at AS created FROM notes WHERE user_id = $1 ORDER BY created_at DESC, id DESC";
const SELECT_CARDS =
  "SELECT id, front, back FROM cards WHERE user_id = $1 ORDER BY id DESC";
const SELECT_TASKS =
  "SELECT id, name, to_char(due_date, 'YYYY-MM-DD') AS date, done FROM tasks WHERE user_id = $1 ORDER BY due_date NULLS LAST, id";

// Everything the app needs on load, in one request.
router.get("/data", async (req, res) => {
  const uid = req.session.userId;
  const [notes, cards, tasks, quizzes] = await Promise.all([
    pool.query(SELECT_NOTES, [uid]),
    pool.query(SELECT_CARDS, [uid]),
    pool.query(SELECT_TASKS, [uid]),
    pool.query("SELECT count(*)::int AS n FROM quizzes WHERE user_id = $1", [uid]),
  ]);
  res.json({
    notes: notes.rows,
    cards: cards.rows,
    tasks: tasks.rows,
    quizCount: quizzes.rows[0].n,
  });
});

// ---- Notes ----
router.post("/notes", async (req, res) => {
  const title = text(req.body?.title, 200);
  const content = text(req.body?.content, 50000);
  if (!title || !content) {
    return res.status(400).json({ error: "Add a title and some notes first." });
  }
  const { rows } = await pool.query(
    "INSERT INTO notes (user_id, title, content) VALUES ($1, $2, $3) RETURNING id, title, content, created_at AS created",
    [req.session.userId, title, content]
  );
  res.status(201).json({ note: rows[0] });
});

router.delete("/notes/:id", async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: "Invalid id." });
  const result = await pool.query("DELETE FROM notes WHERE id = $1 AND user_id = $2", [
    id,
    req.session.userId,
  ]);
  if (!result.rowCount) return res.status(404).json({ error: "Note not found." });
  res.json({ ok: true });
});

// ---- Flashcards ----
router.post("/cards", async (req, res) => {
  const front = text(req.body?.front, 500);
  const back = text(req.body?.back, 2000);
  if (!front || !back) {
    return res.status(400).json({ error: "Add both a question and an answer." });
  }
  const { rows } = await pool.query(
    "INSERT INTO cards (user_id, front, back) VALUES ($1, $2, $3) RETURNING id, front, back",
    [req.session.userId, front, back]
  );
  res.status(201).json({ card: rows[0] });
});

router.delete("/cards/:id", async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: "Invalid id." });
  const result = await pool.query("DELETE FROM cards WHERE id = $1 AND user_id = $2", [
    id,
    req.session.userId,
  ]);
  if (!result.rowCount) return res.status(404).json({ error: "Card not found." });
  res.json({ ok: true });
});

// ---- Planner tasks ----
router.post("/tasks", async (req, res) => {
  const name = text(req.body?.name, 200);
  const date = text(req.body?.date, 10);
  if (!name) return res.status(400).json({ error: "Add a study goal first." });
  if (date && !validDate(date)) {
    return res.status(400).json({ error: "That date doesn't look right." });
  }
  const { rows } = await pool.query(
    "INSERT INTO tasks (user_id, name, due_date) VALUES ($1, $2, $3) RETURNING id, name, to_char(due_date, 'YYYY-MM-DD') AS date, done",
    [req.session.userId, name, date || null]
  );
  res.status(201).json({ task: rows[0] });
});

router.patch("/tasks/:id", async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: "Invalid id." });
  if (typeof req.body?.done !== "boolean") {
    return res.status(400).json({ error: "Invalid request." });
  }
  const { rows } = await pool.query(
    "UPDATE tasks SET done = $1 WHERE id = $2 AND user_id = $3 RETURNING id, name, to_char(due_date, 'YYYY-MM-DD') AS date, done",
    [req.body.done, id, req.session.userId]
  );
  if (!rows[0]) return res.status(404).json({ error: "Session not found." });
  res.json({ task: rows[0] });
});

router.delete("/tasks/:id", async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: "Invalid id." });
  const result = await pool.query("DELETE FROM tasks WHERE id = $1 AND user_id = $2", [
    id,
    req.session.userId,
  ]);
  if (!result.rowCount) return res.status(404).json({ error: "Session not found." });
  res.json({ ok: true });
});

// ---- Quizzes (counted for the dashboard) ----
router.post("/quizzes", async (req, res) => {
  const noteId = parseId(req.body?.noteId);
  if (!noteId) return res.status(400).json({ error: "Invalid note." });
  const note = await pool.query("SELECT 1 FROM notes WHERE id = $1 AND user_id = $2", [
    noteId,
    req.session.userId,
  ]);
  if (!note.rowCount) return res.status(404).json({ error: "Note not found." });
  await pool.query("INSERT INTO quizzes (user_id, note_id) VALUES ($1, $2)", [
    req.session.userId,
    noteId,
  ]);
  res.status(201).json({ ok: true });
});

// ---- Sample data for an empty workspace ----
const SAMPLE_NOTE = {
  title: "Introduction to database systems",
  content:
    "A database is an organised collection of data that can be stored, searched and updated efficiently. " +
    "A relational database stores information in tables made up of rows and columns. " +
    "Each table has a primary key that uniquely identifies every row. " +
    "A foreign key links a row in one table to a row in another table. " +
    "SQL is the standard language used to query and manage relational databases. " +
    "Normalisation reduces duplicated data by splitting information across related tables. " +
    "An index speeds up searches by letting the database find rows without scanning the whole table.",
};

const SAMPLE_CARDS = [
  ["What is a primary key?", "A column that uniquely identifies each row in a table."],
  ["What is a foreign key?", "A column that links a row to a row in another table."],
  ["Why use an index?", "To find rows faster without scanning the whole table."],
];

const SAMPLE_TASKS = [
  ["Revise lecture 3: normalisation", 1],
  ["Practise SQL joins", 3],
  ["Mock quiz on database basics", 6],
];

router.post("/seed", async (req, res) => {
  const uid = req.session.userId;
  const existing = await pool.query(
    "SELECT (SELECT count(*) FROM notes WHERE user_id = $1) + (SELECT count(*) FROM cards WHERE user_id = $1) + (SELECT count(*) FROM tasks WHERE user_id = $1) AS n",
    [uid]
  );
  if (Number(existing.rows[0].n) > 0) {
    return res.status(409).json({ error: "Sample data can only be added to an empty workspace." });
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("INSERT INTO notes (user_id, title, content) VALUES ($1, $2, $3)", [
      uid,
      SAMPLE_NOTE.title,
      SAMPLE_NOTE.content,
    ]);
    for (const [front, back] of SAMPLE_CARDS) {
      await client.query("INSERT INTO cards (user_id, front, back) VALUES ($1, $2, $3)", [
        uid,
        front,
        back,
      ]);
    }
    for (const [name, days] of SAMPLE_TASKS) {
      await client.query(
        "INSERT INTO tasks (user_id, name, due_date) VALUES ($1, $2, CURRENT_DATE + $3::int)",
        [uid, name, days]
      );
    }
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }

  const [notes, cards, tasks] = await Promise.all([
    pool.query(SELECT_NOTES, [uid]),
    pool.query(SELECT_CARDS, [uid]),
    pool.query(SELECT_TASKS, [uid]),
  ]);
  res.status(201).json({ notes: notes.rows, cards: cards.rows, tasks: tasks.rows });
});

module.exports = router;
