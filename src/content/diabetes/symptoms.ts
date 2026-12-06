import type { DiabetesPage } from "./schema";
import { DIABETES_META, SOURCES } from "./meta";

export const symptomsPage: DiabetesPage = {
  meta: DIABETES_META.symptoms,
  sections: [
    {
      kind: "prose",
      title: { ar: "ليست كل الحالات واضحة", en: "Not every case is obvious" },
      paragraphs: [
        {
          ar: "تتشابه أعراض النوع الأول والنوع الثاني في كثير من الأمور، لكن سرعتها تختلف. في النوع الأول قد تظهر الأعراض خلال أسابيع أو أشهر وتكون شديدة، أما في النوع الثاني فقد تتطور ببطء على سنوات، وكثيرون لا يشعرون بشيء واضح. ولهذا يعتمد التشخيص دائماً على تحليل دم، لا على الأعراض وحدها.",
          en: "Type 1 and type 2 share many symptoms, but their speed differs. In type 1, symptoms can appear over weeks or months and be severe, while in type 2 they may develop slowly over years, and many people notice nothing clear. That is why diagnosis always relies on a blood test, not symptoms alone.",
        },
      ],
    },
    {
      kind: "list",
      title: { ar: "أعراض شائعة في النوعين", en: "Common symptoms in both types" },
      intro: {
        ar: "وفق CDC، تشمل الأعراض الشائعة:",
        en: "According to the CDC, common symptoms include:",
      },
      items: [
        { ar: "التبول المتكرر (كثرة الذهاب للحمام).", en: "Frequent urination." },
        { ar: "العطش الشديد وزيادة الجوع.", en: "Increased thirst and hunger." },
        { ar: "نقص الوزن دون محاولة.", en: "Losing weight without trying." },
        { ar: "التعب والإرهاق.", en: "Fatigue and tiredness." },
        { ar: "سرعة الانفعال أو تقلب المزاج.", en: "Irritability or mood changes." },
        { ar: "زغللة أو ضبابية في الرؤية.", en: "Blurry vision." },
        { ar: "التهابات بولية أو فطرية متكررة.", en: "Frequent urinary or yeast infections." },
      ],
      tone: "info",
    },
    {
      kind: "list",
      title: { ar: "أعراض أكثر شيوعاً في النوع الثاني", en: "Symptoms more common in type 2" },
      items: [
        { ar: "جروح أو قروح تلتئم ببطء شديد.", en: "Cuts, sores, or wounds that heal very slowly." },
        { ar: "بقع داكنة في الجلد حول الرقبة أو الإبطين أو المنطقة الحساسة.", en: "Dark patches of skin around the neck, armpits, or groin." },
        { ar: "تنميل أو وخز في اليدين أو القدمين.", en: "Numbness or tingling in the hands or feet." },
      ],
      note: {
        ar: "هذه العلامات تستحق مراجعة الطبيب حتى لو لم يكن هناك عطش أو تبول واضح.",
        en: "These signs deserve a doctor visit even without obvious thirst or urination.",
      },
      tone: "info",
    },
    {
      kind: "list",
      title: { ar: "ما قد يظهر في النوع الأول", en: "What may appear in type 1" },
      intro: {
        ar: "بالإضافة إلى الأعراض الشائعة، قد يعاني من لديه النوع الأول من:",
        en: "In addition to the common symptoms, people with type 1 may have:",
      },
      items: [
        { ar: "غثيان وقيء.", en: "Nausea and vomiting." },
        { ar: "ألم في المعدة.", en: "Stomach pain." },
        { ar: "أعراض الحماض الكيتوني السكري، وهي حالة طارئة.", en: "Symptoms of diabetic ketoacidosis (DKA), which is an emergency." },
        { ar: "عند الأطفال: التبول اللاإرادي أو زيادة الحوادث بعد فترة من الجفاف، قد تكون إشارة تستحق الانتباه.", en: "In children, unexplained bed-wetting or more accidents after being dry can be a sign worth checking." },
      ],
      tone: "warning",
    },
    {
      kind: "prose",
      title: { ar: "سكري الحمل", en: "Gestational diabetes" },
      paragraphs: [
        {
          ar: "سكري الحمل عادة لا يسبب أعراضاً ملحوظة، ولهذا يُكتشف عبر فحص روتيني أثناء الحمل بين الأسبوع 24 و28. إذا كنت حاملاً وتشعرين بأعراض غير معتادة، أخبري طبيبك ولا تعتمدي على انتظار الفحص.",
          en: "Gestational diabetes usually causes no noticeable symptoms, which is why it is found through routine screening between weeks 24 and 28 of pregnancy. If you are pregnant and notice unusual symptoms, tell your doctor rather than waiting for the screening.",
        },
      ],
    },
    {
      kind: "callout",
      tone: "danger",
      title: { ar: "متى تكون الحالة طارئة؟", en: "When is it an emergency?" },
      paragraphs: [
        {
          ar: "علامات الحماض الكيتوني السكري (DKA) تشمل: تنفساً سريعاً وعميقاً، جفاف الفم والجلد، احمرار الوجه، رائحة فاكهية في النفس، صداعاً، آلاماً في العضلات، تعباً شديداً، غثياناً وقيماً، وألماً في المعدة. اتصل برقم الإسعاف المحلي فوراً إذا بقي السكر عند 300 mg/dL أو أكثر، أو كانت رائحة النفس فاكهية، أو لم يستطع الشخص إبقاء السوائل بسبب القيء، أو واجه صعوبة في التنفس.",
          en: "Signs of diabetic ketoacidosis (DKA) include fast, deep breathing; dry skin and mouth; a flushed face; fruity-smelling breath; headache; muscle stiffness or aches; extreme tiredness; nausea and vomiting; and stomach pain. Call your local emergency number right away if blood sugar stays at 300 mg/dL or above, breath smells fruity, the person cannot keep fluids down, or breathing is difficult.",
        },
        {
          ar: "هبوط السكر الشديد أيضاً طارئ: التشوش، صعوبة الكلام أو المشي، التشنجات، أو فقدان الوعي. لا تعطِ طعاماً أو شراباً لشخص فاقد الوعي، واتصل بالإسعاف.",
          en: "Severe low blood sugar is also an emergency: confusion, trouble speaking or walking, seizures, or passing out. Do not give food or drink to someone who is unconscious, and call emergency services.",
        },
      ],
    },
    {
      kind: "prose",
      title: { ar: "متى تراجع الطبيب؟", en: "When should you see a doctor?" },
      paragraphs: [
        {
          ar: "راجع الطبيب إذا ظهرت عليك أو على طفلك أعراض السكري، أو إذا كنت تحمل عوامل خطر مثل التاريخ العائلي أو الوزن الزائد حتى دون أعراض، لأن الفحص المبكر قد يكتشف السكري أو ما قبل السكري. التشخيص يتم بتحليل دم بسيط، ولا يحتاج تخميناً من الأعراض.",
          en: "See a doctor if you or your child have diabetes symptoms, or if you carry risk factors such as family history or excess weight even without symptoms, because early testing can find diabetes or prediabetes. Diagnosis uses a simple blood test and does not rely on guessing from symptoms.",
        },
      ],
    },
  ],
  faq: [
    {
      question: { ar: "هل يمكن أن يكون لدي سكري دون أي أعراض؟", en: "Can I have diabetes with no symptoms at all?" },
      answer: {
        ar: "نعم، خصوصاً في النوع الثاني. كثيرون يُشخصون بعد تحليل روتيني أو عند ظهور مضاعفات. ولهذا يُنصح من لديه عوامل خطر بالفحص الدوري حتى لو شعر بأنه بخير.",
        en: "Yes, especially with type 2. Many people are diagnosed after a routine test or when complications appear. That is why people with risk factors are advised to get checked regularly even if they feel fine.",
      },
    },
    {
      question: { ar: "هل العطش الشديد وحده يعني السكري؟", en: "Does severe thirst alone mean diabetes?" },
      answer: {
        ar: "العطش له أسباب كثيرة، منها الجفاف أو أدوية أو حالات أخرى، وليس دليلاً كافياً. لكن العطش المستمر مع كثرة التبول أو نقص الوزن أو التعب يستحق زيارة الطبيب وتحليل سكر الدم.",
        en: "Thirst has many causes, including dehydration, medicines, or other conditions, and is not enough on its own. But persistent thirst with frequent urination, weight loss, or fatigue deserves a doctor visit and a blood sugar test.",
      },
    },
    {
      question: { ar: "هل سكري الحمل له أعراض؟", en: "Does gestational diabetes have symptoms?" },
      answer: {
        ar: "غالباً لا. لهذا يُجرى فحص روتيني أثناء الحمل بين الأسبوع 24 و28. لا تعتمدي على غياب الأعراض، خصوصاً إذا كانت لديك عوامل خطر.",
        en: "Usually not. That is why routine screening happens between weeks 24 and 28 of pregnancy. Do not rely on the absence of symptoms, especially if you have risk factors.",
      },
    },
    {
      question: { ar: "ما الأعراض التي لا أنتظر بها؟", en: "Which symptoms should I not wait on?" },
      answer: {
        ar: "صعوبة التنفس، القيء المستمر الذي يمنع شرب السوائل، رائحة فاكهية في النفس، تشوش أو نعاس شديد، تشنجات، أو فقدان وعي: كلها موجبات اتصال فوري بالإسعاف. لا تنتظر موعداً عادياً.",
        en: "Trouble breathing, repeated vomiting that prevents drinking, fruity-smelling breath, confusion or extreme drowsiness, seizures, or passing out all call for immediate emergency help. Do not wait for a routine appointment.",
      },
    },
    {
      question: { ar: "هل أعراض السكري عند الأطفال مختلفة؟", en: "Are diabetes symptoms different in children?" },
      answer: {
        ar: "الأعراض الأساسية متشابهة، لكن CDC يلفت إلى علامة مهمة: التبول اللاإرادي أو زيادة الحوادث عند طفل كان جافاً. في النوع الأول قد تكون الأعراض سريعة وشديدة، فلا تتأخر في مراجعة الطبيب.",
        en: "The core symptoms are similar, but the CDC highlights one important sign: bed-wetting or more accidents in a child who was previously dry. In type 1, symptoms can be fast and severe, so do not delay seeing a doctor.",
      },
    },
  ],
  sources: [SOURCES.cdcSymptoms, SOURCES.cdcDka, SOURCES.cdcLow, SOURCES.nhsType2, SOURCES.who],
  related: ["types", "high-low", "levels"],
};
