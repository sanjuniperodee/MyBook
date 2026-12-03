import type { ToolDef } from "./types";

export const skolkoStoitKniga: ToolDef = {
  slug: "skolko-stoit-kniga",
  kind: "price",
  theme: "love",
  content: {
    ru: {
      label: "Сколько стоит книга",
      h1: "Сколько стоит книга:",
      accent: "калькулятор цены",
      metaTitle: "Сколько стоит персональная книга в подарок — калькулятор цены",
      metaDescription: "Рассчитайте стоимость книги в подарок: тарифы Стандарт, Базовый и Премиум, дополнительные экземпляры и экспресс-печать. Актуальные цены в тенге.",
      teaser: "Итоговая сумма по тарифу, экземпляры и дополнения.",
      lead: "Выберите тариф, число экземпляров и дополнения — калькулятор сразу покажет итоговую сумму в тенге. Начать можно с предоплаты, через Kaspi Red или в рассрочку 0-0-12.",
      sections: [
        {
          heading: "Из чего складывается цена",
          paragraphs: [
            "Цена зависит от тарифа. В «Стандарте» вы пишете книгу сами по подсказкам, в «Базовом» поможет личный менеджер, в «Премиуме» редактор пишет книгу за вас по вашему рассказу. Во всех тарифах — книга в твёрдом переплёте, подарочная коробка и электронная версия.",
            "Если нужно несколько экземпляров — для брата, сестры, бабушки, — каждая следующая книга стоит дешевле первой, а в «Премиуме» второй экземпляр уже в подарок. К заказу можно добавить экспресс-печать.",
          ],
        },
        {
          heading: "Доставка и сроки",
          paragraphs: [
            "Самовывоз из студии в Алматы бесплатный. Курьер, доставка по Казахстану и в другие страны считаются индивидуально: цена зависит от города и перевозчика, поэтому менеджер называет её отдельно, и в итоговую сумму калькулятора она не входит.",
            "Печатная книга делается 5–7 рабочих дней, экспресс-печать — 3–4. Узнать, до какого дня оформить заказ к конкретному празднику, можно в калькуляторе «Успеть к празднику».",
          ],
        },
      ],
      faq: [
        ["Сколько стоит книга в подарок?", "Цена зависит от тарифа: пишете сами по подсказкам, с личным менеджером или редактор пишет книгу за вас. Точные суммы для вашего заказа покажет калькулятор выше — цены в нём всегда актуальные."],
        ["Как начать книгу?", "Напишите нам в WhatsApp: менеджер поможет выбрать тариф. Начать можно с предоплаты (остаток — в конце), через Kaspi Red или в рассрочку 0-0-12."],
        ["Сколько стоит дополнительный экземпляр?", "Каждый следующий печатный экземпляр дешевле первого: цену видно в калькуляторе при увеличении числа экземпляров."],
        ["Входит ли доставка в стоимость?", "Нет, доставку менеджер считает отдельно — по городу и перевозчику. Самовывоз из студии в Алматы бесплатный."],
      ],
      cta: { title: "Выберите тариф для вашей книги", text: "Пишете сами, с личным менеджером или редактор напишет книгу за вас. Начать можно с предоплаты, через Kaspi Red или в рассрочку 0-0-12." },
    },
    kk: {
      label: "Кітап қанша тұрады",
      h1: "Кітап қанша тұрады:",
      accent: "баға есептегіші",
      metaTitle: "Сыйлыққа жеке кітап қанша тұрады — баға есептегіші",
      metaDescription: "Сыйлыққа кітаптың құнын есептеңіз: Стандарт, Базалық және Премиум тарифтері, қосымша даналар және жедел басып шығару. Теңгемен өзекті бағалар.",
      teaser: "Тариф, даналар және қосымшалар бойынша жиынтық сома.",
      lead: "Тарифті, даналар санын және қосымшаларды таңдаңыз — есептегіш жиынтық соманы теңгемен бірден көрсетеді. Алдын ала төлеммен, Kaspi Red арқылы немесе 0-0-12 бөліп төлеумен бастауға болады.",
      sections: [
        {
          heading: "Баға неден тұрады",
          paragraphs: [
            "Баға тарифке байланысты. «Стандартта» кітапты кеңестер бойынша өзіңіз жазасыз, «Базалықта» жеке менеджер көмектеседі, «Премиумда» редактор кітапты сіздің әңгімеңіз бойынша жазады. Барлық тарифте — қатты мұқабалы кітап, сыйлық қорабы және электрондық нұсқа.",
            "Бірнеше дана керек болса — аға-інілерге, апаға, әжеге — әрбір келесі кітап біріншісінен арзан, ал «Премиумда» екінші дана сыйлыққа. Тапсырысқа жедел басып шығаруды қосуға болады.",
          ],
        },
        {
          heading: "Жеткізу және мерзімдер",
          paragraphs: [
            "Алматыдағы студиядан өзі алып кету тегін. Курьер, Қазақстан бойынша және басқа елдерге жеткізу жеке есептеледі: баға қалаға және тасымалдаушыға байланысты, сондықтан оны менеджер бөлек айтады және ол есептегіштің жиынтық сомасына кірмейді.",
            "Басылған кітап 5–7 жұмыс күнінде жасалады, жедел басып шығару — 3–4. Нақты мерекеге қай күнге дейін тапсырыс беру керегін «Мерекеге үлгеру» есептегішінен білуге болады.",
          ],
        },
      ],
      faq: [
        ["Сыйлыққа кітап қанша тұрады?", "Баға тарифке байланысты: кеңестер бойынша өзіңіз жазасыз, жеке менеджермен немесе редактор кітапты сіз үшін жазады. Тапсырысыңыздың нақты сомасын жоғарыдағы есептегіш көрсетеді — ондағы бағалар әрқашан өзекті."],
        ["Кітапты қалай бастауға болады?", "Бізге WhatsApp-қа жазыңыз: менеджер тарифті таңдауға көмектеседі. Алдын ала төлеммен (қалғаны — соңында), Kaspi Red арқылы немесе 0-0-12 бөліп төлеумен бастауға болады."],
        ["Қосымша дана қанша тұрады?", "Әрбір келесі басылған дана біріншісінен арзан: даналар санын өсіргенде бағасы есептегіште көрінеді."],
        ["Жеткізу құнға кіре ме?", "Жоқ, жеткізуді менеджер қала мен тасымалдаушыға қарай бөлек есептейді. Алматыдағы студиядан өзі алып кету тегін."],
      ],
      cta: { title: "Кітабыңызға тариф таңдаңыз", text: "Өзіңіз жазасыз, жеке менеджермен немесе редактор кітапты сіз үшін жазады. Алдын ала төлеммен, Kaspi Red арқылы немесе 0-0-12 бөліп төлеумен бастауға болады." },
    },
    uz: {
      label: "Kitob qancha turadi",
      h1: "Kitob qancha turadi:",
      accent: "narx kalkulyatori",
      metaTitle: "Sovg‘a uchun shaxsiy kitob qancha turadi — narx kalkulyatori",
      metaDescription: "Sovg‘a kitob narxini hisoblang: Standart, Bazaviy va Premium tariflari, qo‘shimcha nusxalar va tezkor bosma. Tenge bilan dolzarb narxlar.",
      teaser: "Tarif, nusxalar va qo‘shimchalar bo‘yicha yakuniy summa.",
      lead: "Tarifni, nusxalar sonini va qo‘shimchalarni tanlang — kalkulyator yakuniy summani darhol tenge bilan ko‘rsatadi. Oldindan to‘lov, Kaspi Red yoki 0-0-12 bo‘lib to‘lash bilan boshlash mumkin.",
      sections: [
        {
          heading: "Narx nimalardan tashkil topadi",
          paragraphs: [
            "Narx tarifga bog‘liq. «Standart»da kitobni maslahatlar bo‘yicha o‘zingiz yozasiz, «Bazaviy»da shaxsiy menejer yordam beradi, «Premium»da muharrir kitobni hikoyangiz asosida yozadi. Barcha tariflarda — qattiq muqovali kitob, sovg‘a qutisi va elektron nusxa.",
            "Bir necha nusxa kerak bo‘lsa — aka-ukangiz, opa-singlingiz, buvingiz uchun — har bir keyingi kitob birinchisidan arzonroq, «Premium»da esa ikkinchi nusxa sovg‘a. Buyurtmaga tezkor bosmani qo‘shish mumkin.",
          ],
        },
        {
          heading: "Yetkazib berish va muddatlar",
          paragraphs: [
            "Almatidagi studiyadan o‘zingiz olib ketsangiz, bepul. Kuryer, Qozog‘iston bo‘ylab va boshqa mamlakatlarga yetkazib berish alohida hisoblanadi: narx shaharga va tashuvchiga bog‘liq, shuning uchun uni menejer alohida aytadi va u kalkulyatorning yakuniy summasiga kirmaydi.",
            "Bosma kitob 5–7 ish kunida tayyorlanadi, tezkor bosma — 3–4 kunda. Muayyan bayramga qaysi kungacha buyurtma berish kerakligini «Bayramga ulgurish» kalkulyatorida bilib olishingiz mumkin.",
          ],
        },
      ],
      faq: [
        ["Sovg‘a uchun kitob qancha turadi?", "Narx tarifga bog‘liq: maslahatlar bo‘yicha o‘zingiz yozasiz, shaxsiy menejer bilan yoki muharrir kitobni siz uchun yozadi. Buyurtmangiz uchun aniq summani yuqoridagi kalkulyator ko‘rsatadi — undagi narxlar doim dolzarb."],
        ["Kitobni qanday boshlash mumkin?", "Bizga WhatsApp’da yozing: menejer tarifni tanlashga yordam beradi. Oldindan to‘lov (qolgani — oxirida), Kaspi Red yoki 0-0-12 bo‘lib to‘lash bilan boshlash mumkin."],
        ["Qo‘shimcha nusxa qancha turadi?", "Har bir keyingi bosma nusxa birinchisidan arzon: nusxalar sonini oshirganingizda narxi kalkulyatorda ko‘rinadi."],
        ["Yetkazib berish narxga kiradimi?", "Yo‘q, yetkazib berishni menejer shahar va tashuvchiga qarab alohida hisoblaydi. Almatidagi studiyadan o‘zingiz olib ketsangiz, bepul."],
      ],
      cta: { title: "Kitobingiz uchun tarif tanlang", text: "O‘zingiz yozasiz, shaxsiy menejer bilan yoki muharrir kitobni siz uchun yozadi. Oldindan to‘lov, Kaspi Red yoki 0-0-12 bo‘lib to‘lash bilan boshlash mumkin." },
    },
    en: {
      label: "How much a book costs",
      h1: "How much a book costs:",
      accent: "price calculator",
      metaTitle: "How much a personal gift book costs — price calculator",
      metaDescription: "Work out the price of a gift book: Standard, Basic and Premium plans, extra copies and express printing. Current prices in tenge.",
      teaser: "The total for a plan, extra copies and add-ons.",
      lead: "Choose the plan, the number of copies and any add-ons, and the calculator instantly shows the total in tenge. Start with a prepayment, Kaspi Red or 0-0-12 instalments.",
      sections: [
        {
          heading: "What the price is made of",
          paragraphs: [
            "The price depends on the plan. With Standard you write the book yourself with prompts, with Basic a personal manager helps, with Premium an editor writes the book for you from your story. Every plan includes a hardcover book, a gift box and the digital version.",
            "If you need several copies — for a brother, a sister, a grandmother — each further book costs less than the first, and Premium already includes a second copy as a gift. You can add express printing to the order.",
          ],
        },
        {
          heading: "Delivery and timing",
          paragraphs: [
            "Pick-up from our studio in Almaty is free. Courier delivery, delivery across Kazakhstan and to other countries are priced individually: the cost depends on the city and the carrier, so the manager quotes it separately and it is not included in the calculator’s total.",
            "A printed book takes 5–7 working days to make, express printing 3–4. To find out the last day to order for a particular holiday, use the “In time for the holiday” calculator.",
          ],
        },
      ],
      faq: [
        ["How much does a gift book cost?", "The price depends on the plan: you write it yourself with prompts, with a personal manager, or an editor writes it for you. The calculator above shows the exact amounts for your order — its prices are always up to date."],
        ["How do I start a book?", "Message us on WhatsApp: a manager will help you choose a plan. Start with a prepayment (the rest at the end), Kaspi Red or 0-0-12 instalments."],
        ["How much does an extra copy cost?", "Each further printed copy costs less than the first: you can see the price in the calculator as you increase the number of copies."],
        ["Is delivery included in the price?", "No, the manager calculates delivery separately, by city and carrier. Pick-up from our studio in Almaty is free."],
      ],
      cta: { title: "Choose a plan for your book", text: "Write it yourself, with a personal manager, or an editor writes the book for you. Start with a prepayment, Kaspi Red or 0-0-12 instalments." },
    },
  },
};
