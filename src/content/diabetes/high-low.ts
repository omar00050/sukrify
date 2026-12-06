import type { DiabetesPage } from "./schema";
import { DIABETES_META, SOURCES } from "./meta";

export const highLowPage: DiabetesPage = {
  meta: DIABETES_META["high-low"],
  sections: [
    {
      kind: "callout",
      tone: "warning",
      title: { ar: "قبل أن تقرأ: خطتك هي المرجع", en: "Before you read: your plan is the reference" },
      paragraphs: [
        {
          ar: "هذه الصفحة تشرح العلامات والخطوات العامة من مصادر رسمية. لكن لكل شخص خطة يحددها طبيبه، وقد تختلف الجرعات والحدود. اتبع خطتك المكتوبة، وعلّم من حولك ما يجب فعله في الطوارئ.",
          en: "This page explains general signs and steps from official sources. But every person has a plan set by their doctor, and doses and thresholds differ. Follow your written plan, and make sure the people around you know what to do in an emergency.",
        },
      ],
    },
    {
      kind: "prose",
      title: { ar: "هبوط السكر (Hypoglycemia)", en: "Low blood sugar (hypoglycemia)" },
      paragraphs: [
        {
          ar: "يُعدّ السكر منخفضاً عندما ينزل تحت 70 mg/dL (3.9 mmol/L)، ويحتاج إلى تصرف سريع. الهبوط أكثر شيوعاً عند من يستخدم الأنسولين، وله أسباب منها: جرعة أنسولين أكبر من الحاجة، أو عدم تناول كمية كافية من الكربوهيدرات، أو نشاط بدني أكثر من المعتاد، أو تناول الكحول. لا تغيّر جرعات دوائك بنفسك؛ ناقش التكرار مع طبيبك.",
          en: "Blood sugar is considered low when it drops below 70 mg/dL (3.9 mmol/L) and needs prompt action. Lows are more common in people who use insulin, and causes include more insulin than needed, not eating enough carbohydrates, more physical activity than usual, or drinking alcohol. Do not change your doses on your own; discuss repeated lows with your doctor.",
        },
      ],
    },
    {
      kind: "list",
      title: { ar: "علامات الهبوط", en: "Signs of a low" },
      intro: {
        ar: "تختلف الأعراض من شخص لآخر، وقد تشمل:",
        en: "Symptoms vary from person to person and may include:",
      },
      items: [
        { ar: "سرعة ضربات القلب.", en: "A fast heartbeat." },
        { ar: "رجفة أو ارتعاش.", en: "Shaking or trembling." },
        { ar: "تعرّق.", en: "Sweating." },
        { ar: "توتر أو قلق أو عصبية.", en: "Nervousness, anxiety, or irritability." },
        { ar: "تشوش أو صعوبة في التركيز.", en: "Confusion or trouble concentrating." },
        { ar: "دوخة.", en: "Dizziness." },
        { ar: "جوع مفاجئ.", en: "Sudden hunger." },
      ],
      note: {
        ar: "إذا اشتد الهبوط فقد يسبب ضعفاً واضحاً، أو صعوبة في المشي أو الرؤية، أو تصرفات غريبة، أو تشنجات، أو فقدان وعي. هذه حالة طارئة.",
        en: "If a low worsens, it can cause clear weakness, trouble walking or seeing, strange behavior, seizures, or passing out. That is an emergency.",
      },
      tone: "warning",
    },
    {
      kind: "steps",
      title: { ar: "قاعدة 15-15 لعلاج الهبوط", en: "The 15-15 rule for a low" },
      intro: {
        ar: "إذا كان السكر أقل من 70 mg/dL وكان الشخص واعياً وقادراً على البلع، وفق CDC:",
        en: "If blood sugar is below 70 mg/dL and the person is awake and able to swallow, per the CDC:",
      },
      items: [
        {
          title: { ar: "تناول 15 جراماً من الكربوهيدرات السريعة.", en: "Have 15 grams of fast-acting carbohydrate." },
          body: {
            ar: "أمثلة: نصف كوب (4 أونصات) من العصير أو المشروب الغازي العادي غير الخالي من السكر، أو ملعقة كبيرة سكر أو عسل، أو 3–4 أقراص جلوكوز حسب التعليمات، أو أنبوب جل جلوكوز.",
            en: "Examples: half a cup (4 ounces) of juice or regular (non-diet) soda, one tablespoon of sugar or honey, 3–4 glucose tablets as directed, or one tube of glucose gel.",
          },
        },
        {
          title: { ar: "انتظر 15 دقيقة.", en: "Wait 15 minutes." },
          body: { ar: "لا تعطِ المزيد قبل انتهاء الوقت، كي تستطيع قياس النتيجة بدقة.", en: "Do not give more before the time passes, so you can measure the result accurately." },
        },
        {
          title: { ar: "أعد قياس السكر.", en: "Check blood sugar again." },
          body: {
            ar: "إذا بقي أقل من 70، كرر الخطوات: 15 جراماً أخرى ثم 15 دقيقة، حتى يعود إلى نطاقك المستهدف.",
            en: "If it is still below 70, repeat: another 15 grams, then 15 minutes, until it returns to your target range.",
          },
        },
        {
          title: { ar: "بعد التحسن، تناول وجبة أو وجبة خفيفة متوازنة.", en: "Once improved, have a balanced meal or snack." },
          body: {
            ar: "يفضل أن تحتوي على بروتين وكربوهيدرات لتحافظ على استقرار السكر. الأطفال قد يحتاجون كمية أقل من 15 جراماً؛ اسأل طبيبك عن المقدار المناسب.",
            en: "Ideally with protein and carbohydrates to keep blood sugar steady. Children may need less than 15 grams; ask your doctor for the right amount.",
          },
        },
      ],
    },
    {
      kind: "callout",
      tone: "danger",
      title: { ar: "إذا كان الشخص فاقد الوعي أو لا يستطيع البلع", en: "If the person is unconscious or cannot swallow" },
      paragraphs: [
        {
          ar: "لا تعطِ طعاماً أو شراباً عن طريق الفم إطلاقاً — قد يسبب اختناقاً. اتصل برقم الإسعاف المحلي فوراً. إذا كان لديه حقنة جلوكاجون موصوفة وتعرف كيف تستخدمها، فاستخدمها حسب التعليمات، ثم اطلب المساعدة الطبية الطارئة حتى لو تحسن.",
          en: "Never give food or drink by mouth — it can cause choking. Call your local emergency number immediately. If the person has a prescribed glucagon injection and you know how to use it, use it as directed, then get emergency medical help even if they improve.",
        },
        {
          ar: "علّم أفراد العائلة والزملاء علامات الهبوط ومكان الجلوكاجون وكيفية استخدامه. في لحظة الهبوط الشديد قد لا يستطيع الشخص مساعدة نفسه.",
          en: "Teach family members and colleagues the signs of a low, where the glucagon is kept, and how to use it. During a severe low, the person may not be able to help themselves.",
        },
      ],
    },
    {
      kind: "prose",
      title: { ar: "ارتفاع السكر (Hyperglycemia)", en: "High blood sugar (hyperglycemia)" },
      paragraphs: [
        {
          ar: "يحدث الارتفاع عندما يكون الأنسولين غير كافٍ أو لا يعمل كما ينبغي، أو عند تناول طعام أكثر من الخطة، أو قلة النشاط، أو المرض والتوتر. قد تشمل العلامات المبكرة كثرة التبول والعطش الشديد ووجود سكر في البول. لا تتجاهل الارتفاع المتكرر، حتى لو لم تكن هناك أعراض مزعجة.",
          en: "A high happens when insulin is not enough or not working as it should, when you eat more than planned, when activity is lower, or during illness and stress. Early signs can include frequent urination, intense thirst, and glucose in the urine. Do not ignore repeated highs, even when the symptoms are not bothersome.",
        },
      ],
    },
    {
      kind: "list",
      title: { ar: "خطوات عامة عند الارتفاع", en: "General steps for a high" },
      items: [
        { ar: "اتبع خطة العلاج المكتوبة، وتأكد من أخذ الأدوية أو الأنسولين كما وصفها الطبيب.", en: "Follow your written treatment plan and take medicines or insulin as prescribed." },
        { ar: "زد عدد القياسات مؤقتاً لترى الاتجاه، ودوّن الأكل والنشاط والأعراض.", en: "Check more often for a while to see the trend, and note food, activity, and symptoms." },
        { ar: "لا تغيّر جرعة الأنسولين أو الدواء من نفسك. راجع طبيبك إذا استمر الارتفاع.", en: "Do not change your insulin or medicine dose yourself. Contact your doctor if the high persists." },
        { ar: "إذا كان السكر 240 mg/dL أو أكثر، فـ ADA تنصح بفحص الكيتونات، وعدم ممارسة الرياضة إذا وُجدت كيتونات. اتبع تعليمات فريقك.", en: "If blood sugar is 240 mg/dL or higher, the ADA advises checking for ketones, and not exercising if ketones are present. Follow your care team's instructions." },
      ],
      note: {
        ar: "قد تخفض الرياضة السكر، لكنها ليست آمنة دائماً عند الارتفاع الشديد أو وجود كيتونات. اسأل طبيبك عن الطريقة الآمنة لحالتك.",
        en: "Exercise can lower blood sugar, but it is not always safe during a severe high or when ketones are present. Ask your doctor what is safe for you.",
      },
      tone: "warning",
    },
    {
      kind: "callout",
      tone: "danger",
      title: { ar: "علامات طارئة: اتصل بالإسعاف", en: "Emergency signs: call for help" },
      paragraphs: [
        {
          ar: "وفق CDC، اطلب المساعدة الطارئة فوراً إذا بقي السكر عند 300 mg/dL أو أكثر، أو أصبحت رائحة النفس فاكهية، أو لم يستطع الشخص إبقاء الطعام أو الشراب بسبب القيء، أو واجه صعوبة في التنفس، أو ظهرت عليه عدة علامات من الحماض الكيتوني (تنفس سريع وعميق، جفاف شديد، صداع، ألم بطن، تعب شديد). هذه الحالة قد تهدد الحياة وتحتاج علاجاً في المستشفى.",
          en: "According to the CDC, get emergency help right away if blood sugar stays at 300 mg/dL or above, breath smells fruity, the person cannot keep food or fluids down, breathing is difficult, or several DKA signs appear (fast deep breathing, severe dryness, headache, stomach pain, extreme tiredness). This can be life-threatening and needs hospital treatment.",
        },
        {
          ar: "لا تحاول علاج هذه العلامات في المنزل، ولا تنتظر موعداً عادياً.",
          en: "Do not try to manage these signs at home, and do not wait for a routine appointment.",
        },
      ],
    },
    {
      kind: "links",
      title: { ar: "صفحات تساعدك", en: "Pages that can help" },
      items: [
        {
          label: { ar: "أعراض السكري", en: "Diabetes symptoms" },
          href: "/diabetes/symptoms",
          description: { ar: "العلامات المبكرة وعلامات الخطر.", en: "Early signs and warning signs." },
        },
        {
          label: { ar: "معدل السكر الطبيعي", en: "Normal blood sugar levels" },
          href: "/diabetes/blood-sugar-levels",
          description: { ar: "الأرقام والأهداف العامة.", en: "Numbers and general targets." },
        },
        {
          label: { ar: "القياس في المنزل", en: "Checking at home" },
          href: "/diabetes/measure-at-home",
          description: { ar: "سجل يساعدك على رؤية النمط.", en: "A log that helps you see the pattern." },
        },
      ],
    },
  ],
  faq: [
    {
      question: { ar: "كم جراماً من السكر في قاعدة 15-15؟", en: "How many grams of sugar in the 15-15 rule?" },
      answer: {
        ar: "15 جراماً من الكربوهيدرات السريعة، ثم انتظار 15 دقيقة وإعادة القياس. إذا بقي السكر أقل من 70، تُكرر الخطوات. أمثلة: نصف كوب عصير، ملعقة كبيرة سكر أو عسل، أو 3–4 أقراص جلوكوز حسب التعليمات.",
        en: "15 grams of fast-acting carbohydrate, then wait 15 minutes and recheck. If blood sugar is still below 70, repeat. Examples include half a cup of juice, one tablespoon of sugar or honey, or 3–4 glucose tablets as directed.",
      },
    },
    {
      question: { ar: "هل أعطي شخصاً فاقد الوعي عصيراً؟", en: "Should I give juice to someone who is unconscious?" },
      answer: {
        ar: "لا. لا يُعطى طعام أو شراب عن طريق الفم لشخص فاقد الوعي أو غير قادر على البلع، بسبب خطر الاختناق. اتصل بالإسعاف فوراً، واستخدم الجلوكاجون إذا كان موصوفاً وتعرف استخدامه.",
        en: "No. Do not give food or drink by mouth to someone who is unconscious or cannot swallow, because of the choking risk. Call emergency services immediately, and use glucagon if it is prescribed and you know how.",
      },
    },
    {
      question: { ar: "هل يمكن أن يهبط السكر دون أعراض؟", en: "Can blood sugar drop without symptoms?" },
      answer: {
        ar: "نعم. تُسمى هذه الحالة «عدم الإحساس بالهبوط»، وهي أكثر شيوعاً عند من لديه سكري منذ سنوات طويلة أو تعرض لهبوط متكرر أو يتناول أدوية معينة مثل حاصرات بيتا. إذا كنت في هذه الحالة فاحص السكر أكثر، خصوصاً قبل القيادة أو الرياضة، وناقش طبيبك.",
        en: "Yes. This is called hypoglycemia unawareness, and it is more common after many years with diabetes, with frequent lows, or with certain medicines such as beta blockers. If this applies to you, check more often, especially before driving or exercise, and discuss it with your doctor.",
      },
    },
    {
      question: { ar: "هل أرفع جرعة الأنسولين وحدي عند الارتفاع؟", en: "Should I increase my insulin on my own when I am high?" },
      answer: {
        ar: "لا. تغيير الجرعات دون طبيب يمكن أن يسبب هبوطاً خطيراً. اتبع خطتك المكتوبة، وسجّل القراءات والأكل والنشاط، ثم راجع طبيبك إذا تكرر الارتفاع.",
        en: "No. Changing doses without your doctor can cause dangerous lows. Follow your written plan, record readings, food, and activity, then review with your doctor if highs repeat.",
      },
    },
    {
      question: { ar: "هل أمارس الرياضة لخفض السكر المرتفع؟", en: "Should I exercise to lower a high blood sugar?" },
      answer: {
        ar: "ليس دائماً. ADA تنصح بعدم ممارسة الرياضة إذا وُجدت كيتونات، لأنها قد ترفع السكر أكثر. اسأل فريقك عن الحالات التي تكون فيها الرياضة آمنة لك.",
        en: "Not always. The ADA advises against exercising when ketones are present, because it can raise blood sugar further. Ask your care team when exercise is safe for you.",
      },
    },
  ],
  sources: [SOURCES.cdcLow, SOURCES.cdcLowTreatment, SOURCES.adaLow, SOURCES.adaHigh, SOURCES.cdcDka],
  related: ["symptoms", "levels", "measure"],
};
