# Verity — presentation and team material

Everything below is written to be said out loud or handed to a teammate.

---

## 1. The 30-second pitch

> Every AI document tool you have seen today is one prompt behind a file picker. It reads the invoice and tells you the total. It never checks whether the total is right.
>
> Verity runs four agents instead of one. A router classifies the document. An extractor pulls the fields. A verifier calls real tools — a calculator, a date engine, an IBAN checksum — and refuses to do arithmetic in its head. An analyst weighs every check and gives a verdict.
>
> Then the important part: it shows you where the model and the code disagreed. That gap is where bad documents get through.

---

## 2. Why this wins on each judging axis

### Delivery (does it actually work?)
- It is live, on a phone, with no login: **https://a7med580.github.io/verity-doc-analyzer/**
- It analyzes a **real PDF you hand it**, not a canned recording. There is a sample built into the page so the demo cannot be killed by bad wifi.
- Measured, not claimed: one invoice → four agents → verdict in **6.7 seconds**, **5 model calls**, **~9k tokens**.
- It catches three planted errors in a real invoice: a subtotal that does not match the line items, a due date before the issue date, and a bank IBAN that fails its checksum.

### Skill usage (is it really agentic?)
The judge's question is "where is the agent, or is this a wrapper?" Answer with the trace on screen:

| Technique | Where it is in the product | Why it is not decoration |
|---|---|---|
| **Role separation** | 4 agents, 4 system instructions, 4 outputs | Each has a different objective (fidelity, suspicion, judgement). One prompt cannot hold all three. |
| **Tool use / function calling** | `calc`, `days_between`, `check_iban` | The model *decides* which checks to run and calls them. It is forbidden from doing the arithmetic itself. |
| **Deterministic compute over model compute** | Money and dates | LLMs are probabilistic. Money is not. This is the architectural claim of the whole project. |
| **Structured output contracts** | Every step returns typed JSON | Each agent's output is the next agent's input. No prose parsing between steps. |
| **Self-verification / critique** | Verifier → Analyst | The system argues with itself before it answers you. |
| **Graceful degradation** | Model fallback chain, `unknown` checks | It reports what it could not verify instead of guessing. |
| **Observability** | Trace panel: steps, tools, tokens, models, latency | The reasoning is inspectable, not a black box. |

### Presentation (can it be shown and understood in 2 minutes?)
- One screen, one action. Upload → watch four cards fill → verdict.
- The verdict is colour-coded and readable from the back of the room: **CLEAR / NEEDS A HUMAN LOOK / DO NOT PROCESS**.
- The trace animates while it runs, so there is never dead air.
- The report card is styled like paper on a dark instrument panel: the app is the lab, the result is the document.

---

## 3. Live demo script (2 minutes)

**Before you start:** open the link, tap **API key**, paste the key, tap **Save**. Then close the key panel. Do this before you are on stage.

1. **(10s) Frame the problem.** "Every tool here reads documents. Almost none of them check their own arithmetic."
2. **(15s) Tap "Invoice with an error".** Say: "This is a real invoice PDF. Three things are wrong with it and nothing on the page looks wrong."
3. **(30s) Let it run.** Narrate the cards as they light up: "Router — it's an invoice, and it flags that it holds bank details. Extractor — pulling the fields. Verifier — here is where it stops trusting the model."
4. **(30s) Point at the tool lines as they appear.** "`calc` says the line items sum to 1120. The invoice says 1090. `days_between` says the due date is seven days *before* the issue date. `check_iban` says the bank account fails its checksum."
5. **(15s) Read the verdict.** "DO NOT PROCESS. Three high findings, each with the evidence quote."
6. **(15s) Prove it is not a doom machine.** Tap "Clean invoice". All checks pass, verdict CLEAR. "It does not cry wolf."
7. **(15s) Flip it to Arabic.** Tap the language button. "Same document, same checks, Arabic verdict, right-to-left layout." This lands well with a local workshop.
8. **(10s) Close.** "Four agents, three tools, six seconds, free tier. The code is public."

**If something breaks live**
- Wifi dies → the samples are bundled in the page, so it still runs if the network is there for the API. If the API is down, say so and show the saved report: open the link, and the repo's `samples/example-run.json` renders the same result.
- A 503 from Google → the fallback chain handles it; you will see "unavailable, trying next model" in the trace. Narrate it as designed resilience, because it is.
- Key rejected → paste it again; a 400 is surfaced as plain text, not a crash.

---

## 4. Likely questions, with answers

**"Isn't this just a prompt?"**
No. Four separate calls with different instructions, and a function-calling loop where the model chooses tools. The trace shows five model calls and five tool calls for one invoice. You can read `pipeline.js` in one sitting.

**"Why not use one big model and trust it?"**
Because a model asked to add 300 + 580 + 240 + 300 will sometimes say 1420, confidently. A calculator will not. We let the model do the reading and the judgement, and the code do the arithmetic. When they disagree, we show the disagreement instead of hiding it.

**"How accurate is it?"**
On clean, machine-readable documents it extracts every field we test. On photos it depends on the photo. The design choice that matters: when it is not sure, it says `unknown` or `not verified` rather than inventing a value. The verdict vocabulary has a middle state (`review`) for exactly that.

**"What about privacy?"**
No server of ours. The document goes from the browser to Google and nowhere else. Nothing is stored: refresh and the run is gone. The router also flags documents with ID numbers, bank details or medical data.

**"What does it cost?"**
Free tier. One run is five requests and about nine thousand tokens. The UI prints the real numbers per run so nobody has to take our word for it.

**"What is fake?"**
Nothing in the analysis path. The limits are real and listed: one document at a time, image quality matters, no cross-document reconciliation yet.

**"Could it handle contracts?"**
Yes — the router already classifies contracts, and the extractor pulls parties, dates and obligations. Clause-by-clause review against a checklist is the next build, not a rewrite.

**"Why not a bigger model?"**
For reading and structuring, the fast model is enough and it is free. The expensive part of accuracy here is the tools, not the parameters. We would rather spend on verification than on fluency.

---

## 5. Honest limits (say these before a judge finds them)

- One document at a time; no batch or cross-document reconciliation.
- Photo quality drives extraction quality.
- The verifier can only check what the document contains; missing information becomes `unknown`, not a pass.
- Free-tier quota means the occasional 503; the fallback chain absorbs it but adds seconds.
- The API key lives in the browser (bring-your-own-key). A shared public demo would need a serverless proxy.

---

## 6. For the team discussion

**The claim to defend:** in document work, the value is not in reading the document, it is in *checking the reading*. That is a product thesis, not a feature.

**Where it could go commercially**
1. Accounts payable: invoices arrive, most are fine, the 4% that are not cost real money. This is the wedge.
2. Expense and receipt review for finance teams.
3. Contract renewal tracking for small firms who do not have a legal ops team.

**What we would build next, in order**
1. Two-document reconciliation (invoice vs purchase order) — the error class that matters most in AP.
2. Contract clause checklist mode.
3. Serverless key proxy so the link works for anyone without a paste.
4. Per-field confidence with a human-review queue.

**What we would deliberately not build**
- A chat interface on top. The verdict is the product; a chat box invites the user to argue with the machine instead of reading the evidence.
- Auto-approval. The system recommends; a person decides. That boundary is the trust story.

**Who owns what if this continues**
- Pipeline and tools: whoever owns `pipeline.js` (one file, one owner).
- Prompts and evaluation: whoever builds the error corpus — we need 30 real documents with known defects before any accuracy claim.
- UI and demo: whoever owns the page and the stage.
