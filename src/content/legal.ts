import type { AppLocale } from "@/lib/dates";

export interface LegalSection {
  id: string;
  title: string;
  body?: string[];
  items?: string[];
}

export interface LegalCopy {
  eyebrow: string;
  title: string;
  intro: string;
  effectiveLabel: string;
  effectiveDate: string;
  tocLabel: string;
  contactLabel: string;
  contactBody: string;
  contactLinkLabel: string;
  sections: LegalSection[];
}

export const TERMS_COPY: Record<AppLocale, LegalCopy> = {
  ar: {
    eyebrow: "الشروط والأحكام",
    title: "شروط الاستخدام",
    intro:
      "نريد أن تكون هذه الشروط واضحة وسهلة القراءة. باستخدام سُكريفاي، فإنك توافق على ما ورد أدناه. إن لم توافق، فيرجى عدم استخدام التطبيق.",
    effectiveLabel: "تاريخ السريان",
    effectiveDate: "2 ديسمبر 2026",
    tocLabel: "محتويات الصفحة",
    contactLabel: "التواصل",
    contactBody: "لأي سؤال حول هذه الشروط، تواصل معنا عبر موقع DevXor Team.",
    contactLinkLabel: "www.devxor.team",
    sections: [
      {
        id: "what-is-sukrify",
        title: "ما هي سُكريفاي؟",
        body: [
          "سُكريفاي أداة مجانية لتسجيل قراءات سكر الدم ومشاركتها مع من تختار. تتيح لك حفظ القراءات، إضافة ملاحظات وجرعات الأنسولين، عرض رسوم واتجاهات، وإنشاء تقرير أو ملف عام.",
          "سُكريفاي ليست جهازاً طبياً، ولا تقدّم تشخيصاً أو نصيحة علاجية أو خطة دواء. أي معلومات تراها في التطبيق محسوبة من القراءات التي أدخلتها، ولا تغني عن رأي طبيبك.",
        ],
      },
      {
        id: "medical-advice",
        title: "ليست بديلاً عن الطبيب",
        body: [
          "اعتمد دائماً على طبيبك أو فريق الرعاية الصحية في تفسير القراءات وتعديل العلاج أو جرعات الأنسولين. لا تؤخر طلب المساعدة الطبية بسبب رقم أو تنبيه أو وضع ظهر في سُكريفاي.",
          "عند وجود قراءة منخفضة أو مرتفعة، أو أعراض شديدة، اتبع خطة الطوارئ التي أوصى بها طبيبك، أو اطلب المساعدة الطبية فوراً.",
        ],
      },
      {
        id: "ocr-accuracy",
        title: "دقة القراءة بالكاميرا",
        body: [
          "ميزة قراءة شاشة الجهاز تعمل على جهازك، وقد تخطئ في قراءة القيمة أو التاريخ أو الوقت بسبب انعكاس الضوء، جودة الصورة، أو شكل الشاشة.",
          "يجب عليك مراجعة كل قيمة وتاريخ ووقت قبل الحفظ. أنت مسؤول عن دقة البيانات التي تحفظها في حسابك أو على جهازك. لا تحفظ قراءة غير متأكد منها.",
        ],
      },
      {
        id: "account-responsibility",
        title: "حسابك والمرضى الذين تضيفهم",
        body: [
          "أنت مسؤول عن الحفاظ على سرية بيانات دخول حسابك، وعن النشاط الذي يتم من خلاله. أبلغنا إذا اعتقدت أن حسابك قد استُخدم دون إذنك.",
          "لا تضف ملف مريض آخر إلا بموافقته أو إذا كنت ولياً أو مقدماً للرعاية له. أنت مسؤول عن التأكد من أن لديك الحق في تسجيل بيانات ذلك الشخص ومشاركتها.",
        ],
      },
      {
        id: "sharing",
        title: "مشاركة الملف العام",
        body: [
          "عند جعل ملف المريض عاماً، يمكن لأي شخص لديه الرابط أن يرى اسم العرض والقراءات وجرعات الأنسولين والملاحظات التي أضفتها، دون تسجيل دخول. لا تشارك الرابط مع من لا تريد أن يرى هذه المعلومات.",
          "يمكنك إعادة الملف إلى خاص في أي وقت، فيتوقف الوصول العام إلى حين مشاركته مجدداً.",
        ],
      },
      {
        id: "contributors",
        title: "المساهمون والقراءات الخارجية",
        body: [
          "يمكن لصاحب الحساب السماح لآخرين بإضافة قراءات إلى ملف المريض عبر رمز مساهمة أو رابط QR. شارك الرمز مع من تثق به فقط؛ فأي شخص مسجل الدخول ويحمل الرمز يمكنه عرض الملف كاملاً وإضافة قراءات حتى تزيله أو توقف المساهمات.",
          "تُعلَّم القراءات التي يضيفها المساهمون كخارجية وتبقى معلّقة حتى يعتمدها صاحب الحساب أو يرفضها. صاحب الحساب يحدد من يمكنه المساهمة ويراجع كل ما يضيفونه. تظهر أسماء المساهمين لصاحب الحساب وعلى القراءات التي يضيفونها، بما في ذلك الملف العام أثناء تعليق القراءة.",
          "باستخدامك رمز المساهمة، فإنك تؤكد أن لديك إذناً بتسجيل بيانات المريض ومشاركتها. ويمكن لصاحب الحساب إزالة وصولك في أي وقت.",
        ],
      },
      {
        id: "availability",
        title: "الخدمة كما هي",
        body: [
          "سُكريفاي مجانية وتُقدَّم «كما هي» و«حسب توفرها». لا نضمن أن الخدمة ستعمل دون انقطاع أو أخطاء، أو أن البيانات ستكون متاحة على كل جهاز أو في كل وقت.",
          "قد نضيف ميزات أو نعدّلها أو نوقفها، وقد تتغير الخدمة لأسباب تقنية أو قانونية. ننصحك بالاحتفاظ بنسخة من بياناتك المهمة وباستخدام التصدير المتاح في إعدادات الحساب.",
        ],
      },
      {
        id: "acceptable-use",
        title: "الاستخدام المقبول",
        body: ["يُمنع استخدام سُكريفاي في أي مما يلي:"],
        items: [
          "محاولة الوصول إلى حساب أو ملف أو بيانات شخص آخر دون إذن.",
          "تعطيل الخدمة أو إساءة استخدام واجهاتها أو إرسال طلبات آلية مفرطة.",
          "رفع محتوى مخالف للقانون أو ينتهك حقوق الآخرين.",
          "استخدام الخدمة لانتحال صفة شخص أو جهة أو لنشر معلومات مضللة.",
        ],
      },
      {
        id: "intellectual-property",
        title: "الملكية والرخصة",
        body: [
          "شيفرة سُكريفاي مفتوحة المصدر بموجب رخصة Apache 2.0، ويمكنك الاطلاع على نص الرخصة في ملف LICENSE داخل المستودع.",
          "اسم سُكريفاي وشعارها وسمعة DevXor Team ليست جزءاً من الرخصة. لا تستخدم الاسم أو الشعار بطريقة توحي برعاية أو شراكة رسمية دون إذن.",
        ],
      },
      {
        id: "privacy",
        title: "الخصوصية",
        body: [
          "طريقة تعاملنا مع البيانات موضحة في سياسة الخصوصية، وهي جزء من هذه الشروط. ننصحك بقراءتها.",
        ],
      },
      {
        id: "changes",
        title: "تغييرات الشروط",
        body: [
          "قد نحدّث هذه الشروط عند تغير الخدمة أو المتطلبات القانونية. سنغيّر تاريخ السريان في أعلى الصفحة، وسنعرض إشعاراً واضحاً داخل التطبيق عند إجراء تغييرات جوهرية.",
          "استمرار استخدام سُكريفاي بعد سريان التحديث يعني موافقتك على الشروط المحدّثة.",
        ],
      },
    ],
  },
  en: {
    eyebrow: "Terms & conditions",
    title: "Terms of Use",
    intro:
      "We want these terms to be clear and easy to read. By using Sukrify, you agree to what is described below. If you do not agree, please do not use the app.",
    effectiveLabel: "Effective date",
    effectiveDate: "December 2, 2026",
    tocLabel: "On this page",
    contactLabel: "Contact",
    contactBody: "For questions about these terms, contact us through the DevXor Team website.",
    contactLinkLabel: "www.devxor.team",
    sections: [
      {
        id: "what-is-sukrify",
        title: "What Sukrify is",
        body: [
          "Sukrify is a free tool for recording blood glucose readings and sharing them with people you choose. It lets you store readings, add notes and insulin doses, view charts and trends, and create a report or a public profile.",
          "Sukrify is not a medical device, and it does not provide medical advice, diagnosis, treatment, or an insulin dosing plan. Any information shown in the app is calculated from the readings you entered and does not replace your doctor's guidance.",
        ],
      },
      {
        id: "medical-advice",
        title: "Not a substitute for your doctor",
        body: [
          "Always rely on your doctor or healthcare team to interpret readings and adjust treatment or insulin doses. Do not delay seeking medical help because of a number, alert, or status shown in Sukrify.",
          "For a low or high reading, or severe symptoms, follow the emergency plan given by your doctor or seek medical help immediately.",
        ],
      },
      {
        id: "ocr-accuracy",
        title: "Meter-photo accuracy",
        body: [
          "Meter scanning runs on your device and can misread a value, date, or time because of glare, image quality, or the meter's screen layout.",
          "You must review every value, date, and time before saving. You are responsible for the accuracy of the data saved to your account or device. Do not save a reading you are unsure about.",
        ],
      },
      {
        id: "account-responsibility",
        title: "Your account and patients you add",
        body: [
          "You are responsible for keeping your login details confidential and for activity carried out through your account. Tell us if you believe your account was used without your permission.",
          "Do not add another patient's profile unless you have their consent or are their legal guardian or caregiver. You are responsible for confirming that you have the right to record and share that person's data.",
        ],
      },
      {
        id: "sharing",
        title: "Public profile sharing",
        body: [
          "When you make a patient profile public, anyone with the link can see the display name, readings, insulin doses, and notes you entered, without signing in. Do not share the link with anyone you do not want to see that information.",
          "You can make the profile private again at any time, which stops public access until you share it again.",
        ],
      },
      {
        id: "contributors",
        title: "Contributors and external readings",
        body: [
          "The account owner can let other people add readings to a patient profile by sharing a contribution code or QR link. Only share a code with people you trust: anyone signed in with the code can view the full patient profile and add readings until the owner removes them or disables contributions.",
          "Readings added by contributors are marked external and stay pending until the account owner approves or rejects them. The account owner decides who can contribute and reviews everything they add. Contributor names are visible to the account owner and on readings they add, including on the public profile while a reading is pending.",
          "By using a contribution code you confirm that you have permission to record and share the patient's data. The owner can remove your access at any time.",
        ],
      },
      {
        id: "availability",
        title: "The service is provided as is",
        body: [
          "Sukrify is free and provided \"as is\" and \"as available\". We do not guarantee uninterrupted or error-free operation, or that your data will be available on every device at all times.",
          "We may add, change, or discontinue features, and the service may change for technical or legal reasons. Keep a copy of important data and use the export available in account settings.",
        ],
      },
      {
        id: "acceptable-use",
        title: "Acceptable use",
        body: ["You may not use Sukrify to:"],
        items: [
          "Attempt to access another person's account, profile, or data without permission.",
          "Disrupt the service, abuse its APIs, or send excessive automated requests.",
          "Upload unlawful content or content that violates the rights of others.",
          "Impersonate a person or organization, or spread misleading information.",
        ],
      },
      {
        id: "intellectual-property",
        title: "Ownership and license",
        body: [
          "Sukrify's source code is open source under the Apache 2.0 license. The license text is included in the LICENSE file in the repository.",
          "The Sukrify name and logo and the reputation of the DevXor Team are not part of that license. Do not use the name or logo in a way that suggests official sponsorship or partnership without permission.",
        ],
      },
      {
        id: "privacy",
        title: "Privacy",
        body: [
          "How we handle data is explained in the Privacy Policy, which forms part of these terms. Please read it.",
        ],
      },
      {
        id: "changes",
        title: "Changes to these terms",
        body: [
          "We may update these terms when the service or legal requirements change. We will update the effective date at the top of this page and show a clear notice in the app for material changes.",
          "Continuing to use Sukrify after an update takes effect means you accept the updated terms.",
        ],
      },
    ],
  },
};

