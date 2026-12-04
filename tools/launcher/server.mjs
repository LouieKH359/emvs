#!/usr/bin/env node
// EMVS 本機控制枱：零依賴，只用 Node.js 標準庫。
// 只監聽 127.0.0.1，提供控制枱網頁和 JSON 接口，按需啓動 db / api / web / tunnel。

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
// .env 是正式的一份；tools/launcher/local.env 只放這台機器自己的值（隧道 token、
// 公網來源），它不進 Git，重啓後也不需要重新填。兩邊同名時以 .env 為準。
const DOT_ENV = {
  ...readDotEnv(path.join(ROOT, 'tools', 'launcher', 'local.env')),
  ...readDotEnv(path.join(ROOT, '.env')),
};

const SERVICE_ORDER = ['db', 'api', 'web', 'tunnel'];
const CLOUDFLARED_INSTALL = Object.freeze({
  winget: 'winget install --id Cloudflare.cloudflared',
  url: 'https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/',
});
// 免安裝：把官方 exe 放在這裡，控制枱優先用它，不必進 PATH。
const CLOUDFLARED_LOCAL = path.join(ROOT, 'tools', 'bin', 'cloudflared.exe');

const DB_HEALTH_TIMEOUT_MS = 120_000;
const SERVICE_READY_TIMEOUT_MS = 120_000;
const DOCKER_DESKTOP_TIMEOUT_MS = 120_000;
const MAX_LOG_LINES = 300;
const MAX_BODY_BYTES = 16 * 1024;

// ---------------------------------------------------------------------------
// 配置
// ---------------------------------------------------------------------------

function readDotEnv(file) {
  const values = {};
  let text = '';
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch {
    return values;
  }
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.replace(/^\uFEFF/, '').trim();
    if (!line || line.startsWith('#')) continue;
    const equals = line.indexOf('=');
    if (equals <= 0) continue;
    const key = line.slice(0, equals).trim();
    let value = line.slice(equals + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    values[key] = value;
  }
  return values;
}

function envValue(key) {
  const fromProcess = process.env[key];
  if (fromProcess !== undefined && fromProcess !== '') return fromProcess;
  const fromFile = DOT_ENV[key];
  return fromFile === undefined ? '' : fromFile;
}

function toPort(value, fallback) {
  const parsed = Number.parseInt(String(value ?? ''), 10);
  return Number.isInteger(parsed) && parsed > 0 && parsed < 65536 ? parsed : fallback;
}

const CONFIG = {
  port: toPort(envValue('LAUNCHER_PORT'), 5199),
  publicHosts: envValue('PUBLIC_HOSTS')
    .split(/[\s,]+/)
    .map((host) => host.trim().replace(/\/+$/, ''))
    .filter(Boolean),
  tunnelName: envValue('TUNNEL_NAME').trim(),
  tunnelToken: envValue('TUNNEL_TOKEN').trim(),
};
const API_PORT = toPort(envValue('API_PORT'), 4000);
const WEB_PORT = 5173;

// ---------------------------------------------------------------------------
// 服務狀態
// ---------------------------------------------------------------------------

function makeService(id, label) {
  return {
    id,
    label,
    state: 'stopped',
    pid: null,
    since: null,
    note: '',
    url: null,
    child: null,
    logs: [],
  };
}

const services = {
  db: makeService('db', 'MySQL 8.4（Docker）'),
  api: makeService('api', 'API 服務器'),
  web: makeService('web', '網頁'),
  tunnel: makeService('tunnel', 'Cloudflare 隧道'),
};

let tunnelInstalled = detectCloudflared();
let lastTunnelProbe = Date.now();
if (!tunnelInstalled) {
  services.tunnel.note = '未安裝 cloudflared';
}

// ---------------------------------------------------------------------------
// 小工具
// ---------------------------------------------------------------------------

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function nowIso() {
  return new Date().toISOString();
}

function firstLine(text) {
  const line = String(text || '')
    .split(/\r?\n/)
    .map((item) => item.trim())
    .find(Boolean);
  return line || '';
}

function pushLog(service, chunk) {
  const text = String(chunk).replace(/\r/g, '');
  if (!text) return;
  const parts = text.split('\n');
  if (parts.length > 0 && parts[parts.length - 1] === '') parts.pop();
  for (const line of parts) {
    service.logs.push(line);
  }
  if (service.logs.length > MAX_LOG_LINES) {
    service.logs.splice(0, service.logs.length - MAX_LOG_LINES);
  }
}

