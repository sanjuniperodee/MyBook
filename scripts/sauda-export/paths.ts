import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";

/** `~/…` → абсолютный путь. */
export const expand = (p: string) => path.resolve(p.replace(/^~(?=$|\/)/, os.homedir()));

/** Папка внутри git-репозитория (есть .git выше по пути) — туда файлы с персональными данными класть нельзя. */
export const insideGit = (dir: string): boolean => {
  for (let d = dir; ; d = path.dirname(d)) {
    if (existsSync(path.join(d, ".git"))) return true;
    if (path.dirname(d) === d) return false;
  }
};
