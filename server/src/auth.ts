import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';

/** 单文件 JSON 账户库：零依赖、可直接搬到任何 Node 主机；上量再换 Postgres */
const DIR = new URL('../data/', import.meta.url);
const FILE = new URL('accounts.json', DIR);
const SECRET_FILE = new URL('secret', DIR);
const TTL = 7 * 24 * 3600 * 1000;

interface Account {
  id: string;
  name: string;
  salt: string;
  hash: string;
  createdAt: number;
  lastLogin: number;
  battles: number;
}

interface Db { accounts: Account[] }

function ensureDir(): void {
  if (!existsSync(DIR)) mkdirSync(DIR, { recursive: true });
}

function load(): Db {
  ensureDir();
  if (!existsSync(FILE)) return { accounts: [] };
  try {
    return JSON.parse(readFileSync(FILE, 'utf8')) as Db;
  } catch {
    return { accounts: [] };
  }
}

function save(db: Db): void {
  ensureDir();
  const tmp = new URL('accounts.tmp', DIR);
  writeFileSync(tmp, JSON.stringify(db, null, 2));
  renameSync(tmp, FILE);
}

let secret = '';
function key(): string {
  if (secret) return secret;
  ensureDir();
  if (existsSync(SECRET_FILE)) {
    secret = readFileSync(SECRET_FILE, 'utf8').trim();
  } else {
    secret = randomBytes(32).toString('hex');
    writeFileSync(SECRET_FILE, secret, { mode: 0o600 });
  }
  return secret;
}

const hashPass = (pass: string, salt: string): string =>
  scryptSync(pass, salt, 64, { N: 16384, r: 8, p: 1 }).toString('hex');

const sign = (payload: string): string =>
  createHmac('sha256', key()).update(payload).digest('base64url').slice(0, 32);

export function issueToken(acc: Account): string {
  const exp = Date.now() + TTL;
  const payload = `${acc.id}.${exp}`;
  return `${payload}.${sign(payload)}`;
}

export function verifyToken(token: string | undefined): Account | null {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [id, exp, sig] = parts;
  if (Number(exp) < Date.now()) return null;
  const expect = sign(`${id}.${exp}`);
  if (sig.length !== expect.length || !timingSafeEqual(Buffer.from(sig), Buffer.from(expect))) return null;
  return load().accounts.find((a) => a.id === id) ?? null;
}

/** 登录/注册成功即在服务器侧记一次出勤，账户数据只在这里被修改 */
export function markActive(acc: Account): void {
  const db = load();
  const row = db.accounts.find((a) => a.id === acc.id);
  if (!row) return;
  row.lastLogin = Date.now();
  row.battles++;
  save(db);
}

const NAME_RE = /^[A-Za-z0-9_\-\u4e00-\u9fa5]{3,16}$/;

type Body = { name?: unknown; password?: unknown };

function send(res: ServerResponse, code: number, obj: unknown): void {
  res.writeHead(code, {
    'content-type': 'application/json',
    'access-control-allow-origin': '*',
    'access-control-allow-headers': 'content-type, authorization',
  });
  res.end(JSON.stringify(obj));
}

async function readBody(req: IncomingMessage): Promise<Body> {
  let raw = '';
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 4096) throw new Error('BODY_TOO_LARGE');
  }
  try {
    return JSON.parse(raw || '{}') as Body;
  } catch {
    return {};
  }
}

function publicView(a: Account, token?: string) {
  return { name: a.name, battles: a.battles, createdAt: a.createdAt, ...(token ? { token } : {}) };
}

async function route(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
  const url = (req.url ?? '/').split('?')[0];
  if (!url.startsWith('/auth/')) return false;
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'access-control-allow-origin': '*',
      'access-control-allow-headers': 'content-type, authorization',
      'access-control-allow-methods': 'GET, POST, OPTIONS',
    });
    res.end();
    return true;
  }

  if (req.method === 'POST' && (url === '/auth/register' || url === '/auth/login')) {
    const body = await readBody(req);
    const name = String(body.name ?? '').trim();
    const pass = String(body.password ?? '');
    if (!NAME_RE.test(name)) { send(res, 400, { error: 'CALLSIGN 3-16 字符：字母/数字/_/-/汉字' }); return true; }
    if (pass.length < 6 || pass.length > 64) { send(res, 400, { error: '密码需 6-64 位' }); return true; }

    const db = load();
    const exists = db.accounts.find((a) => a.name.toLowerCase() === name.toLowerCase());
    if (url === '/auth/register') {
      if (exists) { send(res, 409, { error: '呼号已被占用' }); return true; }
      const salt = randomBytes(16).toString('hex');
      const acc: Account = {
        id: randomBytes(8).toString('hex'), name, salt, hash: hashPass(pass, salt),
        createdAt: Date.now(), lastLogin: Date.now(), battles: 0,
      };
      db.accounts.push(acc);
      save(db);
      send(res, 201, publicView(acc, issueToken(acc)));
      return true;
    }
    if (!exists || !timingSafeEqual(Buffer.from(exists.hash), Buffer.from(hashPass(pass, exists.salt)))) {
      send(res, 401, { error: '呼号或密码错误' });
      return true;
    }
    exists.lastLogin = Date.now();
    exists.battles++;
    save(db);
    send(res, 200, publicView(exists, issueToken(exists)));
    return true;
  }

  if (req.method === 'GET' && url === '/auth/me') {
    const bearer = (req.headers.authorization ?? '').replace(/^Bearer\s+/i, '');
    const acc = verifyToken(bearer);
    if (!acc) { send(res, 401, { error: 'TOKEN EXPIRED' }); return true; }
    send(res, 200, publicView(acc));
    return true;
  }

  send(res, 404, { error: 'NOT FOUND' });
  return true;
}

/** 供 index.ts 的 http 入口调用：命中 /auth/* 返回 true */
export function handleAuth(req: IncomingMessage, res: ServerResponse): boolean {
  if (!(req.url ?? '').startsWith('/auth/')) return false;
  void route(req, res).catch(() => send(res, 400, { error: 'BAD REQUEST' }));
  return true;
}
