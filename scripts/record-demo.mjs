#!/usr/bin/env node
/**
 * Automated Hackathon Demo Video Recorder for LoreLedger
 *
 * Captures:
 *   1. Editorial Title Card
 *   2. Real CLI `lore-ledger calibrate` streaming live stdout in a crisp terminal view
 *   3. Real local Hono Web App walkthrough (Load Sample Series -> Cost Estimate ->
 *      Live Chapter 4 Check -> Continuity Report -> Confirm / Mark Intentional ->
 *      Obsidian Story Bible Wiki + Markdown Editor + SQLite FTS5 Search -> Cost Receipt)
 *   4. Optional Meta Model API usage screenshot slide (--usage-image <path>)
 *   5. Editorial End Card
 *
 * Usage:
 *   node scripts/record-demo.mjs                    # Free mock dry-run ($0.00)
 *   node scripts/record-demo.mjs --live             # Live Muse Ember run (~$0.005)
 *   node scripts/record-demo.mjs --live --usage-image path/to/meta-usage.png
 *   node scripts/record-demo.mjs --live --intro-video path/to/veo-intro.mp4
 */

import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { LoreLedgerService } from "../dist/src/engine/pipeline.js";
import { startLocalServer } from "../dist/src/web/server.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");

function parseCliArgs(argv) {
  const args = {
    live: false,
    out: path.join(REPO_ROOT, "demo-output", "lore-ledger-demo.mp4"),
    usageImage: null,
    introVideo: null,
    port: 3141,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--live") args.live = true;
    else if (a === "--out" && argv[i + 1]) args.out = path.resolve(argv[++i]);
    else if (a === "--usage-image" && argv[i + 1]) args.usageImage = path.resolve(argv[++i]);
    else if (a === "--intro-video" && argv[i + 1]) args.introVideo = path.resolve(argv[++i]);
    else if (a === "--port" && argv[i + 1]) args.port = Number.parseInt(argv[++i], 10) || 3141;
  }
  return args;
}

function findBrowserExecutable() {
  const candidates = [
    process.env.CHROME_PATH,
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
  ].filter(Boolean);

  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return undefined;
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[c]));
}

async function setCaption(page, step, text) {
  await page.evaluate(
    ({ step, text }) => {
      let bar = document.getElementById("__demo_caption_bar");
      if (!bar) {
        bar = document.createElement("div");
        bar.id = "__demo_caption_bar";
        Object.assign(bar.style, {
          position: "fixed",
          left: "50%",
          bottom: "20px",
          transform: "translateX(-50%)",
          background: "rgba(31, 29, 26, 0.92)",
          color: "#faf8f4",
          padding: "10px 20px",
          borderRadius: "999px",
          fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
          fontSize: "15px",
          lineHeight: "1.35",
          boxShadow: "0 8px 28px rgba(0,0,0,0.28)",
          border: "1px solid rgba(255,255,255,0.12)",
          zIndex: "999999",
          display: "flex",
          alignItems: "center",
          gap: "12px",
          maxWidth: "88vw",
          whiteSpace: "nowrap",
          pointerEvents: "none",
        });
        document.body.appendChild(bar);
      }
      bar.innerHTML = `<span style="background:#8b3a2b;color:#fff;padding:2px 9px;border-radius:999px;font-size:12px;font-weight:700;letter-spacing:0.04em;">${step}</span><span>${text}</span>`;
    },
    { step, text },
  );
}

async function smoothScrollTo(page, y, steps = 16, delayMs = 35) {
  const startY = await page.evaluate(() => window.scrollY);
  for (let i = 1; i <= steps; i++) {
    const nextY = startY + ((y - startY) * i) / steps;
    await page.evaluate((pos) => window.scrollTo(0, pos), nextY);
    await sleep(delayMs);
  }
}

