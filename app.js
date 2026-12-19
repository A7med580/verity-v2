import { analyzeDocument, askDocument, toMarkdown, toRecordJson, toRecordCsv } from './pipeline.js';

const $ = (id) => document.getElementById(id);
const KEY_STORE = 'verity.gemini.key';
const LANG_STORE = 'verity.lang';

/* ---------------- i18n ---------------- */
const I18N = {
  en: {
    dir: 'ltr', tag: 'document intelligence', key: 'API key', langBtn: 'العربية',
    h1: 'Four agents read your document, then check its numbers.',
    sub: 'Upload one document or ten. A router classifies each one, an extractor pulls the fields, a verifier runs the arithmetic and the IBAN checksum with real tools, and an analyst gives a verdict. Then ask the document questions and get page-level quotes back.',
    keyLabel: 'Gemini API key', save: 'Save',
    keyHint: "Stays in this browser (localStorage) and is sent only to Google's Gemini API. Get a free key at aistudio.google.com/apikey.",
    dropTitle: 'Drop PDFs, photos of documents, or plain text', dropSub: 'or tap to choose files · up to 12 MB each',
    samplesLabel: 'No document handy?', sBad: 'Invoice with an error', sClean: 'Clean invoice', sReceipt: 'Receipt (text)', sContract: 'Contract', sDemo: 'See finished reports',
    run: 'Analyze documents', runNoKey: 'Add your Gemini key to start', runNoFile: 'Choose a document', runBusy: 'Analyzing…',
    working: 'working', queued: 'queued', failed: 'failed', skipped: 'skipped',
    vClear: 'Clear to process', vReview: 'Needs a human look', vReject: 'Do not process',
    confidence: 'confidence', sensitive: 'sensitive',
    hWhat: 'What this document is', hFlagged: 'What the agents flagged', hChecks: 'Checks the verifier ran',
    hFacts: 'Key facts', hNext: 'What to do next', hNot: 'What was not verified', total: 'Total on the document',
    hClauses: 'Clauses', hObligations: 'Obligations and deadlines', hMissing: 'Missing clauses',
    calls: 'model calls', tokens: 'tokens in / out', tools: 'tool calls', secs: 's end to end',
    dlJson: 'Record (.json)', dlCsv: 'Record (.csv)', dlMd: 'Report (.md)', dlTrace: 'Trace (.json)',
    errTitle: 'Run stopped.', noChecks: 'No checks were returned.',
    chatTitle: 'Ask this document', askPlaceholder: 'What is the due date?', askBtn: 'Ask',
    chatHint: 'Answers quote the document and give the page. If it is not in the document, it says so.',
    notInDoc: 'Not in this document', thinking: 'reading the document…', clearAll: 'Clear',
    tblFile: 'Document', tblType: 'Type', tblVerdict: 'Verdict', tblFailed: 'Failed checks', tblFindings: 'Findings', tblOpen: 'Open',
    foot: 'Built for the agentic AI workshop · Gemini free tier · no server of ours sees your file',
    steps: [
      ['Router', 'Classifies the document and flags whether it holds sensitive data.'],
      ['Extractor', 'Pulls the fields into a structured record, quoting the source for each fact.'],
      ['Clause agent', 'Reads a contract clause by clause: risk, obligations, deadlines, gaps.'],
      ['Verifier', 'Runs the arithmetic, the dates and the IBAN checksum with real tools, not mental maths.'],
      ['Analyst', 'Weighs every check and writes the verdict a person can act on.'],
    ],
  },
  ar: {
    dir: 'rtl', tag: 'ذكاء المستندات', key: 'مفتاح API', langBtn: 'English',
    h1: 'أربعة وكلاء يقرأون مستندك، ثم يراجعون أرقامه.',
    sub: 'ارفع مستنداً واحداً أو عشرة. وكيل يصنّف كل مستند، ووكيل يستخرج الحقول، ووكيل يتحقق بالحساب ورقم الآيبان بأدوات حقيقية، ووكيل يعطيك الحكم. بعدها اسأل المستند واقتبس الإجابة مع رقم الصفحة.',
    keyLabel: 'مفتاح Gemini', save: 'حفظ',
    keyHint: 'المفتاح يبقى في هذا المتصفح فقط ويُرسل إلى Gemini من جوجل. تقدر تجيب مفتاح مجاني من aistudio.google.com/apikey.',
    dropTitle: 'أفلت ملفات PDF أو صور مستندات أو نصاً', dropSub: 'أو اضغط لاختيار ملفات · حتى ١٢ ميجابايت للملف',
    samplesLabel: 'مش لاقي مستند؟', sBad: 'فاتورة فيها خطأ', sClean: 'فاتورة سليمة', sReceipt: 'إيصال نصي', sContract: 'عقد', sDemo: 'شوف تقارير جاهزة',
    run: 'حلّل المستندات', runNoKey: 'أضف مفتاح Gemini للبدء', runNoFile: 'اختر مستنداً', runBusy: 'جاري التحليل…',
    working: 'يعمل', queued: 'في الانتظار', failed: 'فشل', skipped: 'تم تخطيه',
    vClear: 'جاهز للمعالجة', vReview: 'يحتاج مراجعة بشرية', vReject: 'لا تعالجه',
    confidence: 'الثقة', sensitive: 'حساس',
    hWhat: 'ما هذا المستند', hFlagged: 'ما رصده الوكلاء', hChecks: 'الفحوص التي أجراها المدقق',
    hFacts: 'الحقائق الأساسية', hNext: 'الخطوات التالية', hNot: 'ما لم يتم التحقق منه', total: 'الإجمالي في المستند',
    hClauses: 'البنود', hObligations: 'الالتزامات والمواعيد', hMissing: 'بنود غائبة',
    calls: 'نداءات الموديل', tokens: 'توكن داخلة / خارجة', tools: 'نداءات أدوات', secs: 'ثانية من البداية للنهاية',
    dlJson: 'السجل (.json)', dlCsv: 'السجل (.csv)', dlMd: 'التقرير (.md)', dlTrace: 'التتبع (.json)',
    errTitle: 'توقف التشغيل.', noChecks: 'لم تُرجع أي فحوص.',
    chatTitle: 'اسأل هذا المستند', askPlaceholder: 'إمتى تاريخ الاستحقاق؟', askBtn: 'اسأل',
    chatHint: 'الإجابة تقتبس من المستند مع رقم الصفحة. ولو المعلومة غير موجودة يقولك.',
    notInDoc: 'غير موجود في هذا المستند', thinking: 'بيقرأ المستند…', clearAll: 'مسح',
    tblFile: 'المستند', tblType: 'النوع', tblVerdict: 'الحكم', tblFailed: 'فحوص فاشلة', tblFindings: 'الملاحظات', tblOpen: 'افتح',
    foot: 'بُني لورشة الوكلاء الأذكياء · الطبقة المجانية من Gemini · ملفك لا يمر على أي سيرفر لنا',
    steps: [
      ['الموجّه', 'يصنّف المستند ويحدد إن كان يحتوي بيانات حساسة.'],
      ['المستخرِج', 'يحوّل المستند إلى سجل منظّم مع اقتباس المصدر لكل حقيقة.'],
      ['وكيل البنود', 'يقرأ العقد بنداً بنداً: المخاطر والالتزامات والمواعيد والبنود الغائبة.'],
      ['المُدقّق', 'يشغّل الحساب والتواريخ ورقم الآيبان بأدوات حقيقية، لا حساباً ذهنياً.'],
      ['المحلّل', 'يوازن كل فحص ويكتب الحكم الذي يمكن التصرف بناءً عليه.'],
    ],
  },
};

