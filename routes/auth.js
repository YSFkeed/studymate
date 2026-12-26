const express = require("express");
const bcrypt = require("bcryptjs");
const { pool } = require("../db");

const router = express.Router();

const crypto = require("crypto");
const nodemailer = require("nodemailer");
const { rateLimit } = require("express-rate-limit");

// Never build the emailed link from request headers: they can be forged.
const APP_URL = process.env.APP_URL || "https://studymate-one-ruddy.vercel.app";
const sha256 = (value) => crypto.createHash("sha256").update(value).digest("hex");
const resetLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  message: { error: "Too many attempts. Please try again later." },
});

router.post("/forgot", resetLimiter, async (req, res) => {
  const { SMTP_USER, SMTP_PASS } = process.env;
  if (!SMTP_USER || !SMTP_PASS) {
    return res.status(503).json({ error: "Password reset is not set up yet." });
  }
  const email = String(req.body?.email ?? "").trim().toLowerCase();
  const done = { message: "If that email has an account, a reset link is on its way. Check your spam folder too." };
  const user = (await pool.query("SELECT id FROM users WHERE email = $1", [email])).rows[0];
  if (!user) {
    console.log("Reset: no account for that email");
    return res.json(done);
  }

  const token = crypto.randomBytes(32).toString("hex");
  await pool.query("DELETE FROM password_resets WHERE user_id = $1", [user.id]);
  await pool.query(
    "INSERT INTO password_resets (token_hash, user_id, expires_at) VALUES ($1, $2, now() + interval '30 minutes')",
    [sha256(token), user.id]
  );
  try {
    const info = await nodemailer
      .createTransport({ service: "gmail", auth: { user: SMTP_USER, pass: SMTP_PASS } })
      .sendMail({
        from: `StudyMate <${SMTP_USER}>`,
        to: email,
        subject: "Reset your StudyMate password",
        text: `Choose a new password here (valid for 30 minutes):\n${APP_URL}/#reset=${token}\n\nIf you didn't ask for this, ignore this email.`,
      });
    console.log("Reset: email accepted by Gmail", info.response);
  } catch (err) {
    console.error("Reset email failed:", err.message);
  }
  res.json(done);
});

router.post("/reset", resetLimiter, async (req, res) => {
  const token = String(req.body?.token ?? "");
  const password = String(req.body?.password ?? "");
  if (password.length < 8 || Buffer.byteLength(password) > 72) {
    return res.status(400).json({ error: "Use a password of 8 to 72 characters." });
  }
  const passwordHash = await bcrypt.hash(password, BCRYPT_COST);
  // Deleting while reading makes each link single use.
  const row = (await pool.query(
    "DELETE FROM password_resets WHERE token_hash = $1 AND expires_at > now() RETURNING user_id",
    [sha256(token)]
  )).rows[0];
  if (!row) return res.status(400).json({ error: "That link is invalid or has expired." });

  await pool.query("UPDATE users SET password_hash = $1 WHERE id = $2", [passwordHash, row.user_id]);
  await pool.query("DELETE FROM session WHERE sess->>'userId' = $1", [String(row.user_id)]);
  res.json({ message: "Password changed. You can log in now." });
});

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
