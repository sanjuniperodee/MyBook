import { describe, expect, it } from "vitest";
import { crmHelpPrompt, normalizeCrmHelp } from "@/modules/assistant/domain";
import { DEAL_SORTS } from "@/modules/reporting/ui/dealSort";
import { MANAGER_LISTS } from "@/modules/reporting/ui/managerLists";

// Помощник сотрудника в ⌘K: ответ и ссылки только на страницы, которые сотрудник видит.
describe("помощник в ⌘K", () => {
  const pages = [
    { href: "/admin/deals", label: "Сделки", keywords: "воронка" },
    { href: "/admin/settings?tab=crm", label: "Работа отдела" },
  ];

  it("ссылки — только на присланные страницы (с параметрами) и карточки сделок; чужие адреса — мимо", () => {
    const r = normalizeCrmHelp(
      {
        answer: "  Откройте сделки без задачи  у Индиры. ",
        links: [
          { label: "Без задачи у Индиры", href: "/admin/deals?task=none&a=11111111-1111-1111-1111-111111111111" },
          { label: "Чужой сайт", href: "https://evil.example/admin" },
          { label: "Нет доступа", href: "/admin/finance" },
          { label: "Сделка", href: "/admin/deals/0187c282-e39f-4f5c-beed-474becb168ba" },
          { label: "Протокол", href: "/admin//evil.example" },
        ],
      },
      pages,
    );
    expect(r).toEqual({
      answer: "Откройте сделки без задачи у Индиры.",
      links: [
        { label: "Без задачи у Индиры", href: "/admin/deals?task=none&a=11111111-1111-1111-1111-111111111111" },
        { label: "Сделка", href: "/admin/deals/0187c282-e39f-4f5c-beed-474becb168ba" },
      ],
    });
    expect(normalizeCrmHelp({ answer: "", links: [] }, pages)).toBeNull();
    expect(normalizeCrmHelp("мусор", pages)).toBeNull();
  });

  it("в инструкции — страницы, параметры сделок, сотрудники и этапы", () => {
    const p = crmHelpPrompt({ pages, staff: [{ id: "u1", name: "Индира" }], stages: [{ id: "s1", name: "НДЗ" }], filters: { sorts: DEAL_SORTS, lists: MANAGER_LISTS }, today: "2026-11-30" });
    expect(p).toContain("- Сделки: /admin/deals (воронка)");
    expect(p).toContain("task=none");
    expect(p).toContain("msg (по последнему сообщению)");
    expect(p).toContain("Индира — u1");
    expect(p).toContain("НДЗ — s1");
    expect(p).toContain("ничего не меняешь");
  });
});
