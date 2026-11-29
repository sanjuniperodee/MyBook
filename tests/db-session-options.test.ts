import { describe, expect, it } from "vitest";
import { sessionOptions } from "@/shared/infrastructure/db";

describe("параметры сессии Postgres пула", () => {
  it("JIT выключен по умолчанию", () => {
    expect(sessionOptions({})).toBe("-c jit=off");
  });
  it("DATABASE_JIT=on возвращает JIT", () => {
    expect(sessionOptions({ DATABASE_JIT: "on" })).toBeUndefined();
  });
  it("свой PGOPTIONS дописывается следом", () => {
    expect(sessionOptions({ PGOPTIONS: "-c statement_timeout=5000" })).toBe("-c jit=off -c statement_timeout=5000");
  });
});
