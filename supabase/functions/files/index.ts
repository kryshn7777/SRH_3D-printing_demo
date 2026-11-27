// Edge function "files": stores students' 3D models and estimate screenshots on BST-Cloud
// (SRH's Nextcloud) over WebDAV, encrypted (see crypto.ts). Browsers cannot call BST-Cloud
// directly, and the BST-Cloud password must never reach a browser or the lab PC.
//
// Who may upload or read is decided in SQL (public.reserve_upload / release_upload / can_read_file),
// called with the CALLER's JWT, so auth.uid() is the real user. No service_role key is needed.
//
//   POST /files?kind=models|estimates&name=<file name>   body = raw bytes  -> { path }
//   GET  /files?kind=models|estimates&path=<path>                         -> the bytes
//
// Secrets (Edge Functions > Secrets):
//   NEXTCLOUD_DAV_ROOT      share link: https://cloud.bstsrhberlin.com/public.php/dav/files/<share-token>
//                           app password fallback: https://cloud.bstsrhberlin.com/remote.php/dav/files/<user>/3d-printing
//   NEXTCLOUD_DAV_USER      share link: "anonymous" | fallback: the Nextcloud user name
//   NEXTCLOUD_DAV_PASSWORD  share link password | fallback: the app password
//   FILES_ENCRYPTION_KEY    32 random bytes, base64. Losing it makes every stored file unreadable.
//   ALLOWED_ORIGINS         optional, e.g. "https://kryshn7777.github.io,http://localhost:5173"
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { decrypt, encrypt, importKey } from './crypto.ts';

const url = Deno.env.get('SUPABASE_URL')!;
const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
const davRoot = (Deno.env.get('NEXTCLOUD_DAV_ROOT') ?? '').replace(/\/+$/, '');
const davUser = Deno.env.get('NEXTCLOUD_DAV_USER') ?? '';
const davPassword = Deno.env.get('NEXTCLOUD_DAV_PASSWORD') ?? '';
const allowedOrigins = (Deno.env.get('ALLOWED_ORIGINS') ?? '').split(',').map((s) => s.trim()).filter(Boolean);

const LIMITS = { models: 52428800, estimates: 5242880 } as const; // same as public.reserve_upload
type Kind = keyof typeof LIMITS;
const PATH_RE = /^[0-9a-f-]{36}\/[A-Za-z0-9._-]{1,140}$/;
const NOT_FOUND = { error: 'File not found.' };
const LOGIN_AGAIN = { error: 'Please log in again.' };

function cors(req: Request): Record<string, string> {
  const origin = req.headers.get('origin') ?? '';
  const allow = allowedOrigins.length === 0 ? '*' : allowedOrigins.includes(origin) ? origin : allowedOrigins[0];
  return {
    'Access-Control-Allow-Origin': allow,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    Vary: 'Origin',
  };
}

const json = (req: Request, status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors(req), 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });

const davUrl = (...parts: string[]) => [davRoot, ...parts.map(encodeURIComponent)].join('/');
const davHeaders = () => ({ Authorization: 'Basic ' + btoa(`${davUser}:${davPassword}`) });

async function mkcol(target: string) {
  const res = await fetch(target, { method: 'MKCOL', headers: davHeaders() });
  await res.body?.cancel();
  if (res.status !== 201 && res.status !== 405) throw new Error(`MKCOL ${res.status}`); // 405 = exists
}

// SQL rule errors -> HTTP. Messages come from public.reserve_upload and are safe to show.
function sqlError(req: Request, error: { code?: string; message?: string } | null, status: number) {
  if (status === 401) return json(req, 401, LOGIN_AGAIN);
  const msg = error?.message ?? '';
  if (error?.code === '42501') return json(req, 403, { error: msg });
  if (error?.code === 'P0429') return json(req, 429, { error: msg });
  if (error?.code === '22023') return json(req, msg === 'File is too large.' ? 413 : 400, { error: msg });
  console.error('files: rpc failed', error?.code, msg);
  return json(req, 502, { error: 'Upload failed. Please try again.' });
}

