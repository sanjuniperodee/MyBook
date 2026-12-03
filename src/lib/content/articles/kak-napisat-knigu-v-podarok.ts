import type { Article } from "./types";

export const kakNapisatKniguVPodarok: Article = {
  slug: "kak-napisat-knigu-v-podarok",
  published: "2026-10-05",
  readMinutes: 6,
  theme: "love",
  landings: ["podarok-lyubimomu", "kniga-mame", "kniga-pape"],
  content: {
    ru: {
      title: "Как написать книгу в подарок: пошаговое руководство",
      description: "Как создать персональную книгу в подарок близкому человеку: с чего начать, о чём писать, как выбрать фото и обложку и успеть к празднику.",
      lead: "Книга в подарок кажется большим проектом, но на деле это серия небольших шагов. Рассказываем, как пройти путь от идеи до готовой печатной книги, не будучи писателем.",
      sections: [
        {
          heading: "Шаг 1. Решите, о ком и по какому поводу",
          paragraphs: [
            "Книга получается особенной, когда у неё один герой и одна идея. О маме или папе — как благодарность, о любимом человеке — как история пары, о друге — как память о дружбе.",
            "Повод определяет сроки: к дню рождения или годовщине нужно успеть написать, проверить макет и дождаться печати. Заложите на это минимум две–три недели.",
          ],
        },
        {
          heading: "Шаг 2. Не пишите с чистого листа",
          paragraphs: [
            "Самый частый страх — пустая страница. Отвечать на вопросы проще, чем сочинять: «Как вы познакомились?» или «Что вам запомнилось из детства?» запускают воспоминания сами.",
            "Пишите так, как рассказывали бы вслух. Тёплая простая речь читается лучше «красивого» текста, а ошибки можно потом поправить.",
          ],
        },
        {
          heading: "Шаг 3. Подберите фотографии",
          list: [
            "Выбирайте снимки с эмоциями, а не постановочные.",
            "Старые фото сфотографируйте при хорошем свете или отсканируйте — так они лучше выглядят в печати.",
            "Фото высокого разрешения лучше: если качества не хватает, об этом стоит узнать заранее.",
            "Добавьте подписи — через годы по ним можно будет вспомнить даты и имена.",
          ],
        },
        {
          heading: "Шаг 4. Выберите обложку и оформление",
          paragraphs: [
            "Обложка — первое, что видит адресат. Выберите макет под характер человека: нежный, строгий, шутливый. Можно использовать собственное фото.",
            "Оформление страниц — шрифты, виньетки, начало глав — должно подходить к обложке. Хорошо, когда они подобраны в пару.",
          ],
        },
        {
          heading: "Шаг 5. Добавьте голоса близких",
          paragraphs: ["Письма от родных и друзей превращают книгу в подарок от всех. Отправьте им ссылку — писать можно с телефона и без регистрации. Письма войдут в книгу отдельной главой."],
        },
        {
          heading: "Шаг 6. Проверьте макет и закажите печать",
          paragraphs: [
            "Перед заказом пролистайте книгу целиком: проверьте опечатки, порядок глав и расположение фотографий. Что вы видите в макете — то и будет напечатано.",
            "Для подарка к дате учитывайте сроки: производство 5–7 рабочих дней (в тарифе «Премиум» — 3–4) и доставка. Если времени мало, электронная версия доступна сразу.",
          ],
        },
      ],
      faq: [
        ["Сколько времени занимает работа над книгой?", "Обычно от двух вечеров до пары недель. Ответы сохраняются автоматически, поэтому можно писать понемногу и с разных устройств."],
        ["Нужно ли отвечать на все вопросы?", "Нет. В книгу попадают только заполненные ответы, а вопросы можно пропускать, переписывать или добавлять свои."],
      ],
      cta: { title: "Начните свою книгу", text: "Тариф выбираете с менеджером, начать можно с предоплаты, через Kaspi Red или в рассрочку 0-0-12." },
    },
    kk: {
      title: "Сыйлыққа кітап қалай жазу керек: қадамдық нұсқаулық",
      description: "Жақын адамға сыйлыққа жеке кітап қалай жасау керек: неден бастау, не туралы жазу, сурет пен мұқабаны қалай таңдау және мерекеге қалай үлгеру.",
      lead: "Сыйлыққа кітап үлкен жоба сияқты көрінеді, бірақ іс жүзінде бұл — шағын қадамдар тізбегі. Жазушы болмай-ақ идеядан дайын басылған кітапқа дейінгі жолдан қалай өтуге болатынын айтамыз.",
      sections: [
        {
          heading: "1-қадам. Кім туралы және қандай себеппен екенін шешіңіз",
          paragraphs: [
            "Кітап бір қаһарманы және бір идеясы болғанда ерекше шығады. Ана немесе әке туралы — алғыс ретінде, сүйікті адам туралы — жұптың тарихы ретінде, дос туралы — достықтың естелігі ретінде.",
            "Себеп мерзімді анықтайды: туған күніне немесе жылдыққа дейін жазып, макетті тексеріп, басылуын күтуге үлгеру керек. Бұған кемінде екі-үш апта қалдырыңыз.",
          ],
        },
        {
          heading: "2-қадам. Бос парақтан бастамаңыз",
          paragraphs: [
            "Ең жиі кездесетін қорқыныш — бос бет. Сұрақтарға жауап беру ойдан шығарудан оңай: «Қалай таныстыңыздар?» немесе «Балалық шағыңыздан не есіңізде?» естеліктерді өзі оятады.",
            "Дауыстап айтып бергендей жазыңыз. Жылы қарапайым тіл «әдемі» мәтіннен жақсы оқылады, ал қателерді кейін түзетуге болады.",
          ],
        },
        {
          heading: "3-қадам. Суреттерді таңдаңыз",
          list: [
            "Қойылымды емес, сезімі бар суреттерді таңдаңыз.",
            "Ескі суреттерді жақсы жарықта түсіріңіз немесе сканерлеңіз — басып шығарғанда олар жақсы көрінеді.",
            "Ажыратымдылығы жоғары суреттер жақсырақ: сапасы жетпесе, мұны алдын ала білген дұрыс.",
            "Жазулар қосыңыз — жылдар өткенде олар арқылы күндер мен есімдерді еске түсіруге болады.",
          ],
        },
        {
          heading: "4-қадам. Мұқаба мен безендіруді таңдаңыз",
          paragraphs: [
            "Мұқаба — алушы бірінші көретін нәрсе. Адамның мінезіне сай макет таңдаңыз: нәзік, қатаң, әзілқой. Өз суретіңізді де қолдануға болады.",
            "Беттердің безендіруі — қаріптер, виньеткалар, тарау басы — мұқабаға үйлесуі керек. Олар жұп болып таңдалғаны жақсы.",
          ],
        },
        {
          heading: "5-қадам. Жақындардың үнін қосыңыз",
          paragraphs: ["Туыстар мен достардан келген хаттар кітапты бәрінен берілген сыйлыққа айналдырады. Оларға сілтеме жіберіңіз — телефоннан және тіркелусіз жазуға болады. Хаттар кітапқа жеке тарау болып кіреді."],
        },
        {
          heading: "6-қадам. Макетті тексеріп, басуға тапсырыс беріңіз",
          paragraphs: [
            "Тапсырыс алдында кітапты түгел парақтаңыз: қателерді, тарау ретін және суреттердің орналасуын тексеріңіз. Макетте көргеніңіз — дәл солай басылады.",
            "Белгілі күнге сыйлық үшін мерзімдерді ескеріңіз: өндіріс 5–7 жұмыс күні («Премиум» тарифінде — 3–4) және жеткізу. Уақыт аз болса, электрондық нұсқа бірден қолжетімді.",
          ],
        },
      ],
      faq: [
        ["Кітап үстінде жұмыс қанша уақыт алады?", "Әдетте екі кештен бірнеше аптаға дейін. Жауаптар автоматты түрде сақталады, сондықтан аздан және әртүрлі құрылғылардан жазуға болады."],
        ["Барлық сұраққа жауап беру керек пе?", "Жоқ. Кітапқа тек толтырылған жауаптар кіреді, ал сұрақтарды өткізіп жіберуге, қайта жазуға немесе өзіңіздікін қосуға болады."],
      ],
      cta: { title: "Кітабыңызды бастаңыз", text: "Тарифті менеджермен таңдайсыз, алдын ала төлеммен, Kaspi Red арқылы немесе 0-0-12 бөліп төлеумен бастауға болады." },
    },
    uz: {
      title: "Sovg‘a uchun kitob qanday yoziladi: bosqichma-bosqich qo‘llanma",
      description: "Yaqin insonga sovg‘a uchun shaxsiy kitobni qanday yaratish mumkin: nimadan boshlash, nima haqida yozish, surat va muqovani qanday tanlash va bayramga ulgurish.",
      lead: "Sovg‘a uchun kitob katta loyihadek tuyuladi, aslida esa bu bir qator kichik qadamlar. Yozuvchi bo‘lmasdan turib, g‘oyadan tayyor bosma kitobgacha yo‘lni qanday bosib o‘tishni aytib beramiz.",
      sections: [
        {
          heading: "1-qadam. Kim haqida va qanday munosabat bilan ekanini belgilang",
          paragraphs: [
            "Kitobning qahramoni bitta va g‘oyasi bitta bo‘lsa, u alohida chiqadi. Ona yoki ota haqida — minnatdorchilik sifatida, sevgan inson haqida — juftlik tarixi sifatida, do‘st haqida — do‘stlik xotirasi sifatida.",
            "Munosabat muddatni belgilaydi: tug‘ilgan kun yoki yillikka yozishga, maketni tekshirishga va bosmani kutishga ulgurish kerak. Buning uchun kamida ikki-uch hafta qo‘ying.",
          ],
        },
        {
          heading: "2-qadam. Oq qog‘ozdan boshlab yozmang",
          paragraphs: [
            "Eng ko‘p uchraydigan qo‘rquv — bo‘sh sahifa. Savollarga javob berish to‘qishdan osonroq: «Qanday tanishgansiz?» yoki «Bolalikdan nima esingizda qolgan?» xotiralarni o‘zi uyg‘otadi.",
            "Ovoz chiqarib aytib berganingizdek yozing. Iliq va sodda so‘zlashuv «chiroyli» matndan yaxshiroq o‘qiladi, xatolarni keyin tuzatish mumkin.",
          ],
        },
        {
          heading: "3-qadam. Suratlarni tanlang",
          list: [
            "Maxsus qo‘yilgan suratlarni emas, his-tuyg‘uli suratlarni tanlang.",
            "Eski suratlarni yaxshi yorug‘likda suratga oling yoki skanerlang — shunda bosmada chiroyliroq ko‘rinadi.",
            "Yuqori ruxsatdagi suratlar yaxshiroq: sifat yetmasa, buni oldindan bilgan ma’qul.",
            "Izohlar qo‘shing — yillar o‘tgach, ular orqali sanalar va ismlarni eslash mumkin bo‘ladi.",
          ],
        },
        {
          heading: "4-qadam. Muqova va bezakni tanlang",
          paragraphs: [
            "Muqova — sovg‘a oluvchi birinchi ko‘radigan narsa. Insonning xarakteriga mos maketni tanlang: mayin, jiddiy, hazilkash. O‘z suratingizdan foydalanish mumkin.",
            "Sahifalar bezagi — shriftlar, vinyetkalar, bob boshlanishlari — muqovaga mos kelishi kerak. Ular juft qilib tanlangani yaxshi.",
          ],
        },
        {
          heading: "5-qadam. Yaqinlarning ovozini qo‘shing",
          paragraphs: ["Qarindosh va do‘stlarning xatlari kitobni hammadan sovg‘aga aylantiradi. Ularga havola yuboring — telefondan va ro‘yxatdan o‘tmasdan yozish mumkin. Xatlar kitobga alohida bob bo‘lib kiradi."],
        },
        {
          heading: "6-qadam. Maketni tekshiring va bosmaga buyurtma bering",
          paragraphs: [
            "Buyurtma berishdan oldin kitobni to‘liq varaqlab chiqing: imlo xatolarini, boblar tartibini va suratlar joylashuvini tekshiring. Maketda nimani ko‘rsangiz, shu bosib chiqariladi.",
            "Sanaga sovg‘a uchun muddatlarni hisobga oling: ishlab chiqarish 5–7 ish kuni («Premium» tarifida — 3–4) va yetkazib berish. Vaqt kam bo‘lsa, elektron nusxa darhol mavjud.",
          ],
        },
      ],
      faq: [
        ["Kitob ustida ishlash qancha vaqt oladi?", "Odatda ikki oqshomdan bir-ikki haftagacha. Javoblar avtomatik saqlanadi, shuning uchun oz-ozdan va turli qurilmalardan yozish mumkin."],
        ["Hamma savollarga javob berish shartmi?", "Yo‘q. Kitobga faqat to‘ldirilgan javoblar kiradi, savollarni esa o‘tkazib yuborish, qayta yozish yoki o‘zingizniki bilan to‘ldirish mumkin."],
      ],
      cta: { title: "Kitobingizni boshlang", text: "Tarifni menejer bilan tanlaysiz, oldindan to‘lov, Kaspi Red yoki 0-0-12 bo‘lib to‘lash bilan boshlash mumkin." },
    },
    en: {
      title: "How to write a gift book: a step-by-step guide",
      description: "How to create a personal gift book for someone you love: where to start, what to write about, how to choose photos and a cover, and how to be ready in time.",
      lead: "A gift book sounds like a big project, but it is really a series of small steps. We show you how to get from an idea to a finished printed book without being a writer.",
      sections: [
        {
          heading: "Step 1. Decide who it is about and for what occasion",
          paragraphs: [
            "A book becomes special when it has one hero and one idea. About your mum or dad — as a thank-you; about the person you love — as the story of a couple; about a friend — as a memory of your friendship.",
            "The occasion sets the timing: for a birthday or anniversary you need time to write, check the proof and wait for printing. Allow at least two to three weeks for this.",
          ],
        },
        {
          heading: "Step 2. Don’t write from a blank page",
          paragraphs: [
            "The most common fear is the empty page. Answering questions is easier than composing: “How did you meet?” or “What do you remember from childhood?” set the memories going by themselves.",
            "Write the way you would tell it aloud. Warm, simple language reads better than “beautiful” text, and mistakes can be fixed later.",
          ],
        },
        {
          heading: "Step 3. Choose the photos",
          list: [
            "Pick photos with emotion rather than posed ones.",
            "Photograph old pictures in good light or scan them — they look better in print that way.",
            "High-resolution photos are best: if the quality isn’t enough, it is worth finding out in advance.",
            "Add captions — years from now they will help you remember dates and names.",
          ],
        },
        {
          heading: "Step 4. Choose the cover and the design",
          paragraphs: [
            "The cover is the first thing the recipient sees. Choose a layout that suits the person’s character: gentle, strict, playful. You can use your own photo.",
            "The page design — fonts, ornaments, chapter openings — should match the cover. It works well when they are chosen as a pair.",
          ],
        },
        {
          heading: "Step 5. Add the voices of loved ones",
          paragraphs: ["Letters from relatives and friends turn the book into a gift from everyone. Send them a link — they can write from a phone and without signing up. The letters go into the book as a separate chapter."],
        },
        {
          heading: "Step 6. Check the proof and order the print",
          paragraphs: [
            "Before ordering, leaf through the whole book: check for typos, the order of chapters and the placement of photos. What you see in the proof is what will be printed.",
            "For a gift tied to a date, keep the timing in mind: production takes 5–7 working days (3–4 on the “Premium” plan), plus delivery. If time is short, the digital copy is available immediately.",
          ],
        },
      ],
      faq: [
        ["How long does it take to work on a book?", "Usually from two evenings to a couple of weeks. Answers are saved automatically, so you can write little by little and from different devices."],
        ["Do I have to answer all the questions?", "No. Only the answers you have filled in go into the book, and you can skip questions, rewrite them or add your own."],
      ],
      cta: { title: "Start your book", text: "You choose a plan with a manager and can start with a prepayment, Kaspi Red or 0-0-12 instalments." },
    },
  },
};
