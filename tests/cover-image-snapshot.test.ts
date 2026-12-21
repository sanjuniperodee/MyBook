import { beforeEach, describe, expect, it, vi } from "vitest";
import { fixtureBook } from "./fixtures/books";

const ports = vi.hoisted(() => ({ getFile: vi.fn(), putFile: vi.fn(), bundle: vi.fn(), render: vi.fn() }));
vi.mock("@/shared/infrastructure/storage", () => ({ getFile: ports.getFile, putFile: ports.putFile }));
vi.mock("@/server/container", () => ({ container: () => ({ authoring: { queries: { bundle: ports.bundle } } }) }));
vi.mock("@/modules/production", () => ({ renderCoverSpreadPreview: ports.render, renderCoverPreview: ports.render, renderCoverBackPreview: ports.render }));
import { coverImage } from "@/server/cover-image";

const spread = { side: "spread", pages: 24 } as const;
const fixture = fixtureBook("gallery", "a5", "ru").bundle;
beforeEach(() => { vi.resetAllMocks(); ports.getFile.mockRejectedValue(new Error("cold cache")); });

describe("print spread cache snapshots", () => {
  it("does not render, cache or send a newer snapshot under an earlier ETag", async () => {
    ports.bundle.mockResolvedValue({ ...fixture, book: { ...fixture.book, photoFrames: { "cover:0": { zoom: 2.15, x: .85, y: .1 } } } });
    expect(await coverImage(fixture.book, 900, spread)).toBeNull();
    expect(ports.render).not.toHaveBeenCalled();
    expect(ports.putFile).not.toHaveBeenCalled();
  });

  it("still serves already-validated bytes without reading the bundle", async () => {
    const bytes = Buffer.from("fixture");
    ports.getFile.mockResolvedValue(bytes);
    expect(await coverImage(fixture.book, 900, spread)).toBe(bytes);
    expect(ports.bundle).not.toHaveBeenCalled();
  });

  it("writes the raster under the same version it renders and reads", async () => {
    const sharp = (await import("sharp")).default;
    const png = await sharp({ create: { width: 3, height: 5, channels: 3, background: "#538467" } }).png().toBuffer();
    ports.bundle.mockResolvedValue(fixture);
    ports.render.mockResolvedValue({ data: png.toString("base64") });
    ports.putFile.mockResolvedValue(undefined);
    const bytes = await coverImage(fixture.book, 900, spread);
    expect(ports.render).toHaveBeenCalledWith(fixture, 24, 900);
    expect(bytes).not.toBeNull();
    expect(await sharp(bytes!).metadata()).toMatchObject({ width: 3, height: 5, format: "webp" });
    expect(ports.putFile).toHaveBeenCalledWith(ports.getFile.mock.calls[0][0], bytes);
  });
});
