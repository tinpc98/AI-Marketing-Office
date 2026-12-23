import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

export function validateSvgForPngRender(svg) {
  if (typeof svg !== 'string' || !/^\s*<svg\b/i.test(svg)) {
    throw Object.assign(new Error('Input must be an SVG document.'), { statusCode: 400 });
  }
  const markup = [...svg.matchAll(/<[^>]*>/g)].map(([tag]) => tag);
  if (markup.some((tag) => /<script\b|<foreignObject\b|<(?:image|iframe|object|embed)\b|\son[a-z]+\s*=|\b(?:href|src)\s*=|url\s*\(/i.test(tag))) {
    throw Object.assign(new Error('SVG contains an unsafe element or external reference.'), { statusCode: 400 });
  }
  const rootTag = svg.match(/^\s*<svg\b([^>]*)>/i)?.[1] ?? '';
  const width = Number(rootTag.match(/\bwidth="(\d+)"/i)?.[1]);
  const height = Number(rootTag.match(/\bheight="(\d+)"/i)?.[1]);
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || width > 4096 || height > 4096) {
    throw Object.assign(new Error('SVG dimensions must be between 1 and 4096 pixels.'), { statusCode: 400 });
  }
  return { width, height };
}

function executableCandidates() {
  if (process.platform === 'win32') return ['chrome.exe', 'msedge.exe', 'chromium.exe'];
  return ['chromium', 'chromium-browser', 'google-chrome-stable', 'google-chrome', 'chrome'];
}

export function resolveHeadlessBrowser({ browserPath = process.env.CHROME_BIN, env = process.env } = {}) {
  const candidates = browserPath ? [browserPath] : [];
  if (process.platform === 'win32') {
    for (const base of [env.ProgramFiles, env['ProgramFiles(x86)'], env.LOCALAPPDATA].filter(Boolean)) {
      candidates.push(path.join(base, 'Microsoft/Edge/Application/msedge.exe'),
        path.join(base, 'Google/Chrome/Application/chrome.exe'),
        path.join(base, 'Chromium/Application/chrome.exe'));
    }
  }
  const pathEntries = String(env.PATH ?? '').split(path.delimiter).filter(Boolean);
  for (const name of executableCandidates()) {
    for (const entry of pathEntries) candidates.push(path.join(entry, name));
  }
  for (const candidate of candidates) {
    try {
      const stat = fs.statSync(candidate);
      if (stat.isFile()) return candidate;
    } catch {
      // Missing PATH entries and optional browsers are expected.
    }
  }
  return null;
}

function killBrowser(child) {
  if (!child || child.killed) return;
  if (process.platform !== 'win32' && Number.isInteger(child.pid) && child.pid > 0) {
    try { process.kill(-child.pid, 'SIGKILL'); } catch { child.kill('SIGKILL'); }
  } else {
    child.kill();
  }
}

function runBrowser(executable, args, timeoutMs) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const child = spawn(executable, args, {
      shell: false,
      windowsHide: true,
      detached: process.platform !== 'win32',
      stdio: 'ignore'
    });
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      killBrowser(child);
      reject(Object.assign(new Error('Headless browser timed out while rendering the poster.'), { statusCode: 504 }));
    }, timeoutMs);
    child.once('error', (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(Object.assign(new Error(`Cannot start headless browser: ${error.message}`), { statusCode: 503 }));
    });
    child.once('close', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (code === 0) resolve();
      else reject(Object.assign(new Error(`Headless browser exited with code ${code}.`), { statusCode: 500 }));
    });
  });
}

export async function renderSvgToPngBuffer(svg, { browserPath, timeoutMs = 30000 } = {}) {
  const { width, height } = validateSvgForPngRender(svg);
  if (typeof process.getuid === 'function' && process.getuid() === 0 && process.env.CHROME_NO_SANDBOX !== '1') {
    throw Object.assign(new Error('Run the renderer as a non-root user so Chromium can keep its sandbox enabled.'), { statusCode: 503 });
  }
  const browser = resolveHeadlessBrowser({ browserPath });
  if (!browser) {
    throw Object.assign(new Error('No Chromium or Chrome executable found. Set CHROME_BIN after installing a supported headless browser.'), { statusCode: 503 });
  }

  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'aimo-poster-render-'));
  const inputPath = path.join(tempRoot, 'poster.svg');
  const outputPath = path.join(tempRoot, 'poster.png');
  const profilePath = path.join(tempRoot, `profile-${crypto.randomBytes(4).toString('hex')}`);
  try {
    fs.writeFileSync(inputPath, svg, { encoding: 'utf8', mode: 0o600 });
    const args = [
      '--headless=new', '--disable-gpu', '--disable-dev-shm-usage', '--hide-scrollbars',
      '--no-first-run', '--no-default-browser-check', '--disable-background-networking',
      '--disable-extensions', `--user-data-dir=${profilePath}`,
      `--window-size=${width},${height}`, `--screenshot=${outputPath}`,
      pathToFileURL(inputPath).href
    ];
    if (process.env.CHROME_NO_SANDBOX === '1') args.unshift('--no-sandbox');
    await runBrowser(browser, args, timeoutMs);
    const png = fs.readFileSync(outputPath);
    if (png.length < PNG_SIGNATURE.length || !png.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE)) {
      throw Object.assign(new Error('Headless browser did not produce a valid PNG.'), { statusCode: 500 });
    }
    return png;
  } finally {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
}
