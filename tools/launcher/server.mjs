#!/usr/bin/env node
// EMVS 本机控制台：零依赖，只用 Node.js 标准库。
// 只监听 127.0.0.1，提供控制台网页和 JSON 接口，按需启动 db / api / web / tunnel。

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
// .env 是正式的一份；tools/launcher/local.env 只放这台机器自己的值（隧道 token、
// 公网来源），它不进 Git，重启后也不需要重新填。两边同名时以 .env 为准。
const DOT_ENV = {
  ...readDotEnv(path.join(ROOT, 'tools', 'launcher', 'local.env')),
  ...readDotEnv(path.join(ROOT, '.env')),
};

const SERVICE_ORDER = ['db', 'api', 'web', 'tunnel'];
const CLOUDFLARED_INSTALL = Object.freeze({
  winget: 'winget install --id Cloudflare.cloudflared',
  url: 'https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/',
});
// 免安装：把官方 exe 放在这里，控制台优先用它，不必进 PATH。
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
// 服务状态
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
  api: makeService('api', 'API 服务器'),
  web: makeService('web', '网页'),
  tunnel: makeService('tunnel', 'Cloudflare 隧道'),
};

let tunnelInstalled = detectCloudflared();
let lastTunnelProbe = Date.now();
if (!tunnelInstalled) {
  services.tunnel.note = '未安装 cloudflared';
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
// 子进程
// ---------------------------------------------------------------------------

function spawnChild(command, args, options) {
  // 兼容旧的两参数写法：spawnChild(command, options)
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
    throw new Error(`无法启动子进程（${code}）：${error && error.message ? error.message : shown}`);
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

// 运行一次性命令，收集输出；超时会 taskkill 整棵进程树。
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
      pushLog(service, `[启动失败] ${message}`);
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
      pushLog(service, `[超时] 命令超过 ${Math.round(timeout / 1000)} 秒，已终止。`);
      try {
        const killer = spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], {
          windowsHide: true,
          stdio: 'ignore',
        });
        killer.on('error', () => {});
      } catch {
        // 忽略：超时分支本身不能再抛错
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
      if (!silent) pushLog(service, `[启动失败] ${message}`);
      finish(-1, message);
    });
    child.on('close', (code) => finish(code));
  });
}

// 长期运行的服务：输出进环形缓冲，意外退出把状态置 error。
function wireChild(serviceId, child) {
  const service = services[serviceId];
  child.stdout.on('data', (chunk) => pushLog(service, chunk.toString()));
  child.stderr.on('data', (chunk) => pushLog(service, chunk.toString()));
  child.on('error', (error) => {
    pushLog(service, `[启动失败] ${error.message}`);
    if (service.state === 'starting' || service.state === 'running') {
      service.state = 'error';
      service.note = `无法启动子进程：${error.message}`;
      service.pid = null;
      service.child = null;
    }
  });
  child.on('close', (code, signal) => {
    pushLog(service, `[进程退出] code=${code === null ? 'null' : code}${signal ? `，signal=${signal}` : ''}`);
    if (service.child === child) service.child = null;
    if (service.state === 'stopping') return;
    if (service.state === 'starting' || service.state === 'running') {
      service.state = 'error';
      service.note = `进程意外退出（退出码 ${code === null ? '未知' : code}）。`;
      service.pid = null;
    }
  });
}

// ---------------------------------------------------------------------------
// 端口与 Docker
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

// 命令行里用的名字（显示用）：本地 exe 优先（路径含空格时加引号），否则用 PATH 上的 cloudflared。
function cloudflaredBinary() {
  if (fs.existsSync(CLOUDFLARED_LOCAL)) return `"${CLOUDFLARED_LOCAL}"`;
  return 'cloudflared';
}

// 真正交给 spawn 的可执行文件路径：不加引号，shell 关闭。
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
      // 忽略单个路径的检查失败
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