async function renderTitleCard(page, mode) {
  const badge = mode === "ember" ? "LIVE MUSE EMBER (muse-ember-1.0)" : "DRY-RUN (MOCK FIXTURES)";
  await page.setContent(`<!DOCTYPE html>
  <html><head><meta charset="utf-8"><style>
    * { box-sizing: border-box; }
    body {
      margin: 0; width: 1280px; height: 720px;
      background: #faf8f4; color: #1f1d1a;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      display: flex; align-items: center; justify-content: center;
      border: 14px solid #ffffff;
    }
    .card {
      width: 1020px; padding: 56px 64px;
      background: #ffffff; border: 1px solid #e5dfd5; border-radius: 12px;
      box-shadow: 0 10px 40px rgba(31,29,26,0.06);
    }
    .kicker {
      display: inline-block; font-size: 13px; font-weight: 700; letter-spacing: 0.08em;
      color: #8b3a2b; background: #f7ece9; border: 1px solid #e7c8c0;
      padding: 5px 12px; border-radius: 999px; margin-bottom: 20px;
    }
    h1 {
      font-family: Georgia, "Palatino Linotype", serif;
      font-size: 62px; margin: 0 0 16px; letter-spacing: -0.02em; line-height: 1.05;
    }
    .sub {
      font-size: 24px; color: #544e46; line-height: 1.45; margin: 0 0 32px;
      max-width: 820px;
    }
    .metrics {
      display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px;
      border-top: 1px solid #e5dfd5; padding-top: 24px;
    }
    .m-label { font-size: 12px; text-transform: uppercase; letter-spacing: 0.06em; color: #7a7267; }
    .m-val { font-family: Georgia, serif; font-size: 22px; font-weight: 700; margin-top: 4px; color: #1f1d1a; }
  </style></head><body>
    <div class="card">
      <div class="kicker">META MUSE EMBER HACKATHON · ${escapeHtml(badge)}</div>
      <h1>LoreLedger</h1>
      <p class="sub">Fiction continuity checker &amp; Obsidian-style Story Bible wiki — check every drafted chapter against your entire series for <strong>under a cent</strong>.</p>
      <div class="metrics">
        <div><div class="m-label">Model</div><div class="m-val">Muse Ember Only</div></div>
        <div><div class="m-label">Unit Cost</div><div class="m-val">~$0.03 / 50-Ch Novel</div></div>
        <div><div class="m-label">Storage</div><div class="m-val">Plain Markdown Wiki</div></div>
      </div>
    </div>
  </body></html>`);
  await sleep(4500);
}

