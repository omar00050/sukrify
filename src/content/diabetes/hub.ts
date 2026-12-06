import type { DiabetesPage } from "./schema";
import { DIABETES_META, SOURCES } from "./meta";

export const hubPage: DiabetesPage = {
  meta: DIABETES_META.hub,
  sections: [
    {
      kind: "prose",
      title: { ar: "ابدأ من هنا", en: "Start here" },
      paragraphs: [
        {
          ar: "إذا كان تشخيص السكري جديداً عليك أو على أحد أفراد عائلتك، فقد تشعر أن هناك الكثير لتتعلمه. هذا الدليل يقسّم الموضوع إلى خطوات صغيرة: ما هو السكري، ما أنواعه، ما الأعراض، ما الأرقام التي يتابعها الطبيب، وكيف تقيس السكر في المنزل.",
          en: "If diabetes is new to you or to someone in your family, it can feel like a lot to learn. This guide breaks it down into small steps: what diabetes is, its types, its symptoms, the numbers your doctor follows, and how to check blood sugar at home.",
        },
        {
          ar: "كل صفحة مكتوبة بلغة هادئة وبسيطة، وتنتهي بقائمة أسئلة شائعة ومصادر رسمية. المحتوى للتوعية فقط، وأي قرار علاجي أو تغيير في الأدوية يبقى بيد طبيبك بعد مراجعة حالتك.",
          en: "Each page is written in calm, simple language and ends with common questions and official sources. The content is for awareness only; any treatment decision or medication change stays with your doctor after reviewing your situation.",
        },
      ],
    },
    { kind: "page-grid" },
    {
      kind: "figure",
      figure: "glucose-ranges",
      caption: {
        ar: "لمحة سريعة عن نطاقات السكر الصائم والسكر التراكمي. التفاصيل الكاملة في صفحة معدل السكر الطبيعي.",
        en: "A quick look at fasting blood sugar and HbA1c ranges. Full details are on the normal blood sugar levels page.",
      },
    },
    {
      kind: "list",
      title: { ar: "ثلاثة أرقام تفيدك في البداية", en: "Three numbers to know first" },
      intro: {
        ar: "هذه الأرقام نقطة بداية شائعة، وليست أهدافاً شخصية. تعرّف على التفاصيل في صفحتي معدل السكر الطبيعي والسكر التراكمي.",
        en: "These numbers are a common starting point, not personal targets. See the normal levels and HbA1c pages for the details.",
      },
      items: [
        {
          ar: "السكر التراكمي أقل من 5.7% يُعدّ ضمن النطاق الطبيعي عند البالغين، وفق المعايير الأمريكية الشائعة.",
          en: "An A1C below 5.7% is considered within the normal range for adults under the widely used US criteria.",
        },
        {
          ar: "سكر الدم الصائم (بعد 8 ساعات دون طعام أو شراب غير الماء) أقل من 100 mg/dL (5.6 mmol/L) يُعدّ طبيعياً.",
          en: "Fasting blood sugar (after 8 hours without food or drink except water) below 100 mg/dL (5.6 mmol/L) is considered normal.",
        },
        {
          ar: "عند من يتعايش مع السكري، يُعدّ السكر أقل من 70 mg/dL (3.9 mmol/L) منخفضاً ويحتاج تصرفاً سريعاً حسب الخطة.",
          en: "For people living with diabetes, blood sugar below 70 mg/dL (3.9 mmol/L) is low and needs prompt action according to the care plan.",
        },
      ],
      note: {
        ar: "أهداف الشخص المصاب بالسكري يحددها الطبيب وقد تختلف حسب العمر والحالة الصحية.",
        en: "Targets for a person with diabetes are set by their doctor and may differ with age and health conditions.",
      },
      tone: "info",
    },
    {
      kind: "callout",
      tone: "tip",
      title: { ar: "كيف تستخدم هذا الدليل؟", en: "How to use this guide" },
      paragraphs: [
        {
          ar: "ابدأ بموضوع واحد فقط في الجلسة. إذا كان القلق أكبر حول الأرقام، فافتح صفحة معدل السكر الطبيعي أولاً. وإذا كانت هناك أعراض جديدة، فابدأ بصفحة الأعراض. كل صفحة مستقلة، والروابط في نهاية كل صفحة تنقلك لما بعدها.",
          en: "Start with one topic per sitting. If the numbers worry you most, open the normal blood sugar levels page first. If there are new symptoms, start with the symptoms page. Each page stands alone, and the links at the end take you to the next step.",
        },
        {
          ar: "كل صفحة تحمل تاريخ «آخر مراجعة»، والمصادر الرسمية في نهايتها. وحقل «مراجعة طبية» سيظهر باسم الطبيب بعد اكتمال المراجعة الطبية.",
          en: "Every page shows a “Last reviewed” date and its official sources at the end. The “Medically reviewed by” field will show the doctor's name once medical review is complete.",
        },
      ],
    },
    {
      kind: "links",
      title: { ar: "انتقل مباشرة", en: "Jump straight in" },
      items: [
        {
          label: { ar: "معدل السكر الطبيعي في الدم", en: "Normal blood sugar levels" },
          href: "/diabetes/blood-sugar-levels",
          description: {
            ar: "جدول الصائم وبعد الأكل والسكر التراكمي بوحدتي القياس.",
            en: "Fasting, after-meal, and A1C numbers in both units.",
          },
        },
        {
          label: { ar: "هبوط السكر وارتفاعه", en: "High and low blood sugar" },
          href: "/diabetes/high-and-low",
          description: {
            ar: "العلامات وأول الخطوات ومتى تتصل بالطوارئ.",
            en: "Signs, first steps, and when to call emergency services.",
          },
        },
        {
          label: { ar: "القياس في المنزل", en: "Checking at home" },
          href: "/diabetes/measure-at-home",
          description: {
            ar: "خطوات جهاز القياس، وما تكتبه في السجل.",
            en: "Meter steps and what to write in your log.",
          },
        },
        {
          label: { ar: "دليل استخدام التطبيق", en: "How to use the app" },
          href: "/guide",
          description: {
            ar: "من أول ملف مريض إلى مشاركة التقرير مع الطبيب.",
            en: "From your first profile to sharing a report with your doctor.",
          },
        },
      ],
    },
  ],
  faq: [
    {
      question: { ar: "هل هذا الدليل بديل عن زيارة الطبيب؟", en: "Is this guide a substitute for seeing a doctor?" },
      answer: {
        ar: "لا. المحتوى للتوعية العامة فقط، وليس تشخيصاً ولا خطة علاج. التشخيص يحتاج تحاليل ومراجعة طبية، وأي تغيير في الأدوية أو الأنسولين يجب أن يكون بعد استشارة طبيبك.",
        en: "No. The content is for general awareness only, not a diagnosis or a treatment plan. Diagnosis needs tests and a medical review, and any change to medicines or insulin should follow your doctor's advice.",
      },
    },
    {
      question: { ar: "من أين تأتي المعلومات في هذا الدليل؟", en: "Where does the information in this guide come from?" },
      answer: {
        ar: "من صفحات رسمية لمنظمة الصحة العالمية، والاتحاد الدولي للسكري، ومراكز السيطرة على الأمراض CDC، والجمعية الأمريكية للسكري ADA، وNIDDK/NIH، وNHS. تجد رابط كل مصدر في نهاية الصفحة، مع تاريخ آخر مراجعة.",
        en: "From official pages by the World Health Organization, the International Diabetes Federation, the CDC, the American Diabetes Association, NIDDK/NIH, and the NHS. Each page lists the exact links at the end, with its last reviewed date.",
      },
    },
    {
      question: { ar: "هل المحتوى مترجم آلياً؟", en: "Is the content machine translated?" },
      answer: {
        ar: "لا. المحتوى العربي كتب بالعربية أولاً، والمحتوى الإنجليزي كتب بالإنجليزية أولاً، بنفس المعنى والمصادر. بعض التعبيرات اليومية تختلف بين اللهجات، لكن اللغة هنا فصحى مبسطة مفهومة.",
        en: "No. The Arabic content is written natively in Arabic, and the English content is written natively in English, with the same meaning and sources. Everyday wording differs between dialects, but the language here is plain and clear.",
      },
    },
    {
      question: { ar: "كيف أسجّل قراءات السكر في مكان واحد؟", en: "How can I keep my glucose readings in one place?" },
      answer: {
        ar: "يمكنك استخدام سُكريفاي مجاناً: سجّل القراءة يدوياً أو بالكاميرا من شاشة جهاز القياس، أضف القراءات القديمة دفعة واحدة، وراجع الاتجاهات وشارك ملفاً واضحاً مع طبيبك. التطبيق أداة تتبع وليس جهازاً طبياً.",
        en: "You can use Sukrify for free: record a reading manually or with the camera from the meter display, add older readings in a batch, review trends, and share a clear profile with your doctor. The app is a tracking tool, not a medical device.",
      },
    },
  ],
  sources: [SOURCES.who, SOURCES.cdcBasics, SOURCES.niddk],
  related: [],
};
