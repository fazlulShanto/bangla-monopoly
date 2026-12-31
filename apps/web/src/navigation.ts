export function isSkybreakPage(location: Pick<Location, 'pathname'>): boolean {
  return location.pathname.replace(/\/+$/, '') === '/games/skybreak';
}

export function isAfterglowPage(location: Pick<Location, 'pathname'>): boolean {
  return location.pathname.replace(/\/+$/, '') === '/games/afterglow';
}

export function isTycoonPage(location: Pick<Location, 'pathname' | 'search'>): boolean {
  const pathname = location.pathname.replace(/\/+$/, '') || '/';
  return pathname === '/games/deshi-tycoon'
    || (pathname === '/' && new URLSearchParams(location.search).has('room'));
}

export function isUnoPage(location: Pick<Location, 'pathname'>): boolean {
  return location.pathname.replace(/\/+$/, '') === '/games/uno';
}

export function isBreakerPage(location: Pick<Location, 'pathname'>): boolean {
  return location.pathname.replace(/\/+$/, '') === '/games/brick-breaker';
}
