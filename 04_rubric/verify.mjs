import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const appDir = path.join(rootDir, "03_reference_app");
const distDir = path.join(appDir, "dist");
const shotsDir = path.join(__dirname, "screenshots");
fs.mkdirSync(shotsDir, { recursive: true });

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".json": "application/json; charset=utf-8",
};

function findBrowser() {
  const candidates = [
    process.env.CHROME_PATH,
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/usr/bin/google-chrome",
  ].filter(Boolean);
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error("No Chromium/Chrome/Edge binary found; set CHROME_PATH.");
}

function startStaticServer(dir) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const cleanPath = (req.url || "/").split("?")[0];
      const rel = cleanPath === "/" ? "index.html" : cleanPath.replace(/^\/+/, "");
      const filePath = path.resolve(dir, rel);
      if (!filePath.startsWith(path.resolve(dir)) || !fs.existsSync(filePath)) {
        res.writeHead(404);
        res.end("Not Found");
        return;
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
      fs.createReadStream(filePath).pipe(res);
    });
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      resolve({ server, url: `http://127.0.0.1:${addr.port}/` });
    });
  });
}

class CDPClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.id = 0;
    this.pending = new Map();
    this.listeners = new Map();
  }
  ready() {
    return new Promise((resolve, reject) => {
      this.ws.addEventListener("open", () => resolve());
      this.ws.addEventListener("error", (e) => reject(e));
      this.ws.addEventListener("message", (ev) => {
        const msg = JSON.parse(String(ev.data));
        if (msg.id && this.pending.has(msg.id)) {
          const { res, rej } = this.pending.get(msg.id);
          this.pending.delete(msg.id);
          if (msg.error) rej(new Error(`${msg.error.code}: ${msg.error.message}`));
          else res(msg.result);
        } else if (msg.method) {
          const arr = this.listeners.get(msg.method) || [];
          for (const fn of arr) fn(msg.params);
        }
      });
    });
  }
  on(method, fn) {
    const arr = this.listeners.get(method) || [];
    arr.push(fn);
    this.listeners.set(method, arr);
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((res, rej) => {
      this.pending.set(id, { res, rej });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  close() {
    try { this.ws.close(); } catch {}
  }
}

async function evalJs(cdp, expression) {
  const r = await cdp.send("Runtime.evaluate", {
    expression,
    returnByValue: true,
    awaitPromise: true,
  });
  if (r.exceptionDetails) {
    throw new Error(`Runtime exception: ${r.exceptionDetails.text}`);
  }
  return r.result?.value;
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function capturePng(cdp, outPath) {
  const res = await cdp.send("Page.captureScreenshot", { format: "png" });
  fs.writeFileSync(outPath, Buffer.from(res.data, "base64"));
}

// Step 1: Run 22 deterministic physics & 3-level replay unit tests via Node 20+ compatible runner
console.log("1) Running physics & 3-level replay unit tests...");
const tmpUnitJson = path.join(os.tmpdir(), `chronovault-unit-${process.pid}.json`);
const unitRun = spawnSync(process.execPath, ["tests/run_tests.mjs", "--json-out", tmpUnitJson], {
  cwd: appDir,
  encoding: "utf8",
});
console.log(unitRun.stdout);
if (unitRun.stderr) console.error(unitRun.stderr);

let unitMap = new Map();
let unitIntegrityOk = false;
const expectedIds = Array.from({ length: 22 }, (_, i) => `T${String(i + 1).padStart(2, "0")}`);
// Always parse structured test JSON whenever written so Q-01..Q-07 score independently even if one unrelated test fails
if (fs.existsSync(tmpUnitJson)) {
  const parsed = JSON.parse(fs.readFileSync(tmpUnitJson, "utf8"));
  const seen = new Set();
  let duplicateFound = false;
  for (const item of parsed.results || []) {
    if (seen.has(item.id)) duplicateFound = true;
    seen.add(item.id);
    unitMap.set(item.id, Boolean(item.passed));
  }
  unitIntegrityOk =
    unitRun.status === 0 &&
    !duplicateFound &&
    parsed.total === 22 &&
    expectedIds.every((id) => unitMap.has(id) && unitMap.get(id) === true);
}
try { fs.rmSync(tmpUnitJson, { force: true }); } catch {}

const testsPass = (...ids) => ids.every((id) => unitMap.get(id) === true);

if (!fs.existsSync(path.join(distDir, "index.html"))) {
  throw new Error("Missing 03_reference_app/dist/index.html — run `npm run build` first.");
}

// Step 2: Serve dist locally and drive headless Chromium via native CDP
console.log("2) Starting offline static server & headless Chromium...");
const { server, url } = await startStaticServer(distDir);
const chromeBin = findBrowser();
const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "chronovault-cdp-"));

const chrome = spawn(
  chromeBin,
  [
    "--headless=new",
    "--disable-gpu",
    "--no-sandbox",
    "--disable-dev-shm-usage",
    "--remote-debugging-port=0",
    `--user-data-dir=${userDataDir}`,
    "about:blank",
  ],
  { stdio: ["ignore", "pipe", "pipe"] }
);

let browserWs = "";
const wsWait = new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error("Timed out waiting for Chrome DevTools WS")), 15000);
  chrome.stderr.on("data", (chunk) => {
    const s = chunk.toString("utf8");
    const m = s.match(/DevTools listening on (ws:\/\/[^\s]+)/);
    if (m) {
      clearTimeout(timer);
      browserWs = m[1];
      resolve();
    }
  });
});

