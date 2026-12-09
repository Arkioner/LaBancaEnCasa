// Se carga dentro del service worker de la PWA: enseña los avisos push y abre la app al tocarlos.
self.addEventListener('push', event => {
  let data = {}
  try { data = event.data ? event.data.json() : {} } catch { /* aviso sin datos */ }
  event.waitUntil(self.registration.showNotification(data.title || 'La Banca En Casa', {
    body: data.body || '', icon: 'icon.svg', badge: 'icon.svg', tag: data.tag,
  }))
})
self.addEventListener('notificationclick', event => {
  event.notification.close()
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    .then(list => (list[0] ? list[0].focus() : self.clients.openWindow('./'))))
})
