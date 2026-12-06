/** 账户门禁：登录 / 注册 / 访客。token 存 localStorage，WS 与 HTTP 共用同一枚 */
const KEY = 'starfall.auth';

interface Session { token: string; name: string }

let session: Session | null = null;

function load(): Session | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Session) : null;
  } catch {
    return null;
  }
}

export function authToken(): string | undefined {
  return session?.token;
}

export function authName(): string {
  return session?.name ?? 'GUEST';
}

function paint(name: string): void {
  const el = document.getElementById('pilot');
  if (el) el.textContent = `PILOT // ${name}`;
}

/** 开发期客户端 8100、权威 8787；同源部署时自动退回相对路径 */
const BASE = (window as unknown as { __AUTH_BASE?: string }).__AUTH_BASE
  ?? (location.port === '8787' ? '' : `http://${location.hostname || 'localhost'}:8787`);

async function api(path: string, body?: unknown, token?: string): Promise<Response> {
  return fetch(BASE + path, {
    method: body ? 'POST' : 'GET',
    headers: {
      ...(body ? { 'content-type': 'application/json' } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
}

interface Overlay {
  root: HTMLElement;
  name: HTMLInputElement;
  pass: HTMLInputElement;
  err: HTMLElement;
  mode: 'login' | 'register';
}

function bind(): Overlay {
  const root = document.getElementById('auth') as HTMLElement;
  const name = document.getElementById('auName') as HTMLInputElement;
  const pass = document.getElementById('auPass') as HTMLInputElement;
  const err = document.getElementById('auErr') as HTMLElement;
  const tabs = Array.from(document.querySelectorAll<HTMLElement>('[data-au-tab]'));
  const overlay: Overlay = { root, name, pass, err, mode: 'login' };
  const setMode = (m: 'login' | 'register'): void => {
    overlay.mode = m;
    for (const t of tabs) t.classList.toggle('on', t.dataset.auTab === m);
    (document.getElementById('auGo') as HTMLElement).textContent = m === 'login' ? 'AUTHENTICATE' : 'CREATE ACCOUNT';
    err.textContent = '';
  };
  for (const t of tabs) t.onclick = () => setMode(t.dataset.auTab === 'register' ? 'register' : 'login');
  return overlay;
}

/** 进入战场前的唯一阻塞点：有效 token 直接放行，否则等人填表或点访客 */
export function gate(): Promise<void> {
  session = load();
  if (session) {
    paint(session.name);
    void api('/auth/me', undefined, session.token).then((r) => {
      if (!r.ok) { session = null; localStorage.removeItem(KEY); paint('GUEST'); }
    });
    return Promise.resolve();
  }
  paint('GUEST');
  const ov = bind();
  ov.root.classList.add('on');
  return new Promise((resolve) => {
    const finish = (): void => {
      ov.root.classList.remove('on');
      resolve();
    };
    const submit = async (): Promise<void> => {
      const name = ov.name.value.trim();
      const password = ov.pass.value;
      if (!name || !password) { ov.err.textContent = 'CALLSIGN / PASSWORD REQUIRED'; return; }
      ov.err.textContent = 'HANDSHAKE …';
      try {
        const r = await api(`/auth/${ov.mode}`, { name, password });
        const body = (await r.json()) as { token?: string; name?: string; error?: string };
        if (!r.ok || !body.token) { ov.err.textContent = body.error ?? 'AUTH FAILED'; return; }
        session = { token: body.token, name: body.name ?? name };
        localStorage.setItem(KEY, JSON.stringify(session));
        paint(session.name);
        finish();
      } catch {
        ov.err.textContent = 'AUTH SERVER UNREACHABLE';
      }
    };
    (document.getElementById('auGo') as HTMLElement).onclick = () => void submit();
    (document.getElementById('auGuest') as HTMLElement).onclick = finish;
    ov.pass.onkeydown = (e) => { if (e.key === 'Enter') void submit(); };
    ov.name.onkeydown = (e) => { if (e.key === 'Enter') ov.pass.focus(); };
    setTimeout(() => ov.name.focus(), 60);
  });
}

/** 侧栏里的登出入口：清 token 并重载，避免残留的旧席位 */
export function signOut(): void {
  localStorage.removeItem(KEY);
  location.reload();
}
