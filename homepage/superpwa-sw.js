// 예전 워드프레스 사이트의 SuperPWA가 방문자 브라우저에 남아 옛 이미지를 계속 보여준다.
// 이 파일이 그 저장분을 지우고 스스로 등록을 해제한다. 예전 방문자를 위해 지우지 말고 둘 것.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.includes('superpwa')) await caches.delete(k);
  await self.registration.unregister();
  // 옛 이미지가 떠 있는 화면은 한 번 새로 연다.
  for (const c of await self.clients.matchAll({ type: 'window' })) c.navigate(c.url).catch(() => {});
})()));
