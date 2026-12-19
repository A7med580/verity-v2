/* Verity — multi-agent document analysis pipeline.
   Runs entirely in the browser: the document and the API key never touch a server
   of ours. Four agents (router, extractor, verifier with tools, analyst) plus a
   deterministic toolbelt. See TRD.md for the design. */

export const MODEL_CHAIN = ['gemini-3.1-flash-lite', 'gemini-3.5-flash', 'gemini-3.8-flash'];
const API = 'https://generativelanguage.googleapis.com/v1beta/models';
const MAX_UPLOAD_BYTES = 12 * 1024 * 1024;

/* ---------- small utilities ---------- */

function toBase64(bytes) {
  if (typeof Buffer !== 'undefined') return Buffer.from(bytes).toString('base64');
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

function guessMime(name = '') {
  const ext = name.toLowerCase().split('.').pop();
  return {
    pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg',
    webp: 'image/webp', heic: 'image/heic', txt: 'text/plain', md: 'text/plain',
    csv: 'text/plain', json: 'text/plain', html: 'text/plain',
  }[ext] || 'application/octet-stream';
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* Tolerant JSON: models sometimes wrap JSON in prose or fences. */
export function parseJsonLoose(text) {
  if (!text) throw new Error('empty model response');
  let s = String(text).trim();
  s = s.replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  try { return JSON.parse(s); } catch (_) {}
  const start = s.indexOf('{');
  const end = s.lastIndexOf('}');
  if (start >= 0 && end > start) {
    const slice = s.slice(start, end + 1);
    try { return JSON.parse(slice); } catch (_) {}
    try { return JSON.parse(slice.replace(/,\s*([}\]])/g, '$1')); } catch (_) {}
  }
  throw new Error('model did not return JSON');
}

/* ---------- deterministic toolbelt ---------- */

/* Safe arithmetic: tokenizer + shunting-yard. No eval, no Function. */
export function calc(expression) {
  const src = String(expression ?? '').replace(/,/g, '').replace(/\s+/g, '');
  if (!src) throw new Error('empty expression');
  if (!/^[0-9+\-*/().%]+$/.test(src)) throw new Error('only numbers and + - * / ( ) % are allowed');
  const tokens = src.match(/\d+\.?\d*|\.\d+|[+\-*/%()]/g) || [];
  const prec = { '+': 1, '-': 1, '*': 2, '/': 2, '%': 2 };
  const out = [];
  const ops = [];
  let prev = null;
  for (const tk of tokens) {
    if (/^[\d.]/.test(tk)) { out.push(parseFloat(tk)); prev = 'num'; continue; }
    if (tk === '(') { ops.push(tk); prev = '('; continue; }
    if (tk === ')') {
      while (ops.length && ops[ops.length - 1] !== '(') out.push(ops.pop());
      if (!ops.length) throw new Error('unbalanced parentheses');
      ops.pop(); prev = ')'; continue;
    }
    // unary minus / plus
    if ((tk === '-' || tk === '+') && (prev === null || prev === '(' || prec[prev])) {
      out.push(0);
    }
    while (ops.length && prec[ops[ops.length - 1]] >= prec[tk]) out.push(ops.pop());
    ops.push(tk); prev = tk;
  }
  while (ops.length) {
    const op = ops.pop();
    if (op === '(') throw new Error('unbalanced parentheses');
    out.push(op);
  }
  const st = [];
  for (const tk of out) {
    if (typeof tk === 'number') { st.push(tk); continue; }
    const b = st.pop(), a = st.pop();
    if (a === undefined || b === undefined) throw new Error('malformed expression');
    st.push(tk === '+' ? a + b : tk === '-' ? a - b : tk === '*' ? a * b : tk === '/' ? a / b : a % b);
  }
  if (st.length !== 1 || !Number.isFinite(st[0])) throw new Error('malformed expression');
  return Math.round(st[0] * 1e6) / 1e6;
}

/* Date difference in whole days (later - earlier). ISO dates only. */
export function daysBetween(a, b) {
  const pa = parseDate(a), pb = parseDate(b);
  if (!pa || !pb) throw new Error('dates must be YYYY-MM-DD');
  return Math.round((pb - pa) / 86400000);
}

