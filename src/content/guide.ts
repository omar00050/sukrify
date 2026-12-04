export type GuideLocale = "ar" | "en";

type Copy = Record<GuideLocale, string>;

export type GuideScreenshotKey =
  | "dashboard"
  | "reading"
  | "camera"
  | "batch"
  | "profile"
  | "share"
  | "contributors";

export interface GuideScreenshot {
  key: GuideScreenshotKey;
  alt: Copy;
  caption: Copy;
}

export interface GuideSection {
  id: string;
  icon:
    | "start"
    | "users"
    | "pencil"
    | "camera"
    | "layers"
    | "syringe"
    | "chart"
    | "share"
    | "usersRound"
    | "fileText"
    | "install"
    | "help";
  title: Copy;
  intro: Copy;
  steps?: Copy[];
  tips?: Copy[];
  note?: Copy;
  screenshot?: GuideScreenshot;
}

export interface GuideFaqItem {
  question: Copy;
  answer: Copy;
}

export const GUIDE_SECTIONS: GuideSection[] = [
  {
    id: "getting-started",
    icon: "start",
    title: { ar: "ابدأ الآن", en: "Getting started" },
    intro: {
      ar: "يعمل سُكريفاي بطريقتين: وضع محلي على هذا الجهاز دون حساب، أو حساب سحابي يزامن ملفاتك بين أجهزتك. كل شيء يبدأ من لوحة التحكم.",
      en: "Sukrify works in two ways: a local mode on this device with no account, or a cloud account that syncs your profiles across devices. Everything starts from the dashboard.",
    },
    steps: [
      {
        ar: "افتح التطبيق من المتصفح، أو ثبّته على الشاشة الرئيسية من زر «تثبيت التطبيق».",
        en: "Open the app in your browser, or install it on your home screen from the “Install app” button.",
      },
      {
        ar: "اختر «ابدأ الآن» للعمل محلياً، أو «إنشاء حساب» لمزامنة القراءات والوصول إليها من أي جهاز.",
        en: "Choose “Get started” to work locally, or “Create account” to sync readings and reach them from any device.",
      },
      {
        ar: "أضف أول ملف مريض، ثم سجّل أول قراءة يدوياً أو عبر الكاميرا.",
        en: "Add your first patient profile, then record your first reading manually or with the camera.",
      },
    ],
    tips: [
      {
        ar: "الوضع المحلي يحفظ بياناتك في هذا المتصفح فقط. أنشئ حساباً وانقل بياناتك من لوحة التحكم عندما تريد المزامنة.",
        en: "Local mode keeps your data in this browser only. Create an account and move your data from the dashboard whenever you want to sync.",
      },
    ],
    screenshot: {
      key: "dashboard",
      alt: {
        ar: "لوحة تحكم سُكريفاي على الجوال وفيها بطاقات المرضى آخر قراءة لكل ملف",
        en: "Sukrify dashboard on mobile showing patient cards with the latest reading for each profile",
      },
      caption: {
        ar: "لوحة التحكم تجمع ملفاتك وآخر قراءة لكل ملف في مكان واحد.",
        en: "The dashboard brings your profiles and latest readings together.",
      },
    },
  },
  {
    id: "patients",
    icon: "users",
    title: { ar: "ملفات المرضى", en: "Patients and profiles" },
    intro: {
      ar: "أنشئ ملفاً مستقلاً لكل شخص تتابعه. يحمل كل ملف وحدته المفضلة ونوع السكري ومنطقته الزمنية، مما يبقي القراءات دقيقة حتى عبر المناطق الزمنية المختلفة.",
      en: "Create a separate profile for each person you follow. Every profile keeps its own preferred unit, diabetes type, and time zone, so readings stay accurate even across time zones.",
    },
    steps: [
      {
        ar: "من لوحة التحكم اضغط «إضافة ملف» واملأ الاسم المعروض وسنة الميلاد ونوع السكري.",
        en: "From the dashboard, press “Add profile” and fill in the display name, birth year, and diabetes type.",
      },
      {
        ar: "اختر الوحدة: mg/dL أو mmol/L لكل ملف على حدة.",
        en: "Pick the unit per profile: mg/dL or mmol/L.",
      },
      {
        ar: "حدّد المنطقة الزمنية الصحيحة للمريض كي تُحفظ أوقات القراءات كما قيست فعلياً.",
        en: "Set the patient’s correct time zone so reading times are stored exactly as measured.",
      },
    ],
    tips: [
      {
        ar: "الاسم الكامل يظهر لك فقط؛ والاسم المعروض هو ما يراه المشاهدون عند مشاركة الملف.",
        en: "The full name stays private to you; the display name is what viewers see when you share a profile.",
      },
    ],
  },
  {
    id: "manual-reading",
    icon: "pencil",
    title: { ar: "تسجيل قراءة يدوياً", en: "Recording a reading manually" },
    intro: {
      ar: "الطريقة الأسرع لتسجيل قياس من جهاز القياس أو من الذاكرة. أدخل القيمة والوقت، وأضف السياق والملاحظات لتقرأ النمط لاحقاً بوضوح.",
      en: "The fastest way to log a meter measurement or a reading from memory. Enter the value and time, then add context and notes so the pattern is clear later.",
    },
    steps: [
      {
        ar: "افتح ملف المريض واضغط «إضافة قراءة».",
        en: "Open the patient profile and press “Add reading”.",
      },
      {
        ar: "أدخل القيمة أو اختر HI / LO، وراجع التاريخ والوقت.",
        en: "Enter the value or choose HI / LO, then review the date and time.",
      },
      {
        ar: "حدّد السياق (صائم، قبل الوجبة، بعد الوجبة، قبل النوم)، وأضف ملاحظة أو جرعة إنسولين إن أردت.",
        en: "Select the context (fasting, before meal, after meal, before bed), and add an optional note or insulin dose.",
      },
    ],
    tips: [
      {
        ar: "تستطيع تعديل أي قراءة لاحقاً من قائمة القراءات في صفحة الملف.",
        en: "You can edit any reading later from the readings list on the profile page.",
      },
    ],
    screenshot: {
      key: "reading",
      alt: {
        ar: "نموذج إضافة قراءة في سُكريفاي مع حقول القيمة والتاريخ والوقت والسياق والملاحظات",
        en: "Sukrify add-reading form with value, date, time, context, and notes fields",
      },
      caption: {
        ar: "نموذج القراءة اليدوية: القيمة، الوقت، السياق، والملاحظات.",
        en: "Manual reading form: value, time, context, and notes.",
      },
    },
  },
  {
    id: "camera-reading",
    icon: "camera",
    title: { ar: "قراءة المتر بالكاميرا", en: "Reading a meter with the camera" },
    intro: {
      ar: "صوّر شاشة جهاز القياس ليملأ سُكريفاي القيمة والوقت تلقائياً. تتم المعالجة الأساسية على جهازك، وتعمل القراءة دون إنترنت.",
      en: "Photograph the meter screen and Sukrify fills in the value and time. Core processing happens on your device, and reading works offline.",
    },
    steps: [
      {
        ar: "من صفحة الملف افتح «الكاميرا» واسمح بالوصول إليها.",
        en: "From the profile page, open “Camera” and allow access.",
      },
      {
        ar: "ضع شاشة المتر داخل إطار التوجيه، وتأكد من وضوح الأرقام.",
        en: "Place the meter display inside the alignment frame and make sure the digits are clear.",
      },
      {
        ar: "التقط الصورة أو انتظر الالتقاط التلقائي، ثم راجع القيمة والوقت قبل الحفظ.",
        en: "Capture the photo or wait for auto-capture, then review the value and time before saving.",
      },
    ],
    tips: [
      {
        ar: "قرّب المتر لملء الإطار، وتجنّب الظل والانعكاسات، وثبّت يدك لحظة التصوير.",
        en: "Move the meter close to fill the frame, avoid shadows and glare, and hold steady at the moment of capture.",
      },
      {
        ar: "استخدم إضاءة الغرفة أو إضاءة خلفية على الشاشة بدلاً من فلاش الكاميرا المباشر.",
        en: "Use room light or a backlight on the screen rather than a direct camera flash.",
      },
    ],
    screenshot: {
      key: "camera",
      alt: {
        ar: "شاشة الكاميرا في سُكريفاي مع إطار محاذاة شاشة جهاز القياس وأزرار الفلاش والالتقاط",
        en: "Sukrify camera screen with the meter alignment frame, flash control, and capture button",
      },
      caption: {
        ar: "شاشة الكاميرا مع إطار التوجيه والتحكم بالفلاش والالتقاط التلقائي.",
        en: "Camera screen with the alignment frame, flash control, and auto-capture.",
      },
    },
  },
  {
    id: "batch",
    icon: "layers",
    title: { ar: "دفعة صور وذاكرة الجهاز", en: "Batches and meter memory" },
    intro: {
      ar: "سجّل قراءات عدة أيام دفعة واحدة من صور محفوظة في الاستوديو أو من ذاكرة جهاز القياس، ثم راجع المسودات قبل الحفظ.",
      en: "Log several days of readings at once from photos in your gallery or the meter’s memory, then review the drafts before saving.",
    },
    steps: [
      {
        ar: "من الملف اختر وضع «الدفعة» وأضف صورة أو أكثر.",
        en: "From the profile, choose “Batch” mode and add one or more photos.",
      },
      {
        ar: "يعالج سُكريفاي الصور ويحوّلها إلى مسودات قابلة للتعديل، مع كشف القراءات المكررة.",
        en: "Sukrify processes the photos into editable drafts and detects duplicate readings.",
      },
      {
        ar: "راجع القيم والتواريخ، صحّح ما يلزم، ثم احفظ الدفعة كاملة.",
        en: "Review the values and dates, correct anything needed, then save the whole batch.",
      },
    ],
    tips: [
      {
        ar: "عندما تكون الصورة غير واضحة يظهر خيار «جرّب الذكاء الاصطناعي» بعد تأكيد الصورة، ويعمل تلقائياً عند توفر الاتصال ومفاتيح الخدمة.",
        en: "When a photo is unclear, “Try AI” appears after the retake hint, and the free AI step runs automatically when online and configured.",
      },
    ],
    screenshot: {
      key: "batch",
      alt: {
        ar: "مساحة الدفعة في سُكريفاي لمراجعة عدة قراءات مقروءة من الصور قبل حفظها",
        en: "Sukrify batch workspace for reviewing several photo-read readings before saving",
      },
      caption: {
        ar: "مساحة الدفعة لمراجعة عدة قراءات قبل حفظها.",
        en: "Batch workspace for reviewing multiple readings before saving.",
      },
    },
  },
  {
    id: "insulin",
    icon: "syringe",
    title: { ar: "الإنسولين والجرعات", en: "Insulin and doses" },
    intro: {
      ar: "أضف أنواع الإنسولين التي تستخدمها (سريع أو طويل)، ثم اربط الجرعات بالقراءات لتظهر لك العلاقة بين الجرعة والقياس.",
      en: "Add the insulin types you use (rapid or long acting), then link doses to readings to see how doses relate to measurements.",
    },
    steps: [
      {
        ar: "من قائمة الملف افتح «إعدادات الملف» وأضف أنواع الإنسولين.",
        en: "From the profile menu, open “Profile settings” and add insulin types.",
      },
      {
        ar: "عند تسجيل قراءة جديدة أضف الجرعة والوحدة المستخدمة.",
        en: "When adding a new reading, include the dose and units used.",
      },
      {
        ar: "راجع آخر الجرعات في صفحة الملف لملاحظة الأنماط قبل زيارة الطبيب.",
        en: "Review recent doses on the profile page to spot patterns before a doctor visit.",
      },
    ],
    note: {
      ar: "الجرعات المسجلة للتوثيق فقط. لا يقدّم سُكريفاي توصيات جرعات، والالتزام بخطة الطبيب هو الأساس.",
      en: "Logged doses are for documentation only. Sukrify gives no dose recommendations; always follow your care team’s plan.",
    },
  },
  {
    id: "charts",
    icon: "chart",
    title: { ar: "المخططات والنطاقات", en: "Charts and ranges" },
    intro: {
      ar: "تعرض صفحة الملف توزيع القراءات على النطاقات، والمتوسطات، والمخطط الزمني، مع فترات 7 و14 و30 و90 يوماً.",
      en: "The profile page shows range distribution, averages, and the trend chart across 7, 14, 30, and 90-day windows.",
    },
    steps: [
      {
        ar: "بدّل فترة العرض من أعلى القسم لمقارنة الأسبوع بالشهر.",
        en: "Switch the time window at the top of the section to compare a week with a month.",
      },
      {
        ar: "تابع نسب الوقت ضمن النطاق 70–180 mg/dL لكل وحدة.",
        en: "Track time in range against 70–180 mg/dL in your preferred unit.",
      },
      {
        ar: "افتح «النشاط» لرؤية سجل التغييرات والقراءات الأخيرة.",
        en: "Open “Activity” to see the change log and recent readings.",
      },
    ],
    note: {
      ar: "النطاقات المرجعية للتوعية فقط وليست تشخيصاً أو نصيحة طبية. قرارات العلاج تبقى لطبيبك، واتصل بالطوارئ عند أعراض انخفاض أو ارتفاع شديد.",
      en: "Reference ranges are informational only and are not a diagnosis or medical advice. Treatment decisions stay with your doctor; seek emergency care for severe low or high symptoms.",
    },
    screenshot: {
      key: "profile",
      alt: {
        ar: "صفحة ملف المريض في سُكريفاي مع المخطط الزمني وتوزيع النطاقات",
        en: "Sukrify patient profile page with the trend chart and range distribution",
      },
      caption: {
        ar: "المخطط الزمني وتوزيع النطاقات خلال آخر ٣٠ يوماً.",
        en: "Trend chart and range distribution over the last 30 days.",
      },
    },
  },
  {
    id: "sharing",
    icon: "share",
    title: { ar: "المشاركة ورمز QR", en: "Sharing and QR codes" },
    intro: {
      ar: "شارك قراءات ملف مع طبيب أو فرد من العائلة عبر رابط مشاهدين أو رمز QR، مع تحكم كامل فيما يُعرض لمن.",
      en: "Share a profile’s readings with a doctor or family member through a viewer link or QR code, with full control over who sees what.",
    },
    steps: [
      {
        ar: "من صفحة الملف اختر «مشاركة الملف».",
        en: "On the profile page, choose “Share profile”.",
      },
      {
        ar: "فعّل المشاركة العامة لإنشاء رابط ورمز QR للمشاهدين.",
        en: "Enable public sharing to generate a viewer link and QR code.",
      },
      {
        ar: "أوقف المشاركة أو أضف مشاهدين في أي وقت من النافذة نفسها.",
        en: "Disable sharing or add viewers anytime from the same dialog.",
      },
    ],
    tips: [
      {
        ar: "روابط المشاركة تعرض الاسم المعروض والقراءات فقط، ولا تكشف بريدك الإلكتروني.",
        en: "Share links show only the display name and readings; your email is never exposed.",
      },
    ],
    screenshot: {
      key: "share",
      alt: {
        ar: "نافذة مشاركة ملف في سُكريفاي مع رابط المشاهدين ورمز QR",
        en: "Sukrify profile share dialog with viewer link and QR code",
      },
      caption: {
        ar: "نافذة المشاركة مع رابط المشاهدين ورمز QR.",
        en: "Share dialog with the viewer link and QR code.",
      },
    },
  },
  {
    id: "contributors",
    icon: "usersRound",
    title: { ar: "المساهمون والموافقات والسجل", en: "Contributors, approvals, and activity" },
    intro: {
      ar: "يمكن لمن يساعدك في المتابعة اقتراح قراءات، لكن لا تدخل أي قراءة مقترحة إلى السجل قبل موافقتك.",
      en: "People helping you can propose readings, but no proposed reading enters the record without your approval.",
    },
    steps: [
      {
        ar: "أضف مساهماً إلى الملف من قسم المساهمين.",
        en: "Add a contributor to the profile from the contributors section.",
      },
      {
        ar: "راجع «الموافقات» واقبل أو ارفض كل قراءة مقترحة.",
        en: "Review “Approvals” and accept or decline each proposed reading.",
      },
      {
        ar: "تابع سجل النشاط لمعرفة من أضاف أو عدّل ماذا ومتى.",
        en: "Follow the activity log to see who added or changed what, and when.",
      },
    ],
    screenshot: {
      key: "contributors",
      alt: {
        ar: "قسم المساهمين والموافقات داخل صفحة الملف في سُكريفاي",
        en: "The contributors and approvals section inside the Sukrify profile page",
      },
      caption: {
        ar: "قسم المساهمين والموافقات داخل صفحة الملف.",
        en: "The contributors and approvals section inside the profile page.",
      },
    },
  },
  {
    id: "pdf",
    icon: "fileText",
    title: { ar: "تصدير تقرير PDF", en: "Exporting a PDF report" },
    intro: {
      ar: "صدّر تقريراً أنيقاً وجاهزاً للطباعة لزيارة الطبيب، يشمل الملخص والقراءات والجرعات خلال الفترة التي تختارها.",
      en: "Export a clean, print-ready report for a doctor visit with the summary, readings, and doses for the period you choose.",
    },
    steps: [
      {
        ar: "من صفحة الملف اضغط زر «PDF».",
        en: "On the profile page, press the “PDF” button.",
      },
      {
        ar: "اختر الفترة واللغة، ثم نزّل التقرير.",
        en: "Choose the date range and language, then download the report.",
      },
      {
        ar: "يفتح الملف في أي قارئ PDF ويحمل علامة سُكريفاي مع إخلاء المسؤولية الطبي.",
        en: "The file opens in any PDF reader and carries the Sukrify mark with the medical disclaimer.",
      },
    ],
  },
  {
    id: "install",
    icon: "install",
    title: { ar: "تثبيت التطبيق والإشعارات", en: "Installing the app and notifications" },
    intro: {
      ar: "سُكريفاي تطبيق ويب تقدمي (PWA) يعمل بملء الشاشة وبدون اتصال بعد التثبيت، مع إشعارات اختيارية للمشاهدين عند وصول قراءات جديدة.",
      en: "Sukrify is a progressive web app (PWA) that runs full screen and offline after installation, with optional viewer notifications when new readings arrive.",
    },
    steps: [
      {
        ar: "على Android وChrome: افتح قائمة المتصفح واختر «تثبيت التطبيق»، أو استخدم زر التثبيت داخل التطبيق.",
        en: "On Android and Chrome: open the browser menu and choose “Install app”, or use the in-app install button.",
      },
      {
        ar: "على iPhone: من Safari اختر «مشاركة» ثم «إضافة إلى الشاشة الرئيسية».",
        en: "On iPhone: in Safari, choose “Share” then “Add to Home Screen”.",
      },
      {
        ar: "فعّل الإشعارات من صفحة الملف أو الإعدادات لمتابعة القراءات الجديدة.",
        en: "Enable notifications from the profile page or settings to follow new readings.",
      },
    ],
    tips: [
      {
        ar: "إشعارات الويب على iPhone تتطلب iOS 16.4 أو أحدث بعد إضافة التطبيق إلى الشاشة الرئيسية.",
        en: "Web push on iPhone requires iOS 16.4 or later after adding the app to the home screen.",
      },
      {
        ar: "عند انقطاع الاتصال تُحفظ التغييرات على جهازك وتُرفع تلقائياً عند عودة الشبكة، وتبقى البيانات المحمّلة سابقاً متاحة للقراءة. تحديثات القراءة المباشرة ومساعدة الكاميرا عبر الإنترنت تحتاج اتصالاً.",
        en: "When you are offline, changes are saved on this device and upload automatically when the connection returns; previously loaded data stays readable. Live updates and online camera-reading help need a connection.",
      },
    ],
  },
];

