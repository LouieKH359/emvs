# Election Management and Voting System (EMVS)

**COMP 3500SEF Group 48 · 2026**

[繁體中文](README.zh-Hant.md) · English

A web system for Hong Kong public elections. Voters sign in with iAM Smart or an HKID and password, complete registration checks, cast a ballot, and can review their own choice after confirming their identity. Reviewers handle name, address, candidacy, community update and micro-poll text applications. Administrators configure elections, confirm candidates, publish results, and read an append-only operation log. The scope covers the Chief Executive Election, the Legislative Council Election, the District Council Election, and community micro-polls opened by District Councillors on livelihood issues.

First time here? Read the [tester guide](docs/tester-guide.md) for a step-by-step walkthrough, or the [demo runbook](docs/demo-runbook.md) for the 20-minute recorded route.

## Features

- **Accounts and identity**: registration and sign-in, iAM Smart QR sign-in, first-browser verification, password reset, lockout after repeated failures, and a separate administrator entrance.
- **Voter services**: registration check (phone, email, address), profile and supporting documents, address and name-change review, and “My choice”.
- **Elections**: poll and rule configuration, candidacy applications with three-level review, candidate confirmation, voting with a human check, totals and result publication, allow and exclude lists.
- **Publishing**: announcements, community updates, and micro-polls opened by District Councillors and public officers. Published content appears only after review.
- **Governance and privacy**: three-level review, rejection reasons, double confirmation, an append-only operation log, insert-only ballots with a checksum chain, and no administrator access to an individual account’s choice.
- **Interface**: Traditional Chinese and English, responsive layout, keyboard operation and an accessibility statement.

## Tech stack

| Layer | Choice |
|---|---|
| Language | TypeScript |
| Runtime | Node.js 24 |
| Web | React, Vite, React Router, react-i18next |
| API | Express, REST JSON, prefix `/api/v1` |
| Database | MySQL 8.4, InnoDB, utf8mb4, hand-written SQL migrations |
| Session | express-session, httpOnly cookie, sessions stored in MySQL |
| Deployment | Docker Compose: web (nginx), api, db |

## Repository layout

```text
.
├── emvs/                 the system
│   ├── client/           web app (with the demo console/ overlay)
│   ├── server/           API, business rules, database migrations
│   ├── shared/           types and district data shared by both sides
│   └── docs/             internal system description
├── docs/                 requirements, design, implementation, testing, process, session log
├── report/               English course report
├── ppt/                  web presentation
├── tools/                local launcher, test scripts, demo data script
├── compose.yaml          three-container delivery
└── start.cmd             local development entry point
```

## Quick start

### Delivery mode

Docker Desktop is required. From the repository root:

```bash
docker compose up -d --build
```

When `emvs-db`, `emvs-api` and `emvs-web` are healthy, open <http://localhost:8080>. The first start creates the schema, creates the default administrator and tightens database privileges on the ballot tables. Environment variables are listed in `.env.example`; the real `.env` is never committed.

### Local development

Node.js 24 and Docker Desktop are required. Double-click `start.cmd`; it prepares `.env` and opens the local console at <http://127.0.0.1:5199>. On the first run, if `emvs/node_modules` is missing, the console runs `npm install` itself before starting the API or web app (this needs network access and may take a few minutes). From there you can start MySQL, the API (4000), the web app (5173) and the tunnel separately, or start everything at once.

The console window must stay open while you use the system: closing it stops the API, web app and tunnel it started (MySQL keeps running). Closing the browser tab does not stop anything. If double-clicking `start.cmd` opens a text editor instead of a console, the `.cmd` file association on that machine is wrong; open Command Prompt, `cd` into the project folder, and run `start.cmd`, or right-click the file and choose to open it with **Windows Command Processor**. On a failed start the window now stays open so the error can be read.

Or run it manually:

```bash
docker compose up -d db
cd emvs
npm install
npm run dev:server
npm run dev:client
```

Then open <http://localhost:5173>. The console is a separate tool layer: the system still runs after deleting `start.cmd`, `tools/launcher/` and `tools/bin/`.

### Demo data

The repository ships a script instead of a database dump. A dump would carry password hashes, test accounts and a schema frozen at one commit; the script recreates the same four polls against the current schema.

With the API and web app running:

```bash
node tools/demo/prepare.mjs
```

It clears all polls and ballots, recreates the four demo polls (Chief Executive voting, Legislative Council awaiting candidate confirmation, District Council voting, community micro-poll ended with published totals), publishes one announcement, and prints the account IDs used later in the demo. The sign-in account is `R100001(1)` with password `Console1!pass`; the HKID `A123456(7)` is reserved for the registration walkthrough.

## Tests

The repository contains 56 automated acceptance checks: 46 release tests, 8 user tests and 2 self-checks. They drive a real browser through the interface and use the console to prepare accounts and polls.

```bash
# Start the web app (5173) and the API (4000), and a Chrome with
# --remote-debugging-port=9222
node tools/test/run.mjs              # all
node tools/test/run.mjs --file 30    # one group
```

Coverage, step-by-step cases and the latest result are in [`docs/testing.md`](docs/testing.md).

## Documentation

| Document | Contents |
|---|---|
| [`docs/requirements.md`](docs/requirements.md) | Functional and non-functional requirements, ethics, open questions |
| [`docs/design.md`](docs/design.md) | Context, external services, architecture, data ownership |
| [`docs/implementation.md`](docs/implementation.md) | Technology choices, layout, API, implemented behaviour, deployment |
| [`docs/testing.md`](docs/testing.md) | Test scope, cases, results |
| [`docs/process.md`](docs/process.md) | Development process, course delivery, division of work |
| [`docs/sessions.md`](docs/sessions.md) | Stage-by-stage log of substantive conversations |
| [`docs/evolution.md`](docs/evolution.md) | Requirement changes and charter evolution |
| [`docs/glossary.md`](docs/glossary.md) | Glossary |
| [`docs/simulation-contract.md`](docs/simulation-contract.md) | Two-layer convention and simulated integrations |
| [`docs/tester-guide.md`](docs/tester-guide.md) | Step-by-step guide for testers |
| [`docs/demo-runbook.md`](docs/demo-runbook.md) | 20-minute demo route and script |
| [`emvs/docs/system-charter.md`](emvs/docs/system-charter.md) | Internal system description (official wording) |
| [`report/project-report.md`](report/project-report.md) | English course report |

Presentation: [`ppt/index.html`](ppt/index.html) (web version, Chinese/English switch) and [`EMVS-presentation-GROUP48.pptx`](EMVS-presentation-GROUP48.pptx) (static, 15 slides).

## Project history

Development started on 2026-10-23 and followed requirements → design → implementation → testing. The stage-by-stage record from October to November is in [`docs/sessions.md`](docs/sessions.md) (from S-01); requirement numbers and decisions are in [`docs/requirements.md`](docs/requirements.md) and [`docs/evolution.md`](docs/evolution.md). The code was first committed on 2026-12-02, then committed in batches by feature and fix. The Git history has no backdated commits; the early process is documented by the session log and document dates.

## Maintenance

See [`AGENTS.md`](AGENTS.md) for document ownership, numbering rules and change conventions. The course report is limited to 1000 words.
