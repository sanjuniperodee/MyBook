import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";

/**
 * Шлюз GOWA при старте печатает в stdout все пары из .env своей рабочей папки (fmt.Println(viper.AllSettings()) в
 * src/cmd/root.go сборки bb2e921), а PM2 пишет это в лог. Секреты поэтому — в secrets.env и в переменных окружения
 * процесса (deploy/gowa-run.sh). Тест подменяет шлюз программой, которая печатает то же, что печатал бы шлюз
 * (только .env), и проверяет, что пароль в этот вывод не попадает, но шлюзу доступен.
 */
const root = path.resolve(__dirname, "..");
const script = path.join(root, "deploy", "gowa-run.sh");
const tmp = mkdtempSync(path.join(tmpdir(), "gowa-run-"));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

const PASS = "mybooks:ТЕСТ-пароль-не-настоящий-0123";

function sandbox(name: string, envFile: string, secretsFile?: string) {
  const dir = path.join(tmp, name);
  mkdirSync(dir);
  writeFileSync(path.join(dir, ".env"), envFile);
  if (secretsFile !== undefined) writeFileSync(path.join(dir, "secrets.env"), secretsFile);
  // «Шлюз»: печатает свой .env (как fmt.Println(viper.AllSettings())) и отдельно — что получил через окружение.
  const fake = path.join(dir, "whatsapp");
  writeFileSync(fake, '#!/usr/bin/env bash\necho "CONFIG:$(cat .env)"\necho "ARGS:$*"\necho "AUTH_IN_ENV:${APP_BASIC_AUTH:-}" >&3\n');
  chmodSync(fake, 0o755);
  return dir;
}

function run(dir: string) {
  const res = spawnSync("bash", ["-c", `"${script}" 3>"${dir}/env-seen"`], { cwd: dir, env: { PATH: process.env.PATH ?? "", GOWA_BIN: "./whatsapp" }, encoding: "utf8" });
  return { ...res, seen: readFileSync(path.join(dir, "env-seen"), "utf8") };
}

describe("deploy/gowa-run.sh", () => {
  it("синтаксис bash верный", () => {
    execFileSync("bash", ["-n", script]);
  });

  it("пароль из secrets.env уходит шлюзу окружением и не попадает в печатаемый .env", () => {
    const dir = sandbox("new-layout", "APP_PORT=3020\nAPP_HOST=127.0.0.1\n", `APP_BASIC_AUTH=${PASS}\n`);
    const r = run(dir);
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("ARGS:rest");
    expect(r.stdout).toContain("APP_PORT=3020");
    expect(r.stdout).not.toContain(PASS);
    expect(r.stderr).not.toContain(PASS);
    expect(r.seen.trim()).toBe(`AUTH_IN_ENV:${PASS}`);
  });

  it("старая раскладка: пароль из .env переносится в secrets.env (права 600), из .env исчезает, значение не печатается", () => {
    const dir = sandbox("old-layout", `APP_PORT=3020\nAPP_BASIC_AUTH=${PASS}\nWHATSAPP_WEBHOOK_SECRET=вебхук-тест\n`);
    const r = run(dir);
    expect(r.status).toBe(0);
    expect(r.stdout).not.toContain(PASS);
    expect(r.stdout).not.toContain("вебхук-тест");
    expect(r.stderr).not.toContain(PASS);
    expect(r.seen.trim()).toBe(`AUTH_IN_ENV:${PASS}`);
    expect(readFileSync(path.join(dir, ".env"), "utf8")).toBe("APP_PORT=3020\n");
    expect(readFileSync(path.join(dir, "secrets.env"), "utf8")).toContain(`APP_BASIC_AUTH=${PASS}`);
    expect(statSync(path.join(dir, "secrets.env")).mode & 0o777).toBe(0o600);
    expect(statSync(path.join(dir, ".env")).mode & 0o777).toBe(0o600);
  });

  it("если ключ есть и в .env, и в secrets.env, остаётся значение из secrets.env", () => {
    const dir = sandbox("both", "APP_BASIC_AUTH=старый:пароль\n", `APP_BASIC_AUTH=${PASS}\n`);
    const r = run(dir);
    expect(r.status).toBe(0);
    expect(r.seen.trim()).toBe(`AUTH_IN_ENV:${PASS}`);
    expect(readFileSync(path.join(dir, ".env"), "utf8")).toBe("");
  });

  it("без пароля шлюз не запускается", () => {
    const dir = sandbox("no-auth", "APP_PORT=3020\n");
    const r = run(dir);
    expect(r.status).not.toBe(0);
    expect(r.stdout).not.toContain("CONFIG:");
    expect(r.stderr).toContain("APP_BASIC_AUTH");
  });
});

describe("PM2-конфиг шлюза", () => {
  it("mybook-gowa запускается через обёртку, а не напрямую", () => {
    const sidecars = path.join(tmp, "sidecars");
    mkdirSync(path.join(sidecars, "gowa"), { recursive: true });
    writeFileSync(path.join(sidecars, "gowa", "whatsapp"), "");
    const out = execFileSync(
      process.execPath,
      ["-e", 'console.log(JSON.stringify(require("./deploy/ecosystem.config.cjs").apps.find((a) => a.name === "mybook-gowa")))'],
      { cwd: root, env: { NODE_ENV: "test", PATH: process.env.PATH ?? "", MYBOOK_SIDECARS_DIR: sidecars }, encoding: "utf8" },
    );
    const app = JSON.parse(out) as { script: string; interpreter: string; cwd: string; args?: string };
    expect(app.script).toBe(script);
    expect(app.interpreter).toBe("bash");
    expect(app.cwd).toBe(path.join(sidecars, "gowa"));
    expect(app.args).toBeUndefined();
  });
});
