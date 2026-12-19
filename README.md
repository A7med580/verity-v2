# Verity — a document analyzer that checks its own arithmetic

Upload a PDF, a photo of a document, or plain text. Four agents read it, then a verifier calls real
tools to check the numbers before an analyst gives you a verdict.

**Live:** https://a7med580.github.io/verity-doc-analyzer/

| Agent | Job |
|---|---|
| Router | classifies the document, flags sensitive content |
| Extractor | structured record: parties, dates, identifiers, line items, amounts, key facts with quotes |
| Clause agent | contracts only: clause list with risk and quote, obligations, deadlines, missing clauses |
| Verifier | function-calling loop: `calc`, `days_between`, `check_iban` — pass / fail / unknown per check |
| Analyst | verdict `clear` / `review` / `reject`, findings with evidence, next actions, what was not verified |

Beyond the analysis:

- **Ask the document** — a chat that answers only from the document, quoting the exact span and its page, and refuses when the answer is not there.
- **Export** — the record as JSON, as CSV (with a line-items block), the report as Markdown, and the raw trace.
- **Many documents in one run** — a results table with type, verdict, failed checks and findings per file; tap a row for the full report.
- **See finished reports** — two real saved runs, so the product can be shown with no API call at all.

## Run it locally

No build step, no dependencies.

```bash
python3 -m http.server 8080
# open http://localhost:8080
```

Then paste a Gemini API key from https://aistudio.google.com/apikey. The key is stored in your
browser's localStorage and sent only to Google.

## Deploy

It is a static directory. Any static host works: GitHub Pages, Vercel, Netlify, S3.
Push the files and serve the root.

## Files

```
index.html      page shell
styles.css      all styling
app.js          UI state, trace, report rendering, export
pipeline.js     the four agents, the toolbelt, the Gemini transport (read this one)
samples/        two invoices and a text receipt, including one with planted errors
samples/example-run.json   a saved run, for rendering the report without spending a request
TRD.md          technical requirements document
PRESENTATION.md pitch, demo script, judging mapping, Q&A prep
```

## Tests

There is no test framework; the pipeline is its own test. Run it against the planted-error invoice
and confirm three failures:

```bash
node -e "
import('./pipeline.js').then(async ({analyzeDocument}) => {
  const {readFileSync} = await import('node:fs');
  const file = new File([readFileSync('samples/invoice-bad.pdf')], 'invoice-bad.pdf', {type:'application/pdf'});
  const r = await analyzeDocument({file, apiKey: process.env.GEMINI_API_KEY});
  console.log(r.analysis.verdict, r.verification.checks.map(c => c.status).join(','));
});
"
```

## Cost

Free tier. One run = 5 model calls, ~9k tokens, 7–10 seconds.

## License

MIT.
