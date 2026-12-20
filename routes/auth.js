const express = require("express");
const bcrypt = require("bcryptjs");
const { pool } = require("../db");

const router = express.Router();

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const BCRYPT_COST = 12;
// Used so a login for an unknown email takes as long as one for a real account.
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", BCRYPT_COST);

// Replace the session id on login/signup to prevent session fixation.
function startSession(req, userId) {
  return new Promise((resolve, reject) => {
    req.session.regenerate((err) => {
      if (err) return reject(err);
      req.session.userId = userId;
      req.session.save((saveErr) => (saveErr ? reject(saveErr) : resolve()));
    });
  });
}

router.post("/signup", async (req, res) => {
  const body = req.body || {};
  const name = String(body.name ?? "").trim().slice(0, 80);
  const email = String(body.email ?? "").trim().toLowerCase();
  const password = String(body.password ?? "");

  if (!name) return res.status(400).json({ error: "Please enter your name." });
  if (!EMAIL_RE.test(email) || email.length > 254) {
    return res.status(400).json({ error: "Please enter a valid email address." });
  }
  if (password.length < 8) {
    return res.status(400).json({ error: "Your password must be at least 8 characters." });
  }
  // bcrypt ignores anything past 72 bytes, so reject longer passwords.
  if (Buffer.byteLength(password) > 72) {
    return res.status(400).json({ error: "Your password is too long (72 bytes maximum)." });
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_COST);

  let user;
  try {
    const result = await pool.query(
      "INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3) RETURNING id, name, email",
      [name, email, passwordHash]
    );
    user = result.rows[0];
  } catch (err) {
    if (err.code === "23505") {
      return res.status(409).json({ error: "An account with that email already exists." });
    }
    throw err;
  }

  await startSession(req, user.id);
  res.status(201).json({ user });
});

router.post("/login", async (req, res) => {
  const body = req.body || {};
  const email = String(body.email ?? "").trim().toLowerCase();
  const password = String(body.password ?? "");

  const { rows } = await pool.query(
    "SELECT id, name, email, password_hash FROM users WHERE email = $1",
    [email]
  );
  const row = rows[0];
  const matches = await bcrypt.compare(password, row ? row.password_hash : DUMMY_HASH);

  if (!row || !matches) {
    return res.status(401).json({ error: "Incorrect email or password." });
  }

  await startSession(req, row.id);
  res.json({ user: { id: row.id, name: row.name, email: row.email } });
});

router.post("/logout", (req, res) => {
  req.session.destroy(() => {
    res.clearCookie("studymate.sid");
    res.json({ ok: true });
  });
});

router.get("/me", async (req, res) => {
  if (!req.session.userId) return res.status(401).json({ error: "Not signed in." });

  const { rows } = await pool.query("SELECT id, name, email FROM users WHERE id = $1", [
    req.session.userId,
  ]);
  if (!rows[0]) {
    return req.session.destroy(() => res.status(401).json({ error: "Not signed in." }));
  }
  res.json({ user: rows[0] });
});

module.exports = router;