// Docker 引擎不可用时，按旧 start.cmd 的思路尝试拉起 Docker Desktop。
async function ensureDocker() {
  const first = await dockerInfo();
  if (first.code === 0) return;

  const text = dockerErrorText(first);
  if (first.spawnError) {
    pushLog(services.db, `[docker] ${first.stderr || first.spawnError}`);
    if (first.spawnError === 'ENOENT') {
      throw new Error('未找到 docker 命令。请先安装并启动 Docker Desktop 后重试。');
    }
    throw new Error(`无法启动 docker 命令：${first.stderr || first.spawnError}`);
  }

  const brief = firstLine(text) || `退出码 ${first.code}`;
  pushLog(services.db, `[docker] ${brief}`);

  if (/permission denied|access is denied|access denied/i.test(text)) {
    throw new Error(
      '无法访问 Docker 引擎（权限被拒绝）。请确认 Docker Desktop 已启动，并且当前用户可以访问 Docker。',
    );
  }

  const exe = findDockerDesktop();
  if (!exe) {
    throw new Error('Docker 引擎未运行，且未找到 Docker Desktop 安装路径。请手动启动 Docker Desktop 后重试。');
  }

  services.db.note = '正在启动 Docker Desktop（最多等待 120 秒）…';
  pushLog(services.db, `[docker] 启动 Docker Desktop：${exe}`);
  try {
    const launched = spawn(exe, [], { detached: true, stdio: 'ignore', windowsHide: false });
    launched.unref();
  } catch (error) {
    throw new Error(`启动 Docker Desktop 失败：${error.message}`);
  }

  const deadline = Date.now() + DOCKER_DESKTOP_TIMEOUT_MS;
  while (Date.now() < deadline) {
    await sleep(3000);
    const retry = await dockerInfo();
    if (retry.code === 0) return;
  }
  throw new Error('Docker Desktop 在 120 秒内未就绪，请稍后重试。');
}

// ---------------------------------------------------------------------------
// 各服务动作
// ---------------------------------------------------------------------------

function assertStartable(service) {
  if (service.state === 'starting') throw new HttpError(409, `${service.label} 正在启动，请稍候。`);
  if (service.state === 'running') throw new HttpError(409, `${service.label} 已在运行。`);
  if (service.state === 'stopping') throw new HttpError(409, `${service.label} 正在停止，请稍候。`);
}

async function startDb() {
  const service = services.db;
  assertStartable(service);
  service.state = 'starting';
  service.since = nowIso();
  service.pid = null;
  service.note = '正在检查 Docker…';

  try {
    await ensureDocker();

    service.note = '正在启动 MySQL 容器…';
    const up = await runOnce('db', 'docker compose up -d db', ROOT, { timeout: 300_000 });
    if (up.code !== 0) {
      throw new Error(
        `docker compose up -d db 失败（退出码 ${up.code}）：${firstLine(up.stderr) || '无输出'}`,
      );
    }

    service.note = '等待 MySQL 健康检查…';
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
          service.note = `Docker 健康状态：${health}`;
          if (health === 'healthy') {
            service.state = 'running';
            service.note = 'Docker 健康状态：healthy';
            return;
          }
          if (health === 'unhealthy') {
            throw new Error('MySQL 容器健康检查失败（unhealthy）。');
          }
        } else {
          service.note = `等待健康检查：${firstLine(inspect.stderr) || '未知状态'}`;
        }
      } else if (ps.code === 0) {
        service.note = '等待 MySQL 容器创建…';
      } else {
        service.note = `等待 Docker：${firstLine(ps.stderr) || `退出码 ${ps.code}`}`;
      }
      await sleep(2000);
    }
    throw new Error('等待 MySQL 进入 healthy 状态超时（120 秒）。');
  } catch (error) {
    if (service.state !== 'error') {
      service.state = 'error';
      service.note = error.message;
    }
    pushLog(service, `[错误] ${error.message}`);
    throw error;
  }
}

async function startPortService(id, command, port, cwd, runningNote) {
  const service = services[id];
  assertStartable(service);

  // 先占住状态再 await，避免两个并发的启动请求同时通过检查。
  service.state = 'starting';
  service.since = nowIso();
  service.pid = null;
  service.note = `正在检查端口 ${port}…`;

  if (await isPortOpen(port)) {
    service.state = 'stopped';
    service.since = null;
    service.note = `端口 ${port} 已被占用，未启动`;
    throw new HttpError(409, `端口 ${port} 已被其他程序占用，请先关闭占用该端口的程序。`);
  }

  service.note = `正在启动，等待端口 ${port}…`;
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
    pushLog(service, `[错误] ${error.message}`);
    throw error;
  }

  service.child = child;
  service.pid = child.pid === undefined ? null : child.pid;
  wireChild(id, child);

  try {
    const deadline = Date.now() + SERVICE_READY_TIMEOUT_MS;
    while (Date.now() < deadline) {
      if (service.state === 'error') throw new Error(service.note || '进程启动失败。');
      if (child.exitCode !== null) throw new Error(`进程已退出（退出码 ${child.exitCode}）。`);
      if (await isPortOpen(port)) {
        service.state = 'running';
        service.note = runningNote;
        return;
      }
      await sleep(700);
    }
    throw new Error(`等待端口 ${port} 超时（120 秒）。`);
  } catch (error) {
    if (service.state !== 'error') {
      service.state = 'error';
      service.note = error.message;
    }
    pushLog(service, `[错误] ${service.note}`);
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
    `监听 ${API_PORT}`,
  );
}