let lang = 'en';
try { lang = localStorage.getItem(LANG_STORE) || 'en'; } catch (_) {}
try {
  const q = new URLSearchParams(location.search).get('lang');
  if (q === 'ar' || q === 'en') lang = q;
} catch (_) {}
const t = (k) => I18N[lang][k];

/* ---------------- state ---------------- */
let files = [];
let results = [];        // [{ file, result } | { file, error }]
let activeIdx = -1;
let chats = {};          // idx -> [{role, text, citations, answerable}]
let running = false;

/* ---------------- language ---------------- */
function applyLang() {
  const d = I18N[lang];
  document.documentElement.lang = lang;
  document.documentElement.dir = d.dir;
  document.title = lang === 'ar' ? 'Verity — أربعة وكلاء يقرأون مستندك' : 'Verity — four agents read your document';
  const set = (id, val) => { const el = $(id); if (el) el.textContent = val; };
  set('brandTag', d.tag); set('keyToggle', d.key); set('langBtn', d.langBtn);
  set('heroH1', d.h1); set('heroSub', d.sub);
  set('keyLabel', d.keyLabel); set('keySave', d.save); set('keyHint', d.keyHint);
  set('dropTitle', d.dropTitle); set('dropSub', d.dropSub); set('samplesLabel', d.samplesLabel);
  set('sBad', d.sBad); set('sClean', d.sClean); set('sReceipt', d.sReceipt); set('sContract', d.sContract); set('showDemo', d.sDemo);
  set('chatTitle', d.chatTitle); set('chatHint', d.chatHint); set('ask', d.askBtn);
  $('question').placeholder = d.askPlaceholder;
  set('foot', d.foot);
  renderFileList();
  if (!$('pipeline').hidden) renderSteps();
  if (!$('summary').hidden) renderSummary();
  if (activeIdx >= 0) { renderDetail(); renderChat(); }
  syncRun();
}
$('langBtn').addEventListener('click', () => {
  lang = lang === 'ar' ? 'en' : 'ar';
  try { localStorage.setItem(LANG_STORE, lang); } catch (_) {}
  applyLang();
});

