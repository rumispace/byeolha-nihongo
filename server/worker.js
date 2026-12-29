/* 별하 일본어 — 매일 미션 알림 서버 (Cloudflare Workers, 무료 범위)
 *
 * 저장하는 것: 알림 주소(endpoint), 울릴 시각, 시간대, 마지막 학습일, 마지막 발송일. 이름·연락처는 받지 않는다.
 * 보내는 것: 내용 없는 신호. 알림 글은 기기 안에서 만든다(sw.js).
 * 10분마다 깨어나, 정한 시각이 지났고 오늘 아직 학습하지 않은 기기에만 하루 한 번 보낸다.
 *
 * 필요한 설정: KV 바인딩 SUBS, 비밀값 VAPID_JWK(개인 열쇠), 변수 SITE
 */
const HOSTS = [/^fcm\.googleapis\.com$/, /\.push\.apple\.com$/, /\.push\.services\.mozilla\.com$/, /^push\.services\.mozilla\.com$/, /\.notify\.windows\.com$/];
const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const text = s => new TextEncoder().encode(s);
const idOf = async e => 's:' + b64(await crypto.subtle.digest('SHA-256', text(e)));
const isDay = d => typeof d === 'string' && /^\d{4}-\d\d-\d\d$/.test(d);

function localNow(tz, now) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now).map(x => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, min: +p.hour * 60 + +p.minute };
}
const daysApart = (a, b) => (Date.parse(b) - Date.parse(a)) / 864e5;

export function due(m, now) {
  const t = localNow(m.z, now);
  if (m.d === t.day || m.n === t.day) return null;                    // 오늘 했거나 이미 보냈다
  if (t.min < m.h * 60 || t.min >= m.h * 60 + 120) return null;       // 정한 시각부터 두 시간 안에만
  if (daysApart(m.a, t.day) > 14) return null;                        // 2주 넘게 열지 않은 사람은 그만 부른다
  return t.day;
}

async function vapid(endpoint, env, cache) {
  const aud = new URL(endpoint).origin;
  if (!cache[aud]) {
    const jwk = JSON.parse(env.VAPID_JWK);
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
    const body = b64(text(JSON.stringify({ typ: 'JWT', alg: 'ES256' }))) + '.' + b64(text(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 43200, sub: env.SITE + '/byeolha-nihongo/' })));
    const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, text(body));
    const raw = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
    cache[aud] = `vapid t=${body}.${b64(sig)}, k=${b64(Uint8Array.from([4, ...raw(jwk.x), ...raw(jwk.y)]))}`;
  }
  return cache[aud];
}

export async function send(endpoint, env, cache = {}) {
  const r = await fetch(endpoint, { method: 'POST', headers: { Authorization: await vapid(endpoint, env, cache), TTL: '7200', Urgency: 'normal' } });
  await r.body?.cancel();
  return r.status;
}

export default {
  async fetch(req, env) {
    const origin = req.headers.get('Origin') || '';
    const cors = { 'Access-Control-Allow-Origin': env.SITE, Vary: 'Origin' };
    const out = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
    if (req.method !== 'POST') return out({ ok: true });
    if (origin !== env.SITE) return out({ error: 'origin' }, 403);
    let b;
    try { const s = await req.text(); if (s.length > 2000) throw 0; b = JSON.parse(s); } catch { return out({ error: 'body' }, 400); }
    let u;
    try { u = new URL(b.endpoint); } catch { return out({ error: 'endpoint' }, 400); }
    if (u.protocol !== 'https:' || b.endpoint.length > 700 || !HOSTS.some(h => h.test(u.hostname))) return out({ error: 'endpoint' }, 400);
    const id = await idOf(b.endpoint), path = new URL(req.url).pathname;

    if (path === '/off') { await env.SUBS.delete(id); return out({ ok: true }); }
    if (path === '/sub') {
      if (!Number.isInteger(b.hour) || b.hour < 0 || b.hour > 23) return out({ error: 'hour' }, 400);
      let t;
      try { t = localNow(b.tz, new Date()); } catch { return out({ error: 'tz' }, 400); }
      const old = (await env.SUBS.getWithMetadata(id)).metadata || {};
      // 시각이 이미 지난 뒤에 켰으면 오늘은 건너뛴다. 켜자마자 울리면 놀란다
      const n = old.h === b.hour ? old.n : t.min >= b.hour * 60 ? t.day : undefined;
      await env.SUBS.put(id, '', { metadata: { e: b.endpoint, h: b.hour, z: b.tz, d: isDay(b.done) ? b.done : undefined, n, a: t.day } });
      return out({ ok: true });
    }
    return out({ error: 'path' }, 404);
  },

  async scheduled(event, env) {
    const now = new Date(event.scheduledTime), cache = {}, jobs = [];
    let cursor;
    do {
      const page = await env.SUBS.list({ prefix: 's:', cursor });
      for (const k of page.keys) {
        const day = k.metadata && due(k.metadata, now);
        if (day && jobs.length < 40) jobs.push([k, day]);              // 무료 범위는 한 번에 바깥 요청 50개까지. 남은 것은 10분 뒤에
      }
      cursor = page.list_complete ? null : page.cursor;
    } while (cursor);
    await Promise.all(jobs.map(async ([k, day]) => {
      const s = await send(k.metadata.e, env, cache).catch(() => 0);
      if (s === 404 || s === 410) return env.SUBS.delete(k.name);      // 앱을 지웠거나 알림을 끈 기기
      if (s >= 200 && s < 300) return env.SUBS.put(k.name, '', { metadata: { ...k.metadata, n: day } });
      console.log('발송 실패', s);
    }));
  },
};
