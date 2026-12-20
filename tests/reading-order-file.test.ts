import { beforeEach, describe, expect, it, vi } from "vitest";
import { PrintLayoutChangedError } from "@/modules/production/application/PrintFilesService";

const a = vi.hoisted(() => ({ access: vi.fn(), key: vi.fn(), download: vi.fn() }));
vi.mock("@/server/api", async (orig) => ({ ...(await orig<typeof import("@/server/api")>()), apiUser: async () => ({ id: "owner" }) }));
vi.mock("@/server/access", () => ({ getStaff: async () => null }));
vi.mock("@/modules/ordering/domain", async (orig) => ({ ...(await orig<typeof import("@/modules/ordering/domain")>()), canDownloadFile: a.access }));
vi.mock("@/server/range-file", () => ({ serveStorageFile: a.download }));
vi.mock("@/server/container", () => ({ container: () => ({
  ordering: { queries: { orderDetails: async () => ({ id: orderId, plan: "electronic", number: 24 }) } },
  printFiles: { fileKey: a.key },
}) }));
vi.mock("@/server/order-layout", () => ({ orderLayout: async () => ({ approval: { required: true }, current: { fingerprint: "requested" } }), printJob: () => ({ bookId: "book" }) }));
import { GET } from "@/server/site-handlers/orders/file";
import { runWithLocale } from "@/shared/infrastructure/http/locale";

const orderId = "aaaa1111-1111-4111-8111-111111111111";
const call = (qs = "") => runWithLocale("ru", () => GET(new Request(`https://local.invalid/orders/${orderId}/files/reading${qs}`), { params: Promise.resolve({ id: orderId, kind: "reading" }) }));

describe("читательский PDF: файл и подготовка используют одну проверку версии", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    a.access.mockReturnValue("owner");
    a.key.mockResolvedValue("verified-reading");
    a.download.mockResolvedValue(new Response("synthetic PDF"));
  });
  it.each(["", "?prepare=1"])("не отдаёт PDF, если версия изменилась: %s", async (qs) => {
    a.key.mockRejectedValueOnce(new PrintLayoutChangedError("requested", "new"));
    const res = await call(qs);
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe("readingVersionChanged");
    expect(a.download).not.toHaveBeenCalled();
  });
  it("на подготовке не скачивает, а в обычном запросе использует уже проверенный ключ", async () => {
    expect((await call("?prepare=1")).status).toBe(204);
    expect(a.download).not.toHaveBeenCalled();
    expect(await (await call()).text()).toBe("synthetic PDF");
    expect(a.key).toHaveBeenCalledTimes(2);
    expect(a.key).toHaveBeenCalledWith({ bookId: "book" }, "reading", { force: false, fingerprint: "requested" });
    expect(a.download.mock.calls[0][0]).toBe("verified-reading");
  });
  it("проверка прав осталась перед подготовкой и скачиванием", async () => {
    a.access.mockReturnValue("notFound");
    expect((await call()).status).toBe(404);
    expect(a.key).not.toHaveBeenCalled();
    expect(a.download).not.toHaveBeenCalled();
  });
});