let cdp;
const results = new Map();
const consoleErrors = [];
const pageErrors = [];
const externalRequests = [];
const localStatuses = [];
let browserVersion = "unknown";

try {
  await wsWait;
  const verInfo = await fetch(browserWs.replace(/^ws:/, "http:").replace(/\/devtools\/browser\/.*$/, "/json/version")).then((r) => r.json());
  browserVersion = verInfo.Browser || "Chromium";
  const targets = await fetch(browserWs.replace(/^ws:/, "http:").replace(/\/devtools\/browser\/.*$/, "/json/list")).then((r) => r.json());
  const pageTarget = targets.find((t) => t.type === "page") || targets[0];

  cdp = new CDPClient(pageTarget.webSocketDebuggerUrl);
  await cdp.ready();

  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");
  await cdp.send("Network.enable");

  cdp.on("Runtime.consoleAPICalled", (p) => {
    if (p.type === "error") consoleErrors.push(p.args.map((a) => a.value || a.description).join(" "));
  });
  cdp.on("Runtime.exceptionThrown", (p) => {
    pageErrors.push(p.exceptionDetails?.text || "exceptionThrown");
  });
  cdp.on("Network.requestWillBeSent", (p) => {
    const reqUrl = p.request?.url || "";
    if (/^https?:\/\//i.test(reqUrl) && !reqUrl.startsWith("http://127.0.0.1")) {
      externalRequests.push(reqUrl);
    }
  });
  cdp.on("Network.responseReceived", (p) => {
    const resUrl = p.response?.url || "";
    if (resUrl.startsWith("http://127.0.0.1")) {
      localStatuses.push({ url: resUrl, status: p.response.status });
    }
  });

  // Desktop 1440x900
  await cdp.send("Emulation.setDeviceMetricsOverride", {
    width: 1440,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false,
  });

  await cdp.send("Page.navigate", { url });
  await wait(1100);

  const initCheck = await evalJs(
    cdp,
    `(() => {
      const c = document.getElementById('game-canvas');
      const ctx = c.getContext('2d');
      const data = ctx.getImageData(0, 0, c.width, c.height).data;
      let sum = 0, sumSq = 0, n = 0;
      for (let i = 0; i < data.length; i += 64) {
        const lum = 0.299 * data[i] + 0.587 * data[i+1] + 0.114 * data[i+2];
        sum += lum; sumSq += lum * lum; n++;
      }
      const mean = sum / n;
      const variance = sumSq / n - mean * mean;
      const hudShardsEl = document.getElementById('hud-shards');
      const hudDeathsEl = document.getElementById('hud-deaths');
      const hudTimeEl = document.getElementById('hud-time');
      const hudPill = document.getElementById('hud-phase-pill');
      const hudVisible = [hudShardsEl, hudDeathsEl, hudTimeEl, hudPill].every((el) => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0;
      });
      const metricsMono = [hudShardsEl, hudDeathsEl, hudTimeEl].every((el) =>
        /tabular-nums/.test(getComputedStyle(el).fontVariantNumeric)
      );
      return {
        overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        canvasW: c.width,
        canvasH: c.height,
        variance,
        hudShards: hudShardsEl.textContent.trim(),
        hudDeaths: hudDeathsEl.textContent.trim(),
        hudTime: hudTimeEl.textContent.trim(),
        hudVisible,
        metricsMono,
        solarPillBorder: getComputedStyle(hudPill).borderColor,
        snap: window.__CHRONOVAULT__.getSnapshot(),
      };
    })()`
  );

  await capturePng(cdp, path.join(shotsDir, "01_desktop_l1_solar.png"));

  // Test F-01: Keyboard movement & jump
  const f01Result = await evalJs(
    cdp,
    `(() => {
      const before = window.__CHRONOVAULT__.getSnapshot();
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyD', bubbles: true }));
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', bubbles: true }));
      window.__CHRONOVAULT__.stepTicks(10);
      window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyD', bubbles: true }));
      window.dispatchEvent(new KeyboardEvent('keyup', { code: 'Space', bubbles: true }));
      const after = window.__CHRONOVAULT__.getSnapshot();
      return { dx: after.player.x - before.player.x, vy: after.player.vy };
    })()`
  );
  const f01Pass = f01Result.dx > 20 && f01Result.vy < 0;

  // Test F-02 & V-05: Phase toggle, exact RGB pill sync (0ms), and distinct canvas pixel output
  const phaseCheck = await evalJs(
    cdp,
    `(() => {
      const c = document.getElementById('game-canvas');
      const pill = document.getElementById('hud-phase-pill');
      const solarUrl = c.toDataURL();
      const solarBorder = getComputedStyle(pill).borderColor;
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'ShiftLeft', bubbles: true }));
      window.__CHRONOVAULT__.stepTicks(2);
      window.dispatchEvent(new KeyboardEvent('keyup', { code: 'ShiftLeft', bubbles: true }));
      const lunarSnap = window.__CHRONOVAULT__.getSnapshot();
      const lunarUrl = c.toDataURL();
      const lunarBorder = getComputedStyle(pill).borderColor;
      const lunarText = document.getElementById('hud-phase-text').textContent.trim();
      return {
        lunarSnap,
        lunarText,
        solarBorder,
        lunarBorder,
        canvasChanged: solarUrl !== lunarUrl,
      };
    })()`
  );
  const f02Pass =
    phaseCheck.lunarSnap.phase === "lunar" &&
    phaseCheck.lunarSnap.phaseToggles >= 1 &&
    phaseCheck.lunarText === "LUNAR";
  // Solar border rgb(245, 158, 11) vs Lunar border rgb(6, 182, 212)
  const v05Pass =
    f02Pass &&
    phaseCheck.canvasChanged &&
    /245,\s*158,\s*11/.test(phaseCheck.solarBorder) &&
    /6,\s*182,\s*212/.test(phaseCheck.lunarBorder);

  // Test F-03: Pause freeze (atomic check)
  const f03Result = await evalJs(
    cdp,
    `(() => {
      document.getElementById('btn-pause').click();
      const tA = window.__CHRONOVAULT__.getSnapshot().tick;
      const label = document.getElementById('btn-pause').textContent.trim();
      window.__CHRONOVAULT__.stepTicks(15);
      const tB = window.__CHRONOVAULT__.getSnapshot().tick;
      document.getElementById('btn-pause').click();
      return { tA, tB, label };
    })()`
  );
  const f03Pass = f03Result.tA === f03Result.tB && /Resume/i.test(f03Result.label);

  // Test F-04: Atomic Restart resets tick=0, spawnX/spawnY, initialPhase=solar
  const f04Result = await evalJs(
    cdp,
    `(() => {
      document.getElementById('btn-restart').click();
      return window.__CHRONOVAULT__.getSnapshot();
    })()`
  );
  const f04Pass =
    f04Result.tick === 0 &&
    f04Result.phase === "solar" &&
    Math.abs(f04Result.player.x - f04Result.spawnX) < 1e-6 &&
    Math.abs(f04Result.player.y - f04Result.spawnY) < 1e-6;

  // Test F-05: Distinct L1 / L2 / L3 layouts, active tab exclusivity on all 3 stages, and Screenshot 2 (L2 Lunar mid-run)
  const l1Check = await evalJs(
    cdp,
    `(() => ({
      activeIds: [...document.querySelectorAll('[data-level].active')].map((b) => Number(b.dataset.level)),
      canvasSig: document.getElementById('game-canvas').toDataURL(),
    }))()`
  );
  const l1CanvasSig = l1Check.canvasSig;
  const l2Check = await evalJs(
    cdp,
    `(() => {
      document.getElementById('btn-lvl-2').click();
      const snap = window.__CHRONOVAULT__.getSnapshot();
      const activeIds = [...document.querySelectorAll('[data-level].active')].map((b) => Number(b.dataset.level));
      const canvasSig = document.getElementById('game-canvas').toDataURL();
      return { snap, activeIds, canvasSig };
    })()`
  );
  // Advance L2 replay to a mid-run Lunar climbing moment (verified Lunar phase frame)
  await evalJs(
    cdp,
    `(() => {
      document.getElementById('btn-replay').click();
      for (let i = 0; i < 360; i++) {
        window.__CHRONOVAULT__.stepTicks(1);
        const s = window.__CHRONOVAULT__.getSnapshot();
        if (s.tick >= 200 && s.phase === 'lunar' && s.status === 'playing') break;
      }
      return window.__CHRONOVAULT__.getSnapshot();
    })()`
  );
  await capturePng(cdp, path.join(shotsDir, "02_desktop_l2_lunar_midrun.png"));

  // Test F-06 & V-08 & Screenshot 3: Level 3 Replay Demo -> CLEARED overlay pixel diff + CTA visibility
  const l3ClearCheck = await evalJs(
    cdp,
    `(() => {
      document.getElementById('btn-lvl-3').click();
      const initSnap = window.__CHRONOVAULT__.getSnapshot();
      const activeIds = [...document.querySelectorAll('[data-level].active')].map((b) => Number(b.dataset.level));
      const l3InitCanvasSig = document.getElementById('game-canvas').toDataURL();

      // Measure center modal region BEFORE clearing
      const c = document.getElementById('game-canvas');
      const ctx = c.getContext('2d');
      const beforeModal = Array.from(ctx.getImageData(280, 180, 400, 180).data).filter((_, idx) => idx % 40 === 0);

      document.getElementById('btn-replay').click();
      window.__CHRONOVAULT__.stepTicks(600);
      const endSnap = window.__CHRONOVAULT__.getSnapshot();

      // Measure center modal region AFTER clearing
      const afterModal = Array.from(ctx.getImageData(280, 180, 400, 180).data).filter((_, idx) => idx % 40 === 0);
      let diffSum = 0;
      for (let i = 0; i < beforeModal.length; i++) diffSum += Math.abs(beforeModal[i] - afterModal[i]);
      const avgModalDiff = diffSum / beforeModal.length;

      const ctaBar = document.getElementById('clear-cta-bar');
      const ctaRect = ctaBar.getBoundingClientRect();
      const nextText = document.getElementById('btn-clear-next').textContent.trim();
      return {
        initSnap,
        activeIds,
        l3InitCanvasSig,
        endSnap,
        avgModalDiff,
        ctaVisible: !ctaBar.hidden && ctaRect.width > 100 && ctaRect.height > 20,
        nextText,
      };
    })()`
  );
  await capturePng(cdp, path.join(shotsDir, "03_desktop_l3_cleared.png"));

  const f05Pass =
    l1Check.activeIds.length === 1 &&
    l1Check.activeIds[0] === 1 &&
    l2Check.snap.levelId === 2 &&
    l2Check.snap.totalShards === 3 &&
    l2Check.activeIds.length === 1 &&
    l2Check.activeIds[0] === 2 &&
    l3ClearCheck.initSnap.levelId === 3 &&
    l3ClearCheck.initSnap.totalShards === 3 &&
    l3ClearCheck.activeIds.length === 1 &&
    l3ClearCheck.activeIds[0] === 3 &&
    l1CanvasSig !== l2Check.canvasSig &&
    l2Check.canvasSig !== l3ClearCheck.l3InitCanvasSig &&
    l1CanvasSig !== l3ClearCheck.l3InitCanvasSig;

  const f06Pass =
    l3ClearCheck.endSnap.status === "cleared" &&
    l3ClearCheck.endSnap.shardsCollected === 3 &&
    l3ClearCheck.endSnap.deaths === 0;

  const v08Pass =
    f06Pass &&
    l3ClearCheck.avgModalDiff > 12 &&
    l3ClearCheck.ctaVisible &&
    /Play Again from L1/i.test(l3ClearCheck.nextText);

  // Test F-07: Audio Mute toggle
  const f07Result = await evalJs(
    cdp,
    `(() => {
      document.getElementById('btn-mute').click();
      const offLabel = document.getElementById('btn-mute').textContent.trim();
      const mutedTrue = window.__CHRONOVAULT__.getSnapshot().muted;
      document.getElementById('btn-mute').click();
      const onLabel = document.getElementById('btn-mute').textContent.trim();
      const mutedFalse = window.__CHRONOVAULT__.getSnapshot().muted;
      return { offLabel, onLabel, mutedTrue, mutedFalse };
    })()`
  );
  const f07Pass =
    f07Result.mutedTrue === true &&
    f07Result.mutedFalse === false &&
    f07Result.offLabel === "Audio: OFF" &&
    f07Result.onLabel === "Audio: ON";

  // Mobile 390x844 viewport & ALL 4 Virtual Touch Buttons (V-06 & F-08)
  await cdp.send("Emulation.setDeviceMetricsOverride", {
    width: 390,
    height: 844,
    deviceScaleFactor: 2,
    mobile: true,
  });
  await evalJs(cdp, `document.getElementById('btn-lvl-1').click()`);
  await wait(300);

  const mobileCheck = await evalJs(
    cdp,
    `(() => {
      const pad = document.getElementById('touch-pad');
      const padRect = pad.getBoundingClientRect();
      const padVisible = getComputedStyle(pad).display !== 'none' && padRect.width > 200 && padRect.height > 40;
      const overflowX = document.documentElement.scrollWidth - document.documentElement.clientWidth;

      // 1) Touch RIGHT then settle to stop
      const s0 = window.__CHRONOVAULT__.getSnapshot();
      document.getElementById('touch-right').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      window.__CHRONOVAULT__.stepTicks(10);
      document.getElementById('touch-right').dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
      window.__CHRONOVAULT__.stepTicks(8);
      const sRight = window.__CHRONOVAULT__.getSnapshot();

      // 2) Touch LEFT cleanly from rest
      document.getElementById('touch-left').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      window.__CHRONOVAULT__.stepTicks(12);
      document.getElementById('touch-left').dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
      window.__CHRONOVAULT__.stepTicks(6);
      const sLeft = window.__CHRONOVAULT__.getSnapshot();

      // 3) Touch JUMP + PHASE cleanly
      document.getElementById('touch-jump').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      document.getElementById('touch-phase').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      window.__CHRONOVAULT__.stepTicks(3);
      document.getElementById('touch-jump').dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
      document.getElementById('touch-phase').dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
      const sJumpPhase = window.__CHRONOVAULT__.getSnapshot();

      const pillBorder = getComputedStyle(document.getElementById('hud-phase-pill')).borderColor;
      return {
        padVisible,
        overflowX,
        dxRight: sRight.player.x - s0.player.x,
        dxLeft: sLeft.player.x - sRight.player.x,
        vyJump: sJumpPhase.player.vy,
        phaseAfter: sJumpPhase.phase,
        pillBorder,
      };
    })()`
  );
  await capturePng(cdp, path.join(shotsDir, "04_mobile_l1_touchpad.png"));

  const allLocalHttp200 =
    localStatuses.length >= 2 && localStatuses.every((entry) => entry.status === 200);

  // Strict 1:1 rubric mapping (zero rubber-stamped aggregate fallbacks)
  const mapChecks = {
    "V-01": allLocalHttp200 && externalRequests.length === 0,
    "V-02": consoleErrors.length === 0 && pageErrors.length === 0,
    "V-03": initCheck.overflowX <= 0,
    "V-04": initCheck.variance > 250 && initCheck.canvasW === 960 && initCheck.canvasH === 560,
    "V-05": v05Pass,
    "V-06": mobileCheck.padVisible && mobileCheck.overflowX <= 0 && /6,\s*182,\s*212/.test(mobileCheck.pillBorder),
    "V-07":
      initCheck.hudVisible &&
      initCheck.metricsMono &&
      /^\d+\/\d+$/.test(initCheck.hudShards) &&
      /^\d+$/.test(initCheck.hudDeaths) &&
      /^\d{2}:\d{2}\.\d{2}$/.test(initCheck.hudTime),
    "V-08": v08Pass,

    "F-01": f01Pass,
    "F-02": f02Pass,
    "F-03": f03Pass,
    "F-04": f04Pass,
    "F-05": f05Pass,
    "F-06": f06Pass,
    "F-07": f07Pass,
    "F-08":
      mobileCheck.padVisible &&
      mobileCheck.dxRight > 15 &&
      mobileCheck.dxLeft < -10 &&
      mobileCheck.vyJump < -200 &&
      mobileCheck.phaseAfter === "lunar",

    "Q-01": testsPass("T03"),
    "Q-02": testsPass("T05", "T06"),
    "Q-03": testsPass("T07"),
    "Q-04": testsPass("T08"),
    "Q-05": testsPass("T09", "T10"),
    "Q-06": testsPass("T13"),
    "Q-07": testsPass("T19", "T20", "T21") && f06Pass,
    "Q-08": unitIntegrityOk,
  };

  for (const [id, ok] of Object.entries(mapChecks)) {
    results.set(id, Boolean(ok));
  }
} finally {
  if (cdp) cdp.close();
  try { chrome.kill(); } catch {}
  server.close();
  try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
}