class HttpError extends Error {
  constructor(status, message, extra) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.extra = extra;
  }
}

// ---------------------------------------------------------------------------
// 子進程
// ---------------------------------------------------------------------------

function spawnChild(command, args, options) {
  // 兼容舊的兩參數寫法：spawnChild(command, options)
  let argv = args;
  let opts = options;
  if (!Array.isArray(args)) {
    opts = args;
    argv = [];
  }
  try {
    return spawn(command, argv, opts);
  } catch (error) {
    const code = error && error.code ? error.code : 'SPAWN';
    const shown = Array.isArray(argv) && argv.length > 0 ? `${command} ${argv.join(' ')}` : command;
    throw new Error(`無法啓動子進程（${code}）：${error && error.message ? error.message : shown}`);
  }
}

function killTree(pid) {
  return new Promise((resolve) => {
    if (!pid) return resolve(false);
    let child;
    try {
      child = spawn('taskkill', ['/pid', String(pid), '/T', '/F'], {
        windowsHide: true,
        stdio: 'ignore',
      });
    } catch {
      return resolve(false);
    }
    let settled = false;
    let timer = null;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      resolve(value);
    };
    child.once('error', () => finish(false));
    child.once('close', () => finish(true));
    timer = setTimeout(() => finish(true), 15_000);
  });
}

function waitClose(child, ms) {
  return new Promise((resolve) => {
    if (!child || child.exitCode !== null) return resolve();
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      resolve();
    };
    const timer = setTimeout(finish, ms);
    child.once('close', () => {
      clearTimeout(timer);
      finish();
    });
  });
}

// 運行一次性命令，收集輸出；超時會 taskkill 整棵進程樹。
function runOnce(serviceId, command, cwd, options = {}) {
  const { timeout = 120_000, silent = false } = options;
  const service = services[serviceId];
  return new Promise((resolve) => {
    if (!silent) pushLog(service, `> ${command}`);
    let child;
    try {
      child = spawn(command, {
        cwd,
        shell: true,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } catch (error) {
      const message = error && error.message ? error.message : String(error);
      pushLog(service, `[啓動失敗] ${message}`);
      resolve({
        code: -1,
        stdout: '',
        stderr: message,
        spawnError: (error && error.code) || 'SPAWN',
      });
      return;
    }

    let stdout = '';
    let stderr = '';
    let spawnError = null;
    let settled = false;

    function finish(code, extraStderr) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (extraStderr) {
        stderr = stderr ? `${stderr}\n${extraStderr}` : extraStderr;
      }
      const result = { code: code === null || code === undefined ? -1 : code, stdout, stderr };
      if (spawnError) result.spawnError = spawnError;
      resolve(result);
    }

    const timer = setTimeout(() => {
      if (settled) return;
      pushLog(service, `[超時] 命令超過 ${Math.round(timeout / 1000)} 秒，已終止。`);
      try {
        const killer = spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], {
          windowsHide: true,
          stdio: 'ignore',
        });
        killer.on('error', () => {});
      } catch {
        // 忽略：超時分支本身不能再拋錯
      }
      finish(-1, '[timeout]');
    }, timeout);

    child.stdout.on('data', (chunk) => {
      const text = chunk.toString();
      stdout += text;
      if (!silent) pushLog(service, text);
    });
    child.stderr.on('data', (chunk) => {
      const text = chunk.toString();
      stderr += text;
      if (!silent) pushLog(service, text);
    });
    child.on('error', (error) => {
      spawnError = (error && error.code) || 'SPAWN';
      const message = error && error.message ? error.message : String(error);
      if (!silent) pushLog(service, `[啓動失敗] ${message}`);
      finish(-1, message);
    });
    child.on('close', (code) => finish(code));
  });
}

// 長期運行的服務：輸出進環形緩衝，意外退出把狀態置 error。
function wireChild(serviceId, child) {
  const service = services[serviceId];
  child.stdout.on('data', (chunk) => pushLog(service, chunk.toString()));
  child.stderr.on('data', (chunk) => pushLog(service, chunk.toString()));
  child.on('error', (error) => {
    pushLog(service, `[啓動失敗] ${error.message}`);
    if (service.state === 'starting' || service.state === 'running') {
      service.state = 'error';
      service.note = `無法啓動子進程：${error.message}`;
      service.pid = null;
      service.child = null;
    }
  });
  child.on('close', (code, signal) => {
    pushLog(service, `[進程退出] code=${code === null ? 'null' : code}${signal ? `，signal=${signal}` : ''}`);
    if (service.child === child) service.child = null;
    if (service.state === 'stopping') return;
    if (service.state === 'starting' || service.state === 'running') {
      service.state = 'error';
      service.note = `進程意外退出（退出碼 ${code === null ? '未知' : code}）。`;
      service.pid = null;
    }
  });
}

