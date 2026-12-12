import type { Messages } from "..";

/** Китеп дизайнери — жалпы элементтер: арип тандоо, жазылыш, кайтаруу. */
export const design_ui: Messages["design"]["ui"] = {
  fonts: {
    search: "Арип издөө",
    all: "Баары",
    categories: { book: "Китептик", editorial: "Журналдык", sans: "Сериффсиз", script: "Кол жазма", decorative: "Кооздоочу", kids: "Балдарга" },
    sample: "Сен кайда болсоң — үйүм ошол жерде",
    letters: "Аа Ңң Өө Үү Жж Ээ Юю Яя",
    headingsOnly: "аталыштар үчүн",
    empty: "Мындай арип жок",
    choose: "Арип тандоо",
  },
  weights: { 300: "Ичке", 400: "Кадимки", 500: "Орточо", 600: "Жарым калың", 700: "Калың", 800: "Өтө калың" } as Record<number, string>,
  weight: "Калыңдыгы",
  italic: "Курсив",
  reset: "Стилдегидей",
  none: "Жок",
  /** Жасалгалоо студиясы: алкак, панелдердин өтмөктөрү жана сахнанын көрүнүшү (components/design/studio). */
  studio: {
    cover: {
      panelsAria: "Мукаба куралдары",
      tabs: { designs: "Дизайн", photo: "Сүрөт", text: "Текст", fill: "Фон", variant: "Вариант", details: "Деталдар" },
      view: { aria: "Мукабанын көрүнүшү", flat: "Жалпак", spread: "Толугу менен", spatial: "Көлөмдүү", spatialBack: "Көлөмдүү көрүнүш тек алдыңкы капталда гана көрсөтүлөт" },
      spreadHint: "Оңдоо үчүн капталды басыңыз.",
      chosen: "Тандалган дизайн",
      frameTitle: "Сүрөт кадры",
      designsAll: "Бардык дизайндар",
    },
    pages: {
      tabsAria: "Барактын бөлүмдөрү",
      tabs: { style: "Жасалгалоо", content: "Китептин курамы" },
      ribbonTitle: "Китептин курамы",
      start: "Башы",
      end: "Аягы",
      front: "Титул жана арноо",
      frontSet: "Арноо бар",
      frontEmpty: "Арноосуз",
      tocOn: "Китепте бар",
      tocOff: "Өчүрүлгөн",
      tocShow: "Жайылманы көрсөтүү",
      chapterOf: (n: number, total: number) => `${n}-бөлүм, жалпысынан ${total}`,
      removed: "Алынып салынган",
      needPhoto: "Сүрөт керек",
      photosRule: "Орду жок сүрөттөр",
      spreadAria: "Жайылмада эмнени көрсөтүү",
      collapse: "Жыйыштыруу",
      expand: "Жайып көрсөтүү",
    },
  },
};
