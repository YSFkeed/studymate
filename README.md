# StudyMate

A study workspace for students: save lecture notes, turn them into fill-in-the-blank quizzes, make flashcards and plan study sessions. Every user has their own account, so their work follows them across devices.

**Live demo:** https://studymate-one-ruddy.vercel.app
*(The demo runs on a free Render plan, so the first load after a quiet period can take 30+ seconds while the server wakes up.)*

<!-- Add a screenshot or GIF here, e.g. ![StudyMate dashboard](docs/screenshot.png) -->

## Features
- **Accounts:** sign up, log in and log out. Notes, cards and plans are saved per user.
- **Notes:** save and delete lecture notes, and create a quick extractive summary from pasted text.
- **Quiz studio:** fill-in-the-blank questions built from the key terms in a note, with check and reveal buttons.
- **Flashcards:** create cards and flip them to review.
- **Study planner:** add dated study sessions, tick them off and remove them.
- **Sample data:** one click fills an empty workspace so you can explore straight away.

## Tech stack
- **Frontend:** HTML, CSS and vanilla JavaScript (no framework or build step), served from `public/`
- **Backend:** Node.js, Express 5
- **Database:** PostgreSQL (`pg`), with sessions stored in Postgres via `connect-pg-simple`
- **Security:** bcrypt password hashing, HTTP-only same-site session cookies, login rate limiting, a Content-Security-Policy and parameterised SQL queries

## Project structure
```
server.js          App setup: security headers, sessions, rate limiting, static files
db.js              Postgres pool and table creation
routes/auth.js     Sign up, log in, log out, current user
routes/data.js     Notes, flashcards, planner tasks, quizzes and sample data
public/            index.html, style.css, script.js
```

## API
All `/api/auth` and `/api` write requests use JSON. Everything except the auth routes and `/api/health` requires a logged-in session.

| Method | Path | Purpose |
| --- | --- | --- |
| POST | `/api/auth/signup` | Create an account and log in |
| POST | `/api/auth/login` | Log in |
| POST | `/api/auth/logout` | Log out |
| GET | `/api/auth/me` | Current user |
| GET | `/api/data` | Notes, cards, tasks and quiz count |
| POST / DELETE | `/api/notes`, `/api/notes/:id` | Add or delete a note |
| POST / DELETE | `/api/cards`, `/api/cards/:id` | Add or delete a flashcard |
| POST / PATCH / DELETE | `/api/tasks`, `/api/tasks/:id` | Add, complete or delete a study session |
| POST | `/api/quizzes` | Record a generated quiz |
| POST | `/api/seed` | Add sample data to an empty workspace |
| GET | `/api/health` | Health check |

## Run locally
You need Node.js 18+ and a PostgreSQL database.

1. Install dependencies: `npm install`
2. Create a database, for example `createdb studymate`.
3. Copy `.env.example` to `.env` and fill in `DATABASE_URL` and `SESSION_SECRET`.
4. Start the app: `npm start`
5. Open http://localhost:3000

The tables are created automatically on first start.

## Deploy on Render
1. Create a **PostgreSQL** instance on Render.
2. Create a **Web Service** from this repo (build command `npm install`, start command `npm start`).
3. In the web service's environment variables, set:
   - `DATABASE_URL`: the Postgres instance's **Internal Database URL**
   - `SESSION_SECRET`: a long random string, for example `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`
   - `NODE_ENV`: `production` (Render may already set this)
4. Deploy. The app creates its tables on startup.

Check Render's current free-tier terms: free Postgres databases have been time-limited, so accounts and notes on a free database may not last indefinitely.

## Limitations
- The summary and quiz features use simple text processing, **not AI**.
- There is no email verification or password reset yet.
- Accounts can't be deleted from the app yet.
- No automated test suite is included yet.

## Roadmap
1. AI-powered summaries and question generation through a backend endpoint (API keys stay on the server).
2. Password reset and email verification.
3. Account deletion and data export.
4. Automated tests and a CI check.

## Contributing
Issues, bug reports and pull requests are welcome. Please describe the change and how you tested it.

## License
MIT. See `LICENSE`.
