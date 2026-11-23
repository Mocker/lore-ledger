export function renderAppHtml(options: {
  mode: "mock" | "ember";
  wikiRoot: string;
  hardStopUsd: number;
}): string {
  const modeLabel =
    options.mode === "ember"
      ? "Muse Ember (Live API)"
      : "Mock Fixtures (Zero Spend)";

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>LoreLedger — Fiction Continuity & Story Bible Wiki</title>
  <style>
    :root {
      --bg: #faf8f4;
      --paper: #ffffff;
      --ink: #1f1d1a;
      --muted: #645e55;
      --border: #e5dfd5;
      --accent: #8b3a2b;
      --accent-soft: #f7ece9;
      --ok: #266146;
      --ok-soft: #eaf5ef;
      --warn: #8c5a12;
      --warn-soft: #fcf4e4;
      --font-serif: Georgia, "Iowan Old Style", "Palatino Linotype", serif;
      --font-sans: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      --font-mono: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      background: var(--bg);
      color: var(--ink);
      font-family: var(--font-sans);
      line-height: 1.55;
    }
    header {
      background: var(--paper);
      border-bottom: 1px solid var(--border);
      padding: 16px 24px;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }
    .brand {
      display: flex;
      align-items: baseline;
      gap: 12px;
    }
    .brand h1 {
      margin: 0;
      font-family: var(--font-serif);
      font-size: 1.45rem;
      letter-spacing: -0.01em;
    }
    .pill {
      font-size: 0.78rem;
      padding: 3px 9px;
      border-radius: 999px;
      border: 1px solid var(--border);
      background: var(--bg);
      color: var(--muted);
    }
    .pill.live { background: var(--ok-soft); color: var(--ok); border-color: #b7dcc9; }
    nav {
      display: flex;
      gap: 8px;
    }
    nav button {
      background: transparent;
      border: 1px solid var(--border);
      padding: 7px 14px;
      border-radius: 6px;
      cursor: pointer;
      font-size: 0.9rem;
      color: var(--ink);
    }
    nav button.active {
      background: var(--ink);
      color: #fff;
      border-color: var(--ink);
    }
    main {
      max-width: 960px;
      margin: 28px auto;
      padding: 0 20px 64px;
    }
    .document-sheet {
      background: var(--paper);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 28px 32px;
      box-shadow: 0 1px 3px rgba(0,0,0,0.03);
      margin-bottom: 24px;
    }
    h2, h3 {
      font-family: var(--font-serif);
      margin-top: 0;
    }
    .muted { color: var(--muted); font-size: 0.9rem; }
    label { display: block; font-weight: 600; font-size: 0.88rem; margin-bottom: 6px; }
    input[type="text"], input[type="number"], textarea {
      width: 100%;
      padding: 10px 12px;
      border: 1px solid var(--border);
      border-radius: 6px;
      font-family: inherit;
      font-size: 0.95rem;
      background: #fff;
      color: var(--ink);
    }
    textarea {
      font-family: var(--font-serif);
      min-height: 210px;
      resize: vertical;
    }
    .row {
      display: grid;
      grid-template-columns: 140px 1fr;
      gap: 12px;
      margin-bottom: 14px;
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      align-items: center;
      margin-top: 14px;
    }
    .btn {
      background: var(--accent);
      color: #fff;
      border: none;
      padding: 9px 16px;
      border-radius: 6px;
      cursor: pointer;
      font-size: 0.92rem;
      font-weight: 600;
    }
    .btn.secondary {
      background: var(--bg);
      color: var(--ink);
      border: 1px solid var(--border);
      font-weight: 500;
    }
    .btn.small {
      padding: 5px 11px;
      font-size: 0.82rem;
    }
    .estimate-bar {
      margin-top: 14px;
      padding: 12px 14px;
      border-radius: 6px;
      background: var(--warn-soft);
      border: 1px solid #ebd7b0;
      font-size: 0.9rem;
    }
    .finding {
      border: 1px solid var(--border);
      border-left: 4px solid var(--accent);
      border-radius: 6px;
      padding: 16px 18px;
      margin-bottom: 16px;
      background: #fffdfb;
    }
    .finding.intentional { border-left-color: var(--ok); background: var(--ok-soft); }
    .finding.dismissed { opacity: 0.6; border-left-color: var(--muted); }
    .quotes {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 14px;
      margin: 12px 0;
    }
    .quote-box {
      background: var(--bg);
      border: 1px solid var(--border);
      border-radius: 6px;
      padding: 12px;
      font-family: var(--font-serif);
      font-size: 0.94rem;
    }
    .quote-box .cap {
      font-family: var(--font-sans);
      font-size: 0.78rem;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: var(--muted);
      margin-bottom: 6px;
    }
    .wiki-grid {
      display: grid;
      grid-template-columns: 260px 1fr;
      gap: 20px;
    }
    .entity-list {
      border-right: 1px solid var(--border);
      padding-right: 16px;
    }
    .entity-item {
      display: block;
      width: 100%;
      text-align: left;
      background: transparent;
      border: none;
      padding: 7px 8px;
      border-radius: 5px;
      cursor: pointer;
      font-size: 0.9rem;
      color: var(--ink);
    }
    .entity-item:hover, .entity-item.active { background: var(--bg); font-weight: 600; }
    .wikilink {
      color: var(--accent);
      text-decoration: underline;
      cursor: pointer;
      background: none;
      border: none;
      padding: 0;
      font: inherit;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 0.88rem;
      margin: 10px 0;
    }
    th, td {
      text-align: left;
      padding: 8px 10px;
      border-bottom: 1px solid var(--border);
      vertical-align: top;
    }
    th { color: var(--muted); font-weight: 600; }
    .hidden { display: none; }
    pre.md {
      white-space: pre-wrap;
      font-family: var(--font-mono);
      font-size: 0.83rem;
      background: var(--bg);
      padding: 14px;
      border-radius: 6px;
      border: 1px solid var(--border);
    }
    @media (max-width: 720px) {
      .quotes, .wiki-grid, .row { grid-template-columns: 1fr; }
      .entity-list { border-right: none; border-bottom: 1px solid var(--border); padding-bottom: 14px; }
    }
  </style>
</head>
<body>
  <header>
    <div class="brand">
      <h1>LoreLedger</h1>
      <span class="pill ${options.mode === "ember" ? "live" : ""}">${modeLabel}</span>
      <span class="pill" id="budget-pill">Spend: $0.00 / $${options.hardStopUsd.toFixed(2)}</span>
    </div>
    <nav>
      <button class="active" data-tab="check">Check Chapter</button>
      <button data-tab="wiki">Story Bible Wiki</button>
      <button data-tab="usage">Cost Receipt</button>
    </nav>
  </header>

  <main>
    <!-- TAB 1: CHECK CHAPTER + CONTINUITY REPORT -->
    <section id="tab-check">
      <div class="document-sheet">
        <h2>Check a Draft Chapter</h2>
        <p class="muted">Paste your chapter or upload a <code>.md</code> / <code>.txt</code> file. LoreLedger checks it against your Obsidian-style Story Bible Wiki and cites both conflicting quotes side by side.</p>

        <div class="row">
          <div>
            <label for="ch-num">Chapter #</label>
            <input id="ch-num" type="number" min="1" value="4" />
          </div>
          <div>
            <label for="ch-title">Chapter Title (optional)</label>
            <input id="ch-title" type="text" placeholder="Chapter 4: The Sunken Vault" />
          </div>
        </div>

        <label for="ch-text">Chapter Prose</label>
        <textarea id="ch-text" placeholder="Paste chapter text here..."></textarea>

        <div class="actions">
          <input id="ch-file" type="file" accept=".md,.txt" />
          <button class="btn secondary" id="btn-estimate">Estimate Cost</button>
          <button class="btn" id="btn-check">Check Chapter Against Canon</button>
        </div>
        <div id="estimate-box" class="estimate-bar hidden"></div>
      </div>

      <div id="report-container"></div>
    </section>

    <!-- TAB 2: LINKED STORY BIBLE WIKI -->
    <section id="tab-wiki" class="hidden">
      <div class="document-sheet">
        <h2>Story Bible Wiki (Source of Truth)</h2>
        <p class="muted">Obsidian-compatible Markdown folder: <code>${options.wikiRoot}</code> · Powered by rebuildable SQLite FTS5 search.</p>
        <div class="actions" style="margin-bottom: 16px;">
          <input id="wiki-search" type="text" placeholder="Search characters, items, quotes, world rules (FTS5)..." style="flex: 1;" />
          <button class="btn secondary" id="btn-sync">Re-sync from Disk</button>
        </div>
        <div id="search-results" class="hidden" style="margin-bottom: 18px;"></div>
        <div class="wiki-grid">
          <div class="entity-list" id="entity-list"></div>
          <div id="entity-detail"><p class="muted">Select an entity to inspect its active canon, exact quotes, superseded progression history, and backlinks.</p></div>
        </div>
      </div>
    </section>

    <!-- TAB 3: USAGE & COST RECEIPT -->
    <section id="tab-usage" class="hidden">
      <div class="document-sheet">
        <h2>Usage & Budget Receipt</h2>
        <p class="muted">Every Muse Ember call is logged locally with an atomic hard stop at <strong>$${options.hardStopUsd.toFixed(2)}</strong>. Doubles as submission token-trace evidence.</p>
        <div id="usage-summary"></div>
      </div>
    </section>
  </main>

  <script>
    const $ = (id) => document.getElementById(id);

    // Tab switching
    document.querySelectorAll('nav button').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('nav button').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        const target = btn.dataset.tab;
        ['check', 'wiki', 'usage'].forEach((t) => {
          $('tab-' + t).classList.toggle('hidden', t !== target);
        });
        if (target === 'wiki') loadWikiEntities();
        if (target === 'usage') loadUsage();
      });
    });

    // File upload into textarea
    $('ch-file').addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const text = await file.text();
      $('ch-text').value = text;
      const m = file.name.match(/(\\d+)/);
      if (m) $('ch-num').value = Number(m[1]);
    });

    $('btn-estimate').addEventListener('click', async () => {
      const res = await fetch('/api/estimate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chapterNumber: Number($('ch-num').value || 1),
          title: $('ch-title').value,
          content: $('ch-text').value,
        }),
      });
      const data = await res.json();
      const box = $('estimate-box');
      box.classList.remove('hidden');
      box.innerHTML = data.chaptersToProcess === 0
        ? '<strong>Cached chapter:</strong> Unchanged since last check — estimated cost <strong>$0.000000</strong>.'
        : '<strong>Cost Estimate:</strong> ~' + data.estimatedInputTokens.toLocaleString() + ' input tokens, ~' + data.estimatedOutputTokens.toLocaleString() + ' output tokens → projected <strong>$' + data.estimatedCostUsd.toFixed(6) + '</strong> (current real spend: $' + data.currentSpendUsd.toFixed(6) + ' / $' + data.hardStopUsd.toFixed(2) + ').';
    });

    $('btn-check').addEventListener('click', async () => {
      const content = $('ch-text').value.trim();
      if (!content) return alert('Paste or upload a chapter first.');
      $('btn-check').disabled = true;
      $('btn-check').textContent = 'Checking...';
      try {
        const res = await fetch('/api/check', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chapterNumber: Number($('ch-num').value || 1),
            title: $('ch-title').value || undefined,
            content,
            force: true,
          }),
        });
        const report = await res.json();
        if (!res.ok) throw new Error(report.error || 'Check failed');
        renderReport(report);
        refreshBudgetPill();
      } catch (err) {
        alert(err.message);
      } finally {
        $('btn-check').disabled = false;
        $('btn-check').textContent = 'Check Chapter Against Canon';
      }
    });

    function esc(s) {
      return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    }

    function renderReport(report) {
      const container = $('report-container');
      const findingsHtml = report.contradictions.length === 0
        ? '<p style="color: var(--ok);"><strong>No canon contradictions detected.</strong></p>'
        : report.contradictions.map((c) => \`
          <div class="finding \${esc(c.action)}" id="finding-\${esc(c.id)}">
            <div style="display:flex; justify-content:space-between; gap:8px; align-items:baseline;">
              <strong>\${esc(c.entity)} · <code>\${esc(c.attribute)}</code></strong>
              <span class="pill">\${esc(c.severity.toUpperCase())} · \${Math.round(c.confidence * 100)}% · \${esc(c.action)}</span>
            </div>
            <p style="margin:8px 0;">\${esc(c.reason)}</p>
            <div class="quotes">
              <div class="quote-box">
                <div class="cap">Earlier Canon — Chapter \${c.existingFact.chapter} (\${esc(c.existingFact.value)})</div>
                “\${esc(c.existingFact.quote)}”
              </div>
              <div class="quote-box">
                <div class="cap">New Draft — Chapter \${c.newFact.chapter} (\${esc(c.newFact.value)})</div>
                “\${esc(c.newFact.quote)}”
              </div>
            </div>
            \${c.actionNote ? '<p class="muted">Note: ' + esc(c.actionNote) + '</p>' : ''}
            <div class="actions">
              <button class="btn small secondary" onclick="actOnFinding('\${esc(report.reportId)}', '\${esc(c.id)}', 'confirmed')">Confirm Problem</button>
              <button class="btn small secondary" onclick="actOnFinding('\${esc(report.reportId)}', '\${esc(c.id)}', 'intentional')">Mark Intentional (Save Exception)</button>
              <button class="btn small secondary" onclick="actOnFinding('\${esc(report.reportId)}', '\${esc(c.id)}', 'dismissed')">Dismiss</button>
            </div>
          </div>
        \`).join('');

      const ambHtml = report.ambiguous.length === 0
        ? '<p class="muted">None.</p>'
        : '<ul>' + report.ambiguous.map((a) => \`<li><strong>\${esc(a.entity)}</strong> (<code>\${esc(a.attribute)}</code> = \${esc(a.value)}): \${esc(a.reason)} — <em>“\${esc(a.quote)}”</em></li>\`).join('') + '</ul>';

      const newHtml = report.newFacts.length === 0
        ? '<p class="muted">No new canon facts added.</p>'
        : '<ul>' + report.newFacts.map((f) => \`<li><strong>\${esc(f.entity)}</strong> · <code>\${esc(f.attribute)}</code> = \${esc(f.value)} (Ch. \${f.chapter})</li>\`).join('') + '</ul>';

      container.innerHTML = \`
        <div class="document-sheet">
          <h2>Continuity Report — \${esc(report.chapterTitle)}</h2>
          <p class="muted">
            Report <code>\${esc(report.reportId)}</code> ·
            Cost: <strong>$\${report.usage.costUsd.toFixed(6)}</strong> (\${report.usage.inputTokens.toLocaleString()} in / \${report.usage.outputTokens.toLocaleString()} out) ·
            Quote verification dropped: \${report.ungroundedQuotesDropped} ·
            Wiki integrity: <strong>\${report.wikiVerification.valid ? 'PASS (0 broken links)' : 'CHECK WARNINGS'}</strong>
          </p>
          <h3>Contradictions (\${report.contradictions.length})</h3>
          \${findingsHtml}
          <h3>Ambiguous / Unverifiable (\${report.ambiguous.length})</h3>
          \${ambHtml}
          <h3>New & Progressed Canon Facts (\${report.newFacts.length})</h3>
          \${newHtml}
        </div>
      \`;
    }

    window.actOnFinding = async (reportId, findingId, action) => {
      let note = '';
      if (action === 'intentional') {
        note = prompt('Reason for exception (e.g., shapeshifter, unreliable narrator, planned retcon):', 'Intentional plot twist') || 'Marked intentional by author';
      }
      const res = await fetch('/api/reports/' + encodeURIComponent(reportId) + '/findings/' + encodeURIComponent(findingId), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, note }),
      });
      const updated = await res.json();
      if (res.ok) renderReport(updated);
    };

    let cachedEntities = [];
    async function loadWikiEntities() {
      const res = await fetch('/api/wiki/entities');
      cachedEntities = await res.json();
      const list = $('entity-list');
      if (cachedEntities.length === 0) {
        list.innerHTML = '<p class="muted">No entities yet. Run a backfill or check a chapter.</p>';
        return;
      }
      list.innerHTML = cachedEntities.map((e) =>
        \`<button class="entity-item" onclick="showEntity('\${esc(e.entity)}')">\${esc(e.entity)} <span class="muted">(\${esc(e.entityType)})</span></button>\`
      ).join('');
      showEntity(cachedEntities[0].entity);
    }

    window.showEntity = (entityName) => {
      const ent = cachedEntities.find((e) => e.entity.toLowerCase() === entityName.toLowerCase());
      if (!ent) return;
      const active = ent.facts.filter((f) => f.status === 'active' || f.status === 'exception');
      const superseded = ent.facts.filter((f) => f.status === 'superseded');
      const backlinks = (ent.backlinks || []).map((b) => \`<button class="wikilink" onclick="showEntity('\${esc(b)}')">[[\${esc(b)}]]</button>\`).join(', ');

      $('entity-detail').innerHTML = \`
        <h3 style="margin-bottom:4px;">\${esc(ent.entity)}</h3>
        <p class="muted" style="margin-top:0;">
          Type: <strong>\${esc(ent.entityType)}</strong> ·
          Aliases: \${ent.aliases.length ? esc(ent.aliases.join(', ')) : 'None'} ·
          File: <code>\${esc(ent.relativePath)}</code>
        </p>
        <h4>Active Canon</h4>
        <table>
          <thead><tr><th>Attribute</th><th>Value</th><th>Ch.</th><th>Verified Quote</th></tr></thead>
          <tbody>
            \${active.map((f) => \`<tr><td><code>\${esc(f.attribute)}</code></td><td>\${esc(f.value)}</td><td>\${f.chapter}</td><td>“\${esc(f.quote)}”</td></tr>\`).join('')}
          </tbody>
        </table>
        \${superseded.length ? \`
          <h4>Superseded History</h4>
          <table>
            <thead><tr><th>Attribute</th><th>Previous Value</th><th>Ch.</th><th>Superseded In</th></tr></thead>
            <tbody>
              \${superseded.map((f) => \`<tr><td><code>\${esc(f.attribute)}</code></td><td>\${esc(f.value)}</td><td>\${f.chapter}</td><td>Ch. \${f.supersededByChapter || '—'}</td></tr>\`).join('')}
            </tbody>
          </table>
        \` : ''}
        \${backlinks ? '<p class="muted"><strong>Referenced In:</strong> ' + backlinks + '</p>' : ''}
      \`;
    };

    $('wiki-search').addEventListener('input', async (e) => {
      const q = e.target.value.trim();
      const box = $('search-results');
      if (!q) { box.classList.add('hidden'); return; }
      const res = await fetch('/api/wiki/search?q=' + encodeURIComponent(q));
      const hits = await res.json();
      box.classList.remove('hidden');
      box.innerHTML = hits.length === 0
        ? '<p class="muted">No matching facts found.</p>'
        : '<table><thead><tr><th>Entity</th><th>Fact</th><th>Ch.</th><th>Quote</th></tr></thead><tbody>' +
          hits.map((h) => \`<tr><td><button class="wikilink" onclick="showEntity('\${esc(h.entity)}')">\${esc(h.entity)}</button></td><td><code>\${esc(h.attribute)}</code> = \${esc(h.value)}</td><td>\${h.chapter}</td><td>“\${esc(h.quote)}”</td></tr>\`).join('') +
          '</tbody></table>';
    });

    $('btn-sync').addEventListener('click', async () => {
      await fetch('/api/wiki/sync', { method: 'POST' });
      await loadWikiEntities();
    });

    async function loadUsage() {
      const res = await fetch('/api/usage');
      const u = await res.json();
      $('usage-summary').innerHTML = \`
        <p>
          <strong>Real Muse Ember Spend:</strong> $\${u.realSpendUsd.toFixed(6)} / $\${u.hardStopUsd.toFixed(2)} hard stop<br/>
          <strong>Mock Simulated Spend:</strong> $\${u.mockSimulatedSpendUsd.toFixed(6)} (zero real API cost)<br/>
          <strong>Total Tokens:</strong> \${u.totalInputTokens.toLocaleString()} input (\${u.totalCachedInputTokens.toLocaleString()} cached) · \${u.totalOutputTokens.toLocaleString()} output
        </p>
        <table>
          <thead><tr><th>Time</th><th>Mode</th><th>Operation</th><th>In / Out</th><th>Cost</th></tr></thead>
          <tbody>
            \${u.entries.slice().reverse().map((e) => \`<tr><td>\${esc(e.timestamp.slice(11,19))}</td><td>\${esc(e.mode)}</td><td>\${esc(e.promptSummary)}</td><td>\${e.inputTokens} / \${e.outputTokens}</td><td>$\${e.costUsd.toFixed(6)}</td></tr>\`).join('')}
          </tbody>
        </table>
      \`;
    }

    async function refreshBudgetPill() {
      const res = await fetch('/api/usage');
      const u = await res.json();
      $('budget-pill').textContent = 'Real Spend: $' + u.realSpendUsd.toFixed(4) + ' / $' + u.hardStopUsd.toFixed(2);
    }

    // Load latest report on startup if one exists
    fetch('/api/reports').then((r) => r.json()).then((reports) => {
      if (reports.length > 0) renderReport(reports[0]);
      refreshBudgetPill();
    });
  </script>
</body>
</html>`;
}