export const GUIDE_FAQ: GuideFaqItem[] = [
  {
    question: {
      ar: "هل سُكريفاي بديل عن الطبيب أو جهاز القياس؟",
      en: "Is Sukrify a replacement for my doctor or glucose meter?",
    },
    answer: {
      ar: "لا. سُكريفاي أداة لتتبع القراءات وتنظيمها، وليس جهازاً طبياً ولا بديلاً عن الاستشارة. استخدم دائماً جهاز قياس معتمداً واتبع خطة فريقك الطبي.",
      en: "No. Sukrify is a tracking and organization tool, not a medical device or a substitute for advice. Always use an approved meter and follow your care team’s plan.",
    },
  },
  {
    question: {
      ar: "أين تُخزَّن بياناتي؟",
      en: "Where is my data stored?",
    },
    answer: {
      ar: "في الوضع المحلي تبقى القراءات داخل متصفحك على هذا الجهاز. مع الحساب تُخزَّن في قاعدة بيانات الخادم الخاص بالتطبيق وترتبط بحسابك فقط.",
      en: "In local mode, readings stay in your browser on this device. With an account, they are stored in the app’s server database and tied to your account only.",
    },
  },
  {
    question: {
      ar: "هل تعمل قراءة الكاميرا دون إنترنت؟",
      en: "Does the camera reading work offline?",
    },
    answer: {
      ar: "نعم. المعالجة الأساسية لصور شاشة المتر تجري على جهازك. خطوة الذكاء الاصطناعي الاختيارية تحتاج اتصالاً، وتُستدعى فقط عند الحاجة وبموافقتك.",
      en: "Yes. Core meter-screen processing runs on your device. The optional AI step needs a connection and is only called when needed and with your consent.",
    },
  },
  {
    question: {
      ar: "هل يمكنني استخدام التطبيق دون حساب؟",
      en: "Can I use the app without an account?",
    },
    answer: {
      ar: "نعم، الوضع المحلي كامل الوظائف الأساسية دون تسجيل. يمكنك لاحقاً إنشاء حساب ونقل بياناتك من لوحة التحكم.",
      en: "Yes, local mode offers the core features without signing up. You can create an account later and move your data from the dashboard.",
    },
  },
  {
    question: {
      ar: "من يرى بيانات ملفي عند المشاركة؟",
      en: "Who can see my profile data when I share it?",
    },
    answer: {
      ar: "فقط من يملك رابط المشاهدة أو رمز QR، وبالبيانات التي تختار عرضها. يمكنك إيقاف المشاركة في أي وقت، ولا يظهر بريدك الإلكتروني أبداً.",
      en: "Only people with the viewer link or QR code, limited to what you choose to show. You can stop sharing anytime, and your email is never displayed.",
    },
  },
  {
    question: {
      ar: "ما دقة قراءة الصور؟",
      en: "How accurate is photo reading?",
    },
    answer: {
      ar: "تكون الدقة عالية في الإضاءة الجيدة وشاشات القياس الواضحة. راجع دائماً القيمة المستخرجة قبل الحفظ، وعدّل يدوياً عند الشك.",
      en: "Accuracy is high with good lighting and clear meter screens. Always review the extracted value before saving and correct it manually when in doubt.",
    },
  },
  {
    question: {
      ar: "كيف أحذف حسابي أو بياناتي؟",
      en: "How do I delete my account or data?",
    },
    answer: {
      ar: "من إعدادات الحساب يمكنك تصدير بياناتك ثم حذف الحساب نهائياً. في الوضع المحلي امسح بيانات الموقع من إعدادات المتصفح.",
      en: "From account settings you can export your data, then permanently delete the account. In local mode, clear the site data from your browser settings.",
    },
  },
  {
    question: {
      ar: "هل يُستخدم الذكاء الاصطناعي في كل قراءة؟",
      en: "Is AI used for every reading?",
    },
    answer: {
      ar: "لا. تُجرَّب القراءة على الجهاز أولاً، ولا تُستخدم خدمات الذكاء الاصطناعي إلا عند عدم اليقين وعند توفر الاتصال. الصور المصغّرة تُرسل للقراءة فقط ولا تُخزَّن.",
      en: "No. On-device reading runs first, and AI services are used only when confidence is low and a connection is available. Downscaled images are sent for reading only and are not stored.",
    },
  },
];

export function guideCopy(locale: GuideLocale, copy: Copy): string {
  return copy[locale];
}
