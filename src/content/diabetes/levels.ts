import type { DiabetesPage } from "./schema";
import { DIABETES_META, SOURCES } from "./meta";

export const levelsPage: DiabetesPage = {
  meta: DIABETES_META.levels,
  sections: [
    {
      kind: "prose",
      title: { ar: "قبل الأرقام: أي تحليل؟", en: "Before the numbers: which test?" },
      paragraphs: [
        {
          ar: "السكر الطبيعي ليس رقماً واحداً، لأن كل تحليل يقيس شيئاً مختلفاً: السكر الصائم يقيس الحالة بعد صيام، واختبار الجلوكوز يقيس الاستجابة لكمية سكر محددة، والسكر التراكمي يعطي متوسطاً لشهرين إلى ثلاثة. لذلك يجب مقارنة كل نتيجة بالجدول الخاص بذلك التحليل.",
          en: "There is no single normal number because each test measures something different: fasting glucose measures the body after fasting, an oral glucose tolerance test measures the response to a set amount of sugar, and A1C gives an average over two to three months. Each result should be compared with the table for that specific test.",
        },
        {
          ar: "الجدول التالي لنتائج التشخيص عند البالغين وفق المعايير الأمريكية (ADA) ومراكز السيطرة على الأمراض (CDC). الأرقام بوحدتي mg/dL وmmol/L. الطبيب يكرر التحليل أو يجمع بين أكثر من تحليل قبل تثبيت التشخيص.",
          en: "The table below shows adult diagnostic results under the widely used US criteria (ADA) and the CDC. Values are given in both mg/dL and mmol/L. Your doctor may repeat a test or combine tests before confirming a diagnosis.",
        },
      ],
    },
    {
      kind: "table",
      title: { ar: "نتائج التشخيص للبالغين", en: "Adult diagnostic ranges" },
      headers: [
        { ar: "التحليل", en: "Test" },
        { ar: "طبيعي", en: "Normal" },
        { ar: "ما قبل السكري", en: "Prediabetes" },
        { ar: "السكري", en: "Diabetes" },
      ],
      rows: [
        [
          { ar: "الصائم (8 ساعات دون طعام أو شراب غير الماء)", en: "Fasting (8 hours without food or drink except water)" },
          { ar: "أقل من 100 mg/dL (أقل من 5.6 mmol/L)", en: "Below 100 mg/dL (below 5.6 mmol/L)" },
          { ar: "100–125 mg/dL (5.6–6.9 mmol/L)", en: "100–125 mg/dL (5.6–6.9 mmol/L)" },
          { ar: "126 mg/dL أو أكثر (7.0 mmol/L أو أكثر)", en: "126 mg/dL or higher (7.0 mmol/L or higher)" },
        ],
        [
          { ar: "بعد ساعتين من اختبار تحمل الجلوكوز", en: "Two hours after an oral glucose tolerance test" },
          { ar: "أقل من 140 mg/dL (أقل من 7.8 mmol/L)", en: "Below 140 mg/dL (below 7.8 mmol/L)" },
          { ar: "140–199 mg/dL (7.8–11.0 mmol/L)", en: "140–199 mg/dL (7.8–11.0 mmol/L)" },
          { ar: "200 mg/dL أو أكثر (11.1 mmol/L أو أكثر)", en: "200 mg/dL or higher (11.1 mmol/L or higher)" },
        ],
        [
          { ar: "السكر التراكمي A1C", en: "HbA1c (A1C)" },
          { ar: "أقل من 5.7%", en: "Below 5.7%" },
          { ar: "5.7–6.4%", en: "5.7–6.4%" },
          { ar: "6.5% أو أكثر", en: "6.5% or higher" },
        ],
        [
          { ar: "عشوائي (في أي وقت)", en: "Random (any time of day)" },
          { ar: "لا يوجد نطاق طبيعي محدد لهذا التحليل", en: "No fixed normal range is used for this test" },
          { ar: "—", en: "—" },
          { ar: "200 mg/dL أو أكثر (11.1 mmol/L أو أكثر) مع أعراض واضحة", en: "200 mg/dL or higher (11.1 mmol/L or higher) with clear symptoms" },
        ],
      ],
      note: {
        ar: "قيم mmol/L تقريبية (mg/dL ÷ 18). قراءة واحدة فوق الحد لا تعني تشخيصاً مؤكداً؛ الطبيب يتحقق عبر تحليل آخر أو تكرار التحليل.",
        en: "mmol/L values are rounded (mg/dL ÷ 18). One reading above a cutoff does not confirm a diagnosis; your doctor checks with another test or a repeat.",
      },
    },
    {
      kind: "callout",
      tone: "info",
      title: { ar: "الصائم والفاطر: ماذا يعنيان؟", en: "Fasting and “fater”: what do they mean?" },
      paragraphs: [
        {
          ar: "في التحاليل، الصيام يعني الامتناع عن الطعام والشراب — ما عدا الماء — لمدة 8 ساعات على الأقل. أما كلمة «فاطر» في الاستخدام اليومي فتعني أن الشخص تناول الإفطار، وهي ليست تحليلاً طبياً بحد ذاتها. إذا طلب منك الطبيب تحليلاً «فاطراً» فاتبع تعليمات المعمل بدقة.",
          en: "For blood tests, fasting means no food or drink except water for at least 8 hours. The everyday Arabic word “fater” simply means someone has eaten breakfast; it is not a medical test by itself. If your doctor orders a test described as “fater”, follow the lab's instructions exactly.",
        },
        {
          ar: "اختبار تحمل الجلوكوز مختلف: تشرب كمية محددة من محلول سكري، وتُقاس النسبة قبلها وبعد ساعتين. لا تغيّر طريقة التحضير من نفسك.",
          en: "The oral glucose tolerance test is different: you drink a set amount of a sweet solution, and glucose is measured before and two hours after. Do not change the preparation instructions on your own.",
        },
      ],
    },
    {
      kind: "table",
      title: { ar: "أهداف عامة لمن يعيش مع السكري", en: "General targets for people living with diabetes" },
      intro: {
        ar: "هذه أهداف شائعة لمن يتعايش مع السكري (ولا يوجد حمل)، لكنها ليست أهدافك الشخصية. العمر، والأمراض الأخرى، وخطر هبوط السكر، والحالة الصحية عموماً تجعل الطبيب يعدلها.",
        en: "These are common targets for people living with diabetes (not pregnant), but they are not your personal targets. Age, other conditions, the risk of low blood sugar, and overall health lead your doctor to adjust them.",
      },
      headers: [
        { ar: "القياس", en: "Measure" },
        { ar: "الهدف العام الشائع", en: "Common general target" },
      ],
      rows: [
        [
          { ar: "قبل الأكل", en: "Before a meal" },
          { ar: "80–130 mg/dL (4.4–7.2 mmol/L)", en: "80–130 mg/dL (4.4–7.2 mmol/L)" },
        ],
        [
          { ar: "بعد ساعة إلى ساعتين من بدء الأكل", en: "One to two hours after starting a meal" },
          { ar: "أقل من 180 mg/dL (أقل من 10.0 mmol/L)", en: "Below 180 mg/dL (below 10.0 mmol/L)" },
        ],
        [
          { ar: "السكر التراكمي A1C", en: "HbA1c (A1C)" },
          { ar: "أقل من 7% (تقدير المتوسط اليومي أقل من 154 mg/dL)", en: "Below 7% (estimated average glucose below 154 mg/dL)" },
        ],
      ],
      note: {
        ar: "هذه الأهداف من ADA وCDC لمعظم البالغين غير الحوامل. الطبيب وحده يحدد أهدافك، وقد تكون أعلى أو أقل حسب حالتك.",
        en: "These targets are from the ADA and CDC for most non-pregnant adults. Only your doctor sets your targets, and they may be higher or lower for you.",
      },
    },
    {
      kind: "prose",
      title: { ar: "لماذا تختلف القراءات؟", en: "Why readings differ" },
      paragraphs: [
        {
          ar: "سكر الدم يتغير خلال اليوم بشكل طبيعي: الطعام يرفعه، والنشاط يخفضه، والمرض والتوتر والأدوية والنوم تؤثر كذلك. لذلك لا يُحكم على حالة واحدة من قراءة واحدة، بل من نمط متكرر. القراءة المنزلية المنظمة مع ملاحظات عن الأكل والنشاط تعطي طبيبك صورة أفضل بكثير من رقم منفصل.",
          en: "Blood sugar changes naturally through the day: food raises it, activity lowers it, and illness, stress, medicines, and sleep all have an effect. So a single reading is not a verdict; the pattern matters. A structured home log with notes about food and activity gives your doctor a much better picture than one isolated number.",
        },
        {
          ar: "إذا رصدت أرقاماً أعلى من المعتاد عدة مرات في نفس التوقيت، أو قراءات منخفضة متكررة، فاعرض السجل على طبيبك بدلاً من تعديل الدواء بنفسك.",
          en: "If you notice numbers higher than usual at the same time of day, or repeated lows, show the log to your doctor instead of changing your medicine yourself.",
        },
      ],
    },
    {
      kind: "links",
      title: { ar: "فهم أعمق", en: "Go deeper" },
      items: [
        {
          label: { ar: "السكر التراكمي HbA1c", en: "HbA1c (A1C)" },
          href: "/diabetes/hba1c",
          description: { ar: "المتوسط طويل المدى والنطاقات.", en: "The long-term average and its ranges." },
        },
        {
          label: { ar: "قياس السكر في المنزل", en: "Checking at home" },
          href: "/diabetes/measure-at-home",
          description: { ar: "خطوات القياس وما تكتبه في السجل.", en: "Meter steps and what to log." },
        },
        {
          label: { ar: "هبوط السكر وارتفاعه", en: "High and low blood sugar" },
          href: "/diabetes/high-and-low",
          description: { ar: "ما تفعله عند الخروج عن النطاق.", en: "What to do when readings go out of range." },
        },
      ],
    },
  ],
  faq: [
    {
      question: { ar: "ما معدل السكر الطبيعي بعد الأكل؟", en: "What is a normal blood sugar after eating?" },
      answer: {
        ar: "في اختبار تحمل الجلوكوز، تكون النتيجة الطبيعية أقل من 140 mg/dL (7.8 mmol/L) بعد ساعتين. أما من يتعايش مع السكري فالهدف العام الشائع بعد الأكل أقل من 180 mg/dL (10.0 mmol/L). لا تخلط بين الرقمين، وأهدافك يحددها طبيبك.",
        en: "On an oral glucose tolerance test, a normal result is below 140 mg/dL (7.8 mmol/L) after two hours. For people living with diabetes, the common general target after meals is below 180 mg/dL (10.0 mmol/L). Do not mix the two, and let your doctor set your targets.",
      },
    },
    {
      question: { ar: "قراءة 150 mg/dL هل هي مرتفعة؟", en: "Is a reading of 150 mg/dL high?" },
      answer: {
        ar: "تعتمد الإجابة على التوقيت ونوع التحليل. بعد الأكل، هي أقل من الهدف العام الشائع (180) لكنها أعلى من نتيجة تحمل الجلوكوز الطبيعية (140). قراءة واحدة لا تشخص السكري؛ راقب النمط واعرض القراءات على طبيبك.",
        en: "It depends on the timing and the test. After a meal, it is below the common general target of 180 but above the normal two-hour glucose test result of 140. A single reading does not diagnose diabetes; follow the pattern and discuss it with your doctor.",
      },
    },
    {
      question: { ar: "هل يختلف معدل السكر الطبيعي مع العمر؟", en: "Do normal blood sugar levels change with age?" },
      answer: {
        ar: "معايير تشخيص البالغين هي نفسها، لكن الأهداف العلاجية قد تكون أقل صرامة لكبار السن أو من لديهم أمراض أخرى أو خطر هبوط مرتفع. الطبيب يوازن بين الفوائد والمخاطر ويحدد الهدف الأنسب.",
        en: "Adult diagnostic criteria are the same, but treatment targets may be less strict for older adults or people with other conditions or a high risk of lows. Your doctor balances benefits and risks and sets the right target.",
      },
    },
    {
      question: { ar: "كم مرة أفحص سكر الدم؟", en: "How often should I check my blood sugar?" },
      answer: {
        ar: "يعتمد على نوع السكري والأدوية وخطة الطبيب. من التوقيتات الشائعة: عند الاستيقاظ، وقبل الأكل، وبعد ساعتين من بدء الأكل، وعند النوم. الطبيب قد يطلب قياسات إضافية حسب حالتك.",
        en: "It depends on your type of diabetes, medicines, and your doctor's plan. Common times include when you wake up, before a meal, two hours after starting a meal, and at bedtime. Your doctor may ask for extra checks.",
      },
    },
    {
      question: { ar: "هل يمكنني تشخيص نفسي من قراءة الجهاز؟", en: "Can I diagnose myself from a meter reading?" },
      answer: {
        ar: "لا. جهاز القياس المنزلي أداة متابعة، والتشخيص يحتاج تحاليل معتمدة يجريها الطبيب أو المختبر. إذا كانت لديك قراءات مرتفعة أو أعراض، احتفظ بالسجل واطلب تحليلاً رسمياً.",
        en: "No. A home meter is a tracking tool; diagnosis needs validated tests done by a doctor or lab. If you have high readings or symptoms, keep the log and ask for proper testing.",
      },
    },
  ],
  sources: [SOURCES.adaDiagnosis, SOURCES.adaChecking, SOURCES.cdcA1c, SOURCES.cdcManage, SOURCES.cdcMonitoring],
  related: ["hba1c", "measure", "high-low"],
};
