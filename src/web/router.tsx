import type { MouseEvent, ReactNode } from "react";
import { useSyncExternalStore } from "react";

const BASE = "/app";

function subscribe(onChange: () => void) {
  window.addEventListener("popstate", onChange);
  return () => window.removeEventListener("popstate", onChange);
}

/** The current path below /app, such as "/links/12". */
export const usePath = () =>
  useSyncExternalStore(
    subscribe,
    () => window.location.pathname.slice(BASE.length) || "/",
  );

export function navigate(path: string, { replace = false } = {}) {
  window.history[replace ? "replaceState" : "pushState"](null, "", BASE + path);
  window.dispatchEvent(new PopStateEvent("popstate"));
  window.scrollTo(0, 0);
}

type Props = { to: string; className?: string; children: ReactNode };

export function PageLink({ to, className, children }: Props) {
  function open(event: MouseEvent) {
    // Leave new tabs and downloads to the browser.
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return;
    }
    event.preventDefault();
    navigate(to);
  }
  return (
    <a href={BASE + to} className={className} onClick={open}>
      {children}
    </a>
  );
}