/* ---------------- key ---------------- */
const keyInput = $('apiKey');
try { const saved = localStorage.getItem(KEY_STORE); if (saved) keyInput.value = saved; } catch (_) {}
if (!keyInput.value) $('keyPanel').hidden = false;
$('keyToggle').addEventListener('click', () => {
  const p = $('keyPanel'); p.hidden = !p.hidden;
  if (!p.hidden) keyInput.focus();
});
$('keySave').addEventListener('click', () => {
  try { localStorage.setItem(KEY_STORE, keyInput.value.trim()); } catch (_) {}
  $('keyPanel').hidden = true; syncRun();
});
keyInput.addEventListener('input', syncRun);

/* ---------------- files ---------------- */
const drop = $('drop');
const fileInput = $('file');
drop.addEventListener('click', () => fileInput.click());
drop.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileInput.click(); } });
drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
drop.addEventListener('dragleave', () => drop.classList.remove('over'));
drop.addEventListener('drop', (e) => {
  e.preventDefault(); drop.classList.remove('over');
  addFiles(Array.from(e.dataTransfer.files || []));
});
fileInput.addEventListener('change', () => { addFiles(Array.from(fileInput.files || [])); fileInput.value = ''; });

document.querySelectorAll('[data-sample]').forEach((btn) => {
  btn.addEventListener('click', async () => {
    const name = btn.dataset.sample;
    btn.disabled = true;
    try {
      const res = await fetch('samples/' + name);
      if (!res.ok) throw new Error('sample not found');
      const blob = await res.blob();
      const type = name.endsWith('.pdf') ? 'application/pdf' : 'text/plain';
      addFiles([new File([blob], name, { type })]);
    } catch (e) { showError('Could not load that sample: ' + e.message); }
    finally { btn.disabled = false; }
  });
});

function addFiles(list) {
  for (const f of list) {
    if (files.some((x) => x.name === f.name && x.size === f.size)) continue;
    files.push(f);
  }
  $('report').hidden = true; $('summary').hidden = true; $('chat').hidden = true;
  $('pipeline').hidden = true; $('error').hidden = true;
  results = []; activeIdx = -1; chats = {};
  renderFileList(); syncRun();
}

