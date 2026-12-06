import type { FigureAsset, FigureKey } from "./schema";

export const FIGURES: Record<FigureKey, FigureAsset> = {
  "insulin-glucose": {
    src: "/images/diabetes/insulin-glucose.svg",
    width: 1200,
    height: 675,
    alt: {
      ar: "رسم مبسّط يوضح كيف يتحول الطعام إلى سكر في الدم، وكيف يساعد الأنسولين هذا السكر على الدخول إلى الخلايا لاستخدامه طاقة.",
      en: "A simple diagram showing food becoming glucose in the blood and insulin helping that glucose enter cells to be used for energy.",
    },
  },
  "glucose-ranges": {
    src: "/images/diabetes/glucose-ranges.svg",
    width: 1200,
    height: 675,
    alt: {
      ar: "مخطط لنطاقات السكر: نسبة السكر الصائم ونسبة السكر التراكمي، مع فواصل الطبيعي وما قبل السكري ونطاق السكري.",
      en: "A chart of fasting blood sugar and HbA1c ranges, with the cutoffs for normal, prediabetes, and diabetes.",
    },
  },
  "hba1c-scale": {
    src: "/images/diabetes/hba1c-scale.svg",
    width: 1200,
    height: 675,
    alt: {
      ar: "مقياس السكر التراكمي من ٤٪ إلى ١٠٪، مع علامتين عند ٥٫٧٪ و٦٫٥٪ ونطاقات ملوّنة.",
      en: "An HbA1c scale from 4% to 10%, with markers at 5.7% and 6.5% and colored ranges.",
    },
  },
  "symptoms-grid": {
    src: "/images/diabetes/symptoms-grid.svg",
    width: 1200,
    height: 675,
    alt: {
      ar: "رموز لأعراض السكري الشائعة: العطش، كثرة التبول، التعب، زغللة العين، نقص الوزن دون سبب، بطء شفاء الجروح، وتنميل اليدين والقدمين.",
      en: "Icons for common diabetes symptoms: thirst, frequent urination, fatigue, blurry vision, unexplained weight loss, slow-healing wounds, and tingling in hands or feet.",
    },
  },
  "measure-steps": {
    src: "/images/diabetes/measure-steps.svg",
    width: 1200,
    height: 675,
    alt: {
      ar: "خمس خطوات لقياس السكر في المنزل: تجهيز الجهاز، غسل اليدين وتجفيفهما، الوخز بجانب الإصبع، وضع الدم على الشريط، ثم تسجيل النتيجة.",
      en: "Five steps for checking blood sugar at home: prepare the meter, wash and dry hands, prick the side of a finger, apply blood to the strip, then record the result.",
    },
  },
  "types-overview": {
    src: "/images/diabetes/types-overview.svg",
    width: 1200,
    height: 675,
    alt: {
      ar: "ثلاث بطاقات تمثل أنواع السكري الرئيسية: النوع الأول، النوع الثاني، وسكري الحمل، مع رمز مميز لكل نوع.",
      en: "Three cards representing the main types of diabetes: type 1, type 2, and gestational diabetes, each with its own icon.",
    },
  },
  "high-low-signs": {
    src: "/images/diabetes/high-low-signs.svg",
    width: 1200,
    height: 675,
    alt: {
      ar: "رسم يقارن هبوط السكر وارتفاعه: سهم هابط مع مصدر سكر سريع، وسهم صاعد مع كوب ماء وجهاز قياس.",
      en: "An illustration comparing low and high blood sugar: a downward arrow with a fast sugar source, and an upward arrow with a water glass and a meter.",
    },
  },
};
