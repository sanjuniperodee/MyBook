import { z } from "zod";
import { uuid } from "@/server/input";
import { assertStaff, audit } from "@/server/access";
import { AccessError } from "@/modules/access";
import { IdentityError } from "@/modules/identity";
import { container } from "@/server/container";
import { staffActionError } from "@/server/errors";

export interface TeamState {
  error?: string;
  ok?: string;
}


const extensionSchema = z
  .string()
  .trim()
  .max(10)
  .regex(/^\d*$/, "Внутренний номер — только цифры")
  .transform((v) => v || null);

/** Нарушение правил доступа и ошибка аккаунта — текстом для руководителя, остальное пробрасываем. */
async function run<T>(fn: () => Promise<T>): Promise<{ ok: true; value: T } | { ok: false; error: string }> {
  try {
    return { ok: true, value: await fn() };
  } catch (err) {
    const error = staffActionError(err, AccessError, IdentityError);
    if (error === null) throw err;
    return { ok: false, error };
  }
}

const team = () => container().access.team;

export async function createStaffAction(_: TeamState, form: FormData): Promise<TeamState> {
  const staff = await assertStaff("team.manage");
  const parsed = z
    .object({
      email: z.string().trim().toLowerCase().email("Проверьте адрес почты").max(200),
      name: z.string().trim().max(100).default(""),
      password: z.string().max(200).default(""),
      roleId: z.string().uuid("Выберите роль"),
      extension: extensionSchema.default(""),
    })
    .safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const r = await run(() => team().add(staff.context, parsed.data));
  if (!r.ok) return { error: r.error };
  return { ok: r.value };
}

export async function setStaffRoleAction(userId: string, roleId: string) {
  const staff = await assertStaff("team.manage");
  await team().changeRole(staff.context, uuid.parse(userId), uuid.parse(roleId));
}

export async function setStaffExtensionAction(userId: string, extension: string) {
  const staff = await assertStaff("team.manage");
  await team().setExtension(staff.context, uuid.parse(userId), extensionSchema.parse(extension));
}

/** Телефон сотрудника (WhatsApp): на него уходят личные напоминания о задачах. Пусто — убрать. */
export async function setStaffPhoneAction(userId: string, phone: string): Promise<{ ok: boolean; message: string }> {
  await assertStaff("team.manage");
  const id = uuid.parse(userId);
  const members = await container().access.queries.team();
  if (!members.some((m) => m.user.id === id)) return { ok: false, message: "Сотрудник не найден" };
  const digits = phone.replace(/\D/g, "");
  if (digits && digits.length < 10) return { ok: false, message: "Проверьте номер: нужно не меньше 10 цифр" };
  const account = await container().identity.accounts.account(id);
  if (!account) return { ok: false, message: "Аккаунт не найден" };
  await container().identity.accounts.updateProfile(id, account.name, digits ? `+${digits}` : null);
  return { ok: true, message: digits ? "Телефон сохранён" : "Телефон убран" };
}

export async function setStaffDisabledAction(userId: string, disabled: boolean) {
  const staff = await assertStaff("team.manage");
  await team().setDisabled(staff.context, uuid.parse(userId), disabled);
}

/** Забрать доступ к CRM: аккаунт становится обычным клиентским. */
export async function revokeStaffAction(userId: string) {
  const staff = await assertStaff("team.manage");
  await team().revoke(staff.context, uuid.parse(userId));
}

export async function resetStaffPasswordAction(userId: string): Promise<{ ok: boolean; message: string }> {
  const staff = await assertStaff("team.manage");
  const r = await run(() => team().resetPassword(staff.context, uuid.parse(userId)));
  return r.ok ? { ok: true, message: r.value } : { ok: false, message: r.error };
}

// ─── роли ────────────────────────────────────────────────────────────────────

export async function saveRoleAction(_: TeamState, form: FormData): Promise<TeamState> {
  const staff = await assertStaff("team.manage");
  const parsed = z
    .object({
      id: uuid.optional().or(z.literal("")),
      name: z.string().trim().min(2, "Название роли — хотя бы 2 символа").max(60),
      scope: z.enum(["all", "own"]),
    })
    .safeParse({ id: form.get("id") ?? "", name: form.get("name"), scope: form.get("scope") });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  // Воронки роли: «все» — null; «выбранные» — только существующие воронки, хотя бы одна. Формы без поля — не меняем.
  let pipelines: string[] | null | undefined;
  const mode = form.get("pipelinesMode");
  if (mode === "all") pipelines = null;
  else if (mode === "some") {
    const known = new Set((await container().sales.queries.listPipelines()).map((p) => p.id));
    pipelines = [...new Set(form.getAll("pipelines").map(String))].filter((id) => known.has(id));
    if (!pipelines.length) return { error: "Отметьте хотя бы одну воронку или выберите «Все воронки»" };
  }
  const r = await run(() => container().access.roles.save(staff.context, staff.user.crmRoleId, { id: parsed.data.id || undefined, name: parsed.data.name, scope: parsed.data.scope, permissions: form.getAll("permissions").map(String), pipelines }));
  if (!r.ok) return { error: r.error };
  return { ok: "Роль сохранена" };
}

export async function deleteRoleAction(roleId: string) {
  const staff = await assertStaff("team.manage");
  await container().access.roles.delete(staff.context, uuid.parse(roleId));
}

/** План продаж сотрудника на месяц. */
export async function savePlanAction(userId: string, month: string, amount: number, deals: number) {
  const staff = await assertStaff("team.manage");
  const id = uuid.parse(userId);
  const m = z.string().regex(/^\d{4}-\d{2}$/).parse(month);
  const a = z.number().int().min(0).max(1_000_000_000).parse(amount);
  const d = z.number().int().min(0).max(100_000).parse(deals);
  await container().sales.plans.save(id, m, a, d);
  await audit(staff, "plan.update", "user", id, { month: m, amount: a, deals: d });
}