async function recordLiveTerminalScene(page, mode) {
  const cliArgs = ["dist/src/cli/index.js", "calibrate", "--cap", "0.25"];
  if (mode === "ember") cliArgs.splice(2, 0, "--live");
  const displayCmd = `lore-ledger calibrate${mode === "ember" ? " --live" : ""} --cap 0.25`;

  await page.setContent(`<!DOCTYPE html>
  <html><head><meta charset="utf-8"><style>
    * { box-sizing: border-box; }
    body {
      margin: 0; width: 1280px; height: 720px;
      background: #141413; color: #eae6df;
      font-family: Consolas, "Cascadia Mono", ui-monospace, Menlo, monospace;
      display: flex; align-items: center; justify-content: center;
    }
    .term {
      width: 1180px; height: 610px;
      background: #1c1b19; border: 1px solid #35322d; border-radius: 10px;
      box-shadow: 0 24px 60px rgba(0,0,0,0.5);
      display: flex; flex-direction: column; overflow: hidden;
    }
    .titlebar {
      height: 38px; background: #262421; border-bottom: 1px solid #35322d;
      display: flex; align-items: center; padding: 0 16px; gap: 8px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      font-size: 13px; color: #a79f93;
    }
    .dot { width: 11px; height: 11px; border-radius: 50%; }
    .screen {
      flex: 1; padding: 24px 28px; font-size: 16.5px; line-height: 1.55;
      overflow-y: auto; white-space: pre-wrap; word-break: break-word;
    }
    .prompt { color: #d9826c; font-weight: 700; }
    .cmd { color: #ffffff; }
    .pass { color: #6fcf97; font-weight: 700; }
    .hdr { color: #f2c97d; font-weight: 700; }
    .cursor { display: inline-block; width: 9px; height: 18px; background: #eae6df; vertical-align: -3px; }
  </style></head><body>
    <div class="term">
      <div class="titlebar">
        <span class="dot" style="background:#e06c75"></span>
        <span class="dot" style="background:#e5c07b"></span>
        <span class="dot" style="background:#98c379"></span>
        <span style="margin-left:10px;">PowerShell · G:\\Dev\\10_Projects\\lore-ledger</span>
      </div>
      <div class="screen" id="screen"><span class="prompt">PS lore-ledger&gt; </span><span class="cmd" id="cmd"></span><span class="cursor" id="cur"></span><div id="out" style="margin-top:10px;"></div></div>
    </div>
  </body></html>`);

  await setCaption(
    page,
    "1 / 5",
    mode === "ember"
      ? "Live CLI calibration on Muse Ember ($0.25 cap · reasoning_effort=minimal)"
      : "CLI calibration scorecard (mock dry-run)",
  );

  // Type command naturally
  for (let i = 1; i <= displayCmd.length; i++) {
    await page.evaluate((txt) => {
      document.getElementById("cmd").textContent = txt;
    }, displayCmd.slice(0, i));
    await sleep(32);
  }
  await sleep(350);
  await page.evaluate(() => {
    const cur = document.getElementById("cur");
    if (cur) cur.style.display = "none";
  });

  // Spawn REAL CLI process and stream stdout into the terminal view
  const outputLines = await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, cliArgs, {
      cwd: REPO_ROOT,
      env: process.env,
    });
    let buffer = "";
    const appendText = async (chunk) => {
      const text = chunk.toString("utf8");
      // Filter out Node's SQLite ExperimentalWarning noise for a clean demo
      const filtered = text
        .split(/\r?\n/)
        .filter(
          (line) =>
            !line.includes("ExperimentalWarning: SQLite") &&
            !line.includes("--trace-warnings"),
        )
        .join("\n");
      if (!filtered.trim() && !buffer) return;
      buffer += filtered + (text.endsWith("\n") ? "\n" : "");
      await page.evaluate((raw) => {
        const el = document.getElementById("out");
        if (!el) return;
        const html = raw
          .replace(/&/g, "&amp;")
          .replace(/</g, "&lt;")
          .replace(/>/g, "&gt;")
          .replace(/(=== .* ===)/g, '<span class="hdr">$1</span>')
          .replace(/(\[PASS\][^\n]*)/g, '<span class="pass">$1</span>')
          .replace(/(PASS \(0 broken \[\[wikilinks\]\]\))/g, '<span class="pass">$1</span>');
        el.innerHTML = html;
        const sc = document.getElementById("screen");
        if (sc) sc.scrollTop = sc.scrollHeight;
      }, buffer);
    };

    child.stdout.on("data", (d) => {
      appendText(d).catch(() => {});
    });
    child.stderr.on("data", (d) => {
      appendText(d).catch(() => {});
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolve(buffer);
      else reject(new Error(`calibrate exited with code ${code}:\n${buffer}`));
    });
  });

  console.log("[demo] CLI calibration complete:\n" + outputLines.trim());
  await sleep(5500);
}