function parseDate(v) {
  const s = String(v ?? '').trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return Date.UTC(+m[1], +m[2] - 1, +m[3]);
  m = s.match(/^(\d{1,2})[/.](\d{1,2})[/.](\d{4})$/);
  if (m) return Date.UTC(+m[3], +m[2] - 1, +m[1]);
  return null;
}

/* IBAN mod-97 checksum (ISO 13616). */
export function checkIban(raw) {
  const iban = String(raw ?? '').replace(/\s+/g, '').toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(iban)) {
    return { valid: false, reason: 'not a well-formed IBAN (length or characters)' };
  }
  const rearranged = iban.slice(4) + iban.slice(0, 4);
  const numeric = rearranged.replace(/[A-Z]/g, (c) => String(c.charCodeAt(0) - 55));
  let rem = 0;
  for (let i = 0; i < numeric.length; i += 7) {
    rem = Number(String(rem) + numeric.slice(i, i + 7)) % 97;
  }
  return { valid: rem === 1, checksum: rem, country: iban.slice(0, 2), length: iban.length };
}

export const TOOL_DECLARATIONS = [
  {
    name: 'calc',
    description: 'Evaluate exact decimal arithmetic. Use this for every sum, difference, tax calculation and comparison instead of doing arithmetic in your head.',
    parameters: {
      type: 'OBJECT',
      properties: { expression: { type: 'STRING', description: 'e.g. "630.00+154.00+190.00+120.00" or "1094*0.14"' } },
      required: ['expression'],
    },
  },
  {
    name: 'days_between',
    description: 'Whole days between two ISO dates (YYYY-MM-DD). Positive means the second date is later. Use for payment terms and due-date sanity.',
    parameters: {
      type: 'OBJECT',
      properties: { earlier: { type: 'STRING' }, later: { type: 'STRING' } },
      required: ['earlier', 'later'],
    },
  },
  {
    name: 'check_iban',
    description: 'Validate an IBAN bank account with the ISO 13616 mod-97 checksum. Use whenever a document shows a bank account.',
    parameters: {
      type: 'OBJECT',
      properties: { iban: { type: 'STRING' } },
      required: ['iban'],
    },
  },
];

export function runTool(name, args) {
  try {
    if (name === 'calc') return { ok: true, result: calc(args.expression) };
    if (name === 'days_between') return { ok: true, result: daysBetween(args.earlier, args.later) };
    if (name === 'check_iban') return { ok: true, result: checkIban(args.iban) };
    return { ok: false, error: `unknown tool ${name}` };
  } catch (e) {
    return { ok: false, error: String(e.message || e) };
  }
}

/* ---------- Gemini transport with model fallback ---------- */

