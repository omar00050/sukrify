import type { DiabetesPage } from "./schema";
import { DIABETES_META, SOURCES } from "./meta";

export const measurePage: DiabetesPage = {
  meta: DIABETES_META.measure,
  sections: [
    {
      kind: "steps",
      title: { ar: "خطوات القياس بجهاز القياس", en: "Steps for checking with a meter" },
      intro: {
        ar: "معظم الأجهزة تعمل بالطريقة نفسها، لكن اتبع دليل جهازك دائماً. هذه الخطوات وفق CDC وADA:",
        en: "Most meters work the same way, but always follow your meter's manual. These steps follow the CDC and ADA:",
      },
      items: [
        {
          title: { ar: "جهّز الجهاز والشريط", en: "Prepare the meter and strip" },
          body: {
            ar: "تأكد أن الجهاز مشحون وجاهز، وأدخل شريط القياس كما يوضح دليل الجهاز.",
            en: "Make sure the meter is charged and ready, and insert the test strip as the manual shows.",
          },
        },
        {
          title: { ar: "اغسل يديك بالماء الدافئ والصابون وجففهما جيداً", en: "Wash your hands with soap and warm water, then dry them well" },
          body: {
            ar: "التجفيف الجيد جزء من الخطوة، ولا تبدأ الاختبار بيدين مبللتين.",
            en: "Drying is part of the step; do not start the test with wet hands.",
          },
        },
        {
          title: { ar: "حرّك يدك قليلاً", en: "Move your hand a little" },
          body: {
            ar: "فرك اليد أو هزّها بلطف يساعد على تدفق الدم إلى أطراف الأصابع.",
            en: "Rubbing or gently shaking your hand helps blood flow to the fingertips.",
          },
        },
        {
          title: { ar: "اخز جانب الإصبع بإبرة جديدة", en: "Prick the side of a finger with a new lancet" },
          body: {
            ar: "استخدم الجانب لا وسط البصمة، وبدّل الأصابع لتجنب التقرحات.",
            en: "Use the side rather than the center of the fingertip, and rotate fingers to avoid sore spots.",
          },
        },
        {
          title: { ar: "ضع قطرة الدم على الشريط وانتظر النتيجة", en: "Apply the blood drop to the strip and wait for the result" },
          body: {
            ar: "اضغط بلطف من قاعدة الإصبع، وضع الكمية المطلوبة من الدم على الشريط. ستظهر النتيجة بعد ثوانٍ.",
            en: "Press gently from the base of the finger and place the required amount of blood on the strip. The result appears within seconds.",
          },
        },
        {
          title: { ar: "سجّل النتيجة وملاحظاتك", en: "Record the result and your notes" },
          body: {
            ar: "اكتب القيمة والوقت وما كان يحدث حولها: قبل الأكل أم بعده، نشاط، دواء، أعراض.",
            en: "Write the value and time, plus what was happening: before or after eating, activity, medicine, symptoms.",
          },
        },
        {
          title: { ar: "تخلّص من الإبرة والشريط بأمان", en: "Dispose of the lancet and strip safely" },
          body: {
            ar: "رمِ الإبرة في حاوية مناسبة، ولا تشارك جهاز القياس أو الإبر مع أي شخص، حتى أفراد العائلة.",
            en: "Dispose of the lancet in a proper container, and never share a meter or lancets with anyone, even family members.",
          },
        },
      ],
    },
    {
      kind: "list",
      title: { ar: "نصائح صغيرة تصنع فرقاً", en: "Small tips that make a difference" },
      items: [
        { ar: "إذا كانت يدك باردة، دفئها قبل الغسل لتسهيل الحصول على قطرة دم.", en: "If your hands are cold, warm them before washing so it is easier to get a drop." },
        { ar: "أغلق علبة الشرائط بإحكام واحفظها بعيداً عن الرطوبة والحرارة الشديدة.", en: "Keep the strip container tightly closed and away from moisture and extreme temperatures." },
        { ar: "اتبع دليل جهازك في المعايرة أو استخدام المحلول الضابط إن وجد.", en: "Follow your meter manual for calibration or control solution if it applies." },
        { ar: "خذ جهازاً احتياطياً أو شرائط إضافية عند السفر، مع تعلّم طريقة الاستخدام لشخص مرافق.", en: "Take a spare meter or extra strips when travelling, and teach a companion how to use it." },
      ],
      tone: "tip",
    },
    {
      kind: "prose",
      title: { ar: "ماذا تكتب في السجل؟", en: "What should go in the log?" },
      paragraphs: [
        {
          ar: "القيمة وحدها لا تحكي القصة. سجّل التاريخ والوقت، وما إذا كانت القراءة قبل الأكل أو بعده أو عند النوم، والأنسولين أو الأدوية، والنشاط البدني، وأي أعراض. هذه الملاحظات هي ما يساعد طبيبك على رؤية النمط بدلاً من رقم منفصل.",
          en: "A number alone does not tell the story. Record the date and time, whether the reading was before a meal, after it, or at bedtime, plus insulin or medicines, physical activity, and any symptoms. These notes help your doctor see the pattern instead of an isolated number.",
        },
        {
          ar: "يمكن أن يكون السجل ورقة أو تطبيقاً. المهم أن يكون ثابتاً وسهلاً، وأن تأخذه معك إلى الزيارة. CDC يشجع على كتابة أي شيء قد يكون أثّر في القراءة.",
          en: "The log can be on paper or in an app. What matters is that it is consistent and easy, and that you bring it to appointments. The CDC encourages noting anything that may have affected the reading.",
        },
      ],
    },
    {
      kind: "prose",
      title: { ar: "كم مرة أقيس؟", en: "How often should I check?" },
      paragraphs: [
        {
          ar: "يعتمد على نوع السكري والأدوية والخطة. من التوقيتات الشائعة: عند الاستيقاظ قبل الطعام أو الشراب، وقبل وجبة، وبعد ساعتين من بدء الوجبة، وعند النوم. من يستخدم الأنسولين أو يعاني هبوطاً متكرراً قد يحتاج قياسات أكثر، خصوصاً حول الرياضة. طبيبك هو من يحدد العدد المناسب.",
          en: "It depends on your type of diabetes, medicines, and plan. Common times include when you wake up before eating or drinking, before a meal, two hours after starting a meal, and at bedtime. People who use insulin or have frequent lows may need more checks, especially around exercise. Your doctor decides the right frequency.",
        },
      ],
    },
    {
      kind: "callout",
      tone: "tip",
      title: { ar: "اجعل التسجيل أسهل مع سُكريفاي", en: "Make logging easier with Sukrify" },
      paragraphs: [
        {
          ar: "سُكريفاي تطبيق مجاني يساعدك على الاحتفاظ بقراءاتك مرتبة: صوّر شاشة جهاز القياس بالكاميرا لاستخراج القيمة ومراجعتها قبل الحفظ، أو أدخل القراءة يدوياً. يمكنك إضافة قراءات قديمة دفعة واحدة، رؤية الاتجاهات والوقت داخل النطاق، ومشاركة ملف واضح مع طبيبك.",
          en: "Sukrify is a free app that keeps your readings organized: photograph the meter display to extract the value and review it before saving, or enter a reading manually. You can add older readings in a batch, see trends and time in range, and share a clear profile with your doctor.",
        },
        {
          ar: "التطبيق أداة تتبع وليس جهازاً طبياً، والقراءة المستخدمة للعلاج تبقى من جهاز قياس معتمد وبعد مراجعتك للقيمة.",
          en: "The app is a tracking tool, not a medical device; readings used for treatment still come from an approved meter after you review the value.",
        },
      ],
    },
    {
      kind: "links",
      title: { ar: "من القياس إلى السجل", en: "From checking to a log" },
      items: [
        {
          label: { ar: "قراءة شاشة الجهاز بالكاميرا", en: "Scan the meter with the camera" },
          href: "/guide#camera-reading",
          description: { ar: "استخراج القيمة من الصورة ومراجعتها قبل الحفظ.", en: "Extract the value from a photo and review it before saving." },
        },
        {
          label: { ar: "إدخال قراءات قديمة دفعة واحدة", en: "Batch-enter older readings" },
          href: "/guide#batch",
          description: { ar: "انقل دفترك الورقي إلى التطبيق بسرعة.", en: "Move your paper notebook into the app quickly." },
        },
        {
          label: { ar: "الرسوم والاتجاهات", en: "Charts and trends" },
          href: "/guide#charts",
          description: { ar: "شاهد الوقت داخل النطاق والمتوسطات.", en: "See time in range and averages." },
        },
        {
          label: { ar: "مشاركة الملف مع الطبيب", en: "Share with your doctor" },
          href: "/guide#sharing",
          description: { ar: "رابط مشاهدة أو رمز QR أو تقرير PDF.", en: "A viewer link, QR code, or PDF report." },
        },
      ],
    },
  ],
  faq: [
    {
      question: { ar: "متى أقيس السكر في المنزل؟", en: "When should I check my blood sugar at home?" },
      answer: {
        ar: "توقيتات شائعة: عند الاستيقاظ، وقبل وجبة، وبعد ساعتين من بدء الوجبة، وعند النوم. من يستخدم الأنسولين أو يعاني هبوطاً متكرراً قد يحتاج قياسات إضافية. طبيبك يحدد الجدول المناسب.",
        en: "Common times: on waking, before a meal, two hours after starting a meal, and at bedtime. People using insulin or having frequent lows may need extra checks. Your doctor sets the right schedule.",
      },
    },
    {
      question: { ar: "هل يجب غسل اليدين قبل كل قياس؟", en: "Should I wash my hands before every check?" },
      answer: {
        ar: "نعم، بالماء الدافئ والصابون ثم التجفيف الجيد. هذه خطوة أساسية في تعليمات CDC، وتجعل القياس أنظف وأكثر راحة.",
        en: "Yes, with soap and warm water, then dry well. This is a core step in CDC instructions and makes the check cleaner and more comfortable.",
      },
    },
    {
      question: { ar: "هل يمكن أن أشارك جهاز القياس مع شخص آخر؟", en: "Can I share a glucose meter with someone else?" },
      answer: {
        ar: "لا. CDC تنصح بعدم مشاركة أجهزة القياس، وخصوصاً الإبر، مع أي شخص حتى داخل العائلة، بسبب خطر انتقال العدوى.",
        en: "No. The CDC advises against sharing meters, especially lancets, with anyone, even within the family, because of the infection risk.",
      },
    },
    {
      question: { ar: "ما أفضل وقت للقياس بعد الأكل؟", en: "What is the best time to check after eating?" },
      answer: {
        ar: "الهدف العام الشائع يُقاس بعد ساعة إلى ساعتين من بدء الوجبة، وليس بعد انتهائها بدقائق. اتبع تعليمات طبيبك حول التوقيت الأنسب لحالتك.",
        en: "The common general target is checked one to two hours after starting the meal, not minutes after finishing. Follow your doctor's advice for your situation.",
      },
    },
    {
      question: { ar: "هل تطبيق سُكريفاي بديل عن جهاز القياس؟", en: "Is Sukrify a replacement for a glucose meter?" },
      answer: {
        ar: "لا. سُكريفاي أداة لتسجيل القراءات وتنظيمها ومشاركتها، وليس جهاز قياس ولا جهازاً طبياً. استخدم دائماً جهاز قياس معتمداً واتبع خطة فريقك الطبي.",
        en: "No. Sukrify is a tool for recording, organizing, and sharing readings; it is not a meter or a medical device. Always use an approved meter and follow your care team's plan.",
      },
    },
  ],
  sources: [SOURCES.cdcMonitoring, SOURCES.cdcManage, SOURCES.adaChecking],
  related: ["levels", "high-low", "hba1c"],
};
