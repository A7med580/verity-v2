# Verity — Technical Requirements Document

**What it is.** A browser-based document analyzer that reads a real document (PDF, photo, or text), pulls out its fields, then **checks its own work with deterministic tools** before telling you whether to trust it. Four agents, one visible trace.

**Why it exists.** Most "AI document" demos are a single prompt wrapped in a file picker. They look right and are quietly wrong: a model asked to add up an invoice will happily produce a total that does not match the line items. Verity's answer is architectural, not prompt-based: the model reads, the code computes, and the disagreement between them is the product.

Live: https://a7med580.github.io/verity-doc-analyzer/
Source: https://github.com/A7med580/verity-doc-analyzer

---

## 1. Goals and non-goals

**Goals**
1. Analyze a real uploaded document end to end, in the browser, with no login and no server of ours.
2. Make the agentic structure visible: each step, each tool call, each model, each token.
3. Catch the errors a human reviewer catches: arithmetic that does not add up, a due date before the issue date, a bank account that fails its checksum, fields the document does not contain.
4. Run on free tiers only. No card, no paid plan.

**Non-goals (v1)**
- Not a workflow engine: no approvals, no storage, no accounts.
- Not a general OCR pipeline: image quality is the model's problem, not ours.
- Not multi-document reconciliation (invoice against purchase order). That is the obvious v2.

---

## 2. Architecture

```
Browser
 ├─ index.html / styles.css        UI shell (no framework, no build step)
 ├─ app.js                         UI state, trace rendering, report rendering, export
 └─ pipeline.js                    the agent pipeline + toolbelt + Gemini transport
        │
        │  HTTPS, x-goog-api-key, CORS-enabled
        ▼
 generativelanguage.googleapis.com   Gemini free tier
```

There is **no backend**. The document and the API key never touch a server we control. That is a deliberate constraint: it removes hosting cost and it removes a data-protection story we would otherwise have to defend.

**Why no framework.** The app is one screen with four moving parts. Vanilla JS keeps the deploy a static directory, makes the whole pipeline readable in one file for judges, and removes a build step that could fail live.

---

## 3. The pipeline

| # | Agent | Job | Output contract |
|---|-------|-----|-----------------|
| 1 | **Router** | Classifies the document, estimates pages, flags sensitive content (ID numbers, bank details, medical data). | `{doc_type, confidence, language, pages_estimate, sensitive, why}` |
| 2 | **Extractor** | Converts the document into a structured record: parties, dates, identifiers, line items, amounts, key facts with source quotes. Never invents: empty string when absent. | typed JSON object |
| 3 | **Verifier** | Runs a real function-calling loop. Decides which checks apply, calls tools for every number and date, reports pass / fail / unknown per check. | `{checks[], tool_calls[], notes}` |
| 4 | **Analyst** | Weighs the checks, picks a verdict (`clear` / `review` / `reject`), writes findings with severity and evidence, next actions, and an explicit "not verified" list. | `{verdict, headline, summary, findings[], next_actions[], not_verified[]}` |

Separation is the point. The extractor is rewarded for fidelity, the verifier for suspicion, the analyst for judgement. Collapsing them into one prompt collapses the disagreement that catches errors.

### The toolbelt (deterministic, in `pipeline.js`)

| Tool | Implementation | Why the model cannot do it |
|------|----------------|----------------------------|
| `calc(expression)` | Tokeniser + shunting-yard evaluator, no `eval` | LLM arithmetic is probabilistic. Decimal money is not a place for probability. |
| `days_between(a, b)` | ISO date parse, UTC day difference | Date reasoning is a classic silent failure, especially across month ends. |
| `check_iban(iban)` | ISO 13616 mod-97 checksum | A checksum is a fact, not a judgement. |

The verifier is told, in its system instruction, that it **must** use these tools and must not do arithmetic in its head. Its own report includes the tool calls it made, so the trace proves it.

---

## 3b. Bilingual support (Arabic / English)

- One switch in the header flips three things together: the interface strings, the document direction (`dir="rtl"`, mirrored borders, Arabic font stack, wider line height), and **the language of the analysis output**.
- The language rule is appended to all four agent system prompts: write every human-readable string in the chosen language, but keep field values, numbers, names, dates and quotes exactly as they appear in the document. That split is what keeps a translated report honest.
- Documents are not pre-parsed, so an Arabic invoice and an English invoice take the same path; the model reads the page either way.
- Verified live: with Arabic on, a real invoice returned its verdict, headline, findings and check questions in Arabic with the amounts and IBAN preserved verbatim.
- `?lang=ar` also opens the page in Arabic, for a link-first demo.

## 3c. v2 capabilities

**Chat over the document.** One extra agent: the document is re-sent with the question, and the answer contract is strict — answer only from the document, quote the exact span, give the page, and if the answer is not there set `answerable: false` and say what is missing. History is capped at the last six turns and passed back as model/user turns, so follow-ups work without a growing bill. The refusal path is a first-class output, not an error: the UI shows it in red with no citations.

**Exports.** The extracted record leaves as JSON (route, extraction, clauses, checks, findings, verdict, usage), as CSV (sectioned field/value rows plus a separate line-items block so it opens in a spreadsheet), as Markdown, and the raw trace. All generated in the browser from data already in memory.

