import { REVIEW_DATE, type DiabetesPageId, type DiabetesPageMeta, type SourceRef } from "./schema";

export const SOURCES = {
  who: {
    name: { ar: "منظمة الصحة العالمية (WHO) — صحيفة حقائق السكري", en: "WHO — Diabetes fact sheet" },
    url: "https://www.who.int/news-room/fact-sheets/detail/diabetes",
  },
  idf: {
    name: { ar: "الاتحاد الدولي للسكري (IDF) — ما هو السكري؟", en: "IDF — What is diabetes?" },
    url: "https://idf.org/about-diabetes/what-is-diabetes/",
  },
  niddk: {
    name: {
      ar: "المعهد الوطني للسكري والجهاز الهضمي والكلى (NIDDK/NIH) — ما هو السكري؟",
      en: "NIDDK (NIH) — What is diabetes?",
    },
    url: "https://www.niddk.nih.gov/health-information/diabetes/overview/what-is-diabetes",
  },
  cdcBasics: {
    name: { ar: "مراكز السيطرة على الأمراض والوقاية منها (CDC) — أساسيات السكري", en: "CDC — Diabetes basics" },
    url: "https://www.cdc.gov/diabetes/about/index.html",
  },
  cdcSymptoms: {
    name: { ar: "CDC — أعراض السكري", en: "CDC — Symptoms of diabetes" },
    url: "https://www.cdc.gov/diabetes/signs-symptoms/index.html",
  },
  cdcLow: {
    name: { ar: "CDC — انخفاض سكر الدم (هبوط السكر)", en: "CDC — Low blood sugar (hypoglycemia)" },
    url: "https://www.cdc.gov/diabetes/about/low-blood-sugar-hypoglycemia.html",
  },
  cdcLowTreatment: {
    name: {
      ar: "CDC — علاج انخفاض سكر الدم (قاعدة 15-15)",
      en: "CDC — Treatment of low blood sugar (the 15-15 rule)",
    },
    url: "https://www.cdc.gov/diabetes/treatment/treatment-low-blood-sugar-hypoglycemia.html",
  },
  cdcManage: {
    name: { ar: "CDC — إدارة سكر الدم والأهداف العامة", en: "CDC — Manage blood sugar" },
    url: "https://www.cdc.gov/diabetes/treatment/index.html",
  },
  cdcMonitoring: {
    name: { ar: "CDC — مراقبة سكر الدم في المنزل", en: "CDC — Monitoring your blood sugar" },
    url: "https://www.cdc.gov/diabetes/diabetes-testing/monitoring-blood-sugar.html",
  },
  cdcA1c: {
    name: { ar: "CDC — تحليل السكر التراكمي A1C", en: "CDC — A1C test for diabetes and prediabetes" },
    url: "https://www.cdc.gov/diabetes/diabetes-testing/prediabetes-a1c-test.html",
  },
  cdcDka: {
    name: {
      ar: "CDC — الحماض الكيتوني السكري (حالة طارئة)",
      en: "CDC — Diabetic ketoacidosis (DKA)",
    },
    url: "https://www.cdc.gov/diabetes/about/diabetic-ketoacidosis.html",
  },
  adaDiagnosis: {
    name: { ar: "الجمعية الأمريكية للسكري (ADA) — تشخيص السكري والتحاليل", en: "ADA — Diabetes diagnosis and tests" },
    url: "https://diabetes.org/about-diabetes/diagnosis",
  },
  adaA1c: {
    name: { ar: "ADA — فهم السكر التراكمي A1C", en: "ADA — Understanding A1C" },
    url: "https://diabetes.org/about-diabetes/a1c",
  },
  adaChecking: {
    name: {
      ar: "ADA — قياس سكر الدم والأهداف العامة",
      en: "ADA — Checking your blood glucose",
    },
    url: "https://diabetes.org/living-with-diabetes/treatment-care/checking-your-blood-sugar",
  },
  adaLow: {
    name: { ar: "ADA — انخفاض سكر الدم (Hypoglycemia)", en: "ADA — Low blood glucose (hypoglycemia)" },
    url: "https://diabetes.org/living-with-diabetes/hypoglycemia-low-blood-glucose",
  },
  adaHigh: {
    name: { ar: "ADA — ارتفاع سكر الدم (Hyperglycemia)", en: "ADA — Hyperglycemia (high blood glucose)" },
    url: "https://diabetes.org/living-with-diabetes/treatment-care/hyperglycemia",
  },
  nhsType2: {
    name: { ar: "هيئة الصحة البريطانية (NHS) — أعراض السكري من النوع الثاني", en: "NHS — Symptoms of type 2 diabetes" },
    url: "https://www.nhs.uk/conditions/type-2-diabetes/symptoms/",
  },
  nhsHba1c: {
    name: {
      ar: "NHS Scotland — تحليل السكر التراكمي HbA1c",
      en: "NHS Scotland — HbA1c",
    },
    url: "https://www.rightdecisions.scot.nhs.uk/diagnostic-atlas-of-variation-education-toolkit/hba1c/",
  },
} satisfies Record<string, SourceRef>;