// ---------------------------------------------------------------------------
// 端口與 Docker
// ---------------------------------------------------------------------------

function isPortOpen(port, host = '127.0.0.1') {
  return new Promise((resolve) => {
    let done = false;
    const socket = net.connect({ port, host });
    const finish = (value) => {
      if (done) return;
      done = true;
      socket.destroy();
      resolve(value);
    };
    socket.setTimeout(800);
    socket.once('connect', () => finish(true));
    socket.once('timeout', () => finish(false));
    socket.once('error', () => finish(false));
  });
}

function detectCloudflared() {
  if (fs.existsSync(CLOUDFLARED_LOCAL)) return true;
  try {
    const finder = process.platform === 'win32' ? 'where' : 'which';
    const result = spawnSync(finder, ['cloudflared'], {
      stdio: 'ignore',
      windowsHide: true,
      timeout: 5000,
    });
    return result.status === 0;
  } catch {
    return false;
  }
}

// 命令行裡用的名字（顯示用）：本地 exe 優先（路徑含空格時加引號），否則用 PATH 上的 cloudflared。
function cloudflaredBinary() {
  if (fs.existsSync(CLOUDFLARED_LOCAL)) return `"${CLOUDFLARED_LOCAL}"`;
  return 'cloudflared';
}

// 真正交給 spawn 的可執行文件路徑：不加引號，shell 關閉。
function cloudflaredExecutable() {
  if (fs.existsSync(CLOUDFLARED_LOCAL)) return CLOUDFLARED_LOCAL;
  return process.platform === 'win32' ? 'cloudflared.exe' : 'cloudflared';
}

function findDockerDesktop() {
  const candidates = [
    process.env.ProgramFiles
      ? path.join(process.env.ProgramFiles, 'Docker', 'Docker', 'Docker Desktop.exe')
      : '',
    process.env.ProgramW6432
      ? path.join(process.env.ProgramW6432, 'Docker', 'Docker', 'Docker Desktop.exe')
      : '',
    'D:\\Apps\\Docker\\Docker Desktop.exe',
    'C:\\Program Files\\Docker\\Docker\\Docker Desktop.exe',
  ].filter(Boolean);
  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) return candidate;
    } catch {
      // 忽略單個路徑的檢查失敗
    }
  }
  return null;
}

function dockerInfo() {
  return runOnce('db', 'docker info', ROOT, { timeout: 20_000, silent: true });
}

function dockerErrorText(result) {
  return `${result.stderr || ''}\n${result.stdout || ''}`.trim();
}

// Docker 引擎不可用時，按舊 start.cmd 的思路嘗試拉起 Docker Desktop。
async function ensureDocker() {
  const first = await dockerInfo();
  if (first.code === 0) return;

  const text = dockerErrorText(first);
  if (first.spawnError) {
    pushLog(services.db, `[docker] ${first.stderr || first.spawnError}`);
    if (first.spawnError === 'ENOENT') {
      throw new Error('未找到 docker 命令。請先安裝並啓動 Docker Desktop 後重試。');
    }
    throw new Error(`無法啓動 docker 命令：${first.stderr || first.spawnError}`);
  }

  const brief = firstLine(text) || `退出碼 ${first.code}`;
  pushLog(services.db, `[docker] ${brief}`);

  if (/permission denied|access is denied|access denied/i.test(text)) {
    throw new Error(
      '無法訪問 Docker 引擎（權限被拒絕）。請確認 Docker Desktop 已啓動，並且當前用戶可以訪問 Docker。',
    );
  }

  const exe = findDockerDesktop();
  if (!exe) {
    throw new Error('Docker 引擎未運行，且未找到 Docker Desktop 安裝路徑。請手動啓動 Docker Desktop 後重試。');
  }

  services.db.note = '正在啓動 Docker Desktop（最多等待 120 秒）…';
  pushLog(services.db, `[docker] 啓動 Docker Desktop：${exe}`);
  try {
    const launched = spawn(exe, [], { detached: true, stdio: 'ignore', windowsHide: false });
    launched.unref();
  } catch (error) {
    throw new Error(`啓動 Docker Desktop 失敗：${error.message}`);
  }

  const deadline = Date.now() + DOCKER_DESKTOP_TIMEOUT_MS;
  while (Date.now() < deadline) {
    await sleep(3000);
    const retry = await dockerInfo();
    if (retry.code === 0) return;
  }
  throw new Error('Docker Desktop 在 120 秒內未就緒，請稍後重試。');
}

