/**
 * Проверка голосового в Ogg Opus по RFC 7845 §4.5: granule position первой страницы со звуком не может быть меньше
 * числа отсчётов в пакетах, которые на ней закончились (кроме страницы-конца потока). Иначе у потока «отрицательное
 * начало», и строгий декодер обязан его отвергнуть — так WhatsApp на телефоне получателя показывает «Не удалось скачать
 * аудио», хотя файл скачался целым. ffmpeg 6.1 (Ubuntu 24.04) пишет такое начало, перекодируя запись Chrome (WebM Opus).
 * Чистые функции без процессов: разбор страниц Ogg и длительности пакетов Opus по байту TOC (RFC 6716 §3.1).
 */

/** Число отсчётов (48 кГц) в пакете Opus: длительность кадра по конфигурации TOC × число кадров. */
export function opusPacketSamples(packet: Uint8Array): number {
  if (packet.length === 0) return 0;
  const toc = packet[0];
  const config = toc >> 3;
  // Длительность кадра в отсчётах при 48 кГц: SILK 10/20/40/60 мс, Hybrid 10/20 мс, CELT 2,5/5/10/20 мс.
  const frame = config < 12 ? [480, 960, 1920, 2880][config % 4] : config < 16 ? [480, 960][config % 2] : [120, 240, 480, 960][config % 4];
  const code = toc & 3;
  const frames = code === 0 ? 1 : code < 3 ? 2 : packet.length > 1 ? packet[1] & 0x3f : 0;
  return frame * frames;
}

export type OggOpusStart = {
  /** Granule position первой страницы, на которой закончился хотя бы один звуковой пакет. */
  granule: number;
  /** Сколько отсчётов в пакетах, закончившихся на этой странице. */
  samples: number;
  /** Страница — конец потока (для неё правило не действует). */
  eos: boolean;
};

/** Первая страница со звуком (после OpusHead и OpusTags). null — это не Ogg или звука нет. */
export function oggOpusStart(data: Uint8Array): OggOpusStart | null {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  let offset = 0;
  let packets = 0;
  let pending: Uint8Array[] = [];
  while (offset + 27 <= data.length) {
    if (data[offset] !== 0x4f || data[offset + 1] !== 0x67 || data[offset + 2] !== 0x67 || data[offset + 3] !== 0x53) return null; // «OggS»
    const flags = data[offset + 5];
    const granule = Number(view.getBigInt64(offset + 6, true));
    const segments = data[offset + 26];
    let body = offset + 27 + segments;
    if (body > data.length) return null;
    let samples = 0;
    let completed = 0;
    for (let i = 0; i < segments; i++) {
      const size = data[offset + 27 + i];
      pending.push(data.subarray(body, body + size));
      body += size;
      if (size < 255) {
        const packet = pending.length === 1 ? pending[0] : concat(pending);
        pending = [];
        packets++;
        // Первые два пакета — заголовки OpusHead и OpusTags, звук начинается с третьего.
        if (packets > 2) {
          samples += opusPacketSamples(packet);
          completed++;
        }
      }
    }
    if (completed > 0) return { granule, samples, eos: (flags & 0x04) !== 0 };
    offset = body;
  }
  return null;
}

/** Поток начинается «раньше нуля» и нарушает RFC 7845 — WhatsApp такое голосовое не проиграет. */
export function hasNegativeStart(data: Uint8Array): boolean {
  const start = oggOpusStart(data);
  return !!start && !start.eos && start.granule < start.samples;
}

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}
