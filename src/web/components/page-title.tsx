import type { ReactNode } from "react";
import { useEffect, useRef } from "react";

let firstPage = true;

/** Names the tab, and moves focus to the new page after a navigation. */
export function PageTitle({
  title,
  className,
  focusKey,
  children,
}: {
  title: string;
  className?: string;
  /** Changing this moves the focus here, for when its own element is gone. */
  focusKey?: unknown;
  children?: ReactNode;
}) {
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    document.title = `${title} on ${window.location.host}`;
  }, [title]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: see focusKey
  useEffect(() => {
    if (!firstPage) heading.current?.focus();
    firstPage = false;
  }, [focusKey]);

  return (
    <h1 ref={heading} tabIndex={-1} className={className}>
      {children ?? title}
    </h1>
  );
}