const rubricDef = JSON.parse(fs.readFileSync(path.join(__dirname, "rubric.json"), "utf8"));
const items = rubricDef.criteria.map((c) => ({
  id: c.id,
  category: c.category,
  passed: Boolean(results.get(c.id)),
  description: c.description,
}));

const passedCount = items.filter((i) => i.passed).length;
const report = {
  orderId: 9942,
  checkedAtUtc: new Date().toISOString(),
  environment: {
    node: process.version,
    browser: browserVersion,
    platform: `${process.platform}-${process.arch}`,
  },
  unitTestsPassed: `${[...unitMap.values()].filter(Boolean).length}/22`,
  unitIntegrityOk,
  localHttpResources: localStatuses.length,
  consoleErrors,
  pageErrors,
  externalRequests,
  rubricSummary: {
    passed: passedCount,
    total: items.length,
    allPassed: passedCount === items.length,
  },
  screenshots: [
    "04_rubric/screenshots/01_desktop_l1_solar.png",
    "04_rubric/screenshots/02_desktop_l2_lunar_midrun.png",
    "04_rubric/screenshots/03_desktop_l3_cleared.png",
    "04_rubric/screenshots/04_mobile_l1_touchpad.png",
  ],
  items,
};

fs.writeFileSync(path.join(__dirname, "verify_report.json"), JSON.stringify(report, null, 2) + "\n", "utf8");
console.log(
  `\nRUBRIC_SUMMARY: ${passedCount}/${items.length} PASS | unit=${report.unitTestsPassed} | consoleErrors=${consoleErrors.length} | pageErrors=${pageErrors.length} | externalReqs=${externalRequests.length}`
);
if (passedCount !== items.length) {
  console.error("FAILED ITEMS:", items.filter((i) => !i.passed));
  process.exit(1);
}
