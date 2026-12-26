require("dotenv").config();

const path = require("path");
const express = require("express");
const session = require("express-session");
const PgSession = require("connect-pg-simple")(session);
const { rateLimit } = require("express-rate-limit");

const { pool, initDb } = require("./db");
const authRoutes = require("./routes/auth");
const dataRoutes = require("./routes/data");
const quizRoutes = require("./routes/quiz");

const isProd = process.env.NODE_ENV === "production";
const PORT = process.env.PORT || 3000;

if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is not set. See .env.example.");
  process.exit(1);
}
if (isProd && !process.env.SESSION_SECRET) {
  console.error("SESSION_SECRET must be set in production.");
  process.exit(1);
}

const app = express();

// Render sits behind a proxy; this lets secure cookies and rate limits work.
app.set("trust proxy", 1);

// Basic security headers.
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader(
    "Content-Security-Policy",
    [
      "default-src 'self'",
      "script-src 'self'",
      "style-src 'self' https://fonts.googleapis.com",
      "font-src https://fonts.gstatic.com",
      "img-src 'self' data:",
      "connect-src 'self'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
    ].join("; ")
  );
  next();
});

app.use(express.json({ limit: "200kb" }));

// State-changing API calls must be JSON. Browsers can't send that cross-site
// without a CORS preflight, which this server never approves.
app.use("/api", (req, res, next) => {
  if (!["GET", "HEAD", "OPTIONS"].includes(req.method) && !req.is("application/json")) {
    return res.status(415).json({ error: "Content-Type must be application/json." });
  }
  next();
});

app.use(
  session({
    name: "studymate.sid",
    secret: process.env.SESSION_SECRET || "dev-only-secret-change-me",
    resave: false,
    saveUninitialized: false,
    store: new PgSession({ pool, createTableIfMissing: true }),
    cookie: {
      httpOnly: true,
      sameSite: "lax",
      secure: isProd,
      maxAge: 14 * 24 * 60 * 60 * 1000,
    },
  })
);

// Slow down password guessing.
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  skipSuccessfulRequests: true,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: "Too many attempts. Please try again in a few minutes." },
});
app.use(["/api/auth/login", "/api/auth/signup"], authLimiter);

app.get("/api/health", async (req, res) => {
  await pool.query("SELECT 1");
  res.json({ status: "success", message: "StudyMate backend is running!" });
});

app.use("/api/auth", authRoutes);
app.use("/api", quizRoutes);
app.use("/api", dataRoutes);
app.use("/api", (req, res) => res.status(404).json({ error: "Not found." }));

// Only the public/ folder is served, never the server source or .env.
app.use(express.static(path.join(__dirname, "public")));

app.use((err, req, res, next) => {
  if (err.type === "entity.too.large") {
    return res.status(413).json({ error: "That is too large to save." });
  }
  if (err.type === "entity.parse.failed") {
    return res.status(400).json({ error: "Invalid request." });
  }
  console.error(err);
  res.status(500).json({ error: "Something went wrong on our side. Please try again." });
});

initDb()
  .then(() => {
    app.listen(PORT, () => console.log(`StudyMate running on port ${PORT}`));
  })
  .catch((err) => {
    console.error("Could not start the database:", err.message);
    process.exit(1);
  });