export const DIABETES_META: Record<DiabetesPageId, DiabetesPageMeta> = {
  hub: {
    id: "hub",
    seoKey: "diabetes",
    path: "/diabetes",
    order: 0,
    nav: { ar: "دليل السكري", en: "Diabetes guide" },
    summary: {
      ar: "كل الأساسيات في مكان واحد: الأنواع، الأعراض، الأرقام، والقياس اليومي.",
      en: "All the basics in one place: types, symptoms, numbers, and daily checking.",
    },
    title: { ar: "دليل السكري المبسّط: شرح موثوق بالعربية", en: "Diabetes guide: clear, trustworthy explanations" },
    description: {
      ar: "دليل مبسّط وموثوق عن السكري: الأنواع، الأعراض، معدل السكر الطبيعي، السكر التراكمي، هبوط وارتفاع السكر، وقياس السكر في المنزل، بمصادر رسمية.",
      en: "A calm, sourced diabetes guide: types, symptoms, normal blood sugar levels, HbA1c, highs and lows, and checking at home — with official references.",
    },
    ogSubtitle: { ar: "دليل واحد لكل الأساسيات", en: "One guide for the essentials" },
    h1: { ar: "دليل السكري بلغة واضحة", en: "Diabetes, explained clearly" },
    lead: {
      ar: "سبعة مواضيع قصيرة تشرح السكري بهدوء: من معنى الأنسولين، إلى جدول معدل السكر الطبيعي، إلى خطوات القياس في المنزل. مكتوبة للعربية والإنجليزية أصلاً، ومبنية على مصادر رسمية، مع تنبيه واضح أنها للتوعية فقط.",
      en: "Seven short topics that explain diabetes calmly: from what insulin does, to a clear table of normal blood sugar levels, to checking at home. Written natively in Arabic and English from official sources, with a clear note that this is awareness content only.",
    },
    heroFigure: "insulin-glucose",
    lastReviewed: REVIEW_DATE,
    medicallyReviewedBy: "",
    intents: [
      "diabetes guide Arabic",
      "دليل السكري",
      "مرض السكري معلومات",
      "diabetes explained simply",
    ],
  },
  "what-is": {
    id: "what-is",
    seoKey: "diabetesWhatIs",
    path: "/diabetes/what-is-diabetes",
    order: 1,
    nav: { ar: "ما هو السكري؟", en: "What is diabetes?" },
    summary: {
      ar: "كيف يعمل السكر والأنسولين، ولماذا يرتفع السكر في الدم؟",
      en: "How glucose and insulin work, and why blood sugar rises.",
    },
    title: {
      ar: "ما هو السكري؟ شرح مبسّط لسكر الدم والأنسولين",
      en: "What is diabetes? Blood sugar and insulin, simply explained",
    },
    description: {
      ar: "شرح هادئ وبسيط لما يحدث في السكري: كيف يعمل الأنسولين وسكر الدم، ولماذا يرتفع السكر، وما الفرق بين الأنواع. معلومات للتوعية من مصادر رسمية.",
      en: "A simple explanation of diabetes: how insulin and blood sugar work, why glucose rises, and what the main types mean. Awareness information from official sources.",
    },
    ogSubtitle: { ar: "افهم الأساس بهدوء", en: "Understand the basics, calmly" },
    h1: { ar: "ما هو السكري؟", en: "What is diabetes?" },
    lead: {
      ar: "السكري حالة مزمنة يرتفع فيها سكر الدم أكثر من الطبيعي، لأن الجسم لا ينتج أنسولين كافياً أو لا يستخدمه كما ينبغي. الفكرة بسيطة عندما نفهم كيف يعمل السكر والأنسولين معاً.",
      en: "Diabetes is a chronic condition where blood sugar stays higher than normal because the body does not make enough insulin or does not use it well. The idea becomes simple once you see how glucose and insulin work together.",
    },
    heroFigure: "insulin-glucose",
    lastReviewed: REVIEW_DATE,
    medicallyReviewedBy: "",
    intents: [
      "ما هو السكري",
      "مرض السكري تعريف",
      "what is diabetes",
      "how does insulin work",
      "الأنسولين وسكر الدم",
    ],
  },
  types: {
    id: "types",
    seoKey: "diabetesTypes",
    path: "/diabetes/types",
    order: 2,
    nav: { ar: "أنواع السكري", en: "Types of diabetes" },
    summary: {
      ar: "النوع الأول والثاني وسكري الحمل وما قبل السكري: الفروق الأساسية.",
      en: "Type 1, type 2, gestational, and prediabetes: the key differences.",
    },
    title: {
      ar: "أنواع السكري: الأول والثاني وسكري الحمل وما قبل السكري",
      en: "Types of diabetes: type 1, type 2, gestational and prediabetes",
    },
    description: {
      ar: "تعرّف على أنواع السكري: النوع الأول والثاني وسكري الحمل وما قبل السكري، والفروق بينها بلغة واضحة، مع مصادر رسمية وتذكير بمراجعة الطبيب.",
      en: "Type 1, type 2, gestational diabetes, and prediabetes explained in plain language, with the key differences and official sources for each.",
    },
    ogSubtitle: { ar: "الأنواع ببساطة", en: "The types, simply" },
    h1: { ar: "أنواع السكري", en: "Types of diabetes" },
    lead: {
      ar: "معظم الناس يسمعون عن ثلاثة أنواع رئيسية: الأول والثاني وسكري الحمل. وهناك أيضاً ما قبل السكري وأنواع أقل شيوعاً. معرفة النوع تساعد الطبيب على اختيار الخطة المناسبة، لكن التشخيص يبقى بيده بعد التحاليل.",
      en: "Most people hear about three main types: type 1, type 2, and gestational diabetes. There is also prediabetes and a few less common types. Knowing the type helps your doctor choose the right plan, but diagnosis stays in their hands after blood tests.",
    },
    heroFigure: "types-overview",
    lastReviewed: REVIEW_DATE,
    medicallyReviewedBy: "",
    intents: [
      "أنواع السكري",
      "type 1 vs type 2",
      "gestational diabetes",
      "سكري الحمل",
      "prediabetes range",
      "ما قبل السكري",
    ],
  },
  symptoms: {
    id: "symptoms",
    seoKey: "diabetesSymptoms",
    path: "/diabetes/symptoms",
    order: 3,
    nav: { ar: "الأعراض", en: "Symptoms" },
    summary: {
      ar: "العلامات المبكرة الشائعة، وعلامات تحتاج تدخلاً فورياً.",
      en: "Common early signs, and the warning signs that need urgent help.",
    },
    title: {
      ar: "أعراض السكري: العلامات المبكرة ومتى تستشير الطبيب",
      en: "Diabetes symptoms: early signs and when to see a doctor",
    },
    description: {
      ar: "أعراض السكري المبكرة عند الكبار والأطفال، وعلامات تحتاج تدخلاً فورياً مثل أعراض الحماض الكيتوني. معلومات موثوقة من CDC وNHS وWHO.",
      en: "Common early signs of diabetes in adults and children, plus urgent warning signs of DKA. Trusted information from the CDC, NHS, and WHO.",
    },
    ogSubtitle: { ar: "اعرف العلامات مبكراً", en: "Know the signs early" },
    h1: { ar: "أعراض السكري وعلاماته", en: "Diabetes symptoms and signs" },
    lead: {
      ar: "قد تظهر أعراض السكري بوضوح، وقد تكون خفيفة لدرجة لا تُلاحظ لسنوات. لهذا لا يعتمد التشخيص على الأعراض وحدها، بل على تحاليل الدم. وإذا ظهرت علامات خطيرة مثل صعوبة التنفس أو القيء المستمر، فالمسألة طارئة.",
      en: "Diabetes symptoms can be obvious, or so mild that they go unnoticed for years. That is why diagnosis relies on blood tests, not symptoms alone. And if warning signs such as trouble breathing or repeated vomiting appear, it is an emergency.",
    },
    heroFigure: "symptoms-grid",
    lastReviewed: REVIEW_DATE,
    medicallyReviewedBy: "",
    intents: [
      "أعراض السكري",
      "علامات السكري المبكرة",
      "diabetes symptoms",
      "early signs of diabetes",
      "أعراض السكر عند الأطفال",
      "diabetes warning signs",
    ],
  },
  levels: {
    id: "levels",
    seoKey: "diabetesLevels",
    path: "/diabetes/blood-sugar-levels",
    order: 4,
    nav: { ar: "معدل السكر الطبيعي", en: "Normal blood sugar levels" },
    summary: {
      ar: "جدول واضح للصائم وبعد الأكل والسكر التراكمي بوحدتي القياس.",
      en: "A clear table for fasting, after meals, and A1C in both units.",
    },
    title: {
      ar: "معدل السكر الطبيعي في الدم: جدول الصائم وبعد الأكل",
      en: "Normal blood sugar levels: fasting and after meals (chart)",
    },
    description: {
      ar: "جدول معدل السكر الطبيعي في الدم للصائم وبعد الأكل والسكر التراكمي، بوحدتي mg/dL وmmol/L، مع ملاحظة أن أهداف مرضى السكري يحددها الطبيب.",
      en: "Normal blood sugar levels for fasting, after meals, and A1C, in mg/dL and mmol/L, with a clear note that diabetes targets are set by your doctor.",
    },
    ogSubtitle: { ar: "أرقام واضحة في جدول", en: "Clear numbers in a table" },
    h1: { ar: "معدل السكر الطبيعي في الدم", en: "Normal blood sugar levels" },
    lead: {
      ar: "لا يوجد رقم واحد يناسب كل الحالات: النتيجة تعتمد على نوع التحليل وتوقيته. هذا الجدول للبالغين غير المصابين بالسكري، ويوضح أيضاً الأهداف العامة لمن يتعايش مع السكري. أهدافك أنت يحددها طبيبك.",
      en: "There is no single number for every situation: the result depends on the test and its timing. This table is for adults without diabetes, and it also shows the general targets for people living with diabetes. Your own targets are set by your doctor.",
    },
    heroFigure: "glucose-ranges",
    lastReviewed: REVIEW_DATE,
    medicallyReviewedBy: "",
    intents: [
      "معدل السكر الطبيعي",
      "نسبة السكر الطبيعية",
      "normal blood sugar levels",
      "fasting blood sugar",
      "blood sugar after eating",
      "السكر الصايم والفاطر",
      "mg/dL mmol/L",
    ],
  },
  hba1c: {
    id: "hba1c",
    seoKey: "diabetesHba1c",
    path: "/diabetes/hba1c",
    order: 5,
    nav: { ar: "السكر التراكمي", en: "HbA1c" },
    summary: {
      ar: "ماذا يقيس تحليل HbA1c، وما النطاقات الطبيعية؟",
      en: "What the HbA1c test measures, and what the ranges mean.",
    },
    title: {
      ar: "السكر التراكمي HbA1c: المعدل الطبيعي ومعنى النتائج",
      en: "HbA1c explained: normal range and what your result means",
    },
    description: {
      ar: "ما هو السكر التراكمي HbA1c؟ ماذا يقيس، وما المعدل الطبيعي وما قبل السكري والسكري؟ جدول مبسّط وفروق بين التحليل وقراءات الجهاز.",
      en: "What HbA1c measures, normal and prediabetes ranges, the general target for many people with diabetes, and how it differs from daily meter readings.",
    },
    ogSubtitle: { ar: "متوسط ثلاثة أشهر في رقم", en: "Three months in one number" },
    h1: { ar: "السكر التراكمي HbA1c", en: "HbA1c (A1C), explained" },
    lead: {
      ar: "السكر التراكمي تحليل دم يعطي صورة لمتوسط سكر الدم خلال الشهرين إلى الثلاثة الماضية، ولا يحتاج صياماً. هو مختلف عن قراءة الجهاز التي تعبّر عن لحظة واحدة، وكلاهما مفيد.",
      en: "HbA1c is a blood test that shows the average blood sugar over the past two to three months, and it does not require fasting. It is different from a meter reading, which shows one moment, and both are useful.",
    },
    heroFigure: "hba1c-scale",
    lastReviewed: REVIEW_DATE,
    medicallyReviewedBy: "",
    intents: [
      "السكر التراكمي",
      "معدل السكر التراكمي الطبيعي",
      "HbA1c chart",
      "HbA1c normal range",
      "A1C 6.5",
      "الفرق بين السكر التراكمي وسكر الدم",
    ],
  },
  "high-low": {
    id: "high-low",
    seoKey: "diabetesHighLow",
    path: "/diabetes/high-and-low",
    order: 6,
    nav: { ar: "الارتفاع والهبوط", en: "Highs and lows" },
    summary: {
      ar: "علامات هبوط السكر وارتفاعه، وأول الخطوات، ومتى تكون الحالة طارئة.",
      en: "Signs of low and high blood sugar, first steps, and when it is an emergency.",
    },
    title: {
      ar: "ارتفاع السكر وهبوط السكر: العلامات وأول الخطوات",
      en: "High and low blood sugar: signs and first steps",
    },
    description: {
      ar: "علامات هبوط السكر وارتفاعه، وقاعدة 15-15، ومتى تكون الحالة طارئة. خطوات عامة من مصادر رسمية مع تذكير دائم باتباع تعليمات طبيبك.",
      en: "Signs of low and high blood sugar, the 15-15 rule, and when to get emergency help. General steps from official sources — always follow your doctor's plan.",
    },
    ogSubtitle: { ar: "اعرف ماذا تفعل أولاً", en: "Know your first steps" },
    h1: { ar: "ارتفاع السكر وهبوط السكر", en: "High and low blood sugar" },
    lead: {
      ar: "يمكن أن يهبط السكر أو يرتفع في أي وقت، وأحياناً دون إنذار واضح. معرفة العلامات والخطوات العامة تساعدك على التصرف بهدوء، مع تذكير دائم بأن خطة طبيبك هي المرجع، وأن أعراض الخطر تحتاج مساعدة فورية.",
      en: "Blood sugar can fall or rise at any time, sometimes without clear warning. Knowing the signs and general first steps helps you act calmly — with your doctor's plan as the reference, and with dangerous symptoms treated as an emergency.",
    },
    heroFigure: "high-low-signs",
    lastReviewed: REVIEW_DATE,
    medicallyReviewedBy: "",
    intents: [
      "هبوط السكر",
      "انخفاض السكر أعراض",
      "ارتفاع السكر أعراض",
      "hypoglycemia symptoms",
      "15-15 rule",
      "hyperglycemia symptoms",
      "سكر 70 54",
    ],
  },
  measure: {
    id: "measure",
    seoKey: "diabetesMeasure",
    path: "/diabetes/measure-at-home",
    order: 7,
    nav: { ar: "القياس في المنزل", en: "Checking at home" },
    summary: {
      ar: "خطوات قياس السكر بجهاز القياس، وماذا تكتب في السجل.",
      en: "How to use a glucose meter, and what to write in your log.",
    },
    title: {
      ar: "كيف تقيس السكر في المنزل وتحتفظ بسجل واضح",
      en: "How to check blood sugar at home and keep a clear log",
    },
    description: {
      ar: "خطوات قياس السكر في المنزل بجهاز القياس، وما تكتبه في السجل، وكيف يساعدك سُكريفاي في تسجيل القراءات ومشاركتها مع الطبيب.",
      en: "How to check blood sugar at home with a meter, what to write in a log, and how Sukrify can help you record readings and share them with your doctor.",
    },
    ogSubtitle: { ar: "خطوات بسيطة وسجل منتظم", en: "Simple steps, steady log" },
    h1: { ar: "كيف تقيس السكر في المنزل", en: "How to check blood sugar at home" },
    lead: {
      ar: "القياس المنتظم في المنزل يساعدك أنت وطبيبك على رؤية الأنماط، لا مجرد رقم واحد. الخطوات قصيرة، وأهم جزء فيها هو التسجيل: القيمة والوقت وما كان يحدث حولها.",
      en: "Checking at home helps you and your doctor see patterns, not just one number. The steps are short, and the most important part is recording: the value, the time, and what was happening around it.",
    },
    heroFigure: "measure-steps",
    lastReviewed: REVIEW_DATE,
    medicallyReviewedBy: "",
    intents: [
      "كيف أقيس السكر في البيت",
      "طريقة قياس السكر",
      "how to check blood sugar at home",
      "blood glucose log",
      "glucose meter steps",
      "تسجيل قراءات السكر",
    ],
  },
};