function renderFileList() {
  const box = $('fileList');
  if (!files.length) { box.hidden = true; box.innerHTML = ''; return; }
  box.hidden = false;
  box.innerHTML = files.map((f, i) => `
    <div class="filerow">
      <span class="fname">${esc(f.name)}</span>
      <span class="fsize">${(f.size / 1024).toFixed(0)} KB</span>
      <button class="ghost small" type="button" data-rm="${i}" aria-label="Remove">×</button>
    </div>`).join('');
  box.querySelectorAll('[data-rm]').forEach((b) => b.addEventListener('click', () => {
    files.splice(Number(b.dataset.rm), 1);
    results = []; activeIdx = -1; chats = {};
    $('report').hidden = true; $('summary').hidden = true; $('chat').hidden = true;
    renderFileList(); syncRun();
  }));
}

function syncRun() {
  const hasKey = keyInput.value.trim().length > 10;
  const btn = $('run');
  btn.disabled = !files.length || !hasKey || running;
  btn.textContent = !hasKey ? t('runNoKey') : !files.length ? t('runNoFile') : running ? t('runBusy') : t('run');
}

/* ---------------- steps ---------------- */
const STEP_ORDER = ['router', 'extractor', 'clauses', 'verifier', 'analyst'];
let visibleSteps = [];

function renderSteps() {
  visibleSteps = ['router', 'extractor', 'verifier', 'analyst'];
  $('steps').innerHTML = STEP_ORDER.map((id) => {
    const idx = STEP_ORDER.indexOf(id);
    const hidden = id === 'clauses' ? ' hidden' : '';
    return `<div class="step" id="step-${id}" data-status="idle"${hidden}>
      <div class="idx">0${idx + 1}</div>
      <div>
        <div class="title"><span class="dot"></span>${t('steps')[idx][0]}</div>
        <div class="desc">${t('steps')[idx][1]}</div>
      </div>
      <div class="meta" id="meta-${id}">${t('queued')}</div>
    </div>`;
  }).join('');
}

function onEvent(e) {
  if (e.type === 'done') return;
  const el = $('step-' + e.step);
  if (!el) return;
  if (e.step === 'clauses') el.hidden = false;
  if (e.status === 'running') { el.dataset.status = 'running'; $('meta-' + e.step).textContent = t('working'); }
  else if (e.status === 'done') { el.dataset.status = 'done'; $('meta-' + e.step).textContent = (e.ms / 1000).toFixed(1) + 's'; }
  else if (e.status === 'error') { el.dataset.status = 'error'; $('meta-' + e.step).textContent = t('failed'); }
  else if (e.status === 'tool') {
    const box = el.querySelector('.tools') || el.appendChild(Object.assign(document.createElement('div'), { className: 'tools' }));
    const line = document.createElement('div');
    line.className = 'tool';
    const result = e.result && e.result.ok === false ? 'error: ' + e.result.error : JSON.stringify(e.result.result);
    line.innerHTML = `<b>${esc(e.tool)}</b>(${esc(compact(e.input))}) → ${esc(trunc(result, 90))}`;
    box.appendChild(line);
  } else if (e.status === 'note') {
    const n = document.createElement('div'); n.className = 'note'; n.textContent = e.note; el.appendChild(n);
  }
}

