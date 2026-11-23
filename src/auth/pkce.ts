const PREFIX = 'license.pkce.';
const TOKEN_KEY = 'license.accessToken';
const EXPIRY_KEY = 'license.accessTokenExpiresAt';
const FAILURES_KEY = 'license.authorizationFailures';
let authorizationGeneration = 0;

/** 授权实例代数区分 A→B→A 的令牌生命周期，供请求与权限快照拒绝迟到响应。 */
export function getAuthorizationGeneration(): number { return authorizationGeneration; }

/** 卸载或离开授权页面时取消仍在等待中的换币，不清除已正常获得的令牌。 */
export function cancelPendingAuthorization(): void { authorizationGeneration += 1; }

/** 显式退出本应用的令牌生命周期，旧请求不得再更新界面或发起重授权。 */
export function clearAccessToken(): void {
  authorizationGeneration += 1;
  const storage = topLevelStorage();
  storage?.removeItem(TOKEN_KEY);
  storage?.removeItem(EXPIRY_KEY);
  storage?.removeItem(FAILURES_KEY);
}

function getClientId(): string {
  const value = import.meta.env.VITE_LICENSE_PKCE_CLIENT_ID as string | undefined;
  if (!value) throw new Error('未配置 VITE_LICENSE_PKCE_CLIENT_ID');
  return value;
}
function base64Url(bytes: Uint8Array): string {
  let text = ''; bytes.forEach(byte => { text += String.fromCharCode(byte); });
  return btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}
const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
]);
/** 非 HTTPS origin 没有 crypto.subtle；PKCE 仍必须在 HTTP 内网演示环境可用。 */
function sha256Bytes(input: Uint8Array): Uint8Array {
  const hash = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19
  ]);
  const paddedLength = Math.ceil((input.length + 9) / 64) * 64;
  const words = new Uint32Array(paddedLength / 4);
  for (let index = 0; index < input.length; index += 1) {
    words[index >> 2] |= input[index] << (24 - (index % 4) * 8);
  }
  words[input.length >> 2] |= 0x80 << (24 - (input.length % 4) * 8);
  words[words.length - 2] = Math.floor(input.length / 0x20000000);
  words[words.length - 1] = (input.length << 3) >>> 0;

  const schedule = new Uint32Array(64);
  const rotr = (value: number, count: number) => ((value >>> count) | (value << (32 - count))) >>> 0;
  for (let offset = 0; offset < words.length; offset += 16) {
    for (let index = 0; index < 64; index += 1) {
      schedule[index] = index < 16 ? words[offset + index] : (
        (rotr(schedule[index - 15], 7) ^ rotr(schedule[index - 15], 18) ^ (schedule[index - 15] >>> 3))
        + schedule[index - 16]
        + (rotr(schedule[index - 2], 17) ^ rotr(schedule[index - 2], 19) ^ (schedule[index - 2] >>> 10))
        + schedule[index - 7]
      ) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = hash;
    for (let index = 0; index < 64; index += 1) {
      const major = ((a & b) ^ (a & c) ^ (b & c)) >>> 0;
      const minor = ((e & f) ^ (~e & g)) >>> 0;
      const temp1 = (h + minor + ((rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) >>> 0) + SHA256_K[index] + schedule[index]) >>> 0;
      const temp2 = (major + ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) >>> 0)) >>> 0;
      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }
    hash[0] = (hash[0] + a) >>> 0;
    hash[1] = (hash[1] + b) >>> 0;
    hash[2] = (hash[2] + c) >>> 0;
    hash[3] = (hash[3] + d) >>> 0;
    hash[4] = (hash[4] + e) >>> 0;
    hash[5] = (hash[5] + f) >>> 0;
    hash[6] = (hash[6] + g) >>> 0;
    hash[7] = (hash[7] + h) >>> 0;
  }

  const digest = new Uint8Array(32);
  for (let index = 0; index < hash.length; index += 1) {
    digest[index * 4] = hash[index] >>> 24;
    digest[index * 4 + 1] = (hash[index] >>> 16) & 0xff;
    digest[index * 4 + 2] = (hash[index] >>> 8) & 0xff;
    digest[index * 4 + 3] = hash[index] & 0xff;
  }
  return digest;
}
export async function sha256Digest(bytes: Uint8Array): Promise<Uint8Array> {
  if (globalThis.crypto?.subtle) {
    return new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  }
  return sha256Bytes(bytes);
}
/** qiankun 每次挂载重建 Window Proxy，必须用顶层窗口的真实 sessionStorage（aksk 先例）。 */
function topLevelStorage(): Storage | null {
  try { return (window.top ?? window).sessionStorage; } catch { return null; }
}
function read(key: string): string | null {
  const storage = topLevelStorage();
  try { return storage ? storage.getItem(key) : null; } catch { return null; }
}
function write(key: string, value: string) {
  const storage = topLevelStorage();
  try {
    if (!storage) throw new Error('storage unavailable');
    storage.setItem(key, value);
  } catch { throw new Error('当前浏览器无法保存应用会话，请允许会话存储后重新进入'); }
}
export function getAccessToken(): string | null {
  const expiry = Number(read(EXPIRY_KEY));
  return Number.isFinite(expiry) && Date.now() < expiry - 60_000 ? read(TOKEN_KEY) : null;
}

