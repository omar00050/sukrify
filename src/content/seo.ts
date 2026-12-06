import type { AppLocale } from "@/lib/dates";
import { DIABETES_META } from "@/content/diabetes/meta";
import type { DiabetesPageMeta, DiabetesSeoKey } from "@/content/diabetes/schema";

export const SEO_PAGES = [
  "home",
  "about",
  "guide",
  "sitemap",
  "terms",
  "privacy",
  "diabetes",
  "diabetesWhatIs",
  "diabetesTypes",
  "diabetesSymptoms",
  "diabetesLevels",
  "diabetesHba1c",
  "diabetesHighLow",
  "diabetesMeasure",
  "login",
  "signup",
] as const;

export type SeoPage = (typeof SEO_PAGES)[number];

// Indexable public pages (auth pages are noindex and stay out of the sitemap).
export const INDEXABLE_SEO_PAGES = [
  "home",
  "about",
  "guide",
  "sitemap",
  "terms",
  "privacy",
] as const;

export type IndexableSeoPage = (typeof INDEXABLE_SEO_PAGES)[number];

export interface SeoDescriptor {
  path: string;
  title: string;
  description: string;
  keywords: string[];
  ogSubtitle: string;
}

function diabetesDescriptor(meta: DiabetesPageMeta): Record<AppLocale, SeoDescriptor> {
  return {
    ar: {
      path: meta.path,
      title: meta.title.ar,
      description: meta.description.ar,
      keywords: [],
      ogSubtitle: meta.ogSubtitle.ar,
    },
    en: {
      path: meta.path,
      title: meta.title.en,
      description: meta.description.en,
      keywords: [],
      ogSubtitle: meta.ogSubtitle.en,
    },
  };
}

// The diabetes guide descriptors are generated from the typed content registry,
// so titles, descriptions, and paths stay in one place.
const DIABETES_SEO_CONTENT: Record<DiabetesSeoKey, Record<AppLocale, SeoDescriptor>> = {
  diabetes: diabetesDescriptor(DIABETES_META.hub),
  diabetesWhatIs: diabetesDescriptor(DIABETES_META["what-is"]),
  diabetesTypes: diabetesDescriptor(DIABETES_META.types),
  diabetesSymptoms: diabetesDescriptor(DIABETES_META.symptoms),
  diabetesLevels: diabetesDescriptor(DIABETES_META.levels),
  diabetesHba1c: diabetesDescriptor(DIABETES_META.hba1c),
  diabetesHighLow: diabetesDescriptor(DIABETES_META["high-low"]),
  diabetesMeasure: diabetesDescriptor(DIABETES_META.measure),
};

