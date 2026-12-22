import { describe, expect, it, vi } from "vitest";
import sharp from "sharp";
import { validateSticker, stickerRequest } from "@/modules/messaging/infrastructure/chatStickers";
import { GowaClient } from "@/modules/messaging/infrastructure/gowa";
import { whatsappTransport } from "@/modules/messaging/infrastructure/adapters";
import { inbound, setup } from "./doubles/botHarness";

const staticWebp = () => sharp({ create: { width: 64, height: 64, channels: 3, background: "orange" } }).webp().toBuffer();
async function animated(side: number) {
  const pixels = Buffer.alloc(side * side * 3 * 2);
  pixels.fill(250, 0, pixels.length / 2);
  return sharp(pixels, { raw: { width: side, height: side * 2, channels: 3, pageHeight: side } }).webp({ delay: [100, 100], loop: 0 }).toBuffer();
}

describe("native sticker send (synthetic only)", () => {
  it("valid static and animated WebP; no renamed files, broken RIFF, excessive dimensions or bytes", async () => {
    await expect(validateSticker(await staticWebp())).resolves.toBeUndefined();
    await expect(validateSticker(await animated(512))).resolves.toBeUndefined();
    await expect(validateSticker(await animated(64))).rejects.toThrow("512");
    await expect(validateSticker(Buffer.from("not a WebP"))).rejects.toThrow("WebP");
    await expect(validateSticker((await staticWebp()).subarray(0, 20))).rejects.toThrow("WebP");
    await expect(validateSticker(new Uint8Array(500 * 1024 + 1))).rejects.toThrow("500");
    const png = await sharp(await staticWebp()).png().toBuffer();
    await expect(validateSticker(png)).rejects.toThrow("WebP");
    const oversize = await sharp({create:{width:513, height:20, channels:3, background:"red"}}).webp().toBuffer();
    await expect(validateSticker(oversize)).rejects.toThrow("512");
  });

  it("request identity binds caller and chat; a changed file/quote differs from the stored intent", async () => {
    const ids = Array.from({length:4}, () => crypto.randomUUID());
    const bytes = await staticWebp();
    const req = stickerRequest(ids[0], ids[1], ids[2], null, bytes);
    expect(stickerRequest(ids[0], ids[1], ids[2], null, bytes)).toEqual(req);
    expect(stickerRequest(ids[0], ids[1], ids[2], ids[3], bytes)).toMatchObject({id:req.id});
    expect(stickerRequest(ids[0], ids[1], ids[2], ids[3], bytes).key).not.toBe(req.key);
    expect(stickerRequest(ids[1], ids[0], ids[2], null, bytes).id).not.toBe(req.id);
  });

  it("GOWA posts real WebP as sticker multipart and doesn't silently downgrade it after failure", async () => {
    const data = await staticWebp();
    const fetcher = vi.fn<typeof fetch>(async () => Response.json({code:"SUCCESS",results:{message_id:"ABC12345"}}));
    const client = new GowaClient(async()=>({baseUrl:"http://gowa.invalid",basicAuth:"u:p"}), fetcher);
    const file = {kind:"sticker" as const,data,mime:"image/webp",name:"sticker.webp"};
    expect(await client.sendFile("77000000000",file,{replyTo:"ABC23456",forwarded:true})).toBe("ABC12345");
    const [url, init] = fetcher.mock.calls[0];
    const form = init?.body as FormData;
    expect(String(url)).toBe("http://gowa.invalid/send/sticker");
    expect(init?.method).toBe("POST");
    expect(form.get("phone")).toBe("77000000000@s.whatsapp.net");
    expect(form.get("reply_message_id")).toBe("ABC23456");
    expect(form.has("sticker_url")).toBe(false);
    expect(form.get("is_forwarded")).toBe("true");
    const blob=form.get("sticker") as Blob;
    expect(blob.type).toBe("image/webp");
    expect(Buffer.from(await blob.arrayBuffer())).toEqual(data);
    fetcher.mockImplementationOnce(async () => Response.json({code:"FAIL",message:"ffmpeg"}, {status:400}));
    await expect(client.sendFile("77000000000",file)).rejects.toThrow();
    expect(fetcher).toHaveBeenCalledTimes(2);
    fetcher.mockImplementationOnce(async () => Response.json({code:"SUCCESS",results:{}}));
    await expect(client.sendFile("77000000000",file)).rejects.toThrow("не подтвердил");
    const others={send:vi.fn(),sendFile:vi.fn()};
    const transport=whatsappTransport(client,async()=>"wazzup",others);
    const t=setup(); await t.service.ingest(inbound({}));
    expect(await transport.sendFile!({...t.conv(),channel:"email"},file,{caption:""})).toMatchObject({ok:false});
    expect(others.sendFile).not.toHaveBeenCalled();
  });

  it("concurrent repeat, completion, and explicit failure never make another provider call for the same intent", async () => {
    const t=setup(); await t.service.ingest(inbound({}));
    const data=await staticWebp(); const file={data,kind:"sticker" as const,name:"s.webp",mime:"image/webp"};
    const store=vi.fn(async()=>{});
    const opts={mediaUrl:"store:chat-media/ref.webp",stickerIntent:{id:crypto.randomUUID(),save:store}};
    const send=()=>t.service.sendFile(t.conv().id,file,"","m1",opts);
    const [one,two]=await Promise.all([send(),send()]);
    expect(one.id).toBe(two.id);
    expect(t.files).toHaveLength(1); expect(store).toHaveBeenCalledTimes(1);
    expect(await send()).toMatchObject({id:one.id,status:"sent"});
    await expect(t.service.sendFile(t.conv().id,file,"","m1",{...opts,mediaUrl:"store:chat-media/new.webp"})).rejects.toThrow();
    const fail={...opts,stickerIntent:{id:crypto.randomUUID(),save:vi.fn(async()=>{throw Error("disk");})}};
    for(let i=0;i<2;i++) expect(await t.service.sendFile(t.conv().id,file,"","m1",fail)).toMatchObject({status:"error"});
    expect(fail.stickerIntent.save).toHaveBeenCalledTimes(1);
    expect(t.files).toHaveLength(1);
  });
});