/**
 * API 401 时的重授权围栏：首轮 401 允许再发起一次授权；带上新令牌仍 401 则停在上报错误，
 * 不整页往返死循环。任何一次 API 成功即解除围栏。
 */
export function beforeUnauthorizedRetry(): void {
  write(FAILURES_KEY, '1');
}
export function noteAuthorizedRequest(): void {
  try { topLevelStorage()?.removeItem(FAILURES_KEY); } catch { /* 计数清理失败不影响本次请求 */ }
}
export function unauthorizedRetryExhausted(): boolean {
  return read(FAILURES_KEY) !== null;
}
export async function beginAuthorization(target: string): Promise<void> {
  const generation = ++authorizationGeneration;
  const random = new Uint8Array(32); crypto.getRandomValues(random);
  const state = base64Url(random); crypto.getRandomValues(random);
  const verifier = base64Url(random);
  const digest = await sha256Digest(new TextEncoder().encode(verifier));
  if (generation !== authorizationGeneration) return;
  write(`${PREFIX}${state}`, JSON.stringify({ verifier, target }));
  const redirectUri = `${location.origin.replace('//localhost:', '//127.0.0.1:')}${import.meta.env.BASE_URL}oauth-callback`;
  const query = new URLSearchParams({ response_type: 'code', client_id: getClientId(), redirect_uri: redirectUri, state, code_challenge: base64Url(new Uint8Array(digest)), code_challenge_method: 'S256' });
  location.assign(`/oauth2/authorize?${query.toString()}`);
}
export async function finishAuthorization(): Promise<string | null> {
  const generation = ++authorizationGeneration;
  const query = new URLSearchParams(location.search); const state = query.get('state'); const code = query.get('code');
  const oauthError = query.get('error');
  if (oauthError) {
    throw new Error(`授权未完成（${oauthError}${query.get('error_description') ? '：' + query.get('error_description') : ''}）`);
  }
  const saved = state ? read(`${PREFIX}${state}`) : null;
  if (!code || !state || !saved) return null;
  topLevelStorage()?.removeItem(`${PREFIX}${state}`);
  const { verifier, target } = JSON.parse(saved) as { verifier: string; target: string };
  const redirectUri = `${location.origin.replace('//localhost:', '//127.0.0.1:')}${import.meta.env.BASE_URL}oauth-callback`;
  const response = await fetch('/oauth2/token', { method: 'POST', credentials: 'omit', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'authorization_code', client_id: getClientId(), redirect_uri: redirectUri, code, code_verifier: verifier }).toString() });
  if (generation !== authorizationGeneration) throw new Error('授权流程已取消');
  if (!response.ok) throw new Error(`令牌交换失败（HTTP ${response.status}）`);
  const body = await response.json() as { access_token?: string; expires_in?: number };
  if (generation !== authorizationGeneration) throw new Error('授权流程已取消');
  if (!body.access_token) throw new Error('令牌交换响应缺少 access_token');
  write(TOKEN_KEY, body.access_token); write(EXPIRY_KEY, String(Date.now() + (body.expires_in ?? 3600) * 1000));
  authorizationGeneration += 1;
  // 换到令牌不等于业务服务器接受令牌；仅真实 API 成功解除围栏，防止持续 401 循环换币。
  history.replaceState(history.state, '', location.pathname);
  return typeof target === 'string' && target.startsWith('/') ? target : '/issuers';
}