export const PRIVACY_COPY: Record<AppLocale, LegalCopy> = {
  ar: {
    eyebrow: "بياناتك وخصوصيتك",
    title: "سياسة الخصوصية",
    intro:
      "توضح هذه السياسة ما يجمعه سُكريفاي، ولماذا، وكيف يمكنك التحكم في بياناتك. الهدف بسيط: أقل قدر ممكن من البيانات، ووضوح كامل في استخدامها.",
    effectiveLabel: "تاريخ السريان",
    effectiveDate: "3 ديسمبر 2026",
    tocLabel: "محتويات الصفحة",
    contactLabel: "التواصل",
    contactBody: "لأي سؤال أو طلب يتعلق بالخصوصية، تواصل معنا عبر موقع DevXor Team.",
    contactLinkLabel: "www.devxor.team",
    sections: [
      {
        id: "local-mode",
        title: "الوضع المحلي",
        body: [
          "عند استخدام سُكريفاي دون حساب، تُحفظ الملفات والقراءات والملاحظات والأنواع المخزنة في متصفحك فقط باستخدام التخزين المحلي. لا تُرسل هذه البيانات إلى خادم سُكريفاي.",
          "لأن البيانات محلية، فإن حذف بيانات المتصفح أو استخدام جهاز آخر يعني عدم توفرها هناك. يمكنك تصديرها أو نقلها إلى حساب قبل حذف بيانات المتصفح.",
        ],
      },
      {
        id: "account-mode",
        title: "وضع الحساب: ما نحفظه",
        body: [
          "عند إنشاء حساب، نحفظ بريدك الإلكتروني وكلمة مرور مشفرة باستخدام bcrypt، واسمك الاختياري، ولغة الواجهة، والملفات التي تنشئها: اسم المريض واسم العرض وسنة الميلاد ونوع السكري والوحدة والمنطقة الزمنية، وأنواع الأنسولين، والقراءات والملاحظات والجرعات.",
          "لا نحفظ كلمة المرور نفسها، ولا نطلب رقم هاتف أو عنواناً أو بيانات دفع.",
        ],
      },
      {
        id: "why-data",
        title: "لماذا نحفظ بيانات الحساب؟",
        body: [
          "تُستخدم بيانات الحساب والمرضى والقراءات لثلاثة أغراض فقط:",
        ],
        items: [
          "ربط قراءات كل مستخدم بحسابه وفصلها عن بيانات أي مستخدم آخر.",
          "مزامنة البيانات بين الأجهزة التي يدخل منها المستخدم إلى حسابه.",
          "عرض البيانات للأشخاص الذين يختار المستخدم مشاركة ملفه معهم، مثل الطبيب.",
        ],
      },
      {
        id: "not-used",
        title: "ما لا نفعله",
        body: [
          "لا نستخدم بياناتك الصحية لأي غرض آخر، ولا نبيعها أو نشاركها مع أطراف ثالثة، ولا نعرض إعلانات، ولا نستخدم أدوات تتبع إعلانية.",
        ],
      },
      {
        id: "photos",
        title: "صور جهاز القياس",
        body: [
          "تتم معالجة صور جهاز القياس للتعرف على الأرقام محلياً داخل جهازك. لا تُرفع الصورة الكاملة إلى خادم سُكريفاي ولا نحتفظ بها بعد انتهاء المعالجة.",
          "عند حفظ قراءة، يمكن حفظ صورة شاشة العداد المقصوصة (وليس الصورة الكاملة) كعينة تدريب مجهولة فقط إذا فعّلت خيار المشاركة في إعدادات الحساب، أو كان حسابك حساب إدارة. التفاصيل في قسم «عينات تحسين القراءة» أدناه.",
          "الاستثناء الآخر هو القراءة بالذكاء الاصطناعي: عندما لا تكون قراءة الجهاز واثقة بما يكفي وتكون متصلاً بالإنترنت، قد تُرسل صورة شاشة الجهاز المقصوصة تلقائياً إلى خدمات ذكاء اصطناعي مجانية لقراءة الأرقام. وإذا لم تنجح، يُعرض عليك زر «جرّب الذكاء الاصطناعي» لإرسالها إلى خطوة مدفوعة بعد موافقتك. التفاصيل في القسم التالي.",
        ],
      },
      {
        id: "training-samples",
        title: "عينات تحسين القراءة (اختيارية)",
        body: [
          "خيار «ساعدنا في تحسين قراءة العداد» في إعدادات الحساب متوقف افتراضياً. عند تفعيله، وعند حفظ قراءة من الكاميرا أو الرفع، نحفظ صورة شاشة العداد المقصوصة مع ما حفظته: القيمة والتاريخ والوقت وصباحاً/مساءً، والطريقة التي اقترحت القراءة، وهل عدّلتها يدوياً.",
          "لا نحفظ مع العينة اسمك أو بريدك أو معرّف المريض أو عنوان IP أو الصورة الكاملة. تُستخدم العينات لتدريب نموذج قراءة أرقام خاص بسُكريفاي فقط، وقد تُصدَّر في ملف مضغوط لتدريب النموذج.",
          "يمكنك إيقاف المشاركة في أي وقت من إعدادات الحساب، ويمكن للإدارة حذف جميع العينات المخزنة نهائياً من لوحة الإدارة. حسابات الإدارة تحفظ العينات تلقائياً عند الحفظ لغرض بناء النموذج.",
        ],
      },
      {
        id: "ai-reading",
        title: "القراءة بالذكاء الاصطناعي",
        body: [
          "عند استخدام القراءة بالذكاء الاصطناعي، تُرسل صورة شاشة جهاز القياس المقصوصة فقط (بحد أقصى نحو 800 بكسل) إلى مزوّد ذكاء اصطناعي لقراءة القيمة والتاريخ والوقت. لا تتضمن الصورة اسمك أو بريدك أو أي بيانات حساب، ولا يخزّن سُكريفاي صورة طلب الذكاء الاصطناعي نفسها؛ يُحتفظ فقط ببصمة تجزئة غير قابلة للعكس لأغراض الحدود والإحصاءات. عينات التدريب الاختيارية منفصلة ومشروحة في القسم السابق.",
          "قد تستخدم بعض خدمات الذكاء الاصطناعي المجانية الصور المُرسلة لتحسين نماذجها وفق سياساتها الخاصة. لا ترسل صورة إذا كنت لا توافق على ذلك؛ تظل القراءة على الجهاز وإدخال القيمة يدوياً متاحين دائماً.",
          "نتائج الذكاء الاصطناعي اقتراحات قابلة للخطأ، ويجب مراجعتها قبل الحفظ مثل أي قراءة أخرى. قد تُستخدم حدود استخدام يومية للخطوة المدفوعة، وتُحفظ عدادات مجهولة (المستخدم والتاريخ وبصمة الصورة) لعرض إحصاءات الاستخدام في لوحة الإدارة.",
        ],
      },
      {
        id: "public-profiles",
        title: "الملفات العامة",
        body: [
          "كل ملف مريض خاص افتراضياً. عند جعله عاماً، يمكن لأي شخص لديه الرابط رؤية اسم العرض والقراءات وجرعات الأنسولين والملاحظات. لا يظهر البريد الإلكتروني ولا الاسم الكامل ولا معرّف المالك.",
          "يمكنك جعل الملف خاصاً في أي وقت، فيتوقف الوصول العام. صفحات الملفات مستثناة من محركات البحث ومحمية بترويسات منع الفهرسة حتى عندما تكون عامة.",
        ],
      },
      {
        id: "contributors",
        title: "المساهمون والقراءات الخارجية",
        body: [
          "إذا انضممت إلى ملف مريض برمز مساهمة، نحفظ ربط حسابك بذلك المريض وتاريخ الانضمام والقراءات التي أضفتها. يرى صاحب الحساب اسمك وتاريخ انضمامك وعدد القراءات التي أضفتها، ويمكنه إزالة وصولك في أي وقت.",
          "تُحفظ قراءات المساهمين كخارجية ومعلّقة حتى يعتمدها صاحب الحساب أو يرفضها. وأثناء التعليق يظهر اسمك مع القراءة في الملف، بما في ذلك الملف العام إذا كان عاماً، وفي تقارير PDF. القراءات المرفوضة التي يُختار إبقاؤها تبقى ظاهرة لصاحب الحساب وللمساهم الذي أضافها، لكنها تختفي من الملف العام وتُستبعد من الرسوم والإحصاءات والتقارير.",
          "نسجّل سجل نشاط يظهر لصاحب الحساب (من أضاف أو عدّل أو اعتمد أو رفض أو حذف القراءات، وتغييرات الوصول)، ونحفظ اشتراكات إشعارات Push (نقطة النهاية ومفاتيح التشفير) لكل جهاز لنتمكن من إرسال الإشعارات التي تفعّلها.",
        ],
      },
      {
        id: "visit-analytics",
        title: "إحصاءات زيارات مجهولة",
        body: [
          "نحتفظ بعدّاد زيارات داخلي بسيط لمعرفة الصفحات التي تُستخدم وكيف تصل العائلات إلى سُكريفاي. لا نستخدم سكربتات تحليل من طرف ثالث، ولا نربط هذه الإحصاءات بملف صحي.",
          "تشمل الزيارة المسار العام (ونسجّل مسارات الملفات كـ /profile فقط دون معرّف المريض)، واللغة، والمصدر أو الحملة إن وُجدت، ونوع الجهاز والمتصفح والنظام، والدولة المستخرجة محلياً من قاعدة GeoIP، وما إذا كان الزائر مسجلاً للدخول.",
          "لا نخزّن عنوان IP الخام؛ نخزّن تجزئة SHA-256 له مع مفتاح سري. تُحذف سجلات الزيارات تلقائياً بعد 12 شهراً. تستخدم هذه الإحصاءات ملفات تعريف ارتباط من طرف أول لجلسة الزيارة ولحملة UTM، ويمكنك حجبها من إعدادات المتصفح.",
        ],
      },
      {
        id: "cookies",
        title: "ملفات تعريف الارتباط",
        body: [
          "نستخدم ملفات ارتباط ضرورية للغة الواجهة وجلسة الزيارة وحملة التسويق، وملف جلسة للمصادقة عند تسجيل الدخول. لا نستخدم ملفات ارتباط للإعلانات أو التتبع عبر مواقع أخرى.",
        ],
      },
      {
        id: "security",
        title: "حماية البيانات",
        body: [
          "نستخدم HTTPS، وتشفير كلمات المرور بـ bcrypt، وفحوص صلاحية على الخادم لكل طلب، وقيوداً على المحاولات المتكررة، ونسخاً احتياطية دورية لقاعدة البيانات.",
          "لا يمكن لأي نظام أن يضمن أماناً مطلقاً، لكننا نقلل البيانات المحفوظة ونقيد الوصول إليها بقدر الإمكان. احتفظ بكلمة مرور قوية وفريدة.",
        ],
      },
      {
        id: "retention",
        title: "مدة الاحتفاظ",
        body: [
          "نحتفظ ببيانات الحساب حتى تحذف حسابك. تُحذف الملفات والقراءات المرتبطة بالحساب عند حذفه، وقد تبقى نسخة احتياطية مؤقتة وفق دورة النسخ الاحتياطي (14 يوماً)، وهي محمية بصلاحيات النظام.",
          "تُحذف سجلات الزيارات المجهولة تلقائياً بعد 12 شهراً.",
        ],
      },
      {
        id: "your-rights",
        title: "حقوقك",
        body: [
          "يمكنك من إعدادات الحساب تنزيل نسخة كاملة من بياناتك بصيغة JSON أو CSV، وحذف حسابك نهائياً مع كل الملفات والقراءات والأنواع والجرعات.",
          "حذف الحساب لا يمكن التراجع عنه. ننصحك بتصدير بياناتك أولاً. إذا كنت تستخدم الوضع المحلي، يمكنك حذف البيانات من المتصفح مباشرة.",
        ],
      },
      {
        id: "changes",
        title: "تغييرات السياسة",
        body: [
          "قد نحدّث هذه السياسة عند إضافة ميزة أو تغير متطلب قانوني. سنغيّر تاريخ السريان أعلى الصفحة، وسنعرض إشعاراً واضحاً داخل التطبيق عند إجراء تغييرات جوهرية.",
        ],
      },
    ],
  },
  en: {
    eyebrow: "Your data and your privacy",
    title: "Privacy Policy",
    intro:
      "This policy explains what Sukrify collects, why, and how you can control your data. The goal is simple: collect as little as possible and be completely clear about how it is used.",
    effectiveLabel: "Effective date",
    effectiveDate: "December 3, 2026",
    tocLabel: "On this page",
    contactLabel: "Contact",
    contactBody: "For any privacy question or request, contact us through the DevXor Team website.",
    contactLinkLabel: "www.devxor.team",
    sections: [
      {
        id: "local-mode",
        title: "Local mode",
        body: [
          "When you use Sukrify without an account, your profiles, readings, notes, and insulin types are stored only in your browser's local storage. They are never sent to the Sukrify server.",
          "Because the data is local, clearing browser data or using another device means it will not be there. You can export it or move it into an account before clearing browser data.",
        ],
      },
      {
        id: "account-mode",
        title: "Account mode: what we store",
        body: [
          "When you create an account, we store your email address, a password hashed with bcrypt, an optional name, your interface language, and the profiles you create: patient and display names, birth year, diabetes type, unit, timezone, insulin types, readings, notes, and doses.",
          "We do not store the password itself, and we do not ask for a phone number, address, or payment details.",
        ],
      },
      {
        id: "why-data",
        title: "Why we store account data",
        body: [
          "Account, patient, and reading data is used for exactly three purposes:",
        ],
        items: [
          "To link each user's readings to their own account and keep them separate from every other user's data.",
          "To sync the data across the devices where the user signs in to their account.",
          "To show the data to the people the user chooses to share a profile with, such as their doctor.",
        ],
      },
      {
        id: "not-used",
        title: "What we do not do",
        body: [
          "We do not use your health data for anything else, sell it or share it with third parties, show ads, or use advertising trackers.",
        ],
      },
      {
        id: "photos",
        title: "Meter photos",
        body: [
          "Meter photos are processed locally on your device to read the numbers. The full photo is not uploaded to the Sukrify server, and we do not retain it after processing.",
          "When you save a reading, the cropped meter-screen image (never the full photo) may be stored as an anonymous training sample only if you enabled the sharing option in Account settings, or if you are an admin. Details are in “Training samples” below.",
          "The other exception is AI reading: when the on-device reading is not confident enough and you are online, the cropped meter-screen image may be sent automatically to free AI services to read the numbers. If those fail, a “Try AI” button offers to send it to a paid step after your confirmation. Details are in the next section.",
        ],
      },
      {
        id: "training-samples",
        title: "Training samples (optional)",
        body: [
          "The “Help improve meter reading” option in Account settings is off by default. When it is on and you save a reading from the camera or an upload, we store the cropped meter-screen image together with what you saved: value, date, time, AM/PM, which reader suggested the reading, and whether you corrected it.",
          "A sample never includes your name, email, patient id, IP address, or the full photo. Samples are used only to train Sukrify's own digit-reading model and may be exported as a zip archive for that training.",
          "You can stop sharing at any time in Account settings, and an admin can permanently delete all stored samples from the admin dashboard. Admin accounts store samples automatically on save for building the model.",
        ],
      },
      {
        id: "ai-reading",
        title: "AI-assisted reading",
        body: [
          "When AI reading is used, only the cropped meter-screen image (at most about 800 px) is sent to an AI provider to read the value, date, and time. It contains no name, email, or other account data, and Sukrify does not store the AI request image itself; only a non-reversible hash is kept for limits and statistics. Optional training samples are separate and described in the previous section.",
          "Some free AI services may use submitted images to improve their models under their own policies. Do not send an image if you do not agree; on-device reading and manual entry remain available. AI results are suggestions and must be reviewed before saving.",
          "The paid step may have daily usage limits. Anonymous counters (user, date, image hash, provider, success) are stored to enforce those limits and to show usage statistics in the admin dashboard.",
        ],
      },
      {
        id: "public-profiles",
        title: "Public profiles",
        body: [
          "Every patient profile is private by default. When you make one public, anyone with the link can see the display name, readings, insulin doses, and notes. The owner's email, full name, and owner ID are not shown.",
          "You can make a profile private again at any time, which stops public access. Profile pages are excluded from search engines and protected with noindex headers even when public.",
        ],
      },
      {
        id: "contributors",
        title: "Contributors and external readings",
        body: [
          "If you join a patient profile with a contribution code, we store the link between your account and that patient, the join date, and which readings you added. The account owner sees your name, join date, and how many readings you added, and can remove your access at any time.",
          "Readings added by contributors are stored as external and pending until the owner approves or rejects them. While pending, your name is shown with the reading on the profile (including the public profile when the owner has made it public) and in PDF reports. Rejected readings that are kept remain visible to the owner and to the contributor who added them but are hidden from the public profile and excluded from charts, statistics, and reports.",
          "We record an activity log (who added, edited, approved, rejected, or deleted readings, and access changes) visible to the account owner, and we store push-notification subscriptions (endpoint and encryption keys) per device so we can deliver the notifications you enable.",
        ],
      },
      {
        id: "visit-analytics",
        title: "Anonymous visit analytics",
        body: [
          "We keep a simple first-party visit counter to understand which pages are used and how families find Sukrify. We do not use third-party analytics scripts, and we do not link these statistics to a health profile.",
          "A visit includes the general path (profile paths are recorded only as /profile, never the patient ID), language, source or campaign if present, device type, browser, operating system, a country derived locally from a GeoIP database, and whether the visitor was signed in.",
          "We never store the raw IP address. We store its SHA-256 hash with a secret salt. Visit records are deleted automatically after 12 months. This analytics uses first-party cookies for the visit session and UTM campaign, which you can block in your browser settings.",
        ],
      },
      {
        id: "cookies",
        title: "Cookies",
        body: [
          "We use cookies required for interface language, visit session, marketing campaign attribution, and authentication when you sign in. We do not use advertising cookies or cross-site tracking cookies.",
        ],
      },
      {
        id: "security",
        title: "Data security",
        body: [
          "We use HTTPS, bcrypt password hashing, server-side access checks on every request, rate limits, and periodic database backups.",
          "No system can guarantee absolute security, but we minimize stored data and limit access as much as possible. Use a strong, unique password.",
        ],
      },
      {
        id: "retention",
        title: "Retention",
        body: [
          "Account data is kept until you delete your account. Profiles, readings, insulin types, and doses are removed when the account is deleted. Backups are protected by server permissions and rotate out of the backup cycle within 14 days.",
          "Anonymous visit records are deleted automatically after 12 months.",
        ],
      },
      {
        id: "your-rights",
        title: "Your rights",
        body: [
          "In account settings, you can download a complete copy of your data as JSON or CSV, and permanently delete your account with all profiles, readings, insulin types, and doses.",
          "Account deletion cannot be undone. We recommend exporting your data first. If you use local mode, you can delete the data directly from your browser.",
        ],
      },
      {
        id: "changes",
        title: "Changes to this policy",
        body: [
          "We may update this policy when we add a feature or legal requirements change. We will update the effective date at the top of this page and show a clear notice in the app for material changes.",
        ],
      },
    ],
  },
};
