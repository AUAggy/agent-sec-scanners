import { readFileSync } from "node:fs";

/** Single source of truth: the package's published version. */
export const VERSION: string = JSON.parse(
  readFileSync(new URL("../package.json", import.meta.url), "utf-8")
).version;
