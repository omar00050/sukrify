import type { DiabetesPage } from "./schema";
import { DIABETES_META, SOURCES } from "./meta";

export const whatIsPage: DiabetesPage = {
  meta: DIABETES_META["what-is"],
  sections: [
    {
      kind: "prose",
      title: { ar: "الفكرة في سطرين", en: "The idea in two lines" },
      paragraphs: [
        {
          ar: "السكري مرض مزمن يحدث عندما يرتفع سكر الدم (الجلوكوز) أكثر من الطبيعي، إما لأن البنكرياس لا ينتج أنسولين كافياً، أو لأن الجسم لا يستخدم الأنسولين الذي ينتجه بفعالية. الجلوكوز هو المصدر الرئيسي للطاقة في الجسم، والأنسولين هو الهرمون الذي ينظّم دخوله إلى الخلايا.",
          en: "Diabetes is a chronic disease that happens when blood glucose (blood sugar) rises above normal, either because the pancreas does not make enough insulin or because the body cannot use the insulin it makes effectively. Glucose is the body's main source of energy, and insulin is the hormone that regulates how it enters cells.",
        },
      ],
    },
    {
      kind: "prose",
      title: { ar: "كيف يعمل السكر والأنسولين؟", en: "How glucose and insulin work" },
      paragraphs: [
        {
          ar: "يتحول معظم الطعام الذي نتناوله إلى جلوكوز، ويُطلق إلى الدم. عندما يرتفع سكر الدم، يرسل الجسم إشارة إلى البنكرياس ليطلق الأنسولين. يمكنك تخيل الأنسولين كمفتاح: يفتح باب الخلية ليدخل الجلوكوز ويُستخدم طاقة، فيعود مستوى السكر في الدم إلى التوازن.",
          en: "Most of the food we eat is broken down into glucose and released into the bloodstream. When blood sugar rises, it signals the pancreas to release insulin. You can think of insulin as a key: it opens the cell door so glucose can enter and be used for energy, bringing blood sugar back toward balance.",
        },
        {
          ar: "في السكري، إما أن الجسم لا ينتج أنسولين كافياً، أو أن الخلايا لا تستجيب للأنسولين كما ينبغي، أو الأمران معاً. فيبقى قدر من السكر في الدم بدلاً من أن يصل إلى الخلايا، ويرتفع المستوى مع الوقت.",
          en: "With diabetes, either the body does not make enough insulin, or cells stop responding to insulin as they should, or both. Some sugar stays in the blood instead of reaching the cells, and the level rises over time.",
        },
      ],
    },
    {
      kind: "list",
      title: { ar: "ماذا يحدث عندما يبقى السكر مرتفعاً؟", en: "What happens when blood sugar stays high?" },
      intro: {
        ar: "ارتفاع السكر من وقت لآخر ليس بالضرورة خطراً فورياً، لكن بقاءه مرتفعاً لسنوات يُتعب الأوعية الدموية والأعصاب. لهذا يشجّع الأطباء على المتابعة والعلاج المبكر.",
        en: "High blood sugar some of the time is not necessarily an immediate danger, but staying high for years strains blood vessels and nerves. That is why doctors encourage early follow-up and treatment.",
      },
      items: [
        {
          ar: "قد تتأثر العينان، والكليتان، والأعصاب، والقلب مع الوقت.",
          en: "The eyes, kidneys, nerves, and heart can be affected over time.",
        },
        {
          ar: "تزداد فرصة حدوث مشكلات في القدمين بسبب ضعف الأعصاب وقلة تدفق الدم.",
          en: "Foot problems become more likely because of nerve damage and reduced blood flow.",
        },
        {
          ar: "يرتفع خطر الجلطات وأمراض القلب عند بعض المصابين.",
          en: "People with diabetes can have a higher risk of stroke and heart disease.",
        },
        {
          ar: "المتابعة المنتظمة والعلاج يقللان هذه المخاطر بشكل كبير.",
          en: "Regular follow-up and treatment reduce these risks substantially.",
        },
      ],
      note: {
        ar: "إذا كانت لديك قراءات مرتفعة متكررة، فراجع طبيبك حتى لو شعرت أنك بخير.",
        en: "If you keep having high readings, see your doctor even if you feel fine.",
      },
      tone: "info",
    },
    {
      kind: "list",
      title: { ar: "الأنواع الرئيسية", en: "The main types" },
      intro: {
        ar: "تختلف الأنواع في سببها وطريقة التعامل معها، وقد ينتقل الشخص من حالة إلى أخرى مع الوقت. التفاصيل في صفحة أنواع السكري.",
        en: "The types differ in their cause and care, and a person's situation can change over time. See the types page for details.",
      },
      items: [
        {
          ar: "النوع الأول: هجوم مناعي على خلايا البنكرياس المنتجة للأنسولين، ويحتاج المصاب إلى أنسولين يومياً للبقاء.",
          en: "Type 1: an immune attack on the insulin-producing cells in the pancreas, and the person needs insulin every day to survive.",
        },
        {
          ar: "النوع الثاني: الجسم لا يستخدم الأنسولين جيداً، وهو النوع الأكثر شيوعاً.",
          en: "Type 2: the body does not use insulin well, and it is the most common type.",
        },
        {
          ar: "سكري الحمل: ارتفاع السكر أثناء الحمل عند من لم يكن لديها سكري، ويتحسن عادة بعد الولادة مع بقاء خطر لاحق.",
          en: "Gestational diabetes: high blood sugar during pregnancy in someone who did not have diabetes before; it usually improves after birth, with a higher later risk.",
        },
        {
          ar: "ما قبل السكري: سكر أعلى من الطبيعي لكنه ليس مرتفعاً بما يكفي لتشخيص السكري، وهو فرصة جيدة للوقاية.",
          en: "Prediabetes: blood sugar higher than normal but not high enough for a diabetes diagnosis; a good chance to prevent or delay it.",
        },
      ],
      tone: "info",
    },
    {
      kind: "prose",
      title: { ar: "هل هناك علاج للسكري؟", en: "Is there a cure for diabetes?" },
      paragraphs: [
        {
          ar: "لا يوجد علاج شافٍ للسكري حتى اليوم، لكنه يمكن إدارته. الأكل الصحي، والنشاط البدني المنتظم، والوصول إلى وزن صحي إن كان الوزن زائداً، والأدوية عند الحاجة، والزيارات المنتظمة للطبيب: كلها تقلل الأثر على المدى الطويل. النوع الثاني تحديداً يمكن تأخيره أو الوقاية منه لدى كثير من الأشخاص بتغييرات في نمط الحياة.",
          en: "There is no cure for diabetes today, but it can be managed. Healthy eating, regular physical activity, reaching a healthy weight if needed, medicines when needed, and regular visits to your doctor all reduce long-term impact. Type 2 diabetes in particular can be prevented or delayed in many people with lifestyle changes.",
        },
        {
          ar: "أي خطة علاجية — بما في ذلك الأنسولين أو أي دواء — يقررها طبيبك بناءً على حالتك وقراءاتك. لا تتوقف عن دواء أو تبدأ دواءً جديداً من تلقاء نفسك.",
          en: "Any treatment plan — including insulin or any medicine — is decided by your doctor based on your situation and readings. Do not stop or start a medicine on your own.",
        },
      ],
    },
    {
      kind: "links",
      title: { ar: "الخطوة التالية", en: "Your next step" },
      items: [
        {
          label: { ar: "أنواع السكري", en: "Types of diabetes" },
          href: "/diabetes/types",
          description: { ar: "الفروق بين النوع الأول والثاني وسكري الحمل.", en: "The differences between type 1, type 2, and gestational." },
        },
        {
          label: { ar: "أعراض السكري", en: "Diabetes symptoms" },
          href: "/diabetes/symptoms",
          description: { ar: "ما الذي يستدعي زيارة الطبيب أو المساعدة الفورية؟", en: "What needs a doctor visit or urgent help?" },
        },
        {
          label: { ar: "معدل السكر الطبيعي", en: "Normal blood sugar levels" },
          href: "/diabetes/blood-sugar-levels",
          description: { ar: "الأرقام بوحدتي mg/dL وmmol/L في جدول.", en: "The numbers in mg/dL and mmol/L, in one table." },
        },
      ],
    },
  ],
  faq: [
    {
      question: { ar: "هل يمكن الشفاء من السكري؟", en: "Can diabetes be cured?" },
      answer: {
        ar: "لا يوجد علاج شافٍ حتى اليوم، لكن السكري يمكن إدارته والعيش معه بشكل جيد. النوع الثاني يمكن تأخيره أو الوقاية منه لدى كثيرين عبر نمط حياة صحي. التزامك بخطة طبيبك يقلل المضاعفات.",
        en: "There is no cure today, but diabetes can be managed and lived with well. Type 2 can be prevented or delayed in many people through a healthy lifestyle. Following your doctor's plan lowers the risk of complications.",
      },
    },
    {
      question: { ar: "هل يمكن الوقاية من السكري؟", en: "Can diabetes be prevented?" },
      answer: {
        ar: "النوع الثاني غالباً يمكن تأخيره أو الوقاية منه عبر الوصول إلى وزن صحي، والنشاط البدني المنتظم، والأكل الصحي، وعدم التدخين. أما النوع الأول فالسبب والوقاية منه غير معروفين حالياً، لكن اكتشافه مبكراً يقي من مضاعفات خطيرة.",
        en: "Type 2 diabetes can often be prevented or delayed with a healthy weight, regular activity, healthy eating, and not smoking. For type 1, the cause and prevention are not known today, but finding it early prevents serious complications.",
      },
    },
    {
      question: { ar: "هل يحتاج كل مريض سكري إلى الأنسولين؟", en: "Does everyone with diabetes need insulin?" },
      answer: {
        ar: "لا. من لديه النوع الأول يحتاج أنسولين يومياً للبقاء. في النوع الثاني قد يبدأ العلاج بتغييرات نمط الحياة وأدوية أخرى، وقد يحتاج بعض الأشخاص إلى الأنسولين مع الوقت. القرار لطبيبك.",
        en: "No. People with type 1 diabetes need insulin every day to survive. For type 2, treatment may start with lifestyle changes and other medicines, and some people need insulin later. The decision belongs to your doctor.",
      },
    },
    {
      question: { ar: "هل يمكن أن يكون السكري دون أعراض؟", en: "Can diabetes have no symptoms?" },
      answer: {
        ar: "نعم. في النوع الثاني، قد تكون الأعراض خفيفة أو غائبة لسنوات، ولهذا يُشخص كثيرون بالصدفة بعد تحليل دم. في النوع الأول تتطور الأعراض عادة بشكل أسرع وقد تكون واضحة.",
        en: "Yes. In type 2 diabetes, symptoms can be mild or absent for years, which is why many people are diagnosed after a routine blood test. In type 1, symptoms usually develop faster and may be clear.",
      },
    },
    {
      question: { ar: "هل يصيب السكري الأطفال؟", en: "Can children get diabetes?" },
      answer: {
        ar: "نعم. النوع الأول يُشخص كثيراً في الطفولة والشباب، ويمكن أن يظهر في أي عمر. والنوع الثاني — رغم أنه أكثر شيوعاً عند الكبار — يزداد عند الأطفال والمراهقين أيضاً. أي تغير في عادات التبول أو العطش عند الطفل يستحق مراجعة الطبيب.",
        en: "Yes. Type 1 is often diagnosed in childhood and young adulthood, and it can appear at any age. Type 2, though more common in adults, is also increasing in children and teens. Any change in a child's urination or thirst deserves a doctor visit.",
      },
    },
  ],
  sources: [SOURCES.who, SOURCES.cdcBasics, SOURCES.niddk, SOURCES.idf],
  related: ["types", "symptoms", "levels"],
};
