import { ExternalLink, HeartHandshake, Mail, NotebookPen, ShieldCheck } from "lucide-react";
import { Camera, Code2, Gauge, Images, LineChart, Share2 } from "lucide-react";
import { LogoMark } from "@/components/brand/logo";
import { ABOUT_COPY } from "@/content/about";
import { SITE_CONFIG } from "@/config/site";
import { AUTHOR_NAME, AUTHOR_URL, ORGANIZATION_NAME, ORGANIZATION_URL } from "@/lib/seo";
import type { AppLocale } from "@/lib/dates";

const HELP_ICONS = [Gauge, Camera, Images, LineChart, Share2];

export function AboutContent({ locale }: { locale: AppLocale }) {
  const copy = ABOUT_COPY[locale];

  return (
    <>
      <section className="relative overflow-hidden border-b border-border/50">
        <div className="pointer-events-none absolute inset-0 medical-grid opacity-30" aria-hidden="true" />
        <div className="container relative max-w-4xl py-12 sm:py-16">
          <LogoMark size={54} label={locale === "ar" ? "سُكريفاي" : "Sukrify"} className="mb-5" />
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">
            {copy.eyebrow}
          </p>
          <h1 className="mt-3 text-balance text-3xl font-bold tracking-[-0.04em] sm:text-4xl lg:text-5xl">
            {copy.title}
          </h1>
          <p className="mt-5 max-w-2xl text-pretty text-[15px] leading-8 text-muted-foreground">
            {copy.lead}
          </p>
        </div>
      </section>

      <div className="container max-w-4xl py-10 sm:py-14">
        <article className="space-y-12">
          <section aria-labelledby="story-title">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary-soft text-primary">
                <NotebookPen className="h-5 w-5" aria-hidden="true" />
              </span>
              <h2 id="story-title" className="text-xl font-semibold tracking-tight sm:text-2xl">
                {copy.storyTitle}
              </h2>
            </div>
            <div className="mt-5 space-y-4">
              {copy.story.map((paragraph) => (
                <p
                  key={paragraph.slice(0, 36)}
                  className="text-[14px] leading-8 text-muted-foreground sm:text-[15px]"
                >
                  {paragraph}
                </p>
              ))}
            </div>
          </section>

          <section
            aria-labelledby="free-title"
            className="rounded-2xl border border-primary/15 bg-primary-soft/40 p-5 sm:p-7"
          >
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-card text-primary shadow-sm">
                <HeartHandshake className="h-5 w-5" aria-hidden="true" />
              </span>
              <h2 id="free-title" className="text-xl font-semibold tracking-tight sm:text-2xl">
                {copy.freeTitle}
              </h2>
            </div>
            <div className="mt-4 space-y-3">
              {copy.free.map((paragraph) => (
                <p
                  key={paragraph.slice(0, 36)}
                  className="text-[14px] leading-8 text-muted-foreground sm:text-[15px]"
                >
                  {paragraph}
                </p>
              ))}
            </div>
          </section>

          <section aria-labelledby="helps-title">
            <h2 id="helps-title" className="text-xl font-semibold tracking-tight sm:text-2xl">
              {copy.helpsTitle}
            </h2>
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              {copy.helps.map((help, index) => {
                const Icon = HELP_ICONS[index] ?? ShieldCheck;
                return (
                  <div
                    key={help.title}
                    className="rounded-xl border border-border/70 bg-card p-4 shadow-sm"
                  >
                    <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary-soft text-primary">
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <h3 className="mt-3 text-sm font-semibold">{help.title}</h3>
                    <p className="mt-1.5 text-[12px] leading-6 text-muted-foreground">
                      {help.description}
                    </p>
                  </div>
                );
              })}
            </div>
          </section>

          <section
            aria-labelledby="open-source-title"
            className="rounded-2xl border border-border/70 bg-card p-5 sm:p-6"
          >
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-muted text-foreground">
                <Code2 className="h-4 w-4" aria-hidden="true" />
              </span>
              <h2 id="open-source-title" className="text-lg font-semibold tracking-tight">
                {copy.openSourceTitle}
              </h2>
            </div>
            <p className="mt-3 text-[13.5px] leading-7 text-muted-foreground">
              {copy.openSource}
            </p>
          </section>

          <section
            aria-labelledby="contact-title"
            className="rounded-2xl border border-border/70 bg-card p-5 sm:p-6"
          >
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary-soft text-primary">
                <Mail className="h-4 w-4" aria-hidden="true" />
              </span>
              <h2 id="contact-title" className="text-lg font-semibold tracking-tight">
                {copy.contactTitle}
              </h2>
            </div>
            <p className="mt-3 text-[13.5px] leading-7 text-muted-foreground">
              {copy.contactBody}{" "}
              <a
                href={`mailto:${SITE_CONFIG.contactEmail}`}
                dir="ltr"
                className="font-medium text-primary underline-offset-4 hover:underline"
              >
                {SITE_CONFIG.contactEmail}
              </a>
            </p>
          </section>

          <section aria-labelledby="share-title" className="text-center">
            <span className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-primary-soft text-primary">
              <Share2 className="h-4 w-4" aria-hidden="true" />
            </span>
            <h2 id="share-title" className="mt-3 text-lg font-semibold tracking-tight">
              {copy.share}
            </h2>
            <p className="mt-5 text-[11px] uppercase tracking-[0.12em] text-muted-foreground/70">
              {copy.creditsLabel}
            </p>
            <div className="mt-2 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[12px] text-muted-foreground">
              <a
                href={ORGANIZATION_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-medium text-foreground/80 hover:text-primary hover:underline"
              >
                {ORGANIZATION_NAME}
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
              <span aria-hidden="true">·</span>
              <a
                href={AUTHOR_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-medium text-foreground/80 hover:text-primary hover:underline"
              >
                {AUTHOR_NAME}
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
            </div>
          </section>
        </article>
      </div>
    </>
  );
}
