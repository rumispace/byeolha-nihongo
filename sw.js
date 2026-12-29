/* 오프라인에서도 열리게 한다.
 * - 화면·내용 파일: 항상 서버에 새것이 있는지 확인하고(브라우저 임시 저장을 믿지 않는다), 인터넷이 없을 때만 저장본을 쓴다.
 *   깃허브 페이지는 파일을 10분간 예전 것으로 내줄 수 있어서, 확인 없이 받으면 새 단원이 늦게 보인다.
 * - 음성 파일: 이름이 내용에 따라 정해지므로 한 번 받으면 바뀌지 않는다. 저장본을 먼저 쓴다. */
const CACHE = 'bn-v19';
const FILES = ['./', 'index.html', 'style.css', 'ver.js', 'data.js', 'course.js', 'vocab.js', 'app.js', 'scenes.js', 'game.js', 'audio/index.js', 'push-config.js', ...['ok1', 'ok2', 'ok3', 'ok4', 'pop', 'no', 'door', 'win'].map(k => `sfx/${k}.mp3`), 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE)
    .then(c => Promise.all(FILES.map(f => fetch(f, { cache: 'no-cache' }).then(r => c.put(f, r)))))
    .then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE && k !== 'bn-note').map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  if (url.pathname.endsWith('version.json')) return;            // 최신 번호 확인은 늘 서버에 직접
  const keep = r => { if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); } return r; };
  if (url.pathname.endsWith('.mp3') && !url.pathname.includes('/sfx/')) {
    e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request).then(keep)));
    return;
  }
  e.respondWith(
    fetch(e.request.url, { cache: 'no-cache' }).then(keep)
      .catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});

/* ───────── 매일 미션 알림 ─────────
 * 서버는 내용 없이 깨우기만 한다. 글은 앱이 적어 둔 메모(bn-note)로 여기서 만든다.
 * 아이폰은 신호를 받고 알림을 띄우지 않으면 구독이 끊기므로, 무슨 일이 있어도 하나는 띄운다. */
const ymd = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
async function missionText() {
  let n = {};
  try { const r = await (await caches.open('bn-note')).match('note.json'); if (r) n = await r.json(); } catch (e) { /* 기본 문구로 */ }
  const now = new Date(), y = new Date(now); y.setDate(y.getDate() - 1);
  const body = n.what ? `${n.what}. 6분이면 끝나요!` : '6분이면 끝나요. 같이 해요!';
  if (n.last === ymd(now)) return ['오늘 미션은 이미 완료!', '내일 또 만나요.'];
  if (n.last === ymd(y) && n.streak > 1) return [[`연속 ${n.streak}일! 오늘도 이어 갈까요?`, `오늘 하면 연속 ${n.streak + 1}일째예요`][now.getDate() % 2], body];
  return [['오늘의 일본어 미션이 도착했어요', '손님보다 먼저, 오늘의 한마디!', '일본어 한 줄, 지금 어때요?'][now.getDate() % 3], body];
}
self.addEventListener('push', e => {
  e.waitUntil(missionText().then(([title, body]) => self.registration.showNotification(title, { body, icon: 'icon-192.png', badge: 'icon-192.png', tag: 'mission', lang: 'ko' })));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(ws => ws.length ? ws[0].focus() : self.clients.openWindow('./')));
});