async function upload(req: Request, db: SupabaseClient, key: CryptoKey, kind: Kind, name: string) {
  const tooLarge = { error: 'File is too large.' };
  if (Number(req.headers.get('content-length') ?? '0') > LIMITS[kind]) return json(req, 413, tooLarge);
  // ponytail: whole file in memory (<= 50 MB); stream it if the function's memory limit is hit
  const body = new Uint8Array(await req.arrayBuffer());
  if (body.length > LIMITS[kind]) return json(req, 413, tooLarge);

  const { data: path, error, status } = await db.rpc('reserve_upload', {
    p_kind: kind, p_file_name: name.slice(0, 200), p_size: body.length,
  });
  if (error || typeof path !== 'string') return sqlError(req, error, status);

  try {
    const parts = path.split('/');
    const sealed = await encrypt(key, body);
    await mkcol(davUrl(kind));
    await mkcol(davUrl(kind, parts[0]));
    const res = await fetch(davUrl(kind, ...parts), {
      method: 'PUT',
      headers: { ...davHeaders(), 'Content-Type': 'application/octet-stream' },
      body: sealed,
    });
    await res.body?.cancel();
    if (res.status !== 201 && res.status !== 204) throw new Error(`PUT ${res.status}`);
    // Only a confirmed (stored) file counts as uploaded; the path is returned only after this.
    const { error: confirmError } = await db.rpc('confirm_upload', { p_path: path });
    if (confirmError) throw new Error(`confirm_upload ${confirmError.code}`);
    return json(req, 200, { path });
  } catch (e) {
    console.error('files: upload failed', e instanceof Error ? e.message : e);
    await db.rpc('release_upload', { p_path: path });
    return json(req, 502, { error: 'Upload failed. Please try again.' });
  }
}

async function download(req: Request, db: SupabaseClient, key: CryptoKey, kind: Kind, path: string) {
  if (!PATH_RE.test(path)) return json(req, 404, NOT_FOUND);
  const { data: allowed, status } = await db.rpc('can_read_file', { p_kind: kind, p_path: path });
  if (status === 401) return json(req, 401, LOGIN_AGAIN);
  if (allowed !== true) return json(req, 404, NOT_FOUND); // not yours = not found

  const res = await fetch(davUrl(kind, ...path.split('/')), { headers: davHeaders() });
  if (!res.ok) {
    await res.body?.cancel();
    if (res.status === 404) return json(req, 404, NOT_FOUND);
    console.error('files: GET', res.status);
    return json(req, 502, { error: 'Download failed. Please try again.' });
  }
  let plain: Uint8Array;
  try {
    plain = await decrypt(key, new Uint8Array(await res.arrayBuffer()));
  } catch {
    console.error('files: decrypt failed', path);
    return json(req, 502, { error: 'Download failed. Please try again.' });
  }
  return new Response(plain, {
    status: 200,
    headers: {
      ...cors(req),
      'Content-Type': 'application/octet-stream',
      'Content-Disposition': `attachment; filename="${path.split('/').pop()}"`,
      'Cache-Control': 'no-store',
    },
  });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(req) });
  if (req.method !== 'GET' && req.method !== 'POST') return json(req, 405, { error: 'Method not allowed.' });

  const auth = req.headers.get('authorization') ?? '';
  if (!auth.startsWith('Bearer ')) return json(req, 401, LOGIN_AGAIN);

  const q = new URL(req.url).searchParams;
  const kind = q.get('kind');
  if (kind !== 'models' && kind !== 'estimates') return json(req, 400, { error: 'Invalid request.' });

  // Refuse before anything is stored if storage or the key is not set up: never store plaintext.
  let key: CryptoKey;
  try {
    if (!davRoot) throw new Error('NEXTCLOUD_DAV_ROOT missing');
    key = await importKey(Deno.env.get('FILES_ENCRYPTION_KEY') ?? '');
  } catch (e) {
    console.error('files: not configured', e instanceof Error ? e.message : e);
    return json(req, 500, { error: 'Storage is not configured.' });
  }

  const db = createClient(url, anonKey, {
    global: { headers: { Authorization: auth } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return req.method === 'POST'
    ? upload(req, db, key, kind, q.get('name') ?? '')
    : download(req, db, key, kind, q.get('path') ?? '');
});
