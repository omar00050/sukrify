import type { DiabetesPage } from "./schema";
import { DIABETES_META, SOURCES } from "./meta";

export const hba1cPage: DiabetesPage = {
  meta: DIABETES_META.hba1c,
  sections: [
    {
      kind: "prose",
      title: { ar: "ما هو السكر التراكمي؟", en: "What is HbA1c?" },
      paragraphs: [
        {
          ar: "عندما يدخل الجلوكوز إلى الدم، يلتصق جزء منه بهيموغلوبين خلايا الدم الحمراء. وكلما كان متوسط السكر أعلى، زادت نسبة الهيموغلوبين المرتبط بالسكر. وبما أن خلايا الدم الحمراء تتجدد خلال حوالي ثلاثة أشهر، يعطي تحليل HbA1c صورة لمتوسط سكر الدم خلال الشهرين إلى الثلاثة الماضية.",
          en: "When glucose enters the blood, some of it attaches to the hemoglobin inside red blood cells. The higher your average glucose, the higher the share of hemoglobin with glucose attached. Because red blood cells renew over about three months, the HbA1c test reflects your average blood sugar over the past two to three months.",
        },
        {
          ar: "هذا التحليل لا يحتاج صياماً، ويمكن أن يُجرى في أي وقت من اليوم. وهو مختلف عن قراءة جهاز القياس، التي تخبرك عن لحظة واحدة.",
          en: "The test does not require fasting and can be done at any time of day. It is different from a meter reading, which tells you about one moment.",
        },
      ],
    },
    {
      kind: "table",
      title: { ar: "نطاقات السكر التراكمي", en: "HbA1c ranges" },
      headers: [
        { ar: "التصنيف", en: "Category" },
        { ar: "السكر التراكمي", en: "HbA1c" },
        { ar: "المعنى باختصار", en: "What it means" },
      ],
      rows: [
        [
          { ar: "طبيعي", en: "Normal" },
          { ar: "أقل من 5.7%", en: "Below 5.7%" },
          { ar: "متوسط سكر الدم ضمن النطاق الطبيعي عند البالغين.", en: "Average blood sugar within the normal adult range." },
        ],
        [
          { ar: "ما قبل السكري", en: "Prediabetes" },
          { ar: "5.7–6.4%", en: "5.7–6.4%" },
          { ar: "أعلى من الطبيعي، وفرصة جيدة لتغيير المسار.", en: "Higher than normal, and a good chance to change the course." },
        ],
        [
          { ar: "السكري", en: "Diabetes" },
          { ar: "6.5% أو أكثر", en: "6.5% or higher" },
          { ar: "نطاق تشخيصي عند البالغين، ويؤكده الطبيب بتحليل آخر.", en: "A diagnostic range for adults, confirmed by the doctor with another test." },
        ],
      ],
      note: {
        ar: "لمن لديه سكري، الهدف العام الشائع عند كثير من البالغين هو أقل من 7%، لكن الطبيب يعدّل الهدف حسب العمر والحالة وخطر هبوط السكر.",
        en: "For people with diabetes, a common general target for many adults is below 7%, but your doctor adjusts it based on age, health, and the risk of low blood sugar.",
      },
    },
    {
      kind: "callout",
      tone: "info",
      title: { ar: "وحدتان لنفس النتيجة", en: "Two units, one result" },
      paragraphs: [
        {
          ar: "بعض الدول تكتب النتيجة كنسبة مئوية (%)، وأخرى بوحدة mmol/mol. الرقمان يعبّران عن النتيجة نفسها؛ فمثلاً 6.5% تعادل 48 mmol/mol حسب NHS. لا تقارن رقمين من وحدتين مختلفتين دون تحويل.",
          en: "Some countries report the result as a percentage (%), while others use mmol/mol. The two numbers express the same result; for example, 6.5% equals 48 mmol/mol according to the NHS. Do not compare numbers from two different units without converting.",
        },
      ],
    },
    {
      kind: "table",
      title: { ar: "تقدير المتوسط اليومي (eAG)", en: "Estimated average glucose (eAG)" },
      intro: {
        ar: "يمكن تحويل نتيجة HbA1c إلى متوسط تقديري بالسكر اليومي بوحدة mg/dL، ليقترب من الأرقام التي تراها على الجهاز. هذه أمثلة من ADA:",
        en: "An HbA1c result can be translated into an estimated average glucose in mg/dL, closer to the numbers you see on a meter. These examples come from the ADA:",
      },
      headers: [
        { ar: "السكر التراكمي", en: "HbA1c" },
        { ar: "المتوسط التقديري", en: "Estimated average" },
      ],
      rows: [
        [{ ar: "6%", en: "6%" }, { ar: "حوالي 126 mg/dL", en: "About 126 mg/dL" }],
        [{ ar: "6.5%", en: "6.5%" }, { ar: "حوالي 140 mg/dL", en: "About 140 mg/dL" }],
        [{ ar: "7%", en: "7%" }, { ar: "حوالي 154 mg/dL", en: "About 154 mg/dL" }],
        [{ ar: "8%", en: "8%" }, { ar: "حوالي 183 mg/dL", en: "About 183 mg/dL" }],
        [{ ar: "9%", en: "9%" }, { ar: "حوالي 212 mg/dL", en: "About 212 mg/dL" }],
        [{ ar: "10%", en: "10%" }, { ar: "حوالي 240 mg/dL", en: "About 240 mg/dL" }],
      ],
      note: {
        ar: "المتوسط التقديري للفهم فقط، وليس قراءة فعلية. القراءات اليومية تبقى الأهم لاتخاذ القرارات اليومية مع طبيبك.",
        en: "The estimate is for understanding only, not an actual reading. Daily readings remain the key for day-to-day decisions with your doctor.",
      },
    },
    {
      kind: "prose",
      title: { ar: "كيف تستخدم النتيجة؟", en: "How to use the result" },
      paragraphs: [
        {
          ar: "يعطي HbA1c الصورة الكبيرة: هل كان متوسط السكر خلال الأشهر الماضية قريباً من الهدف أم لا. أما القياس اليومي فيعطي التفاصيل: ماذا حدث بعد وجبة معينة، أو قبل الرياضة، أو عند الاستيقاظ. عند الجمع بين الاثنين يستطيع طبيبك تعديل الخطة بدقة أكبر.",
          en: "HbA1c gives the big picture: was your average blood sugar close to the target over recent months? Daily checking gives the details: what happened after a specific meal, before exercise, or on waking. Together, they help your doctor adjust the plan more precisely.",
        },
        {
          ar: "وفق ADA وCDC، يُجرى التحليل مرتين في السنة على الأقل لمن لديه سكري ويحقق أهدافه، وقد يطلبه الطبيب أكثر عند تغيير العلاج أو عندما لا تكون النتائج ضمن الهدف. التحليل المختبري هو المرجع؛ تقديرات التطبيقات — مثل «تقدير السكر التراكمي (GMI)» في سُكريفاي — ليست نتيجة مخبرية ولا تغني عن التحليل.",
          en: "According to the ADA and CDC, people with diabetes who are meeting their goals should have the test at least twice a year, and more often when treatment changes or results are not at target. The lab test is the reference; app estimates — such as Sukrify's “Estimated HbA1c (GMI)” — are not lab results and do not replace the test.",
        },
      ],
    },
    {
      kind: "links",
      title: { ar: "صفحات مرتبطة", en: "Related pages" },
      items: [
        {
          label: { ar: "معدل السكر الطبيعي", en: "Normal blood sugar levels" },
          href: "/diabetes/blood-sugar-levels",
          description: { ar: "جدول الصائم وبعد الأكل والأهداف العامة.", en: "Fasting, after-meal, and general target tables." },
        },
        {
          label: { ar: "القياس في المنزل", en: "Checking at home" },
          href: "/diabetes/measure-at-home",
          description: { ar: "كيف تبني سجلاً يفيد الطبيب.", en: "How to build a log your doctor can use." },
        },
        {
          label: { ar: "الرسوم والاتجاهات في سُكريفاي", en: "Charts and trends in Sukrify" },
          href: "/guide#charts",
          description: { ar: "كيف تعرض القراءات على شكل اتجاهات.", en: "How readings become trends and charts." },
        },
      ],
    },
  ],
  faq: [
    {
      question: { ar: "هل يحتاج تحليل السكر التراكمي صياماً؟", en: "Does the HbA1c test need fasting?" },
      answer: {
        ar: "لا. يمكن إجراؤه في أي وقت، ولا يحتاج صياماً. هذا يجعله أسهل من بعض التحاليل الأخرى التي تتطلب الصيام.",
        en: "No. It can be done at any time and does not require fasting, which makes it easier than some other tests.",
      },
    },
    {
      question: { ar: "ما الفرق بين السكر التراكمي وسكر الدم العادي؟", en: "What is the difference between HbA1c and a regular blood sugar reading?" },
      answer: {
        ar: "قراءة الجهاز تصف لحظة واحدة، وقد تتأثر بوجبة أو نشاط أو توتر. أما HbA1c فيصف متوسط الشهرين إلى الثلاثة الماضية. الاثنان مكملان: الأول للتفاصيل، والثاني للصورة العامة.",
        en: "A meter reading describes one moment and can be affected by a meal, activity, or stress. HbA1c describes the average over the past two to three months. They complement each other: details versus the big picture.",
      },
    },
    {
      question: { ar: "هل 7% نتيجة جيدة؟", en: "Is 7% a good HbA1c?" },
      answer: {
        ar: "بالنسبة لكثير من البالغين المصابين بالسكري، الهدف العام الشائع هو أقل من 7%. لكن الهدف المناسب لك قد يختلف مع العمر أو الأمراض الأخرى أو خطر هبوط السكر. ناقش نتيجتك مع طبيبك.",
        en: "For many adults with diabetes, the common general target is below 7%. But your right target may differ with age, other conditions, or the risk of low blood sugar. Discuss your result with your doctor.",
      },
    },
    {
      question: { ar: "هل يمكن تقدير السكر التراكمي من قراءات الجهاز؟", en: "Can I estimate HbA1c from meter readings?" },
      answer: {
        ar: "بعض التطبيقات تعرض تقديراً عند توفر قراءات كافية على مدى فترة، ومنها سُكريفاي (تقدير GMI) مع تنبيه واضح أنه ليس تحليلاً مخبرياً. استخدمه للاطمئنان اليومي، واعتمد على تحليل المختبر عند اتخاذ قرارات العلاج.",
        en: "Some apps show an estimate when enough readings cover a period, including Sukrify's GMI estimate with a clear note that it is not a lab test. Use it for day-to-day reassurance and rely on the lab result for treatment decisions.",
      },
    },
    {
      question: { ar: "كم مرة أفحص السكر التراكمي؟", en: "How often should I have my HbA1c checked?" },
      answer: {
        ar: "على الأقل مرتين في السنة لمن لديه سكري ويحقق أهدافه، وفق ADA وCDC. قد يطلبه طبيبك كل ثلاثة أشهر عند تغيير الدواء أو عند عدم الوصول إلى الهدف.",
        en: "At least twice a year for people with diabetes who are meeting their goals, according to the ADA and CDC. Your doctor may order it every three months after a treatment change or when results are not at target.",
      },
    },
  ],
  sources: [SOURCES.adaA1c, SOURCES.cdcA1c, SOURCES.nhsHba1c],
  related: ["levels", "measure", "high-low"],
};
