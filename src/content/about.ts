import type { AppLocale } from "@/lib/dates";

export interface AboutCopy {
  eyebrow: string;
  title: string;
  lead: string;
  storyTitle: string;
  story: string[];
  freeTitle: string;
  free: string[];
  helpsTitle: string;
  helps: { title: string; description: string }[];
  openSourceTitle: string;
  openSource: string;
  contactTitle: string;
  contactBody: string;
  share: string;
  creditsLabel: string;
}

export const ABOUT_COPY: Record<AppLocale, AboutCopy> = {
  ar: {
    eyebrow: "لماذا وُجدت سُكريفاي",
    title: "بدأت من دفتر صغير… ومن أم",
    lead: "سُكريفاي ليست شركة تبحث عن أرباح. هي محاولة هادئة لتخفيف عبء يومي يعرفه كل بيت فيه مريض سكري.",
    storyTitle: "البداية",
    story: [
      "والدة عمر فرغلي مصابة بالسكري. كان يراها كل يوم تكتب قراءات السكر في دفتر ورقي صغير؛ دفتر يسهل فقدانه، ويصعب قراءته بعد فترة، ويصعب أكثر أن تأخذه إلى الطبيب وتشرح منه أشهراً من القياسات.",
      "جرّب تطبيقات كثيرة على الهاتف، لكن معظمها كان مليئاً بالإعلانات، أو يحتفظ بالميزات المفيدة خلف اشتراك مدفوع. المشكلة لم تكن نقص التطبيقات، بل أن أبسط شيء يحتاجه المريض كان في كثير من الأحيان آخر شيء يُقدَّم له مجاناً.",
    ],
    freeTitle: "لماذا هي مجانية؟",
    free: [
      "بُنيت سُكريفاي لتكون مجانية بالكامل: بلا إعلانات، وبلا اشتراكات، وبلا ميزات محجوبة. نراها عملاً خيرياً لوجه الله، هدفه أن تصبح حياة المريض وعائلته أسهل قليلاً.",
      "هذا لا يعني أن التشغيل لا يكلف شيئاً، لكنه يعني أن التكلفة لا تُحمَّل على كاهل المريض مقابل حاجته اليومية لتسجيل قراءاته.",
    ],
    helpsTitle: "كيف تساعد؟",
    helps: [
      {
        title: "تسجيل سريع",
        description: "أضف القراءة في ثوانٍ، مع الوقت والسياق والملاحظات وجرعات الأنسولين عند الحاجة.",
      },
      {
        title: "قراءة من صورة العدّاد",
        description: "صوّر شاشة جهاز القياس، واستخرج القيمة والوقت محلياً على جهازك، ثم راجعها بنفسك قبل الحفظ.",
      },
      {
        title: "إدخال دفعة واحدة",
        description: "انقل عشرات القراءات القديمة بسرعة، مع كشف التكرار قبل الحفظ.",
      },
      {
        title: "رسوم واضحة",
        description: "اتجاهات، متوسطات، ونسبة الوقت داخل النطاق المستهدف، بدل صفحات الدفتر المبعثرة.",
      },
      {
        title: "مشاركة مع الطبيب",
        description: "أنشئ رابطاً للملف أو تقرير PDF واضحاً، وشاركه مع من تختار فقط.",
      },
    ],
    openSourceTitle: "مفتوحة المصدر",
    openSource:
      "شيفرة سُكريفاي منشورة ومتاحة بموجب رخصة Apache 2.0. يمكن لمن يريد أن يتعلم منها أو يساهم فيها أو يبني عليها، مع الحفاظ على اسم سُكريفاي وشعارها وسمعة فريق DevXor Team.",
    contactTitle: "تواصل معنا",
    contactBody: "للأسئلة العامة والشراكات، راسلنا على:",
    share:
      "إن كانت سُكريفاي مفيدة لك أو لأحد تحبّه، شاركها مع من قد يستفيد منها. قد تكون هذه أبسط طريقة لتساعد شخصاً لا تعرفه.",
    creditsLabel: "صنعها وطورها",
  },
  en: {
    eyebrow: "Why Sukrify exists",
    title: "It started with a small notebook… and a mother",
    lead: "Sukrify is not a company chasing revenue. It is a quiet attempt to make a daily burden lighter for every family living with diabetes.",
    storyTitle: "The beginning",
    story: [
      "Omar Farghaly's mother has diabetes. He watched her write her glucose readings in a small paper notebook every day — a notebook that was easy to lose, hard to read months later, and even harder to take to the doctor to explain a whole season of measurements.",
      "He tried many phone apps, but most were full of ads, or kept useful features behind a paid subscription. The problem was not a shortage of apps. The problem was that the simplest thing a patient needs was often the last thing offered for free.",
    ],
    freeTitle: "Why is it free?",
    free: [
      "Sukrify is built to be completely free: no ads, no subscriptions, and no locked features. It is a charitable project, made for the sake of God, with one goal — making life a little easier for patients and their families.",
      "Running it still has a cost, but that cost is not placed on the patient in exchange for a daily need.",
    ],
    helpsTitle: "How it helps",
    helps: [
      {
        title: "Fast entry",
        description: "Add a reading in seconds, with time, context, notes, and insulin doses when needed.",
      },
      {
        title: "Read a meter photo",
        description: "Photograph the meter screen, extract the value and time locally on your device, then review them before saving.",
      },
      {
        title: "Batch entry",
        description: "Move dozens of old readings quickly, with duplicate detection before anything is saved.",
      },
      {
        title: "Clear charts",
        description: "Trends, averages, and time in range instead of scattered notebook pages.",
      },
      {
        title: "Share with a doctor",
        description: "Create a profile link or a clean PDF report and share it only with the people you choose.",
      },
    ],
    openSourceTitle: "Open source",
    openSource:
      "Sukrify's source code is available under the Apache 2.0 license. Anyone may learn from it, contribute, or build on it, while respecting the Sukrify name and logo and the reputation of the DevXor Team.",
    contactTitle: "Get in touch",
    contactBody: "For general questions and partnerships, email us at:",
    share:
      "If Sukrify helps you or someone you love, share it with anyone who might benefit. Sometimes that is the simplest way to help a person you will never meet.",
    creditsLabel: "Created and developed by",
  },
};
