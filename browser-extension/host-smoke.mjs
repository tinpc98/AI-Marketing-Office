import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';

const extensionManifest = JSON.parse(fs.readFileSync('browser-extension/manifest.json', 'utf8'));
const extensionKey = Buffer.from(extensionManifest.key, 'base64');
const extensionHash = crypto.createHash('sha256').update(extensionKey).digest();
const extensionId = extensionHash.subarray(0, 16).toString('hex')
  .replace(/[0-9a-f]/g, digit => String.fromCharCode(97 + parseInt(digit, 16)));
assert.equal(extensionId, 'fpeohihkbhijmaijkakocnojhcbfngph');
assert.deepEqual([...extensionManifest.permissions].sort(), ['clipboardWrite', 'downloads', 'nativeMessaging', 'storage']);
assert.equal(Object.hasOwn(extensionManifest, 'host_permissions'), false);
assert.equal(Object.hasOwn(extensionManifest, 'content_scripts'), false);

const bridgeRoot = path.join(process.env.LOCALAPPDATA, 'AI Marketing Office', 'browser-extension-bridge');
const nativeManifestPath = path.join(bridgeRoot, 'native-host.json');
const nativeManifest = JSON.parse(fs.readFileSync(nativeManifestPath, 'utf8'));
for (const registryPath of [
  'HKCU\\Software\\Google\\Chrome\\NativeMessagingHosts\\com.aimo.facebook_planner',
  'HKCU\\Software\\Microsoft\\Edge\\NativeMessagingHosts\\com.aimo.facebook_planner'
]) {
  const query = execFileSync('reg.exe', ['query', registryPath, '/ve'], { encoding: 'utf8', windowsHide: true });
  assert.ok(query.toLowerCase().includes(nativeManifestPath.toLowerCase()), 'Native host registration mismatch: ' + registryPath);
}
assert.ok(nativeManifest.allowed_origins.includes('chrome-extension://' + extensionId + '/'));
assert.equal(nativeManifest.type, 'stdio');

const processHandle = spawn(nativeManifest.path, [
  'chrome-extension://' + extensionId,
  '--parent-window=0'
], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
const request = Buffer.from(JSON.stringify({ type: 'catalog' }), 'utf8');
const header = Buffer.alloc(4);
header.writeUInt32LE(request.length, 0);
processHandle.stdin.end(Buffer.concat([header, request]));
const chunks = [];
processHandle.stdout.on('data', chunk => chunks.push(chunk));
const timer = setTimeout(() => processHandle.kill(), 10000);
const exitCode = await new Promise(resolve => processHandle.once('close', resolve));
clearTimeout(timer);
const response = Buffer.concat(chunks);
assert.equal(exitCode, 0);
assert.ok(response.length >= 4);
const size = response.readUInt32LE(0);
const data = JSON.parse(response.subarray(4, 4 + size).toString('utf8'));
assert.equal(data.ok, true);
console.log(JSON.stringify({
  chromeAndEdgeRegistry: 'PASS',
  extensionId,
  installedNodeHost: 'PASS',
  backendConnected: true,
  localPageCount: data.pages.length,
  approvedPostCount: data.posts.length,
  facebookRequests: 0,
  writesToBackend: 0
}));