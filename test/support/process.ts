import { spawn } from "node:child_process";
import { once } from "node:events";

/** Runs a server entry point as its own process, with only the given settings. */
export function runEntryPoint(file: string, env: Record<string, string>) {
  const child = spawn(process.execPath, [`src/server/${file}`], {
    env: { PATH: process.env.PATH, ...env },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let output = "";
  for (const stream of [child.stdout, child.stderr]) {
    stream.setEncoding("utf8");
    stream.on("data", (chunk: string) => {
      output += chunk;
    });
  }
  const closed = once(child, "close") as Promise<
    [number | null, NodeJS.Signals | null]
  >;

  return {
    child,
    output: () => output,
    async exitCode(): Promise<number | null> {
      const [code] = await closed;
      return code;
    },
  };
}