**Contract mode.** When the router says contract, a clause agent runs between extraction and verification. It returns clauses with a risk level and a risk reason, obligations with party and deadline, deadlines with dates, and the standard clauses that are missing. Every item carries its quote and page. The prompt forbids legal advice: it describes what the words do, not whether they are enforceable.

**Multiple documents.** Files are analyzed sequentially, one pipeline each, so a single free-tier quota is not burst. Results collect into a table — type, verdict, failed checks, findings — and tapping a row opens that document's report, chat and exports. A failed document shows its error in its own row without killing the run.

## 4. Model choice

| | |
|---|---|
| Primary | `gemini-3.1-flash-lite` |
| Fallback 1 | `gemini-3.5-flash` |
| Fallback 2 | `gemini-3.8-flash` |
| Why | Native PDF + image understanding (no OCR library, no pdf.js), free tier, fast enough for a live demo. |
| Measured | 1-page invoice, defective: **6.7–9.3 s**, 5 model calls. Clean invoice: **12.1 s**, 9 model calls (more checks apply). ~7k tokens in / ~2k out. |

The document is sent to Gemini as inline bytes (`inline_data`), so a scanned PDF and a phone photo go down the same path as text. No preprocessing, no OCR stack to keep alive.

---

## 5. Failure handling

| Failure | Handling |
|---------|----------|
| Model 503 "high demand" | Automatic fallback to the next model in the chain. Observed live: 3.8 and 3.5 flash both returned 503 while 3.1 flash-lite served every step. |
| 429 quota | Same fallback. Each model has its own free-tier quota. |
| Timeout | 25 s per call, `AbortController`. |
| Bad API key | 400 from Google is detected and surfaced as a plain message, not a stack trace. |
| Model returns prose around JSON | Tolerant parser: strips fences, slices the first balanced object, removes trailing commas. |
| Verifier output unparsable | The step still returns: a single `unknown` check saying the document is unverified. The pipeline never pretends a check passed. |
| Tool throws (bad date format, malformed expression) | The error is returned to the model as the tool result, so it adapts. It is shown in the trace. |
| Oversized upload | Blocked at 12 MB with the reason (inline request limit). |
| No key | The run button explains what is missing instead of failing after upload. |

**Honesty rule:** an unverified document is labelled unverified. The analyst has a `not_verified` field and the UI prints it.

---

## 6. Cost

- Free tier only. No card attached.
- One run = 5 requests. A day of demoing (50 runs) is 250 requests, comfortably inside a free-tier day.
- The UI shows calls, tokens and wall time for every run, so cost is visible rather than claimed.
- If it ever moved to a paid key, the same run is a fraction of a cent; we have not verified current prices and do not quote them.

---

## 7. Security and privacy

- **Key:** entered by the user, stored in that browser's `localStorage` only, sent only to Google. Never in the source, never in the repo.
- **Document:** leaves the browser only in the request to Gemini. Nothing is logged, stored or forwarded.
- **No server:** there is no backend to breach, no bucket to misconfigure.
- **Sensitivity:** the router flags documents containing identity numbers, bank details or medical data, and the UI shows the flag on the report.
- **Public repo, private data:** the repo holds code and synthetic sample invoices only.

Known limitation: a key in a browser is a key the user's own device holds. This is the bring-your-own-key pattern. A production version would proxy through a serverless function holding the key, and would then owe a data-retention story.

---

## 8. What is real, what is limited

**Real**
- Upload path for PDF, image and text; no mocks.
- Four separate model calls with distinct system instructions.
- A genuine function-calling loop with three deterministic tools.
- Real verification: the demo invoice has three planted errors and all three are caught.
- Verdict, findings, checks, evidence quotes, export to Markdown and JSON.

**Limited (stated, not hidden)**
- One document at a time; no batch, no comparison across documents.
- Image quality drives accuracy; a blurry photo yields fewer confident fields.
- The verifier only checks what the document contains; absence of a check is reported as `unknown`, not as a pass.
- No persistence: refresh and the run is gone (by design, for privacy).
- Free tier means occasional 503s; the fallback chain covers them but adds seconds.

---

## 9. Test evidence

Sample invoice `samples/invoice-bad.pdf`, built with three planted defects:

| Planted defect | Caught by | Result |
|---|---|---|
| Line items sum to 1120.00, subtotal printed as 1090.00 | `calc` | fail |
| Due date 2026-12-02, before the issue date 2026-12-09 | `days_between` → −7 | fail |
| IBAN `EG38...012` fails mod-97 | `check_iban` → checksum 77 | fail |
| VAT 14% of 1090 = 152.60 (correct) | `calc` | pass |
| Subtotal + VAT = 1242.60 (correct) | `calc` | pass |

Outcome: verdict `reject`, three high-severity findings with evidence, 5 tool calls, 6.7 s.

The clean invoice (`samples/invoice.pdf`) returns `clear` with five checks passing, including the IBAN checksum and the payment-term date gap: the system does not cry wolf.

The clean invoice (`samples/invoice.pdf`) returns `clear` with all checks passing — the system does not cry wolf.

---

## 10. Roadmap

1. **Contract mode** — clause extraction against a checklist, obligation dates, renewal windows.
2. **Two-document reconciliation** — invoice against purchase order, flagging what is missing on either side.
3. **Serverless proxy** so a shared demo link works without each visitor pasting a key.
4. **Confidence per field** with a "needs a human" threshold, instead of one verdict for the whole document.
