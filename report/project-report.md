GitHub: https://github.com/LouieKH359/emvs

# Election Management and Voting System (EMVS)

**COMP 3500SEF Software Engineering | Group 48 | 2026**

## 1. Introduction

EMVS is a web system for Hong Kong public elections: the Chief Executive, Legislative Council and District Council elections, plus community micro-polls opened by District Councillors. Voters sign in with iAM Smart or an HKID and password, complete registration checks, cast a ballot, and review their own choice after confirming the last four HKID characters. Reviewers handle name, address, candidacy and publishing applications. Administrators configure polls, confirm candidates, publish results and read an append-only log. The interface is bilingual in Traditional Chinese and English.

It ships with reproducible setup. `docker compose up --build` starts MySQL, the API and an nginx-served web app at `http://localhost:8080`; `start.cmd` starts the development stack with a local console. The README covers both and demo data.

## 2. Software process

We followed a requirements-first, incremental process, writing the scope, 71 functional requirements, five non-functional requirements and 21 configuration rules, then implementing one coherent slice at a time: accounts, registration checks, candidacy and review, ballots, results, publishing and administration. Each slice ended with a working interface, migration, API checks and acceptance tests. Requirement numbers run through interface, service, test and report, keeping decisions traceable.

A session log of over 170 stages records each change, decision and file touched. Separate requirements, design, implementation, testing and evolution documents let this report be compressed without inventing a past. Git was used from the first integrated build; commits explain why a change was made.

## 3. Requirements engineering

Stakeholders are voters, reviewers at three levels, publishing roles (Chief Executive, legislators, government officials and District Councillors) and administrators. Functional requirements cover identity, registration, candidacy, voting, results, publishing and governance; non-functional ones cover privacy, integrity, availability and usability.

Two decisions shaped the architecture. An administrator must never see how an individual voted, only aggregate totals. Submitted ballots are insert-only, with a checksum chain that makes tampering detectable. Both are enforced in the database, not only in the API.

Requirements were versioned, not silently rewritten. The policy-summary feature (FR-04, FR-27) was cancelled in December 2026 and removed everywhere. Visibility of totals before publication (FR-25) changed from "visible to voters who had voted" to "hidden by default, with an administrator switch". Each change is logged in evolution and reflected in design and implementation.

## 4. Design and architecture

The system is three-tier: a React single-page application calls a REST API under `/api/v1`; the API is an Express service in TypeScript; MySQL 8.4 stores accounts, elections, ballots, review records and audit entries. Sessions live in MySQL and travel in an httpOnly cookie. In production nginx serves the built client and proxies `/api` to the API container. Docker Compose describes three services plus a one-off grant job.

The domain model centres on `accounts`, `elections`, `poll_options`, `ballots`, `ballot_choices`, `candidacy_applications`, `review_actions` and `operation_logs`. An election moves through draft, not started, voting, closed, ended and confirmed, with cancellation as a terminal branch. One service validates every transition, so API, administrator interface and automatic changes share the same rules.

External services sit behind gateways with production-shaped interfaces but local course adapters. This kept the system independent of missing credentials; the substitution is documented in the simulation contract, not hidden in the interface.

## 5. Implementation and security

The API is organised by feature: routes validate input, services own transactions and rules, and a small data layer issues hand-written SQL. Migrations are numbered and forward-only. The client uses React Router, react-i18next and hand-written CSS; no component library is used, keeping the visual language consistent and the bundle small.

Security is layered. Passwords are hashed with scrypt and a per-user salt. Session cookies are httpOnly and same-site; idle sessions end after 15 minutes. A new browser must pass a phone or email code once before password sign-in is trusted. The application's database account has no `UPDATE` or `DELETE` privilege on ballots, ballot choices, review actions and the operation log; a separate script applies grants. Ballot submission locks the election row, computes a checksum from poll, options, a per-ballot nonce and the previous checksum, then inserts. A one-time human-check ticket is consumed only after a valid ballot is stored, so a failed attempt does not restart the voter. These choices favour auditability over convenience.

## 6. Testing and validation

Validation combines automated acceptance checks with manual walkthroughs. The suite contains 55 checks: 45 release tests derived from the requirement catalogue, eight end-to-end user journeys and two self-checks. A runner drives a real Chromium browser, creates accounts and polls through the local console, and asserts what a person sees and what the API returns. Tests cover weak passwords, duplicate HKIDs, iAM Smart binding, address review, candidacy age, ballot counts, ticket reuse, timeouts, result publication, role expiry, lists and keyboard voting.

It found defects unit tests would miss: an age calculation comparing a JavaScript `Date` as a string, a ticket consumed before ballot validation, totals exposed to the wrong audience, and overflowing mobile layouts. Each fix added a regression assertion. The final run passed 55 of 55 checks. Manual checks covered visual hierarchy, bilingual text and the demo route.

## 7. Evolution and maintenance

Maintenance is first-class. The project removed a completed feature (policy summary) without dead routes or strings, tightened rules after an audit, and added candidate confirmation, page timeouts, rescheduling and a message centre. Each change updated requirements, design, implementation, tests and session log in one commit series.

Future work: connect real iAM Smart and reCAPTCHA services, add observability and backup rehearsal, and replace the local console with an operations tool. The current system is a complete course deliverable, not a claim of production readiness.

## 8. Conclusion

EMVS shows a traceable process from requirements to evolution. Privacy and ballot integrity live in the database, rules live in services rather than screens, and the test suite exercises the system as a voter or reviewer would. The result is a working, documented, reproducible platform, with limitations stated rather than hidden.