async function recordWebAppScenes(page, url, mode) {
  // Handle window.prompt when clicking "Mark Intentional (Save Exception)"
  page.on("dialog", async (dialog) => {
    await sleep(400);
    await dialog.accept("Intentional plot twist — illusion cast in tavern");
  });

  await page.goto(url, { waitUntil: "networkidle" });
  await setCaption(
    page,
    "2 / 5",
    "Local Writer Web App — Load Sample Series (Story Bible $0.00 + Ch. 1–3 Backfill)",
  );
  await sleep(1600);

  // 1. Click Load Sample Series
  await page.click("#btn-load-demo");
  await page.waitForFunction(
    () => {
      const box = document.getElementById("estimate-box");
      return box && !box.classList.contains("hidden") && box.textContent.includes("Sample series loaded");
    },
    null,
    { timeout: 60_000 },
  );
  await sleep(2200);

  // 2. Click Estimate Cost first (shows pre-run cost approval transparency)
  await setCaption(page, "2 / 5", "Pre-run cost estimate shown before checking Chapter 4 draft");
  await page.click("#btn-estimate");
  await sleep(2600);

  // 3. Click Check Chapter Against Canon
  await setCaption(
    page,
    "2 / 5",
    mode === "ember"
      ? "Checking Chapter 4 draft live with Muse Ember..."
      : "Checking Chapter 4 draft against canon...",
  );
  await page.click("#btn-check");
  await page.waitForSelector("#report-container .document-sheet", { timeout: 60_000 });
  await sleep(1800);

  // 4. Scroll smoothly through the Continuity Report
  await setCaption(
    page,
    "3 / 5",
    "Continuity Report: side-by-side verbatim quotes, alias resolution & ambiguous rumors",
  );
  const reportTop = await page.evaluate(() => {
    const el = document.getElementById("report-container");
    return el ? el.getBoundingClientRect().top + window.scrollY - 24 : 420;
  });
  await smoothScrollTo(page, reportTop);
  await sleep(3200);

  const docHeight = await page.evaluate(() => document.body.scrollHeight);
  await smoothScrollTo(page, Math.min(reportTop + 520, docHeight - 720));
  await sleep(3200);

  // 5. Author Intent actions: Confirm first finding, Mark Intentional on second
  await smoothScrollTo(page, reportTop + 120);
  await setCaption(
    page,
    "3 / 5",
    "Author Intent: Confirm real errors or Mark Intentional (saved to Exceptions.md)",
  );
  await sleep(1000);

  const confirmBtn = page.locator("#report-container .finding button", { hasText: "Confirm Problem" }).first();
  if (await confirmBtn.count()) {
    await confirmBtn.click();
    await sleep(1800);
  }

  const intentionalBtn = page.locator("#report-container .finding button", { hasText: "Mark Intentional" }).nth(1);
  if (await intentionalBtn.count()) {
    await intentionalBtn.click();
    await sleep(2400);
  }

  // 6. Switch to Story Bible Wiki tab
  await smoothScrollTo(page, 0, 10, 20);
  await setCaption(
    page,
    "4 / 5",
    "Obsidian-Style Story Bible Wiki — plain .md files, [[Wikilinks]] & SQLite FTS5 search",
  );
  await page.click('nav button[data-tab="wiki"]');
  await page.waitForSelector("#entity-list .entity-item", { timeout: 15_000 });
  await sleep(1800);

  // Select Kaelen Vance if present
  const kaelenBtn = page.locator("#entity-list .entity-item", { hasText: "Kaelen" }).first();
  if (await kaelenBtn.count()) {
    await kaelenBtn.click();
    await sleep(2200);
  }

  // Briefly open Edit Markdown to prove plain Obsidian YAML frontmatter source of truth
  const editMdBtn = page.locator("#entity-detail button", { hasText: "Edit Markdown" }).first();
  if (await editMdBtn.count()) {
    await editMdBtn.click();
    await page.waitForSelector("#md-editor-area", { timeout: 5_000 });
    await sleep(3200);
    await page.click("#btn-cancel-md");
    await sleep(700);
  }

  // Run instant SQLite FTS5 search
  await page.fill("#wiki-search", "");
  await page.type("#wiki-search", "Cinderblade", { delay: 75 });
  await page.waitForSelector("#search-results table", { timeout: 5_000 });
  await sleep(3000);

  // 7. Switch to Cost Receipt tab
  await setCaption(
    page,
    "5 / 5",
    "Usage & Budget Receipt — atomic $9.00 hard stop + JSON/CSV trace exports",
  );
  await page.click('nav button[data-tab="usage"]');
  await page.waitForSelector("#usage-summary table", { timeout: 10_000 });
  await sleep(4200);
}

