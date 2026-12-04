import { openBrowser, newSession, signIn } from "./harness.mjs";

const browser = await openBrowser();
const session = await newSession(browser);
await signIn(session, "R100001(1)", "Console1!pass");

for (const id of ["1801", "1816", "1826"]) {
  const poll = await session.api("GET", `/api/v1/polls/${id}`);
  console.log(`POLL ${id}`, poll.status, JSON.stringify(poll.body).slice(0, 1800));
  const ballot = await session.api("GET", `/api/v1/polls/${id}/ballot`);
  console.log(`BALLOT ${id}`, ballot.status, JSON.stringify(ballot.body).slice(0, 1800));
  const mine = await session.api("POST", `/api/v1/polls/${id}/my-choice`, {});
  console.log(`MYCHOICE ${id}`, mine.status, JSON.stringify(mine.body).slice(0, 1200));
}

const prof = await session.api("GET", "/api/v1/profile");
console.log("PROFILE", JSON.stringify(prof.body, null, 2).slice(0, 3000));

await session.close();
await browser.close();