// ---------------------------------------------------------------------------
// 各服務動作
// ---------------------------------------------------------------------------

function assertStartable(service) {
  if (service.state === 'starting') throw new HttpError(409, `${service.label} 正在啓動，請稍候。`);
  if (service.state === 'running') throw new HttpError(409, `${service.label} 已在運行。`);
  if (service.state === 'stopping') throw new HttpError(409, `${service.label} 正在停止，請稍候。`);
}

async function startDb() {
  const service = services.db;
  assertStartable(service);
  service.state = 'starting';
  service.since = nowIso();
  service.pid = null;
  service.note = '正在檢查 Docker…';

  try {
    await ensureDocker();

    service.note = '正在啓動 MySQL 容器…';
    const up = await runOnce('db', 'docker compose up -d db', ROOT, { timeout: 300_000 });
    if (up.code !== 0) {
      throw new Error(
        `docker compose up -d db 失敗（退出碼 ${up.code}）：${firstLine(up.stderr) || '無輸出'}`,
      );
    }

    service.note = '等待 MySQL 健康檢查…';
    const deadline = Date.now() + DB_HEALTH_TIMEOUT_MS;
    while (Date.now() < deadline) {
      const ps = await runOnce('db', 'docker compose ps -q db', ROOT, {
        timeout: 20_000,
        silent: true,
      });
      const containerId = (ps.stdout || '').trim().split(/\s+/)[0];
      if (containerId) {
        const inspect = await runOnce(
          'db',
          `docker inspect --format "{{.State.Health.Status}}" ${containerId}`,
          ROOT,
          { timeout: 20_000, silent: true },
        );
        const health = (inspect.stdout || '').trim();
        if (inspect.code === 0 && health) {
          service.note = `Docker 健康狀態：${health}`;
          if (health === 'healthy') {
            service.state = 'running';
            service.note = 'Docker 健康狀態：healthy';
            return;
          }
          if (health === 'unhealthy') {
            throw new Error('MySQL 容器健康檢查失敗（unhealthy）。');
          }
        } else {
          service.note = `等待健康檢查：${firstLine(inspect.stderr) || '未知狀態'}`;
        }
      } else if (ps.code === 0) {
        service.note = '等待 MySQL 容器創建…';
      } else {
        service.note = `等待 Docker：${firstLine(ps.stderr) || `退出碼 ${ps.code}`}`;
      }
      await sleep(2000);
    }
    throw new Error('等待 MySQL 進入 healthy 狀態超時（120 秒）。');
  } catch (error) {
    if (service.state !== 'error') {
      service.state = 'error';
      service.note = error.message;
    }
    pushLog(service, `[錯誤] ${error.message}`);
    throw error;
  }
}

// 從 ZIP 解壓出來第一次啓動時沒有 node_modules。控制枱自己補上，避免使用者要先開終端機。
let installPromise = null;

function installDependencies(service) {
  if (installPromise) return installPromise;
  const cwd = path.join(ROOT, 'emvs');
  pushLog(service, '> 首次啓動：npm install（需要網絡，可能要幾分鐘）');
  installPromise = new Promise((resolve, reject) => {
    const child = spawnChild('npm.cmd install --no-audit --no-fund', {
      cwd,
      shell: true,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const pipe = (stream) => {
      stream.setEncoding('utf8');
      stream.on('data', (chunk) => {
        for (const line of String(chunk).split(/\r?\n/)) {
          if (line.trim()) pushLog(service, `[npm] ${line}`);
        }
      });
    };
    pipe(child.stdout);
    pipe(child.stderr);
    child.on('error', (error) => reject(error));
    child.on('exit', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`npm install 失敗（退出碼 ${code}）。請在 ${cwd} 手動運行 npm install，再按「啓動」。`));
    });
  }).finally(() => {
    installPromise = null;
  });
  return installPromise;
}