async function renderUsageImageSlide(page, imagePath) {
  const ext = path.extname(imagePath).toLowerCase().replace(".", "") || "png";
  const mime = ext === "jpg" || ext === "jpeg" ? "image/jpeg" : "image/png";
  const b64 = fs.readFileSync(imagePath).toString("base64");

  await page.setContent(`<!DOCTYPE html>
  <html><head><meta charset="utf-8"><style>
    body {
      margin: 0; width: 1280px; height: 720px;
      background: #faf8f4; color: #1f1d1a;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      display: flex; flex-direction: column; align-items: center; justify-content: center;
      padding: 28px 40px; box-sizing: border-box;
    }
    h2 { font-family: Georgia, serif; margin: 0 0 6px; font-size: 28px; }
    p { margin: 0 0 18px; color: #645e55; font-size: 15px; }
    img {
      max-width: 1160px; max-height: 540px; object-fit: contain;
      border: 1px solid #d9d1c5; border-radius: 8px;
      box-shadow: 0 10px 30px rgba(0,0,0,0.08); background: #fff;
    }
  </style></head><body>
    <h2>Verified Meta Model API Usage Trace</h2>
    <p>dev.meta.ai/usage · Muse Ember (muse-ember-1.0) · Total hackathon spend well under $10.00</p>
    <img src="data:${mime};base64,${b64}" />
  </body></html>`);
  await sleep(5000);
}

async function renderEndCard(page) {
  await page.setContent(`<!DOCTYPE html>
  <html><head><meta charset="utf-8"><style>
    * { box-sizing: border-box; }
    body {
      margin: 0; width: 1280px; height: 720px;
      background: #faf8f4; color: #1f1d1a;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      display: flex; align-items: center; justify-content: center;
      border: 14px solid #ffffff;
    }
    .card {
      width: 980px; padding: 54px 62px; text-align: center;
      background: #ffffff; border: 1px solid #e5dfd5; border-radius: 12px;
      box-shadow: 0 10px 40px rgba(31,29,26,0.06);
    }
    h1 {
      font-family: Georgia, "Palatino Linotype", serif;
      font-size: 52px; margin: 0 0 14px;
    }
    .tagline { font-size: 23px; color: #8b3a2b; font-weight: 600; margin: 0 0 26px; }
    .url {
      display: inline-block; font-family: Consolas, ui-monospace, monospace;
      font-size: 20px; padding: 10px 22px; border-radius: 8px;
      background: #faf8f4; border: 1px solid #e5dfd5; color: #1f1d1a;
      margin-bottom: 26px;
    }
    .footnote { font-size: 14px; color: #645e55; line-height: 1.5; max-width: 760px; margin: 0 auto; }
  </style></head><body>
    <div class="card">
      <h1>LoreLedger</h1>
      <p class="tagline">Every chapter checked. Zero lock-in. Under a cent per chapter on Muse Ember.</p>
      <div class="url">github.com/Mocker/lore-ledger</div>
      <p class="footnote">
        All LoreLedger code built during the Meta Muse Ember Hackathon (Nov 23 – Dec 2, 2026).<br/>
        Powered exclusively by <code>muse-ember-1.0</code> via the Meta Model API · Sample chapters are synthetic test fiction.
      </p>
    </div>
  </body></html>`);
  await sleep(5000);
}

