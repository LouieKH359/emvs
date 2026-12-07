GitHub: https://github.com/LouieKH359/emvs

# Election Management and Voting System (EMVS)

**COMP 3500SEF Software Engineering | Group 48 | 2026**

## 1. Introduction

EMVS is a web system for Hong Kong public elections: the Chief Executive, Legislative Council and District Council elections, plus community micro-polls opened by District Councillors. Voters sign in with iAM Smart or an HKID and password, pass registration checks, cast a ballot, and review their own choice after confirming the last four HKID characters. Reviewers handle name, address, candidacy and publishing applications. Administrators configure polls, confirm candidates, publish results and read an append-only log. The interface is bilingual in Traditional Chinese and English.

It ships with reproducible setup: `docker compose up --build` starts MySQL, the API and an nginx-served web app at `http://localhost:8080`; `start.cmd` runs the development stack. The README covers both.

## 2. Software process

We followed an incremental process that began with an outline description: the actors, the scope and the election rules, because eligibility and anonymity cannot be invented twice and a single delivery in December was impossible. The outline grew — it started as a voting system and became one useful between elections, adding manifestos, announcements, community updates and District Councillor micro-polls. Seventy-one functional requirements, five non-functional requirements and 21 configuration rules fixed that level; the November progress review and the December deadline were the milestones (Figure 1). Missing credentials for iAM Smart and reCAPTCHA were closed as a risk by putting both behind gateways with local adapters.

Each increment ended in a version that ran: one slice — accounts, registration checks, candidacy and review, ballots, results, publishing, administration — with a working interface, migration, API checks and acceptance tests. Validation fed changes back into the specification, not into a rewrite: totals visibility (FR-25) changed, the policy-summary feature was cancelled and removed, and requirement numbers ran through interface, service, test and report. A session log of over 170 stages records each decision; Git was used from the first integrated build, and mistakes are undone with `revert`.

![Figure 1](fig1.png)

## 3. Requirements engineering

Stakeholders are voters, reviewers at three levels, publishing roles and administrators. Functional requirements cover identity, registration, candidacy, voting, results and publishing; non-functional ones cover privacy, integrity, availability and usability.

Two decisions shaped the architecture. An administrator must never see how an individual voted, only aggregate totals. Submitted ballots are insert-only, with a checksum chain that makes tampering detectable. Both are enforced in the database.

Requirements were versioned, not silently rewritten. Numbering let a cancelled feature be traced through interface, service and tests: the policy-summary feature (FR-04, FR-27) was cancelled in December 2026 and removed everywhere rather than left as dead code. Visibility of totals before publication (FR-25) changed from “visible to voters who had voted” to “hidden by default, with an administrator switch”. Each change is logged in evolution and reflected in design and implementation.

## 4. Design and architecture

Three tiers: a React single-page application calls a REST API under `/api/v1`; the API is an Express service in TypeScript; MySQL 8.4 stores accounts, elections, ballots, review records and audit entries. nginx serves the built client and proxies `/api` to the API container. The split keeps session and rule state out of the browser.

![Figure 2](fig2.png)

The domain model centres on `accounts`, `elections`, `poll_options`, `ballots`, `ballot_choices`, `candidacy_applications`, `review_actions` and `operation_logs`. One service validates every election transition, so the API, the administrator interface and the automatic start and close share the same rules; a closed poll reopens only if its close time is moved forward, and never after it is ended, confirmed or cancelled (Figure 2).

## 5. Implementation

The API is organised by feature: routes validate input, services own transactions and rules, and a small data layer issues hand-written SQL. Twenty-five migrations are numbered and forward-only, and the balloting tables are append-only, so an auditor can reconstruct what was stored and when. The client uses React Router, react-i18next and hand-written CSS; no component library is used, keeping the bundle small.

Security is layered: scrypt password hashes, httpOnly same-site session cookies, a 15-minute idle cut-off, and a database account with no `UPDATE` or `DELETE` on ballots, choices, review actions and the operation log. Ballot submission locks the election row, computes a checksum from poll, options, a per-ballot nonce and the previous checksum, then inserts; a human-check ticket is consumed only after a valid ballot is stored. These choices favour auditability over convenience.

## 6. Testing and validation

Validation combines automated acceptance checks with manual walkthroughs. The suite holds 55 checks: 45 release tests derived from the requirement catalogue, so a failing check names the requirement it protects; eight end-to-end journeys; and two self-checks. A runner drives a real Chromium browser and asserts what a person sees and what the API returns. It covers weak passwords, duplicate HKIDs, address review, ballot counts, ticket reuse, timeouts, eligibility and result publication.

It found defects unit tests would miss: an age calculation comparing a `Date` as a string, a ticket consumed before ballot validation, and totals exposed to the wrong audience. Each fix added a regression assertion. Every page is keyboard-operable and its states carry text as well as colour (NFR-05). The final run passed 55 of 55.

## 7. Evolution and maintenance

It removed a completed feature (policy summary) without dead routes or strings, tightened rules after an audit, and added candidate confirmation, page timeouts and a message centre. Each change updated requirements, design, implementation, tests and session log in one commit series, so the documents cannot drift from the code.

Future work: real iAM Smart and reCAPTCHA, observability, and an operations tool in place of the local console. The current system is a complete course deliverable, not a claim of production readiness.

## 8. Conclusion

EMVS shows a traceable path from requirements to evolution: privacy and integrity live in the database, rules live in services rather than screens, and the tests exercise the system as a voter or reviewer would. It is a working, documented platform with its limitations stated rather than hidden.
