import type { MouseEvent } from 'react';

export function openBook(event: MouseEvent<HTMLAnchorElement>, source: string) {
  if (
    event.defaultPrevented ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey ||
    event.altKey ||
    event.button !== 0
  )
    return;
  event.preventDefault();
  const url = new URL(window.location.href);
  url.searchParams.set('book', source);
  const view = new URL(event.currentTarget.href).searchParams.get('view');
  if (view) url.searchParams.set('view', view);
  if (event.currentTarget.hash) url.hash = event.currentTarget.hash;
  window.history.pushState({ fromShelf: source }, '', url);
}

export function closeBook(source: string) {
  if (window.history.state?.fromShelf === source) window.history.back();
  else {
    const url = new URL(location.href);
    url.searchParams.delete('book');
    window.history.replaceState(null, '', url);
    document.getElementById(source)?.scrollIntoView({
      block: 'nearest',
      inline: 'nearest',
      behavior: 'instant',
    });
  }
}
