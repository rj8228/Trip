// Which GitHub repo holds the trips. On GitHub Pages this is worked out from the URL
// (rj8228.github.io/trip -> rj8228/trip), so you normally don't need to change it.
window.TRIP_CONFIG = {
  owner: 'rj8228',
  repo: 'trip',
  branch: 'main',
  // How often the results page checks for Claude's answer (ms).
  pollEveryMs: 30000,
};

(function detectRepo() {
  const host = location.hostname;
  if (host.endsWith('.github.io')) {
    TRIP_CONFIG.owner = host.split('.')[0];
    const first = location.pathname.split('/').filter(Boolean)[0];
    if (first && !first.endsWith('.html')) TRIP_CONFIG.repo = first;
    else TRIP_CONFIG.repo = host; // user site repo, e.g. rj8228.github.io
  }
})();