function startWeb() {
  return startPortService(
    'web',
    'npm.cmd run dev:client',
    WEB_PORT,
    path.join(ROOT, 'emvs'),
    `监听 ${WEB_PORT}`,
  );
}

async function startTunnel() {
  const service = services.tunnel;
  assertStartable(service);

  tunnelInstalled = detectCloudflared();
  lastTunnelProbe = Date.now();
  if (!tunnelInstalled) {
    service.state = 'stopped';
    service.note = '未安装 cloudflared';
    const error = new HttpError(
      400,
      `未安装 cloudflared，无法启动隧道。可以把官方 cloudflared-windows-amd64.exe 放到 ${CLOUDFLARED_LOCAL}，或运行 ${CLOUDFLARED_INSTALL.winget}，或从官方页面下载安装：${CLOUDFLARED_INSTALL.url}`,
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
    note = '使用 TUNNEL_TOKEN 运行隧道';
  } else if (name) {
    argv = ['tunnel', 'run', name];
    shownCommand = `"${bin}" tunnel run "${name}"`;
    note = `运行命名隧道：${name}`;
  } else {
    argv = ['tunnel', '--url', 'http://127.0.0.1:5173'];
    shownCommand = `"${bin}" tunnel --url http://127.0.0.1:5173`;
    note = '临时隧道（quick tunnel），公网地址见日志';
  }

  service.state = 'starting';
  service.since = nowIso();
  service.pid = null;
  service.note = note;
  service.url = null;
  pushLog(service, `> ${shownCommand}`);

  let child;
  try {
    // 不用 shell：路径含空格时 shell 的引号规则会把命令拆坏（本项目路径就有空格）。
    child = spawnChild(bin, argv, {
      cwd: ROOT,
      shell: false,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch (error) {
    service.state = 'error';
    service.note = error.message;
    pushLog(service, `[错误] ${error.message}`);
    throw error;
  }

  service.child = child;
  service.pid = child.pid === undefined ? null : child.pid;
  wireChild('tunnel', child);

  try {
    await sleep(4000);
    if (service.state === 'error') throw new Error(service.note || 'cloudflared 启动失败。');
    if (child.exitCode !== null) {
      const last = service.logs.filter((line) => line.trim().length > 0).slice(-1)[0] || '';
      throw new Error(
        `cloudflared 启动后立即退出（退出码 ${child.exitCode}）${last ? `：${last}` : '。'}`,
      );
    }
    const quickUrl = service.logs.join('\n').match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/i);
    if (!CONFIG.tunnelToken && !CONFIG.tunnelName && quickUrl) {
      service.url = quickUrl[0];
      service.note = `临时隧道：${quickUrl[0]}`;
    }
    service.state = 'running';
  } catch (error) {
    if (service.state !== 'error') {
      service.state = 'error';
      service.note = error.message;
    }
    pushLog(service, `[错误] ${service.note}`);
    if (service.pid) await killTree(service.pid);
    service.pid = null;
    service.child = null;
    throw error;
  }
}

async function stopChildService(id) {
  const service = services[id];
  if (service.state === 'stopped') return;
  if (service.state === 'stopping') throw new HttpError(409, `${service.label} 正在停止，请稍候。`);

  service.state = 'stopping';
  service.note = '正在停止进程…';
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
  if (service.state === 'stopping') throw new HttpError(409, 'MySQL 正在停止，请稍候。');

  service.state = 'stopping';
  service.note = '正在停止 MySQL 容器…';
  const result = await runOnce('db', 'docker compose stop db', ROOT, { timeout: 120_000 });
  if (result.code !== 0) {
    service.state = 'error';
    service.note = `停止失败：${firstLine(result.stderr) || `退出码 ${result.code}`}`;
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
      return Promise.reject(new HttpError(400, '未知的服务 id。'));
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
      return Promise.reject(new HttpError(400, '未知的服务 id。'));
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
        service.note = '未安装 cloudflared，已跳过隧道';
        continue;
      }
      const status = error instanceof HttpError ? error.status : 500;
      throw new HttpError(status, `启动「${service.label}」失败：${error.message}`, {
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
    throw new HttpError(500, `部分服务停止失败：${errors.join('；')}`, { stopped });
  }
  return { ok: true, stopped };
}

// ---------------------------------------------------------------------------
// 状态与日志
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
  // 用户可能在控制台运行期间安装 cloudflared；未安装时每 10 秒重新探测一次。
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
  const payload = { error: error && error.message ? error.message : '内部错误' };
  if (error && error.extra) Object.assign(payload, error.extra);
  if (!(error instanceof HttpError)) console.error('[请求处理失败]', error);
  if (!res.headersSent) sendJson(res, status, payload);
  else {
    try {
      res.end();
    } catch {
      // 连接可能已经断开
    }
  }
}

function serveIndex(res) {
  let html;
  try {
    html = fs.readFileSync(path.join(HERE, 'index.html'), 'utf8');
  } catch (error) {
    sendJson(res, 500, { error: `无法读取 index.html：${error.message}` });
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
    throw new HttpError(403, '缺少 X-Launcher: 1 请求头，已拒绝。');
  }
  const contentType = String(req.headers['content-type'] || '').toLowerCase();
  if (!contentType.startsWith('application/json')) {
    throw new HttpError(403, 'Content-Type 必须是 application/json。');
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
        reject(new HttpError(413, '请求体过大。'));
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
        reject(new HttpError(400, '请求体不是有效的 JSON。'));
        return;
      }
      resolve(value && typeof value === 'object' ? value : {});
    });
    req.on('error', () => reject(new HttpError(400, '读取请求体失败。')));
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
      throw new HttpError(400, 'id 必须是 db / api / web / tunnel 之一。');
    }
    const requested = Number.parseInt(url.searchParams.get('lines') || '200', 10);
    const lines = Math.min(MAX_LOG_LINES, Math.max(1, Number.isInteger(requested) ? requested : 200));
    sendJson(res, 200, { lines: services[id].logs.slice(-lines) });
    return;
  }

  if (pathname.startsWith('/api/')) {
    if (req.method !== 'POST') throw new HttpError(405, '该接口只支持 POST。');
    assertActionRequest(req);
    const body = await readJsonBody(req);

    if (pathname === '/api/start') {
      const id = body.id;
      if (!Object.prototype.hasOwnProperty.call(services, id)) {
        throw new HttpError(400, 'body.id 必须是 db / api / web / tunnel 之一。');
      }
      await startService(id);
      sendJson(res, 200, { ok: true, id });
      return;
    }

    if (pathname === '/api/stop') {
      const id = body.id;
      if (!Object.prototype.hasOwnProperty.call(services, id)) {
        throw new HttpError(400, 'body.id 必须是 db / api / web / tunnel 之一。');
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

  throw new HttpError(404, '页面不存在。');
}

const server = http.createServer((req, res) => {
  Promise.resolve()
    .then(() => handleRequest(req, res))
    .catch((error) => sendError(res, error));
});

server.on('error', (error) => {
  if (error && error.code === 'EADDRINUSE') {
    console.error(
      `[错误] 端口 ${CONFIG.port} 已被占用，控制台无法启动。请关闭占用该端口的程序，或在 .env 中设置 LAUNCHER_PORT 后重试。`,
    );
  } else {
    console.error(`[错误] 控制台启动失败：${error && error.message ? error.message : error}`);
  }
  process.exit(1);
});

server.on('clientError', (error, socket) => {
  try {
    socket.end('HTTP/1.1 400 Bad Request\r\n\r\n');
  } catch {
    // 连接可能已经断开
  }
});

server.listen(CONFIG.port, '127.0.0.1', () => {
  console.log(`EMVS 本机控制台已在 http://127.0.0.1:${CONFIG.port}`);
  console.log('只监听本机回环地址；关闭本窗口会结束它启动的接口、网页和隧道，MySQL 容器保持运行。');
  console.log(`服务：db（MySQL）、api（${API_PORT}）、web（${WEB_PORT}）、tunnel（cloudflared）`);
  // 由 start.cmd 设 EMVS_OPEN_BROWSER=1：服务起来了才开浏览器，避免打开时还是空白页。
  if (process.env.EMVS_OPEN_BROWSER === '1' && process.platform === 'win32') {
    try {
      spawn('cmd', ['/c', 'start', '', `http://127.0.0.1:${CONFIG.port}`], {
        detached: true,
        stdio: 'ignore',
        windowsHide: true,
      }).unref();
    } catch (error) {
      console.log(`[提示] 没能自动打开浏览器，请手动访问 http://127.0.0.1:${CONFIG.port}`);
    }
  }
});

// ---------------------------------------------------------------------------
// 退出
// ---------------------------------------------------------------------------

let shuttingDown = false;

async function shutdown(signal) {
  shuttingDown = true;
  console.log(`\n收到 ${signal}，正在停止由控制台启动的子进程…`);
  for (const id of ['tunnel', 'web', 'api']) {
    const service = services[id];
    const pid = service.pid || (service.child && service.child.pid) || null;
    if (pid) await killTree(pid);
  }
  // MySQL 是容器，不随控制台退出而停止。
  console.log('子进程已停止；MySQL 容器保持运行。');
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
  console.error('[未捕获异常]', error);
});
process.on('unhandledRejection', (error) => {
  console.error('[未处理的 Promise 拒绝]', error);
});