const compact = (o) => Object.values(o || {}).map(String).join(', ');
const trunc = (s, n) => (s.length > n ? s.slice(0, n) + '…' : s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ---------------- run ---------------- */
$('run').addEventListener('click', async () => {
  if (running || !files.length) return;
  const apiKey = keyInput.value.trim();
  if (!apiKey) { $('keyPanel').hidden = false; keyInput.focus(); return; }

  running = true; results = []; activeIdx = -1; chats = {};
  syncRun();
  $('error').hidden = true; $('report').hidden = true; $('summary').hidden = true; $('chat').hidden = true;
  $('pipeline').hidden = false;
  renderSteps();

  for (let i = 0; i < files.length; i++) {
    const f = files[i];
    $('runNote').textContent = files.length > 1 ? `${i + 1} / ${files.length} · ${f.name}` : f.name;
    renderSteps();
    $('pipeline').scrollIntoView({ behavior: 'smooth', block: 'start' });
    try {
      const result = await analyzeDocument({ file: f, apiKey, lang, onEvent });
      results.push({ file: f, result });
      chats[results.length - 1] = [];
    } catch (err) {
      results.push({ file: f, error: err.message || String(err) });
    }
  }

  running = false; syncRun();
  $('runNote').textContent = '';
  if (results.length > 1) { renderSummary(); $('summary').hidden = false; }
  const firstOk = results.findIndex((r) => r.result);
  if (firstOk >= 0) selectResult(firstOk);
  else if (results[0] && results[0].error) showError(results[0].error);
  $('pipeline').hidden = true;
});

function showError(msg) {
  const box = $('error');
  box.hidden = false;
  box.innerHTML = `<b>${esc(t('errTitle'))}</b> ${esc(msg)}`;
}

/* ---------------- multi-document summary ---------------- */
function renderSummary() {
  const rows = results.map((r, i) => {
    if (r.error) {
      return `<tr data-i="${i}"><td>${esc(r.file.name)}</td><td colspan="4" class="bad">${esc(trunc(r.error, 80))}</td></tr>`;
    }
    const v = r.result.analysis.verdict;
    const failed = (r.result.verification.checks || []).filter((c) => c.status === 'fail').length;
    const findings = (r.result.analysis.findings || []).length;
    return `<tr data-i="${i}" class="${i === activeIdx ? 'active' : ''}">
      <td class="fcell">${esc(r.file.name)}</td>
      <td>${esc(r.result.route.doc_type || '')}</td>
      <td><span class="vtag" data-v="${esc(v)}">${esc({ clear: t('vClear'), review: t('vReview'), reject: t('vReject') }[v] || v)}</span></td>
      <td class="${failed ? 'bad' : 'ok'}">${failed}</td>
      <td>${findings}</td>
    </tr>`;
  }).join('');
  $('summary').innerHTML = `
    <table class="sumtable">
      <thead><tr><th>${t('tblFile')}</th><th>${t('tblType')}</th><th>${t('tblVerdict')}</th><th>${t('tblFailed')}</th><th>${t('tblFindings')}</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>`;
  $('summary').querySelectorAll('tr[data-i]').forEach((tr) => {
    tr.addEventListener('click', () => selectResult(Number(tr.dataset.i)));
  });
}

function selectResult(i) {
  activeIdx = i;
  if (results.length > 1) renderSummary();
  renderDetail();
  renderChat();
}

/* ---------------- detail ---------------- */
function renderDetail() {
  const entry = results[activeIdx];
  if (!entry) return;
  if (entry.error) {
    $('report').hidden = true;
    showError(`${entry.file.name}: ${entry.error}`);
    return;
  }
  $('error').hidden = true;
  renderReport(entry.result, entry.file);
}

function renderReport(result, file) {
  const { route, extraction, verification, analysis, clauses, usage } = result;
  const v = ['clear', 'review', 'reject'].includes(analysis.verdict) ? analysis.verdict : 'review';
  const vLabel = { clear: t('vClear'), review: t('vReview'), reject: t('vReject') }[v];

  const findings = (analysis.findings || []).map((f) => `
    <li class="finding" data-s="${esc(f.severity || 'info')}">
      <div class="ft">${esc(f.title || '')}</div>
      <div class="fd">${esc(f.detail || '')}</div>
      ${f.evidence ? `<div class="fe">“${esc(trunc(f.evidence, 220))}”</div>` : ''}
    </li>`).join('');

  const icon = { pass: ['ok', '✓'], fail: ['bad', '✗'], unknown: ['unk', '?'] };
  const checks = (verification.checks || []).map((c) => {
    const [cls, mark] = icon[c.status] || icon.unknown;
    return `<tr><td class="${cls}">${mark}</td><td><b>${esc(c.question || c.id || '')}</b><br><span class="cd">${esc(c.detail || '')}</span></td></tr>`;
  }).join('');

  const facts = (extraction.key_facts || []).map((k) => `
    <div class="fact"><div class="k">${esc(k.label || '')}</div><div class="v">${esc(k.value || '—')}</div></div>`).join('');

  const amounts = extraction.amounts && (extraction.amounts.total || extraction.amounts.subtotal)
    ? `<div class="fact"><div class="k">${t('total')}</div><div class="v">${esc([extraction.amounts.currency, extraction.amounts.total].filter(Boolean).join(' '))}</div></div>` : '';

  const actions = (analysis.next_actions || []).map((a) => `<li>${esc(a)}</li>`).join('');
  const notV = (analysis.not_verified || []).map((a) => `<li>${esc(a)}</li>`).join('');

  const clauseBlock = clauses ? `
      <h2>${t('hClauses')}</h2>
      <ul class="clauses">
        ${(clauses.clauses || []).map((c) => `<li class="clause" data-r="${esc(c.risk || 'low')}">
          <div class="cn">${esc(c.name || '')} <span class="risk">${esc(c.risk || '')}</span></div>
          <div class="cs">${esc(c.summary || '')}</div>
          ${c.risk_reason ? `<div class="cr">${esc(c.risk_reason)}</div>` : ''}
          ${c.quote ? `<div class="cq">“${esc(trunc(c.quote, 240))}”${c.page ? ` <span class="pg">p.${esc(c.page)}</span>` : ''}</div>` : ''}
        </li>`).join('')}
      </ul>
      <h2>${t('hObligations')}</h2>
      <ul class="actions">
        ${(clauses.obligations || []).map((o) => `<li><b>${esc(o.party || '')}</b> — ${esc(o.obligation || '')}${o.deadline ? ` · ${esc(o.deadline)}` : ''}${o.quote ? ` <span class="cq-inline">“${esc(trunc(o.quote, 120))}”</span>` : ''}</li>`).join('')}
        ${(clauses.deadlines || []).map((d) => `<li><b>${esc(d.date || '')}</b> — ${esc(d.what || '')}${d.quote ? ` <span class="cq-inline">“${esc(trunc(d.quote, 120))}”</span>` : ''}</li>`).join('')}
      </ul>
      ${(clauses.missing_clauses || []).length ? `<h2>${t('hMissing')}</h2><ul class="notv">${clauses.missing_clauses.map((m) => `<li>${esc(m.name)} — ${esc(m.why_it_matters || '')}</li>`).join('')}</ul>` : ''}
  ` : '';

  $('report').innerHTML = `
    <div class="verdict" data-v="${v}">
      <div class="vlabel">${vLabel}</div>
      <div class="headline">${esc(analysis.headline || '')}</div>
    </div>
    <div class="paper">
      <div class="docmeta">
        <span class="pill type">${esc(route.doc_type || 'document')}</span>
        <span class="pill">${t('confidence')} ${Math.round((Number(route.confidence) || 0) * 100)}%</span>
        ${route.language ? `<span class="pill">${esc(route.language)}</span>` : ''}
        ${route.sensitive ? `<span class="pill">${t('sensitive')}</span>` : ''}
        ${file ? `<span class="pill">${esc(file.name)}</span>` : ''}
      </div>
      <h2>${t('hWhat')}</h2>
      <p>${esc(analysis.summary || '')}</p>
      ${findings ? `<h2>${t('hFlagged')}</h2><ul class="findings">${findings}</ul>` : ''}
      ${clauseBlock}
      <h2>${t('hChecks')}</h2>
      <table class="checks">${checks || `<tr><td class="unk">?</td><td>${t('noChecks')}</td></tr>`}</table>
      <h2>${t('hFacts')}</h2>
      <div class="facts">${amounts}${facts}</div>
      ${actions ? `<h2>${t('hNext')}</h2><ul class="actions">${actions}</ul>` : ''}
      ${notV ? `<h2>${t('hNot')}</h2><ul class="notv">${notV}</ul>` : ''}
    </div>
    <div class="runstat">
      <span>${usage.calls} ${t('calls')}</span>
      <span>${usage.promptTokens} / ${usage.outputTokens} ${t('tokens')}</span>
      <span>${(verification.tool_calls || []).length} ${t('tools')}</span>
      <span>${(usage.ms / 1000).toFixed(1)}${t('secs')}</span>
      <span>${esc((usage.models || []).join(', '))}</span>
    </div>
    <div class="repobtns">
      <button class="ghost" type="button" id="dlJson">${t('dlJson')}</button>
      <button class="ghost" type="button" id="dlCsv">${t('dlCsv')}</button>
      <button class="ghost" type="button" id="dlMd">${t('dlMd')}</button>
      <button class="ghost" type="button" id="dlTrace">${t('dlTrace')}</button>
    </div>`;
  $('report').hidden = false;

  const base = `verity-${slug((file && file.name) || 'document')}`;
  $('dlJson').addEventListener('click', () => download(`${base}.json`, toRecordJson(result), 'application/json'));
  $('dlCsv').addEventListener('click', () => download(`${base}.csv`, toRecordCsv(result), 'text/csv'));
  $('dlMd').addEventListener('click', () => download(`${base}.md`, toMarkdown(result), 'text/markdown'));
  $('dlTrace').addEventListener('click', () => download(`${base}-trace.json`, JSON.stringify(result.runLog || result, null, 2), 'application/json'));
  $('report').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

const slug = (s) => String(s).replace(/\.[^.]+$/, '').replace(/[^a-z0-9]+/gi, '-').toLowerCase();

function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/* ---------------- chat over the document ---------------- */
let chatBusy = false;

function renderChat() {
  const entry = results[activeIdx];
  if (!entry || !entry.result || !(entry.file instanceof File)) { $('chat').hidden = true; return; }
  $('chat').hidden = false;
  const log = chats[activeIdx] || (chats[activeIdx] = []);
  $('chatLog').innerHTML = log.map((m) => {
    if (m.role === 'user') return `<div class="msg user">${esc(m.text)}</div>`;
    if (m.pending) return `<div class="msg bot pending">${esc(t('thinking'))}</div>`;
    const cite = (m.citations || []).map((c) => `<blockquote class="cite">“${esc(c.quote || '')}”${c.page ? `<span class="pg">p.${esc(c.page)}</span>` : ''}</blockquote>`).join('');
    if (!m.answerable) return `<div class="msg bot refused"><div class="refusedtag">${esc(t('notInDoc'))}</div><div>${esc(m.text)}</div>${cite}</div>`;
    return `<div class="msg bot"><div>${esc(m.text)}</div>${cite}</div>`;
  }).join('');
  $('chatLog').scrollTop = $('chatLog').scrollHeight;
}

async function ask() {
  const entry = results[activeIdx];
  const q = $('question').value.trim();
  if (!entry || !entry.result || !q || chatBusy) return;
  const apiKey = keyInput.value.trim();
  if (!apiKey) { $('keyPanel').hidden = false; keyInput.focus(); return; }
  const log = chats[activeIdx] || (chats[activeIdx] = []);
  log.push({ role: 'user', text: q });
  log.push({ role: 'model', pending: true });
  $('question').value = '';
  chatBusy = true;
  renderChat();
  try {
    const history = log.filter((m) => !m.pending).slice(-7, -1).map((m) => ({ role: m.role, text: m.text }));
    const res = await askDocument({ file: entry.file, apiKey, lang, question: q, history });
    log.pop();
    log.push({ role: 'model', text: res.answer, citations: res.citations, answerable: res.answerable });
  } catch (err) {
    log.pop();
    log.push({ role: 'model', text: String(err.message || err), answerable: true, citations: [] });
  } finally {
    chatBusy = false;
    renderChat();
  }
}
$('ask').addEventListener('click', ask);
$('question').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); ask(); } });

/* Two real runs, bundled so a demo can open a finished report without spending
   a request. Chat stays off for these because there is no file to ask about. */
$('showDemo').addEventListener('click', async () => {
  try {
    const res = await fetch('samples/demo-runs.json');
    if (!res.ok) throw new Error('demo runs not found');
    const runs = await res.json();
    results = runs.map((run) => ({ file: { name: run.file.name, size: run.file.size, type: run.file.type }, result: run, demo: true }));
    chats = {};
    activeIdx = 0;
    $('error').hidden = true;
    $('pipeline').hidden = true;
    renderSummary();
    $('summary').hidden = false;
    renderDetail();
    renderChat();
    $('summary').scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (e) { showError('Could not load the demo runs: ' + e.message); }
});

window.verityRender = renderReport;
applyLang();