async function startPortService(id, command, port, cwd, runningNote) {
  const service = services[id];
  assertStartable(service);

  // 先佔住狀態再 await，避免兩個併發的啓動請求同時通過檢查。
  service.state = 'starting';
  service.since = nowIso();
  service.pid = null;
  service.note = `正在檢查端口 ${port}…`;

  if ((id === 'api' || id === 'web') && !fs.existsSync(path.join(ROOT, 'emvs', 'node_modules'))) {
    service.note = '首次啓動，正在安裝依賴…';
    try {
      await installDependencies(service);
    } catch (error) {
      service.state = 'error';
      service.note = error.message;
      pushLog(service, `[錯誤] ${error.message}`);
      throw error;
    }
  }

  if (await isPortOpen(port)) {
    service.state = 'stopped';
    service.since = null;
    service.note = `端口 ${port} 已被佔用，未啓動`;
    throw new HttpError(409, `端口 ${port} 已被其他程序佔用，請先關閉佔用該端口的程序。`);
  }

  service.note = `正在啓動，等待端口 ${port}…`;
  pushLog(service, `> ${command}`);

  let child;
  try {
    child = spawnChild(command, {
      cwd,
      shell: true,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch (error) {
    service.state = 'error';
    service.note = error.message;
    pushLog(service, `[錯誤] ${error.message}`);
    throw error;
  }

  service.child = child;
  service.pid = child.pid === undefined ? null : child.pid;
  wireChild(id, child);

  try {
    const deadline = Date.now() + SERVICE_READY_TIMEOUT_MS;
    while (Date.now() < deadline) {
      if (service.state === 'error') throw new Error(service.note || '進程啓動失敗。');
      if (child.exitCode !== null) throw new Error(`進程已退出（退出碼 ${child.exitCode}）。`);
      if (await isPortOpen(port)) {
        service.state = 'running';
        service.note = runningNote;
        return;
      }
      await sleep(700);
    }
    throw new Error(`等待端口 ${port} 超時（120 秒）。`);
  } catch (error) {
    if (service.state !== 'error') {
      service.state = 'error';
      service.note = error.message;
    }
    pushLog(service, `[錯誤] ${service.note}`);
    if (service.pid) await killTree(service.pid);
    service.pid = null;
    service.child = null;
    throw error;
  }
}

function startApi() {
  return startPortService(
    'api',
    'npm.cmd run dev:server',
    API_PORT,
    path.join(ROOT, 'emvs'),
    `監聽 ${API_PORT}`,
  );
}

function startWeb() {
  return startPortService(
    'web',
    'npm.cmd run dev:client',
    WEB_PORT,
    path.join(ROOT, 'emvs'),
    `監聽 ${WEB_PORT}`,
  );
}

async function startTunnel() {
  const service = services.tunnel;
  assertStartable(service);

  tunnelInstalled = detectCloudflared();
  lastTunnelProbe = Date.now();
  if (!tunnelInstalled) {
    service.state = 'stopped';
    service.note = '未安裝 cloudflared';
    const error = new HttpError(
      400,
      `未安裝 cloudflared，無法啓動隧道。可以把官方 cloudflared-windows-amd64.exe 放到 ${CLOUDFLARED_LOCAL}，或運行 ${CLOUDFLARED_INSTALL.winget}，或從官方頁面下載安裝：${CLOUDFLARED_INSTALL.url}`,
      { install: CLOUDFLARED_INSTALL, localPath: CLOUDFLARED_LOCAL },
    );
    error.code = 'TUNNEL_NOT_INSTALLED';
    throw error;
  }

  let argv;
  let shownCommand;
  let note;
  const bin = cloudflaredExecutable();
  const token = (CONFIG.tunnelToken || '').trim();
  const name = (CONFIG.tunnelName || '').trim();
  if (token) {
    argv = ['tunnel', 'run', '--token', token];
    shownCommand = `"${bin}" tunnel run --token ***`;
    note = '使用 TUNNEL_TOKEN 運行隧道';
  } else if (name) {
    argv = ['tunnel', 'run', name];
    shownCommand = `"${bin}" tunnel run "${name}"`;
    note = `運行命名隧道：${name}`;
  } else {
    argv = ['tunnel', '--url', 'http://127.0.0.1:5173'];
    shownCommand = `"${bin}" tunnel --url http://127.0.0.1:5173`;
    note = '臨時隧道（quick tunnel），公網地址見日誌';
  }

  service.state = 'starting';
  service.since = nowIso();
  service.pid = null;
  service.note = note;
  service.url = null;
  pushLog(service, `> ${shownCommand}`);

  let child;
  try {
    // 不用 shell：路徑含空格時 shell 的引號規則會把命令拆壞（本項目路徑就有空格）。
    child = spawnChild(bin, argv, {
      cwd: ROOT,
      shell: false,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch (error) {
    service.state = 'error';
    service.note = error.message;
    pushLog(service, `[錯誤] ${error.message}`);
    throw error;
  }

  service.child = child;
  service.pid = child.pid === undefined ? null : child.pid;
  wireChild('tunnel', child);

  try {
    await sleep(4000);
    if (service.state === 'error') throw new Error(service.note || 'cloudflared 啓動失敗。');
    if (child.exitCode !== null) {
      const last = service.logs.filter((line) => line.trim().length > 0).slice(-1)[0] || '';
      throw new Error(
        `cloudflared 啓動後立即退出（退出碼 ${child.exitCode}）${last ? `：${last}` : '。'}`,
      );
    }
    const quickUrl = service.logs.join('\n').match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/i);
    if (!CONFIG.tunnelToken && !CONFIG.tunnelName && quickUrl) {
      service.url = quickUrl[0];
      service.note = `臨時隧道：${quickUrl[0]}`;
    }
    service.state = 'running';
  } catch (error) {
    if (service.state !== 'error') {
      service.state = 'error';
      service.note = error.message;
    }
    pushLog(service, `[錯誤] ${service.note}`);
    if (service.pid) await killTree(service.pid);
    service.pid = null;
    service.child = null;
    throw error;
  }
}

async function stopChildService(id) {
  const service = services[id];
  if (service.state === 'stopped') return;
  if (service.state === 'stopping') throw new HttpError(409, `${service.label} 正在停止，請稍候。`);

  service.state = 'stopping';
  service.note = '正在停止進程…';
  const pid = service.pid || (service.child && service.child.pid) || null;
  if (pid) {
    pushLog(service, `> taskkill /pid ${pid} /T /F`);
    await killTree(pid);
  }
  if (service.child) await waitClose(service.child, 5000);

  service.state = 'stopped';
  service.pid = null;
  service.child = null;
  service.since = null;
  service.url = null;
  service.note = '已停止';
}

async function stopDb() {
  const service = services.db;
  if (service.state === 'stopped') return;
  if (service.state === 'stopping') throw new HttpError(409, 'MySQL 正在停止，請稍候。');

  service.state = 'stopping';
  service.note = '正在停止 MySQL 容器…';
  const result = await runOnce('db', 'docker compose stop db', ROOT, { timeout: 120_000 });
  if (result.code !== 0) {
    service.state = 'error';
    service.note = `停止失敗：${firstLine(result.stderr) || `退出碼 ${result.code}`}`;
    throw new Error(service.note);
  }
  service.state = 'stopped';
  service.since = null;
  service.note = '已停止';
}

function startService(id) {
  switch (id) {
    case 'db':
      return startDb();
    case 'api':
      return startApi();
    case 'web':
      return startWeb();
    case 'tunnel':
      return startTunnel();
    default:
      return Promise.reject(new HttpError(400, '未知的服務 id。'));
  }
}

function stopService(id) {
  switch (id) {
    case 'db':
      return stopDb();
    case 'api':
    case 'web':
    case 'tunnel':
      return stopChildService(id);
    default:
      return Promise.reject(new HttpError(400, '未知的服務 id。'));
  }
}

async function startAll() {
  const started = [];
  const skipped = [];

  for (const id of SERVICE_ORDER) {
    const service = services[id];
    if (service.state === 'running') {
      started.push(id);
      continue;
    }
    try {
      await startService(id);
      started.push(id);
    } catch (error) {
      if (id === 'tunnel' && error.code === 'TUNNEL_NOT_INSTALLED') {
        skipped.push(id);
        service.note = '未安裝 cloudflared，已跳過隧道';
        continue;
      }
      const status = error instanceof HttpError ? error.status : 500;
      throw new HttpError(status, `啓動「${service.label}」失敗：${error.message}`, {
        failed: id,
        started,
      });
    }
  }

  return { ok: true, started, skipped };
}

async function stopAll() {
  const stopped = [];
  const errors = [];
  for (const id of [...SERVICE_ORDER].reverse()) {
    try {
      await stopService(id);
      stopped.push(id);
    } catch (error) {
      errors.push(`${services[id].label}：${error.message}`);
    }
  }
  if (errors.length > 0) {
    throw new HttpError(500, `部分服務停止失敗：${errors.join('；')}`, { stopped });
  }
  return { ok: true, stopped };
}

// ---------------------------------------------------------------------------
// 狀態與日誌
// ---------------------------------------------------------------------------

function currentTunnelUrl() {
  if (services.tunnel.url) return services.tunnel.url;
  const host = CONFIG.publicHosts[0];
  if (!host) return null;
  return /^https?:\/\//i.test(host) ? host : `https://${host}`;
}

function serviceUrl(id) {
  if (id === 'api') return `http://127.0.0.1:${API_PORT}`;
  if (id === 'web') return 'http://localhost:5173';
  if (id === 'tunnel') return currentTunnelUrl();
  return null;
}

function buildStatus() {
  // 用戶可能在控制枱運行期間安裝 cloudflared；未安裝時每 10 秒重新探測一次。
  if (!tunnelInstalled && Date.now() - lastTunnelProbe > 10_000) {
    lastTunnelProbe = Date.now();
    tunnelInstalled = detectCloudflared();
    if (tunnelInstalled && services.tunnel.state === 'stopped') {
      services.tunnel.note = '';
    }
  }

  return {
    launcher: { port: CONFIG.port },
    env: {
      publicHosts: CONFIG.publicHosts,
      tunnelName: CONFIG.tunnelName,
      tunnelInstalled,
    },
    services: SERVICE_ORDER.map((id) => {
      const service = services[id];
      return {
        id,
        label: service.label,
        state: service.state,
        pid: service.pid,
        since: service.since,
        note: service.note,
        url: serviceUrl(id),
      };
    }),
  };
}

// ---------------------------------------------------------------------------
// HTTP
// ---------------------------------------------------------------------------

function sendJson(res, status, payload) {
  const body = Buffer.from(JSON.stringify(payload), 'utf8');
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': body.length,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(body);
}

function sendError(res, error) {
  const status = error instanceof HttpError ? error.status : 500;
  const payload = { error: error && error.message ? error.message : '內部錯誤' };
  if (error && error.extra) Object.assign(payload, error.extra);
  if (!(error instanceof HttpError)) console.error('[請求處理失敗]', error);
  if (!res.headersSent) sendJson(res, status, payload);
  else {
    try {
      res.end();
    } catch {
      // 連接可能已經斷開
    }
  }
}

function serveIndex(res) {
  let html;
  try {
    html = fs.readFileSync(path.join(HERE, 'index.html'), 'utf8');
  } catch (error) {
    sendJson(res, 500, { error: `無法讀取 index.html：${error.message}` });
    return;
  }
  const body = Buffer.from(html, 'utf8');
  res.writeHead(200, {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Length': body.length,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
  });
  res.end(body);
}

function assertActionRequest(req) {
  if (String(req.headers['x-launcher'] || '') !== '1') {
    throw new HttpError(403, '缺少 X-Launcher: 1 請求頭，已拒絕。');
  }
  const contentType = String(req.headers['content-type'] || '').toLowerCase();
  if (!contentType.startsWith('application/json')) {
    throw new HttpError(403, 'Content-Type 必須是 application/json。');
  }
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    let tooLarge = false;
    const chunks = [];
    req.on('data', (chunk) => {
      if (tooLarge) return;
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        tooLarge = true;
        chunks.length = 0;
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (tooLarge) {
        reject(new HttpError(413, '請求體過大。'));
        return;
      }
      const text = Buffer.concat(chunks).toString('utf8').trim();
      if (!text) {
        resolve({});
        return;
      }
      let value;
      try {
        value = JSON.parse(text);
      } catch {
        reject(new HttpError(400, '請求體不是有效的 JSON。'));
        return;
      }
      resolve(value && typeof value === 'object' ? value : {});
    });
    req.on('error', () => reject(new HttpError(400, '讀取請求體失敗。')));
  });
}

async function handleRequest(req, res) {
  const url = new URL(req.url || '/', `http://127.0.0.1:${CONFIG.port}`);
  const pathname = url.pathname;

  if (req.method === 'GET' && (pathname === '/' || pathname === '/index.html')) {
    serveIndex(res);
    return;
  }

  if (req.method === 'GET' && pathname === '/api/status') {
    sendJson(res, 200, buildStatus());
    return;
  }

  if (req.method === 'GET' && pathname === '/api/logs') {
    const id = url.searchParams.get('id') || '';
    if (!Object.prototype.hasOwnProperty.call(services, id)) {
      throw new HttpError(400, 'id 必須是 db / api / web / tunnel 之一。');
    }
    const requested = Number.parseInt(url.searchParams.get('lines') || '200', 10);
    const lines = Math.min(MAX_LOG_LINES, Math.max(1, Number.isInteger(requested) ? requested : 200));
    sendJson(res, 200, { lines: services[id].logs.slice(-lines) });
    return;
  }

  if (pathname.startsWith('/api/')) {
    if (req.method !== 'POST') throw new HttpError(405, '該接口只支持 POST。');
    assertActionRequest(req);
    const body = await readJsonBody(req);

    if (pathname === '/api/start') {
      const id = body.id;
      if (!Object.prototype.hasOwnProperty.call(services, id)) {
        throw new HttpError(400, 'body.id 必須是 db / api / web / tunnel 之一。');
      }
      await startService(id);
      sendJson(res, 200, { ok: true, id });
      return;
    }

    if (pathname === '/api/stop') {
      const id = body.id;
      if (!Object.prototype.hasOwnProperty.call(services, id)) {
        throw new HttpError(400, 'body.id 必須是 db / api / web / tunnel 之一。');
      }
      await stopService(id);
      sendJson(res, 200, { ok: true, id });
      return;
    }

    if (pathname === '/api/start-all') {
      sendJson(res, 200, await startAll());
      return;
    }

    if (pathname === '/api/stop-all') {
      sendJson(res, 200, await stopAll());
      return;
    }

    throw new HttpError(404, '未知的接口。');
  }

  throw new HttpError(404, '頁面不存在。');
}

const server = http.createServer((req, res) => {
  Promise.resolve()
    .then(() => handleRequest(req, res))
    .catch((error) => sendError(res, error));
});

server.on('error', (error) => {
  if (error && error.code === 'EADDRINUSE') {
    console.error(
      `[錯誤] 端口 ${CONFIG.port} 已被佔用，控制枱無法啓動。請關閉佔用該端口的程序，或在 .env 中設置 LAUNCHER_PORT 後重試。`,
    );
  } else {
    console.error(`[錯誤] 控制枱啓動失敗：${error && error.message ? error.message : error}`);
  }
  process.exit(1);
});

server.on('clientError', (error, socket) => {
  try {
    socket.end('HTTP/1.1 400 Bad Request\r\n\r\n');
  } catch {
    // 連接可能已經斷開
  }
});

server.listen(CONFIG.port, '127.0.0.1', () => {
  console.log(`EMVS 本機控制枱已在 http://127.0.0.1:${CONFIG.port}`);
  console.log('只監聽本機迴環地址；關閉本窗口會結束它啓動的接口、網頁和隧道，MySQL 容器保持運行。');
  console.log(`服務：db（MySQL）、api（${API_PORT}）、web（${WEB_PORT}）、tunnel（cloudflared）`);
  // 由 start.cmd 設 EMVS_OPEN_BROWSER=1：服務起來了才開瀏覽器，避免打開時還是空白頁。
  if (process.env.EMVS_OPEN_BROWSER === '1' && process.platform === 'win32') {
    const url = `http://127.0.0.1:${CONFIG.port}`;
    try {
      // 用 url.dll 交給系統默認瀏覽器；不用 cmd start，避免 .cmd 關聯被改過時開錯程式。
      spawn('rundll32', ['url.dll,FileProtocolHandler', url], {
        detached: true,
        stdio: 'ignore',
        windowsHide: true,
      }).unref();
    } catch (error) {
      console.log(`[提示] 沒能自動打開瀏覽器，請手動訪問 ${url}`);
    }
  }
});

// ---------------------------------------------------------------------------
// 退出
// ---------------------------------------------------------------------------

let shuttingDown = false;

async function shutdown(signal) {
  shuttingDown = true;
  console.log(`\n收到 ${signal}，正在停止由控制枱啓動的子進程…`);
  for (const id of ['tunnel', 'web', 'api']) {
    const service = services[id];
    const pid = service.pid || (service.child && service.child.pid) || null;
    if (pid) await killTree(pid);
  }
  // MySQL 是容器，不隨控制枱退出而停止。
  console.log('子進程已停止；MySQL 容器保持運行。');
  process.exit(0);
}

function onSignal(signal) {
  if (shuttingDown) {
    process.exit(1);
    return;
  }
  void shutdown(signal);
}

process.on('SIGINT', () => onSignal('SIGINT'));
process.on('SIGTERM', () => onSignal('SIGTERM'));
process.on('uncaughtException', (error) => {
  console.error('[未捕獲異常]', error);
});
process.on('unhandledRejection', (error) => {
  console.error('[未處理的 Promise 拒絕]', error);
});
