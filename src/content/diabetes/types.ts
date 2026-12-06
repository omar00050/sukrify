import type { DiabetesPage } from "./schema";
import { DIABETES_META, SOURCES } from "./meta";

export const typesPage: DiabetesPage = {
  meta: DIABETES_META.types,
  sections: [
    {
      kind: "prose",
      title: { ar: "ثلاثة أنواع رئيسية، وأكثر من حالة واحدة", en: "Three main types, and more than one state" },
      paragraphs: [
        {
          ar: "تتشابه أنواع السكري في أن سكر الدم يرتفع، لكنها تختلف في السبب وطريقة العلاج. النوع الأول مشكلة في إنتاج الأنسولين، والنوع الثاني مشكلة في استخدامه، وسكري الحمل يظهر أثناء الحمل. وهناك حالة تُسمى ما قبل السكري، لا تُعدّ سكرياً لكنها تستحق الانتباه.",
          en: "The types of diabetes share one feature — blood sugar rises — but they differ in cause and treatment. Type 1 is a problem with making insulin, type 2 is a problem with using it, and gestational diabetes appears during pregnancy. There is also a state called prediabetes that is not diabetes but deserves attention.",
        },
        {
          ar: "الجدول التالي مقارنة عامة مبسطة. الطبيب وحده يحدد النوع بعد التحاليل، لأن الاختيار الخاطئ قد يؤخر العلاج المناسب.",
          en: "The table below is a simplified general comparison. Only a doctor can determine the type after tests, because the wrong assumption can delay the right treatment.",
        },
      ],
    },
    {
      kind: "table",
      title: { ar: "مقارنة سريعة", en: "A quick comparison" },
      headers: [
        { ar: "المقارنة", en: "Comparison" },
        { ar: "النوع الأول", en: "Type 1" },
        { ar: "النوع الثاني", en: "Type 2" },
        { ar: "سكري الحمل", en: "Gestational" },
      ],
      rows: [
        [
          { ar: "ما يحدث؟", en: "What happens?" },
          {
            ar: "هجوم مناعي خاطئ على خلايا البنكرياس المنتجة للأنسولين، فيتوقف الجسم عن إنتاج الأنسولين تقريباً.",
            en: "An immune attack on the insulin-producing cells in the pancreas, so the body makes little or no insulin.",
          },
          {
            ar: "الخلايا لا تستخدم الأنسولين بكفاءة، وقد لا ينتج البنكرياس كمية كافية مع الوقت.",
            en: "Cells do not use insulin well, and the pancreas may not make enough over time.",
          },
          {
            ar: "ارتفاع سكر الدم أثناء الحمل عند امرأة لم تكن مصابة بالسكري من قبل.",
            en: "High blood sugar during pregnancy in a woman who did not have diabetes before.",
          },
        ],
        [
          { ar: "من يصيب عادة؟", en: "Who gets it?" },
          {
            ar: "يمكن أن يظهر في أي عمر، لكنه يُشخص كثيراً في الأطفال والشباب.",
            en: "Can appear at any age, but is often diagnosed in children and young adults.",
          },
          {
            ar: "النوع الأكثر شيوعاً بين المصابين بالسكري، ويظهر غالباً عند البالغين ويزداد عند الأطفال والمراهقين.",
            en: "The most common type among people with diabetes; usually appears in adults and is increasing in children and teens.",
          },
          {
            ar: "يظهر أثناء الحمل، ويُفحص عنه عادة بين الأسبوع 24 و28 من الحمل.",
            en: "Appears during pregnancy, and is usually screened for between weeks 24 and 28.",
          },
        ],
        [
          { ar: "الأنسولين", en: "Insulin" },
          {
            ar: "لازم يومياً للبقاء، لأن الجسم لا ينتجه بدرجة كافية.",
            en: "Needed daily to survive, because the body does not make enough.",
          },
          {
            ar: "قد يبدأ العلاج بتغييرات نمط الحياة وأدوية، وقد يحتاج بعض الأشخاص إلى أنسولين مع الوقت.",
            en: "Treatment may start with lifestyle changes and medicines, and some people need insulin later.",
          },
          {
            ar: "غالباً يُدار بالأكل الصحي والنشاط، وأحياناً يحتاج الطبيب إلى دواء.",
            en: "Often managed with healthy eating and activity, and sometimes a doctor prescribes medicine.",
          },
        ],
        [
          { ar: "الوقاية", en: "Prevention" },
          {
            ar: "السبب والوقاية غير معروفين حالياً، لكن الاكتشاف المبكر يقلل المضاعفات.",
            en: "The cause and prevention are not known today, but early detection reduces complications.",
          },
          {
            ar: "غالباً يمكن تأخيره أو الوقاية منه عبر الوزن الصحي والنشاط والأكل الصحي وعدم التدخين.",
            en: "Often preventable or delayable with a healthy weight, activity, healthy eating, and not smoking.",
          },
          {
            ar: "لا يمكن منعه دائماً، لكن نمط الحياة الصحي قد يقلل الخطر عند من لديها عوامل خطر.",
            en: "Not always preventable, but a healthy lifestyle may lower the risk for people with risk factors.",
          },
        ],
        [
          { ar: "سرعة الأعراض", en: "How fast symptoms appear" },
          {
            ar: "قد تتطور بسرعة خلال أسابيع أو أشهر، ويمكن أن تكون شديدة.",
            en: "Can develop quickly over weeks or months and may be severe.",
          },
          {
            ar: "تتطور عادة ببطء على سنوات، وكثيرون لا يشعرون بأعراض واضحة.",
            en: "Usually develops slowly over years, and many people have no clear symptoms.",
          },
          {
            ar: "عادة دون أعراض، ولهذا يعتمد اكتشافه على الفحص أثناء الحمل.",
            en: "Usually no symptoms, which is why screening during pregnancy matters.",
          },
        ],
      ],
      note: {
        ar: "المحتوى للتوعية فقط، والنوع النهائي يحدده الطبيب بعد التحاليل.",
        en: "This is awareness content only; the final type is determined by your doctor after tests.",
      },
    },
    {
      kind: "prose",
      title: { ar: "ما قبل السكري", en: "Prediabetes" },
      paragraphs: [
        {
          ar: "ما قبل السكري يعني أن سكر الدم أعلى من الطبيعي، لكنه ليس مرتفعاً بما يكفي لتشخيص السكري. وفق المعايير الأمريكية الشائعة: السكر التراكمي بين 5.7% و6.4%، أو الصائم بين 100 و125 mg/dL (5.6–6.9 mmol/L)، أو اختبار الجلوكوز بعد ساعتين بين 140 و199 mg/dL (7.8–11.0 mmol/L).",
          en: "Prediabetes means blood sugar is higher than normal but not high enough for a diabetes diagnosis. Under the widely used US criteria: A1C between 5.7% and 6.4%, fasting glucose between 100 and 125 mg/dL (5.6–6.9 mmol/L), or a two-hour glucose test between 140 and 199 mg/dL (7.8–11.0 mmol/L).",
        },
        {
          ar: "ما قبل السكري ليس حكماً نهائياً: تغييرات في الأكل والنشاط والوزن يمكن أن تعيد السكر إلى نطاقه الطبيعي عند بعض الأشخاص، أو تؤخر الإصابة. من لديه ما قبل السكري يُنصح بفحص دوري كل سنة إلى سنتين حسب توصية ADA.",
          en: "Prediabetes is not a final sentence: changes in food, activity, and weight can return blood sugar to the normal range for some people, or delay diabetes. People with prediabetes are advised to be checked every one to two years, per ADA guidance.",
        },
      ],
    },
    {
      kind: "prose",
      title: { ar: "أنواع أخرى أقل شيوعاً", en: "Less common types" },
      paragraphs: [
        {
          ar: "هناك أنواع أقل شيوعاً، مثل السكري أحادي الجين الذي ينتج عن تغير في جين واحد، أو سكري يحدث بعد جراحة لاستئصال البنكرياس أو بسبب تلفه من حالات مثل التليف الكيسي والتهاب البنكرياس. إذا كان التشخيص غير واضح أو ظهر السكري في عمر مبكر جداً أو دون عوامل الخطر المعتادة، فمن المفيد أن ينظر طبيبك في هذه الاحتمالات.",
          en: "Some types are less common, such as monogenic diabetes caused by a change in a single gene, or diabetes that follows pancreas surgery or damage from conditions such as cystic fibrosis or pancreatitis. If the diagnosis is unclear, or diabetes appears at a very young age or without the usual risk factors, it is worth asking your doctor about these possibilities.",
        },
      ],
    },
    {
      kind: "callout",
      tone: "warning",
      title: { ar: "لا تفترض النوع من قراءة واحدة", en: "Do not assume the type from one reading" },
      paragraphs: [
        {
          ar: "قراءة سكر مرتفعة لا تحدد النوع، ولا تحدد العلاج. الطبيب يستخدم تحاليل مثل السكر الصائم والسكر التراكمي والأجسام المضادة عند الحاجة. اتبع خطتك الحالية حتى تراجع طبيبك.",
          en: "A high reading does not identify the type or the treatment. Your doctor uses tests such as fasting glucose, A1C, and sometimes antibodies. Keep following your current plan until you review it with your doctor.",
        },
      ],
    },
    {
      kind: "links",
      title: { ar: "تابع من هنا", en: "Continue here" },
      items: [
        {
          label: { ar: "ما هو السكري؟", en: "What is diabetes?" },
          href: "/diabetes/what-is-diabetes",
          description: { ar: "شرح مبسّط للسكر والأنسولين.", en: "A simple explanation of glucose and insulin." },
        },
        {
          label: { ar: "أعراض السكري", en: "Diabetes symptoms" },
          href: "/diabetes/symptoms",
          description: { ar: "العلامات المبكرة وعلامات الخطر.", en: "Early signs and warning signs." },
        },
        {
          label: { ar: "معدل السكر الطبيعي", en: "Normal blood sugar levels" },
          href: "/diabetes/blood-sugar-levels",
          description: { ar: "أرقام التشخيص والأهداف العامة.", en: "Diagnostic numbers and general targets." },
        },
      ],
    },
  ],
  faq: [
    {
      question: { ar: "أي نوع من السكري أكثر شيوعاً؟", en: "Which type of diabetes is most common?" },
      answer: {
        ar: "النوع الثاني هو الأكثر شيوعاً بكثير: منظمة الصحة العالمية تشير إلى أن أكثر من 95% من المصابين لديهم النوع الثاني، وهو النوع الذي يظهر غالباً عند البالغين.",
        en: "Type 2 is by far the most common: the World Health Organization states that more than 95% of people with diabetes have type 2, which usually appears in adults.",
      },
    },
    {
      question: { ar: "هل يزول سكري الحمل بعد الولادة؟", en: "Does gestational diabetes go away after birth?" },
      answer: {
        ar: "غالباً نعم، يتحسن سكر الدم بعد الولادة. لكن من أصيبت به يكون لديها خطر أعلى للإصابة بالنوع الثاني لاحقاً، ويُنصح بمتابعة دورية. الطفل أيضاً قد يكون أكثر عرضة للمضاعفات مستقبلاً، ولهذا المتابعة مهمة للاثنين.",
        en: "Often yes, blood sugar improves after birth. However, women who had it are at higher risk of type 2 diabetes later and should be followed regularly. The child may also face higher future risk, so follow-up matters for both.",
      },
    },
    {
      question: { ar: "هل يمكن الوقاية من النوع الأول؟", en: "Can type 1 diabetes be prevented?" },
      answer: {
        ar: "حتى اليوم، سبب النوع الأول غير معروف ولا توجد طريقة مؤكدة للوقاية منه. لكن تشخيصه مبكراً وعلاجه يقللان خطر المضاعفات الخطيرة مثل الحماض الكيتوني.",
        en: "Today the cause of type 1 is not known, and there is no confirmed way to prevent it. But early diagnosis and treatment reduce the risk of serious complications such as ketoacidosis.",
      },
    },
    {
      question: { ar: "هل يحتاج النوع الثاني إلى أنسولين دائماً؟", en: "Does type 2 always need insulin?" },
      answer: {
        ar: "لا. قد يبدأ العلاج بتغييرات في الأكل والنشاط والوزن، مع أدوية أو دونها. بعض الأشخاص يحتاجون إلى الأنسولين مع مرور الوقت، لكن القرار يعتمد على حالتك وقراءاتك ويقرره طبيبك.",
        en: "No. Treatment may start with changes in food, activity, and weight, with or without medicines. Some people need insulin over time, but the decision depends on your situation and readings and belongs to your doctor.",
      },
    },
    {
      question: { ar: "هل يصيب النوع الثاني الأطفال؟", en: "Can children get type 2 diabetes?" },
      answer: {
        ar: "نعم، ويزداد ذلك مع انتشار زيادة الوزن وقلة النشاط. كان النوع الثاني يُعتبر سكري الكبار فقط، لكنه الآن يُشخص في الأطفال والمراهقين أيضاً، خصوصاً عند وجود عوامل خطر عائلية.",
        en: "Yes, and it is becoming more common with rising overweight and inactivity. Type 2 was once considered an adult disease, but it is now diagnosed in children and teens too, especially when family risk factors are present.",
      },
    },
  ],
  sources: [SOURCES.who, SOURCES.cdcBasics, SOURCES.niddk, SOURCES.adaDiagnosis, SOURCES.cdcSymptoms],
  related: ["what-is", "symptoms", "levels"],
};