function convertToMp4(webmPath, outMp4Path, introVideoPath) {
  fs.mkdirSync(path.dirname(outMp4Path), { recursive: true });
  const mainMp4 = introVideoPath
    ? path.join(path.dirname(outMp4Path), "_main_recording.mp4")
    : outMp4Path;

  console.log("[demo] Encoding crisp 1080p H.264 MP4 via FFmpeg...");
  execFileSync(
    "ffmpeg",
    [
      "-y",
      "-i",
      webmPath,
      "-vf",
      "scale=1920:1080:flags=lanczos,fps=30",
      "-c:v",
      "libx264",
      "-preset",
      "medium",
      "-crf",
      "18",
      "-pix_fmt",
      "yuv420p",
      "-movflags",
      "+faststart",
      mainMp4,
    ],
    { stdio: "inherit" },
  );

  if (introVideoPath && fs.existsSync(introVideoPath)) {
    console.log("[demo] Prepending intro video via FFmpeg...");
    execFileSync(
      "ffmpeg",
      [
        "-y",
        "-i",
        introVideoPath,
        "-i",
        mainMp4,
        "-filter_complex",
        "[0:v]scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2,fps=30,format=yuv420p,setsar=1[v0];[1:v]scale=1920:1080,fps=30,format=yuv420p,setsar=1[v1];[v0][v1]concat=n=2:v=1:a=0[v]",
        "-map",
        "[v]",
        "-c:v",
        "libx264",
        "-preset",
        "medium",
        "-crf",
        "18",
        "-pix_fmt",
        "yuv420p",
        "-movflags",
        "+faststart",
        outMp4Path,
      ],
      { stdio: "inherit" },
    );
    fs.rmSync(mainMp4, { force: true });
  }
}

async function main() {
  const args = parseCliArgs(process.argv.slice(2));
  const mode = args.live ? "ember" : "mock";

  if (mode === "ember" && !process.env.MODEL_API_KEY) {
    console.error("Error: MODEL_API_KEY environment variable is required for --live recording.");
    process.exit(1);
  }

  // Ensure dist/ is built
  if (!fs.existsSync(path.join(REPO_ROOT, "dist/src/cli/index.js"))) {
    console.log("[demo] Building TypeScript...");
    execFileSync(process.platform === "win32" ? "npm.cmd" : "npm", ["run", "build"], {
      cwd: REPO_ROOT,
      stdio: "inherit",
    });
  }

  const tmpProject = fs.mkdtempSync(path.join(os.tmpdir(), "lore-ledger-demo-"));
  const videoTmpDir = path.join(tmpProject, "videos");
  fs.mkdirSync(videoTmpDir, { recursive: true });

  const service = new LoreLedgerService({
    projectRoot: tmpProject,
    mode,
    hardStopUsd: 9.0,
  });
  const server = startLocalServer(service, args.port, { openBrowser: false });
  const url = `http://127.0.0.1:${args.port}`;

  const executablePath = findBrowserExecutable();
  console.log(`[demo] Launching Chromium (${executablePath ?? "default"}) in ${mode.toUpperCase()} mode...`);

  const browser = await chromium.launch({
    headless: true,
    executablePath,
  });

  let webmPath = null;

  try {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 720 },
      recordVideo: {
        dir: videoTmpDir,
        size: { width: 1280, height: 720 },
      },
    });
    const page = await context.newPage();

    await renderTitleCard(page, mode);
    await recordLiveTerminalScene(page, mode);
    await recordWebAppScenes(page, url, mode);

    if (args.usageImage && fs.existsSync(args.usageImage)) {
      await renderUsageImageSlide(page, args.usageImage);
    }

    await renderEndCard(page);

    const video = page.video();
    await context.close();
    webmPath = await video.path();

    convertToMp4(webmPath, args.out, args.introVideo);

    const usage = service.getUsageSummary();
    console.log("\n=== Demo Recording Complete ===");
    console.log(`Output MP4 : ${args.out}`);
    console.log(`Mode       : ${mode.toUpperCase()}`);
    if (mode === "ember") {
      console.log(`Web Spend  : $${usage.realSpendUsd.toFixed(6)} (plus ~$0.0025 CLI calibration)`);
    }
  } finally {
    await browser.close();
    server.close();
    service.close();
    fs.rmSync(tmpProject, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
