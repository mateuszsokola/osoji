import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { HOME } from "./config.ts";

export const dataFile = (name: string) => path.join(process.env.DATA_DIR || path.join(HOME, "data"), name);

export function writeData(name: string, value: unknown) {
  const file = dataFile(name);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(`${file}.${process.pid}.tmp`, JSON.stringify(value), { mode: 0o600 });
  renameSync(`${file}.${process.pid}.tmp`, file);
}

export const readData = <T>(name: string): T | undefined => (existsSync(dataFile(name)) ? JSON.parse(readFileSync(dataFile(name), "utf8")) : undefined);
