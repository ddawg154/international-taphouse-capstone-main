function trackITAP(event, target) {
  fetch('/api/clicks', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({event, target}),
    keepalive: true
  }).catch(() => {});
}
document.addEventListener('click', e => {
  const item = e.target.closest('[data-track-event][data-track-target]');
  if (item) trackITAP(item.dataset.trackEvent, item.dataset.trackTarget);
});
