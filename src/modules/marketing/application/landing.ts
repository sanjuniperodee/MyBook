import type { Clock } from "@/shared/application";
import { isLandingCode, LANDING_MATCH_AFTER_MS, LANDING_MATCH_BEFORE_MS } from "@/shared/domain/landing";
import { buildLandingReport, landingPhrases, isMetaAdDefaultText, isPreviewBot, landingPeriod, linkCodeFromText, nearestFreeClick, visitAttribution, visitNote, type LandingMatch } from "../domain";
import { isLandingMediaName, PODAROK_DEFAULTS, podarokMediaFiles, type PodarokConfig } from "@/lib/content/podarok";
import type { LandingMediaStore, LandingReportSource, LandingVisitInput, LandingVisitRepository } from "./ports";

/** Пределы файлов лендинга из CRM: видео — до 40 МБ, картинки — до 3 МБ. */
export const LANDING_VIDEO_MAX = 40 * 1024 * 1024;
export const LANDING_IMAGE_MAX = 3 * 1024 * 1024;
const MEDIA_EXT: Record<string, string> = { "video/mp4": "mp4", "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

/** Имя загруженного файла: из имени на компьютере (латиница) и отпечатка содержимого — новое у каждого нового файла. */
export function landingUploadName(original: string, ext: string, hash: string): string {
  const base = original.replace(/\.[^.]*$/, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "file";
  return `${base}-${hash.slice(0, 10)}.${ext}`;
}

/** Источник новой заявки по переходу с рекламного лендинга. */
export interface VisitAttribution {
  utm: Record<string, string>;
  note: string;
  match: LandingMatch;
}

/** Переходы на рекламные лендинги и привязка к ним новых диалогов WhatsApp. */
export class LandingService {
  constructor(
    private readonly visits: LandingVisitRepository,
    private readonly clock: Clock,
    private readonly timeZone: () => string,
    private readonly reportSource?: LandingReportSource,
    private readonly adLabels: () => Promise<Record<string, string>> = async () => ({}),
    private readonly landingConfig: () => Promise<PodarokConfig> = async () => PODAROK_DEFAULTS,
    private readonly media?: LandingMediaStore,
    private readonly hash: (data: Buffer) => string = (d) => d.length.toString(16),
    private readonly download: (name: string) => Promise<Buffer | null> = async () => null,
  ) {}

  /** Настройки лендинга для сайта: тексты, креативы, пиксель, имена файлов. */
  config() {
    return this.landingConfig();
  }

  /** Файл лендинга по имени (для отдачи с API); чужое имя — null. */
  mediaFile(name: string) {
    return this.media && isLandingMediaName(name) ? { key: this.media.key(name), open: this.media.open.bind(this.media, name) } : null;
  }

  /** Загрузка файла лендинга из CRM: mp4, JPEG, PNG или WebP в пределах размера; ответ — имя для настроек. */
  async uploadMedia(file: { name: string; mime: string; data: Buffer }, hash: (data: Buffer) => string = this.hash): Promise<{ name: string } | { error: "type" | "size" }> {
    if (!this.media) throw new Error("Нет хранилища файлов лендинга");
    const ext = MEDIA_EXT[file.mime.toLowerCase()];
    if (!ext) return { error: "type" };
    if (!file.data.length || file.data.length > (ext === "mp4" ? LANDING_VIDEO_MAX : LANDING_IMAGE_MAX)) return { error: "size" };
    const name = landingUploadName(file.name, ext, hash(file.data));
    if (!(await this.media.exists(name))) await this.media.put(name, file.data);
    return { name };
  }

  /**
   * Перенос файлов по умолчанию в хранилище (раньше лежали в public/lp/podarok сайта): каких нет — скачать с сайта и
   * положить. Повторный запуск ничего не делает. Сбой одного файла не мешает остальным.
   */
  async seedMedia(download: (name: string) => Promise<Buffer | null> = this.download): Promise<{ copied: string[]; failed: string[] }> {
    const copied: string[] = [];
    const failed: string[] = [];
    if (!this.media) return { copied, failed };
    for (const name of podarokMediaFiles(PODAROK_DEFAULTS.media)) {
      try {
        if (await this.media.exists(name)) continue;
        const data = await download(name);
        if (!data?.length) {
          failed.push(name);
          continue;
        }
        await this.media.put(name, data);
        copied.push(name);
      } catch {
        failed.push(name);
      }
    }
    return { copied, failed };
  }

  /** Отчёт «Лендинг» за период (сегодня, вчера, 7 дней, свои даты) по дням CRM. */
  async report(input: { preset?: string; from?: string; to?: string }) {
    const tz = this.timeZone();
    const period = landingPeriod({ ...input, now: this.clock.now(), tz });
    const [rows, labels, config] = await Promise.all([this.reportSource ? this.reportSource.rows(period.from, period.to) : [], this.adLabels(), this.landingConfig()]);
    return { period: { preset: period.preset, first: period.first, last: period.last, bad: period.bad }, labels, ...buildLandingReport(rows, period, tz, labels, landingPhrases(config)) };
  }

  /** Заход на лендинг или нажатие «Написать в WhatsApp». Роботы превью ссылок (они и JS не исполняют) не считаются. */
  async record(input: LandingVisitInput, event: "view" | "click") {
    if (isPreviewBot(input.userAgent)) return;
    await this.visits.record(input, event === "click" ? this.clock.now() : null);
  }

  /**
   * Первое сообщение нового диалога → переход: по коду «(код: lp…)» в тексте, а если код стёрт (byTime) — по
   * ближайшему свободному нажатию WhatsApp перед сообщением (не тестовому и не для стандартного текста объявления Meta).
   * Чужой код (рекламная ссылка, виджет) — не наш случай.
   */
  async attribute(input: { text: string; at: Date; conversationId: string; byTime: boolean }): Promise<VisitAttribution | null> {
    const code = linkCodeFromText(input.text);
    if (code && !isLandingCode(code)) return null;
    if (code) {
      const v = await this.visits.byCode(code);
      if (v && (await this.visits.claim(v.id, input.conversationId, "code", this.clock.now(), false)))
        return { utm: visitAttribution(v) as Record<string, string>, note: visitNote(v, "code", input.at, this.timeZone()), match: "code" };
      // Код есть, а перехода нет (браузер не успел его записать) — ищем по времени, как без кода.
    }
    // Стандартный текст кнопки объявления Meta — человек пришёл из рекламы напрямую, не с лендинга.
    if (!input.byTime || isMetaAdDefaultText(input.text)) return null;
    let free = await this.visits.freeClicks(new Date(input.at.getTime() - LANDING_MATCH_BEFORE_MS), new Date(input.at.getTime() + LANDING_MATCH_AFTER_MS));
    // Два диалога в одну минуту: ближайшее нажатие уже взял другой — берём следующее.
    for (;;) {
      const v = nearestFreeClick(free, input.at);
      if (!v) return null;
      if (await this.visits.claim(v.id, input.conversationId, "time", this.clock.now(), true))
        return { utm: visitAttribution(v) as Record<string, string>, note: visitNote(v, "time", input.at, this.timeZone()), match: "time" };
      free = free.filter((x) => x !== v);
    }
  }
}