export const SEO_CONTENT: Record<SeoPage, Record<AppLocale, SeoDescriptor>> = {
  home: {
    ar: {
      path: "/",
      title: "تتبّع قراءات السكر بهدوء",
      description:
        "سجّل قراءات سكر الدم، اقرأ شاشة جهاز القياس بالكاميرا، أدخل قراءاتك القديمة دفعة واحدة، وشارك ملفاً واضحاً مع طبيبك. مجاني بلا إعلانات أو اشتراكات.",
      keywords: [
        "تتبع سكر الدم",
        "قراءات السكر",
        "سجل مرض السكري",
        "تطبيق سكري مجاني",
        "مشاركة القراءات مع الطبيب",
        "Sukrify",
      ],
      ogSubtitle: "مجاني، بلا إعلانات، وخصوصيتك أولاً.",
    },
    en: {
      path: "/",
      title: "Calm blood glucose tracking",
      description:
        "Log blood glucose readings, scan your meter with the camera, batch-enter old readings, and share a clear profile with your doctor. Free, with no ads or subscriptions.",
      keywords: [
        "blood glucose tracker",
        "diabetes log",
        "glucose readings",
        "free diabetes app",
        "share glucose readings with doctor",
        "Sukrify",
      ],
      ogSubtitle: "Free, no ads, and private by design.",
    },
  },
  about: {
    ar: {
      path: "/about",
      title: "قصتنا",
      description:
        "قصة سُكريفاي: تطبيق مجاني لوجه الله يساعد مرضى السكري وعائلاتهم على تسجيل قراءات السكر ومشاركتها مع الطبيب، بلا إعلانات أو اشتراكات.",
      keywords: [
        "عن سُكريفاي",
        "قصة تطبيق سكري",
        "تطبيق سكري مجاني",
        "DevXor Team",
        "Omar Farghaly",
      ],
      ogSubtitle: "بدأ من دفتر ورقي، وأصبح أسهل للجميع.",
    },
    en: {
      path: "/about",
      title: "Our story",
      description:
        "The story behind Sukrify: a free, charitable glucose-tracking app for patients and families, with no ads or subscriptions, built to make daily tracking easier.",
      keywords: [
        "about Sukrify",
        "diabetes app story",
        "free glucose tracker",
        "DevXor Team",
        "Omar Farghaly",
      ],
      ogSubtitle: "It started with a paper notebook.",
    },
  },
  guide: {
    ar: {
      path: "/guide",
      title: "كيف تستخدم سُكريفاي",
      description:
        "دليل خطوة بخطوة لاستخدام سُكريفاي: إضافة مريض، تسجيل قراءة يدويًا أو بالكاميرا، إدخال قراءات الجهاز القديمة، الأنسولين، الرسوم، مشاركة الملف مع الطبيب، التصدير PDF، والتثبيت على الهاتف.",
      keywords: [
        "دليل سُكريفاي",
        "كيف أستخدم تطبيق السكر",
        "تسجيل قراءات السكر",
        "قراءة جهاز القياس بالكاميرا",
        "مشاركة قراءات السكر مع الطبيب",
      ],
      ogSubtitle: "من أول قراءة إلى مشاركة التقرير مع طبيبك.",
    },
    en: {
      path: "/guide",
      title: "How to use Sukrify",
      description:
        "A step-by-step guide to Sukrify: add a patient, log a reading manually or with the camera, batch-enter old meter readings, manage insulin, read charts, share with your doctor, export a PDF, and install the app.",
      keywords: [
        "Sukrify guide",
        "how to use a glucose tracker",
        "log blood glucose readings",
        "scan meter with camera",
        "share glucose readings with doctor",
      ],
      ogSubtitle: "From your first reading to sharing a report with your doctor.",
    },
  },
  sitemap: {
    ar: {
      path: "/sitemap",
      title: "خريطة الموقع",
      description:
        "كل صفحات سُكريفاي العامة في مكان واحد: الصفحة الرئيسية، دليل الاستخدام، من نحن، الشروط، الخصوصية، وخريطة XML لمحركات البحث.",
      keywords: ["خريطة موقع سُكريفاي", "صفحات سُكريفاي", "sitemap"],
      ogSubtitle: "كل ما تحتاجه في مكان واحد.",
    },
    en: {
      path: "/sitemap",
      title: "Site map",
      description:
        "Every public Sukrify page in one place: home, the how-to guide, about, terms, privacy, and the XML sitemap for search engines.",
      keywords: ["Sukrify site map", "Sukrify pages", "sitemap"],
      ogSubtitle: "Everything you need, in one place.",
    },
  },
  terms: {
    ar: {
      path: "/terms",
      title: "شروط الاستخدام",
      description:
        "شروط استخدام سُكريفاي بلغة واضحة: أداة مجانية لتسجيل قراءات السكر ومشاركتها، وليست جهازاً طبياً ولا تقدّم تشخيصاً أو نصيحة علاجية.",
      keywords: ["شروط الاستخدام", "سُكريفاي", "إخلاء مسؤولية طبي", "شروط تطبيق سكري"],
      ogSubtitle: "شروط واضحة، بلغة بسيطة.",
    },
    en: {
      path: "/terms",
      title: "Terms of Use",
      description:
        "Sukrify's terms in plain language: a free tool for recording and sharing glucose readings. It is not a medical device and does not provide medical advice.",
      keywords: ["Terms of Use", "Sukrify", "medical disclaimer", "diabetes app terms"],
      ogSubtitle: "Clear terms, in plain language.",
    },
  },
  privacy: {
    ar: {
      path: "/privacy",
      title: "سياسة الخصوصية",
      description:
        "كيف يتعامل سُكريفاي مع بياناتك: الوضع المحلي، الحساب، الصور، الملفات العامة، والتحليلات المجهولة. بلا إعلانات وبلا بيع للبيانات.",
      keywords: ["سياسة الخصوصية", "سُكريفاي", "خصوصية البيانات الصحية", "تطبيق سكري"],
      ogSubtitle: "بياناتك ملكك، وخصوصيتك أولاً.",
    },
    en: {
      path: "/privacy",
      title: "Privacy Policy",
      description:
        "How Sukrify handles your data: local mode, accounts, meter photos, public profiles, and anonymous first-party analytics. No ads and no data selling.",
      keywords: ["Privacy Policy", "Sukrify", "health data privacy", "diabetes app privacy"],
      ogSubtitle: "Your data is yours. Privacy first.",
    },
  },
  login: {
    ar: {
      path: "/login",
      title: "تسجيل الدخول",
      description: "سجّل الدخول إلى حساب سُكريفاي للوصول إلى ملفات السكر ومزامنة القراءات بين أجهزتك.",
      keywords: ["تسجيل الدخول سُكريفاي", "حساب سُكريفاي", "تتبع السكر"],
      ogSubtitle: "ملفاتك وقراءاتك في مكان واحد.",
    },
    en: {
      path: "/login",
      title: "Sign in",
      description: "Sign in to Sukrify to access your glucose profiles and sync readings across your devices.",
      keywords: ["Sukrify sign in", "Sukrify account", "glucose tracker"],
      ogSubtitle: "Your profiles and readings, in one place.",
    },
  },
  signup: {
    ar: {
      path: "/signup",
      title: "إنشاء حساب",
      description:
        "أنشئ حساب سُكريفاي المجاني لمزامنة قراءات السكر بين أجهزتك ومشاركة ملف واضح مع طبيبك. بلا إعلانات أو اشتراكات.",
      keywords: ["إنشاء حساب سُكريفاي", "تطبيق سكري مجاني", "مزامنة قراءات السكر"],
      ogSubtitle: "ابدأ مجاناً، بلا إعلانات.",
    },
    en: {
      path: "/signup",
      title: "Create account",
      description:
        "Create a free Sukrify account to sync glucose readings across devices and share a clear profile with your doctor. No ads or subscriptions.",
      keywords: ["create Sukrify account", "free diabetes app", "sync glucose readings"],
      ogSubtitle: "Start free, without ads.",
    },
  },
  ...DIABETES_SEO_CONTENT,
};

export function seoFor(page: SeoPage, locale: AppLocale): SeoDescriptor {
  return SEO_CONTENT[page][locale];
}
