# StudyMate

StudyMate is an open-source student study workspace built with HTML, CSS and vanilla JavaScript.

## Current MVP features
- Responsive dashboard
- Save and delete lecture notes (stored in browser localStorage)
- Create a simple extractive summary from pasted notes
- Generate basic practice prompts from saved notes
- Create and review flashcards
- Add, complete and remove study-planner tasks

## Run locally
1. Download or clone this project.
2. Open `index.html` in a modern browser.
3. No build tools or package installation are required.

For the best development experience, use VS Code with the Live Server extension.

## Important implementation note
This is an early front-end MVP. The summary and quiz features use simple browser-side text processing; they are **not AI-powered yet**. Data is stored locally in the browser and is not synced between devices. Do not put API keys in client-side JavaScript.

## Planned next steps
1. Add an AI backend endpoint for summaries and question generation.
2. Add input validation, accessible feedback and automated tests.
3. Add optional account-based cloud sync.
4. Publish a live demo and invite student feedback.
5. Document issues and welcome community contributions.

## Contributing
Issues, bug reports and pull requests are welcome. Please describe the change and how you tested it.

## License
MIT — see `LICENSE`.
