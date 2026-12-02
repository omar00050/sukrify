import type { AppLocale } from "@/lib/dates";

export const SEO_PAGES = ["home", "about", "terms", "privacy", "login", "signup"] as const;

export type SeoPage = (typeof SEO_PAGES)[number];

export interface SeoDescriptor {
  path: string;
  title: string;
  description: string;
  keywords: string[];
  ogSubtitle: string;
}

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
        "Sokra",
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
        "Sokra",
      ],
      ogSubtitle: "Free, no ads, and private by design.",
    },
  },
  about: {
    ar: {
      path: "/about",
      title: "قصتنا",
      description:
        "قصة Sokra: تطبيق مجاني لوجه الله يساعد مرضى السكري وعائلاتهم على تسجيل قراءات السكر ومشاركتها مع الطبيب، بلا إعلانات أو اشتراكات.",
      keywords: [
        "عن Sokra",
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
        "The story behind Sokra: a free, charitable glucose-tracking app for patients and families, with no ads or subscriptions, built to make daily tracking easier.",
      keywords: [
        "about Sokra",
        "diabetes app story",
        "free glucose tracker",
        "DevXor Team",
        "Omar Farghaly",
      ],
      ogSubtitle: "It started with a paper notebook.",
    },
  },
  terms: {
    ar: {
      path: "/terms",
      title: "شروط الاستخدام",
      description:
        "شروط استخدام Sokra بلغة واضحة: أداة مجانية لتسجيل قراءات السكر ومشاركتها، وليست جهازاً طبياً ولا تقدّم تشخيصاً أو نصيحة علاجية.",
      keywords: ["شروط الاستخدام", "Sokra", "إخلاء مسؤولية طبي", "شروط تطبيق سكري"],
      ogSubtitle: "شروط واضحة، بلغة بسيطة.",
    },
    en: {
      path: "/terms",
      title: "Terms of Use",
      description:
        "Sokra's terms in plain language: a free tool for recording and sharing glucose readings. It is not a medical device and does not provide medical advice.",
      keywords: ["Terms of Use", "Sokra", "medical disclaimer", "diabetes app terms"],
      ogSubtitle: "Clear terms, in plain language.",
    },
  },
  privacy: {
    ar: {
      path: "/privacy",
      title: "سياسة الخصوصية",
      description:
        "كيف يتعامل Sokra مع بياناتك: الوضع المحلي، الحساب، الصور، الملفات العامة، والتحليلات المجهولة. بلا إعلانات وبلا بيع للبيانات.",
      keywords: ["سياسة الخصوصية", "Sokra", "خصوصية البيانات الصحية", "تطبيق سكري"],
      ogSubtitle: "بياناتك ملكك، وخصوصيتك أولاً.",
    },
    en: {
      path: "/privacy",
      title: "Privacy Policy",
      description:
        "How Sokra handles your data: local mode, accounts, meter photos, public profiles, and anonymous first-party analytics. No ads and no data selling.",
      keywords: ["Privacy Policy", "Sokra", "health data privacy", "diabetes app privacy"],
      ogSubtitle: "Your data is yours. Privacy first.",
    },
  },
  login: {
    ar: {
      path: "/login",
      title: "تسجيل الدخول",
      description: "سجّل الدخول إلى حساب Sokra للوصول إلى ملفات السكر ومزامنة القراءات بين أجهزتك.",
      keywords: ["تسجيل الدخول Sokra", "حساب Sokra", "تتبع السكر"],
      ogSubtitle: "ملفاتك وقراءاتك في مكان واحد.",
    },
    en: {
      path: "/login",
      title: "Sign in",
      description: "Sign in to Sokra to access your glucose profiles and sync readings across your devices.",
      keywords: ["Sokra sign in", "Sokra account", "glucose tracker"],
      ogSubtitle: "Your profiles and readings, in one place.",
    },
  },
  signup: {
    ar: {
      path: "/signup",
      title: "إنشاء حساب",
      description:
        "أنشئ حساب Sokra المجاني لمزامنة قراءات السكر بين أجهزتك ومشاركة ملف واضح مع طبيبك. بلا إعلانات أو اشتراكات.",
      keywords: ["إنشاء حساب Sokra", "تطبيق سكري مجاني", "مزامنة قراءات السكر"],
      ogSubtitle: "ابدأ مجاناً، بلا إعلانات.",
    },
    en: {
      path: "/signup",
      title: "Create account",
      description:
        "Create a free Sokra account to sync glucose readings across devices and share a clear profile with your doctor. No ads or subscriptions.",
      keywords: ["create Sokra account", "free diabetes app", "sync glucose readings"],
      ogSubtitle: "Start free, without ads.",
    },
  },
};

export function seoFor(page: SeoPage, locale: AppLocale): SeoDescriptor {
  return SEO_CONTENT[page][locale];
}
