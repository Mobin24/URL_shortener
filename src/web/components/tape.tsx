import type { CSSProperties } from "react";

type Props = { code: string; faded?: boolean; feeding?: boolean };

/** A short code as a strip of label tape. It feeds out one letter at a time. */
export function Tape({ code, faded = false, feeding = false }: Props) {
  const style = { "--letters": code.length } as CSSProperties;
  return (
    <span className={feeding ? "tape-slot feeding" : "tape-slot"} style={style}>
      <span className={faded ? "tape faded" : "tape"}>{code}</span>
    </span>
  );
}