async function generate({ apiKey, model, system, contents, tools, json, timeoutMs = 25000 }) {
  const body = { contents, generationConfig: { temperature: 0.1, maxOutputTokens: 4096 } };
  if (system) body.systemInstruction = { parts: [{ text: system }] };
  if (json) body.generationConfig.responseMimeType = 'application/json';
  if (tools) body.tools = [{ functionDeclarations: tools }];

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(`${API}/${model}:generateContent`, {
      method: 'POST',
      headers: { 'x-goog-api-key': apiKey, 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    if (!r.ok) {
      const t = await r.text();
      const err = new Error(`HTTP ${r.status} ${t.slice(0, 400)}`);
      err.status = r.status;
      throw err;
    }
    const data = await r.json();
    const cand = data.candidates && data.candidates[0];
    const parts = (cand && cand.content && cand.content.parts) || [];
    const text = parts.filter((p) => typeof p.text === 'string').map((p) => p.text).join('');
    const calls = parts.filter((p) => p.functionCall).map((p) => p.functionCall);
    return { text, calls, parts, usage: data.usageMetadata || {}, finish: cand && cand.finishReason, model };
  } finally {
    clearTimeout(timer);
  }
}

async function generateWithFallback(opts, stats, onAttempt) {
  let lastErr;
  for (const model of MODEL_CHAIN) {
    for (let attempt = 0; attempt < 1; attempt++) {
      try {
        const res = await generate({ ...opts, model });
        stats.models.add(model);
        stats.promptTokens += res.usage.promptTokenCount || 0;
        stats.outputTokens += res.usage.candidatesTokenCount || 0;
        stats.calls += 1;
        return res;
      } catch (e) {
        lastErr = e;
        if (onAttempt) onAttempt(model, e);
        const retryable = e.status === 429 || e.status === 503 || e.status >= 500 || e.name === 'AbortError';
        const badKey = e.status === 400 && /API key|api_key|invalid argument/i.test(e.message);
        if (badKey) {
          const err = new Error('That API key was rejected by Google. Check the key and try again.');
          err.status = 400;
          throw err;
        }
        if (!retryable) throw e;
        await sleep(300);
      }
    }
  }
  const err = new Error(
    `Every model in the chain is busy or out of quota right now (${MODEL_CHAIN.join(', ')}). ` +
    `Last error: ${lastErr && lastErr.message ? lastErr.message.slice(0, 160) : 'unknown'}. Try again in a minute.`
  );
  err.status = 503;
  throw err;
}

/* ---------- prompts ---------- */

const SYSTEM_ROUTER = `You are the router agent in a document-analysis pipeline. You look at one document and decide what it is. You never extract fields.
Return JSON only, exactly this shape:
{"doc_type":"invoice|receipt|purchase_order|contract|bank_statement|id_document|report|letter|other",
 "confidence":0.0,
 "language":"en",
 "pages_estimate":1,
 "sensitive":false,
 "why":"one short sentence"}
"sensitive" is true if the document holds identity numbers, bank details, medical data or credentials.`;

const SYSTEM_EXTRACTOR = `You are the extraction agent. You convert one document into structured data. Rules:
- Quote from the document for anything you report. Never invent a value.
- Use "" (empty string) for a field the document does not contain. Do not guess.
- Numbers go in as written (keep thousand separators out, keep the decimal separator). Currency is an ISO code.
- line_items is only for itemised documents; otherwise [].
- key_facts holds 3 to 8 short label/value pairs that a reviewer would want first.
Return JSON only:
{"title":"","issuer":"","recipient":"",
 "identifiers":[{"label":"","value":""}],
 "dates":[{"label":"","value":"YYYY-MM-DD or as written"}],
 "parties":[{"name":"","role":""}],
 "line_items":[{"description":"","quantity":"","unit_price":"","amount":""}],
 "amounts":{"currency":"","subtotal":"","tax_rate":"","tax":"","total":""},
 "key_facts":[{"label":"","value":"","source_quote":""}],
 "obligations":[""],
 "extraction_notes":""}`;

const SYSTEM_VERIFIER = `You are the verification agent. Another agent extracted data from the document; your job is to check whether the document is internally consistent and whether the extraction is faithful. The document is attached and the extraction JSON is in front of you.

You must use the tools for anything numeric or date-related. Do not do arithmetic in your head: call calc for every sum, product and difference, days_between for date gaps, check_iban for any bank account.

Check what applies to this document type, for example:
- itemised amounts sum to the stated subtotal
- tax_rate applied to subtotal equals the stated tax (allow 0.02 rounding)
- subtotal plus tax equals the stated total
- due date or expiry comes after the issue date, and the gap matches stated terms
- required fields for the type are present (invoice: issuer, recipient, number, date, total)
- the extraction's numbers appear in the document
- bank details pass the checksum

Mark a check "unknown" when the document does not contain what it needs. Do not invent checks you could not run.
Return JSON only:
{"checks":[{"id":"short-slug","question":"what was checked","status":"pass|fail|unknown","detail":"the numbers or evidence, and the tool result if you used one"}],
 "tool_calls":[{"tool":"","input":"","result":""}],
 "notes":"one or two sentences"}`;

const SYSTEM_ANALYST = `You are the analyst agent, the last step of a document-analysis pipeline. You get the document type, the extracted data and the verification checks. You write for a busy person who has 20 seconds.

Decide a verdict:
- "clear" — the document is consistent and nothing needs a human before it is processed
- "review" — something is off, missing or unverifiable; a person must look
- "reject" — the document is inconsistent or suspicious enough that it should not be processed

Be honest about what you could not check. Never claim a check you did not see pass.
Return JSON only:
{"verdict":"clear|review|reject",
 "headline":"one sentence a person can act on",
 "summary":"3 to 5 sentences, plain language, what this document is and what matters about it",
 "findings":[{"severity":"high|medium|low|info","title":"","detail":"","evidence":""}],
 "next_actions":["concrete next step"],
 "not_verified":["thing you could not check"]}`;

/* ---------- shared file reader ---------- */

async function fileToPart(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const mime = file.type || guessMime(file.name);
  const isText = mime.startsWith('text/') || /\.(txt|md|csv|json)$/i.test(file.name);
  return isText
    ? { text: `DOCUMENT (plain text, name: ${file.name}):\n${new TextDecoder().decode(bytes).slice(0, 200000)}` }
    : { inline_data: { mime_type: mime, data: toBase64(bytes) } };
}

const SYSTEM_CLAUSES = `You are the clause agent. You review one contract for the person who has to live with it.
List the clauses that are actually in the document, flag the ones that put the reader at risk, and pull out every obligation and every deadline with its quote.
Rules:
- Quote the document word for word for anything you report, and give the page.
- If a clause a reader would expect is missing, put it in missing_clauses with why it matters. Do not invent it.
- Risk is about the reader's exposure, not about whether the clause is legally valid.
- Do not give legal advice or an opinion on enforceability; describe what the words do.
Return JSON only:
{"parties":[{"name":"","role":""}],
 "term":{"starts":"","ends":"","renewal":""},
 "clauses":[{"name":"","present":true,"summary":"","quote":"","page":1,"risk":"low|medium|high","risk_reason":""}],
 "obligations":[{"party":"","obligation":"","deadline":"","quote":"","page":1}],
 "deadlines":[{"what":"","date":"","quote":"","page":1}],
 "missing_clauses":[{"name":"","why_it_matters":""}]}`;

const SYSTEM_QA = `You answer questions about one document for the person holding it.
Rules:
- Use only the document. Never use outside knowledge, never infer from the file name, never guess.
- Quote the exact words you relied on, word for word, and give the page number.
- If the document does not contain the answer, set answerable to false, say in one sentence what is missing, and stop. Do not answer a nearby question instead.
- Keep the answer to two sentences before the quote.
Return JSON only:
{"answerable":true,"answer":"","citations":[{"page":1,"quote":""}],"confidence":0.0}`;

/* ---------- pipeline ---------- */

export async function analyzeDocument({ file, apiKey, lang = 'en', onEvent = () => {} }) {
  if (!apiKey) throw new Error('No API key set.');
  if (!file) throw new Error('No document selected.');
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error(`That file is ${(file.size / 1048576).toFixed(1)} MB. The limit is 12 MB because the document is sent inline to Gemini.`);
  }

  const LANG_RULE = lang === 'ar'
    ? '\n\nLANGUAGE: write every human-readable string (why, question, detail, notes, headline, summary, findings, next_actions, not_verified) in Modern Standard Arabic. Keep field values, numbers, names, dates and quotes exactly as they appear in the document.'
    : '';
  const startedAt = Date.now();
  const stats = { calls: 0, promptTokens: 0, outputTokens: 0, models: new Set() };
  const runLog = { file: { name: file.name, size: file.size, type: file.type || guessMime(file.name) }, steps: [] };

  const emit = (step, status, payload = {}) => {
    onEvent({ type: 'step', step, status, ...payload });
  };
  const timed = async (step, fn) => {
    emit(step, 'running');
    const t = Date.now();
    try {
      const value = await fn();
      const ms = Date.now() - t;
      emit(step, 'done', { ms, value });
      runLog.steps.push({ step, ms, value });
      return value;
    } catch (e) {
      emit(step, 'error', { error: String(e.message || e) });
      runLog.steps.push({ step, error: String(e.message || e) });
      throw e;
    }
  };

  /* 1. read the file into a Gemini part */
  const docPart = await fileToPart(file);

  const attemptNote = (model, e) => emit('router', 'note', { note: `${model} unavailable (${e.status || e.name}); trying next model` });

  /* 2. router */
  const route = await timed('router', async () => {
    const res = await generateWithFallback(
      { apiKey, system: SYSTEM_ROUTER + LANG_RULE, json: true, contents: [{ role: 'user', parts: [docPart] }] },
      stats, attemptNote
    );
    return { ...parseJsonLoose(res.text), model: res.model };
  });

  /* 3. extractor */
  const extraction = await timed('extractor', async () => {
    const res = await generateWithFallback(
      {
        apiKey, system: SYSTEM_EXTRACTOR + LANG_RULE, json: true,
        contents: [{
          role: 'user',
          parts: [
            docPart,
            { text: `The router classified this as: ${route.doc_type}. Extract it as the schema asks.` },
          ],
        }],
      },
      stats, attemptNote
    );
    return { ...parseJsonLoose(res.text), model: res.model };
  });

  /* 4. clause agent — only for contracts */
  const isContract = /contract|agreement|lease|terms/i.test(String(route.doc_type || ''));
  let clauses = null;
  if (isContract) {
    clauses = await timed('clauses', async () => {
      const res = await generateWithFallback(
        {
          apiKey, system: SYSTEM_CLAUSES + LANG_RULE, json: true,
          contents: [{
            role: 'user',
            parts: [docPart, { text: `EXTRACTED SO FAR:\n${JSON.stringify(extraction, null, 1)}` }],
          }],
        },
        stats, attemptNote
      );
      const parsed = parseJsonLoose(res.text);
      return {
        parties: parsed.parties || [],
        term: parsed.term || {},
        clauses: Array.isArray(parsed.clauses) ? parsed.clauses : [],
        obligations: Array.isArray(parsed.obligations) ? parsed.obligations : [],
        deadlines: Array.isArray(parsed.deadlines) ? parsed.deadlines : [],
        missing_clauses: Array.isArray(parsed.missing_clauses) ? parsed.missing_clauses : [],
        model: res.model,
      };
    });
  }

  /* 5. verifier — a real tool-calling loop */
  const verification = await timed('verifier', async () => {
    const contents = [{
      role: 'user',
      parts: [
        docPart,
        { text: `EXTRACTION TO CHECK:\n${JSON.stringify(extraction, null, 1)}` },
      ],
    }];
    const toolCalls = [];
    let finalText = '';
    for (let round = 0; round < 6; round++) {
      const res = await generateWithFallback(
        { apiKey, system: SYSTEM_VERIFIER + LANG_RULE, contents, tools: TOOL_DECLARATIONS },
        stats, attemptNote
      );
      if (!res.calls.length) { finalText = res.text; break; }
      // Echo the model's own parts back verbatim: Gemini 3 attaches thought_signature
      // to functionCall parts and rejects the next turn without it.
      contents.push({ role: 'model', parts: res.parts });
      const responseParts = [];
      for (const call of res.calls) {
        const result = runTool(call.name, call.args || {});
        const entry = { tool: call.name, input: call.args || {}, result, at: Date.now() - startedAt };
        toolCalls.push(entry);
        emit('verifier', 'tool', { tool: call.name, input: call.args || {}, result });
        responseParts.push({ functionResponse: { name: call.name, response: result } });
      }
      contents.push({ role: 'user', parts: responseParts });
      if (round === 5) finalText = res.text;
    }
    let parsed;
    try { parsed = parseJsonLoose(finalText); }
    catch (_) {
      parsed = {
        checks: [{ id: 'parse', question: 'verification output', status: 'unknown', detail: 'The verifier did not return parsable JSON; treat this document as unverified.' }],
        notes: 'Verifier output could not be parsed.',
      };
    }
    const checks = Array.isArray(parsed.checks) ? parsed.checks : [];
    return { checks, notes: parsed.notes || '', tool_calls: toolCalls };
  });

  /* 6. analyst */
  const analysis = await timed('analyst', async () => {
    const res = await generateWithFallback(
      {
        apiKey, system: SYSTEM_ANALYST + LANG_RULE, json: true,
        contents: [{
          role: 'user',
          parts: [{
            text: `DOCUMENT TYPE: ${route.doc_type} (confidence ${route.confidence})\n\n` +
              `EXTRACTION:\n${JSON.stringify(extraction, null, 1)}\n\n` +
              `VERIFICATION:\n${JSON.stringify({ checks: verification.checks, notes: verification.notes, tools_used: verification.tool_calls.map((t) => `${t.tool}(${JSON.stringify(t.input)}) = ${JSON.stringify(t.result)}`) }, null, 1)}` +
              (clauses ? `\n\nCLAUSE REVIEW:\n${JSON.stringify({ clauses: clauses.clauses, obligations: clauses.obligations, deadlines: clauses.deadlines, missing_clauses: clauses.missing_clauses }, null, 1)}` : ''),
          }],
        }],
      },
      stats, attemptNote
    );
    return { ...parseJsonLoose(res.text), model: res.model };
  });

  const ms = Date.now() - startedAt;
  const usage = {
    calls: stats.calls,
    promptTokens: stats.promptTokens,
    outputTokens: stats.outputTokens,
    models: Array.from(stats.models),
    ms,
  };
  runLog.usage = usage;
  runLog.route = route;
  runLog.extraction = extraction;
  runLog.verification = verification;
  runLog.analysis = analysis;
  runLog.clauses = clauses;

  emit('done', 'done', { ms, usage });
  return { route, extraction, verification, analysis, clauses, usage, runLog };
}

/* ---------- report rendering helpers (used by the UI and by the exporter) ---------- */

export function toMarkdown(result) {
  const { route, extraction, verification, analysis, usage } = result;
  const L = [];
  L.push(`# Verity report — ${extraction.title || route.doc_type}`);
  L.push('');
  L.push(`**Verdict:** ${analysis.verdict.toUpperCase()} — ${analysis.headline || ''}`);
  L.push('');
  L.push(`Document type: ${route.doc_type} (confidence ${route.confidence}) · language ${route.language || '?'}`);
  L.push('');
  L.push('## Summary');
  L.push(analysis.summary || '');
  L.push('');
  L.push('## Findings');
  (analysis.findings || []).forEach((f) => L.push(`- **${f.severity}** ${f.title} — ${f.detail}${f.evidence ? ` (evidence: "${f.evidence}")` : ''}`));
  L.push('');
  L.push('## Checks');
  (verification.checks || []).forEach((c) => L.push(`- [${c.status}] ${c.question} — ${c.detail}`));
  L.push('');
  L.push('## Key facts');
  (extraction.key_facts || []).forEach((k) => L.push(`- ${k.label}: ${k.value}`));
  L.push('');
  if (result.clauses) {
    L.push('## Clauses');
    (result.clauses.clauses || []).forEach((c) => L.push(`- **${c.name}** (${c.risk}) — ${c.summary}${c.quote ? ` "${c.quote}"` : ''}`));
    L.push('');
    L.push('## Obligations and deadlines');
    (result.clauses.obligations || []).forEach((o) => L.push(`- ${o.party}: ${o.obligation}${o.deadline ? ` (by ${o.deadline})` : ''}`));
    (result.clauses.deadlines || []).forEach((d) => L.push(`- Deadline: ${d.what} — ${d.date}`));
    if ((result.clauses.missing_clauses || []).length) {
      L.push('');
      L.push('## Missing clauses');
      result.clauses.missing_clauses.forEach((m) => L.push(`- ${m.name} — ${m.why_it_matters}`));
    }
    L.push('');
  }
  L.push('## Not verified');
  (analysis.not_verified || []).forEach((n) => L.push(`- ${n}`));
  L.push('');
  L.push('## Run');
  L.push(`- Model calls: ${usage.calls} (${usage.models.join(', ')})`);
  L.push(`- Tokens: ${usage.promptTokens} in / ${usage.outputTokens} out`);
  L.push(`- Wall time: ${(usage.ms / 1000).toFixed(1)} s`);
  L.push(`- Tool calls: ${(verification.tool_calls || []).length}`);
  return L.join('\n');
}

/* ---------- chat over one document ---------- */

export async function askDocument({ file, apiKey, lang = 'en', question, history = [] }) {
  if (!apiKey) throw new Error('No API key set.');
  if (!file) throw new Error('No document to ask about.');
  if (!question || !question.trim()) throw new Error('Ask a question first.');

  const LANG_RULE = lang === 'ar'
    ? '\n\nLANGUAGE: answer in Modern Standard Arabic. Keep the quoted span in the document\'s own language and words.'
    : '';
  const stats = { calls: 0, promptTokens: 0, outputTokens: 0, models: new Set() };
  const docPart = await fileToPart(file);
  const contents = [];
  for (const turn of history.slice(-6)) {
    contents.push({ role: turn.role === 'user' ? 'user' : 'model', parts: [{ text: String(turn.text || '').slice(0, 2000) }] });
  }
  contents.push({ role: 'user', parts: [docPart, { text: `QUESTION: ${question.trim()}` }] });

  const res = await generateWithFallback(
    { apiKey, system: SYSTEM_QA + LANG_RULE, json: true, contents },
    stats
  );
  const parsed = parseJsonLoose(res.text);
  return {
    answerable: parsed.answerable !== false,
    answer: parsed.answer || '',
    citations: Array.isArray(parsed.citations) ? parsed.citations : [],
    confidence: Number(parsed.confidence) || 0,
    model: res.model,
    usage: { calls: stats.calls, promptTokens: stats.promptTokens, outputTokens: stats.outputTokens },
  };
}

/* ---------- exports ---------- */

export function toRecordJson(result) {
  const { route, extraction, verification, analysis, clauses, usage } = result;
  return JSON.stringify({
    document: result.runLog && result.runLog.file ? result.runLog.file : null,
    route, extraction, clauses, verification, analysis,
    usage: { calls: usage.calls, promptTokens: usage.promptTokens, outputTokens: usage.outputTokens, models: usage.models, ms: usage.ms },
    generated_at: new Date().toISOString(),
  }, null, 2);
}

function csvCell(v) {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

export function toRecordCsv(result) {
  const { route, extraction, verification, analysis, clauses } = result;
  const rows = [['section', 'field', 'value']];
  const add = (section, field, value) => rows.push([section, field, value]);
  add('document', 'type', route.doc_type);
  add('document', 'confidence', route.confidence);
  add('document', 'language', route.language);
  add('document', 'title', extraction.title);
  add('document', 'issuer', extraction.issuer);
  add('document', 'recipient', extraction.recipient);
  (extraction.dates || []).forEach((d) => add('date', d.label, d.value));
  (extraction.identifiers || []).forEach((i) => add('identifier', i.label, i.value));
  Object.entries(extraction.amounts || {}).forEach(([k, v]) => { if (v) add('amount', k, v); });
  (extraction.key_facts || []).forEach((f) => add('fact', f.label, f.value));
  (extraction.obligations || []).forEach((o) => add('obligation', 'obligation', o));
  (verification.checks || []).forEach((c) => add('check', c.question || c.id, `${c.status} — ${c.detail || ''}`));
  (analysis.findings || []).forEach((f) => add('finding', `${f.severity}: ${f.title}`, `${f.detail} ${f.evidence ? `[${f.evidence}]` : ''}`.trim()));
  add('verdict', 'verdict', analysis.verdict);
  add('verdict', 'headline', analysis.headline);
  if (clauses) {
    (clauses.clauses || []).forEach((c) => add('clause', `${c.name} (${c.risk})`, `${c.summary} ${c.quote ? `[${c.quote}]` : ''}`.trim()));
    (clauses.deadlines || []).forEach((d) => add('deadline', d.what, `${d.date} ${d.quote ? `[${d.quote}]` : ''}`.trim()));
  }
  const items = extraction.line_items || [];
  let out = rows.map((r) => r.map(csvCell).join(',')).join('\n');
  if (items.length) {
    out += '\n\nline_items.description,line_items.quantity,line_items.unit_price,line_items.amount\n';
    out += items.map((i) => [i.description, i.quantity, i.unit_price, i.amount].map(csvCell).join(',')).join('\n');
  }
  return out;
}
