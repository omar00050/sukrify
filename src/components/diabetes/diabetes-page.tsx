import { Link } from "@/i18n/navigation";
import {
  ArrowLeft,
  BookOpen,
  CalendarCheck2,
  ExternalLink,
  HelpCircle,
  Info,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  TriangleAlert,
} from "lucide-react";
import { JsonLd } from "@/components/seo/json-ld";
import {
  DIABETES_META,
  DIABETES_PAGES,
  DIABETES_SUBPAGES,
  DIABETES_UI,
  FIGURES,
  copy,
  formatReviewDate,
  type Block,
  type DiabetesPageId,
  type FigureKey,
  type Tone,
} from "@/content/diabetes";
import { diabetesJsonLd } from "@/lib/diabetes-seo";
import type { AppLocale } from "@/lib/dates";

const TONES: Record<
  Tone,
  { box: string; iconBox: string; iconClass: string; Icon: typeof Info }
> = {
  info: {
    box: "border-primary/20 bg-primary-soft/50",
    iconBox: "bg-card text-primary",
    iconClass: "text-primary",
    Icon: Info,
  },
  tip: {
    box: "border-primary/20 bg-primary-soft/50",
    iconBox: "bg-card text-primary",
    iconClass: "text-primary",
    Icon: Sparkles,
  },
  warning: {
    box: "border-status-high/25 bg-status-highSoft/70",
    iconBox: "bg-card text-status-high",
    iconClass: "text-status-high",
    Icon: TriangleAlert,
  },
  danger: {
    box: "border-status-very-low/30 bg-status-very-lowSoft/80",
    iconBox: "bg-card text-status-very-low",
    iconClass: "text-status-very-low",
    Icon: ShieldAlert,
  },
};

function DiabetesFigure({
  figure,
  locale,
  eager = false,
}: {
  figure: FigureKey;
  locale: AppLocale;
  eager?: boolean;
}) {
  const asset = FIGURES[figure];
  return (
    <div className="overflow-hidden rounded-2xl border border-border/70 bg-card p-2 shadow-sm">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={asset.src}
        alt={asset.alt[locale]}
        width={asset.width}
        height={asset.height}
        loading={eager ? "eager" : "lazy"}
        decoding="async"
        fetchPriority={eager ? "high" : undefined}
        className="block h-auto w-full rounded-xl"
      />
    </div>
  );
}

function ToneBox({
  tone,
  title,
  children,
}: {
  tone: Tone;
  title?: string;
  children: React.ReactNode;
}) {
  const style = TONES[tone];
  const Icon = style.Icon;
  return (
    <div role="note" className={`rounded-2xl border p-4 sm:p-5 ${style.box}`}>
      <div className="flex items-start gap-3">
        <span className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${style.iconBox}`}>
          <Icon className={`h-[18px] w-[18px] ${style.iconClass}`} aria-hidden="true" />
        </span>
        <div className="min-w-0 space-y-2 text-[14px] leading-7 text-foreground/85 sm:text-[15px] sm:leading-8">
          {title ? <p className="font-semibold text-foreground">{title}</p> : null}
          {children}
        </div>
      </div>
    </div>
  );
}

function BlockView({
  block,
  locale,
  index,
}: {
  block: Block;
  locale: AppLocale;
  index: number;
}) {
  const labels = DIABETES_UI[locale];

  switch (block.kind) {
    case "prose":
      return (
        <section aria-labelledby={block.title ? `section-${index}` : undefined}>
          {block.title ? (
            <h2 id={`section-${index}`} className="text-xl font-semibold tracking-tight sm:text-2xl">
              {copy(locale, block.title)}
            </h2>
          ) : null}
          <div className="mt-3 space-y-4">
            {block.paragraphs.map((paragraph) => (
              <p
                key={paragraph[locale].slice(0, 40)}
                className="text-[15px] leading-8 text-muted-foreground sm:text-base sm:leading-9"
              >
                {copy(locale, paragraph)}
              </p>
            ))}
          </div>
        </section>
      );
    case "list": {
      const tone = block.tone ?? "info";
      return (
        <section aria-labelledby={block.title ? `section-${index}` : undefined}>
          {block.title ? (
            <h2 id={`section-${index}`} className="text-xl font-semibold tracking-tight sm:text-2xl">
              {copy(locale, block.title)}
            </h2>
          ) : null}
          {block.intro ? (
            <p className="mt-3 text-[14.5px] leading-7 text-muted-foreground sm:text-[15px] sm:leading-8">
              {copy(locale, block.intro)}
            </p>
          ) : null}
          <ul className="mt-4 space-y-2.5">
            {block.items.map((item) => (
              <li
                key={item[locale].slice(0, 40)}
                className="flex gap-3 text-[14.5px] leading-7 text-foreground/85 sm:text-[15px] sm:leading-8"
              >
                <span
                  className={`mt-[13px] h-1.5 w-1.5 shrink-0 rounded-full ${
                    tone === "danger"
                      ? "bg-status-very-low"
                      : tone === "warning"
                        ? "bg-status-high"
                        : "bg-primary"
                  }`}
                  aria-hidden="true"
                />
                <span>{copy(locale, item)}</span>
              </li>
            ))}
          </ul>
          {block.note ? (
            <p className="mt-3 rounded-xl border border-border/70 bg-card/70 px-3.5 py-2.5 text-[12.5px] leading-6 text-muted-foreground">
              {copy(locale, block.note)}
            </p>
          ) : null}
        </section>
      );
    }
    case "steps":
      return (
        <section aria-labelledby={block.title ? `section-${index}` : undefined}>
          {block.title ? (
            <h2 id={`section-${index}`} className="text-xl font-semibold tracking-tight sm:text-2xl">
              {copy(locale, block.title)}
            </h2>
          ) : null}
          {block.intro ? (
            <p className="mt-3 text-[14.5px] leading-7 text-muted-foreground sm:text-[15px] sm:leading-8">
              {copy(locale, block.intro)}
            </p>
          ) : null}
          <ol className="mt-4 space-y-3">
            {block.items.map((item, itemIndex) => (
              <li
                key={item.title[locale].slice(0, 40)}
                className="flex gap-3.5 rounded-xl border border-border/70 bg-card/80 p-3.5 shadow-sm sm:p-4"
              >
                <span className="numeric mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[11px] font-bold text-primary">
                  {itemIndex + 1}
                </span>
                <div>
                  <h3 className="text-[14.5px] font-semibold text-foreground">{copy(locale, item.title)}</h3>
                  <p className="mt-1 text-[13.5px] leading-7 text-muted-foreground sm:text-[14px]">
                    {copy(locale, item.body)}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        </section>
      );
    case "table":
      return (
        <section aria-labelledby={block.title ? `section-${index}` : undefined}>
          {block.title ? (
            <h2 id={`section-${index}`} className="text-xl font-semibold tracking-tight sm:text-2xl">
              {copy(locale, block.title)}
            </h2>
          ) : null}
          {block.intro ? (
            <p className="mt-3 text-[14.5px] leading-7 text-muted-foreground sm:text-[15px] sm:leading-8">
              {copy(locale, block.intro)}
            </p>
          ) : null}
          <div className="mt-4 overflow-hidden rounded-2xl border border-border/70 bg-card shadow-sm">
            <div className="overflow-x-auto" tabIndex={0} aria-label={labels.tableScroll}>
              <table className="w-full min-w-[560px] border-collapse text-start">
                <thead>
                  <tr className="bg-muted/60">
                    {block.headers.map((header) => (
                      <th
                        key={header[locale]}
                        scope="col"
                        className="border-b border-border/60 px-3 py-2.5 text-start text-[12px] font-semibold leading-5 text-foreground/90 sm:px-4"
                      >
                        {copy(locale, header)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {block.rows.map((row, rowIndex) => (
                    <tr key={rowIndex} className="odd:bg-background/40">
                      {row.map((cell, cellIndex) => (
                        <td
                          key={cellIndex}
                          className={`border-b border-border/40 px-3 py-3 align-top text-[12.5px] leading-6 text-muted-foreground sm:px-4 sm:text-[13px] sm:leading-6 ${
                            cellIndex === 0 ? "font-medium text-foreground/90" : ""
                          }`}
                        >
                          {copy(locale, cell)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          {block.note ? (
            <p className="mt-2.5 text-[12px] leading-6 text-muted-foreground">{copy(locale, block.note)}</p>
          ) : null}
        </section>
      );
    case "callout":
      return (
        <ToneBox tone={block.tone} title={copy(locale, block.title)}>
          {block.paragraphs.map((paragraph) => (
            <p key={paragraph[locale].slice(0, 40)}>{copy(locale, paragraph)}</p>
          ))}
        </ToneBox>
      );
    case "links":
      return (
        <section aria-labelledby={`section-${index}`}>
          <h2 id={`section-${index}`} className="text-xl font-semibold tracking-tight sm:text-2xl">
            {copy(locale, block.title)}
          </h2>
          <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
            {block.items.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="group flex items-start justify-between gap-3 rounded-xl border border-border/70 bg-card p-4 text-[14px] shadow-sm transition-colors hover:border-primary/25 hover:text-primary"
              >
                <span>
                  <span className="font-semibold">{copy(locale, item.label)}</span>
                  {item.description ? (
                    <span className="mt-1 block text-[12.5px] leading-6 text-muted-foreground">
                      {copy(locale, item.description)}
                    </span>
                  ) : null}
                </span>
                <ArrowLeft
                  className="mt-1 h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:-translate-x-0.5 ltr:rotate-180 ltr:group-hover:translate-x-0.5"
                  aria-hidden="true"
                />
              </Link>
            ))}
          </div>
        </section>
      );
    case "figure":
      return (
        <figure>
          <DiabetesFigure figure={block.figure} locale={locale} />
          {block.caption ? (
            <figcaption className="mt-2 text-center text-[11.5px] leading-6 text-muted-foreground">
              {copy(locale, block.caption)}
            </figcaption>
          ) : null}
        </figure>
      );
    case "page-grid":
      return (
        <section aria-labelledby="diabetes-topics">
          <h2 id="diabetes-topics" className="text-xl font-semibold tracking-tight sm:text-2xl">
            {labels.labels.topics}
          </h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {DIABETES_SUBPAGES.map((page) => (
              <Link
                key={page.meta.id}
                href={page.meta.path}
                className="group flex h-full flex-col justify-between gap-3 rounded-2xl border border-border/75 bg-card p-4 shadow-sm transition-[border-color,box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:border-primary/25 hover:shadow-soft sm:p-5"
              >
                <div>
                  <span className="numeric text-[10px] font-semibold uppercase tracking-[0.16em] text-primary">
                    {String(page.meta.order).padStart(2, "0")}
                  </span>
                  <h3 className="mt-1 text-[15px] font-semibold tracking-tight group-hover:text-primary">
                    {copy(locale, page.meta.nav)}
                  </h3>
                  <p className="mt-1.5 text-[12.5px] leading-6 text-muted-foreground">
                    {copy(locale, page.meta.summary)}
                  </p>
                </div>
                <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-primary">
                  {locale === "ar" ? "اقرأ الصفحة" : "Read the page"}
                  <ArrowLeft className="h-3 w-3 ltr:rotate-180" aria-hidden="true" />
                </span>
              </Link>
            ))}
          </div>
        </section>
      );
    default:
      return null;
  }
}

function RelatedLinks({ pageId, locale }: { pageId: DiabetesPageId; locale: AppLocale }) {
  const labels = DIABETES_UI[locale];
  const page = DIABETES_PAGES[pageId];
  const related = page.related.map((id) => DIABETES_PAGES[id]);
  if (!related.length) return null;

  return (
    <section aria-labelledby="related-pages">
      <h2 id="related-pages" className="text-xl font-semibold tracking-tight sm:text-2xl">
        {labels.relatedTitle}
      </h2>
      <p className="mt-2 text-[13.5px] leading-7 text-muted-foreground">{labels.relatedIntro}</p>
      <div className="mt-4 grid gap-2.5 sm:grid-cols-3">
        {related.map((item) => (
          <Link
            key={item.meta.id}
            href={item.meta.path}
            className="group rounded-xl border border-border/70 bg-card p-3.5 text-[13px] shadow-sm transition-colors hover:border-primary/25 hover:text-primary"
          >
            <span className="block font-semibold">{copy(locale, item.meta.nav)}</span>
            <span className="mt-1 block text-[11.5px] leading-5 text-muted-foreground">
              {copy(locale, item.meta.summary)}
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}

export function DiabetesPageView({
  pageId,
  locale,
}: {
  pageId: DiabetesPageId;
  locale: AppLocale;
}) {
  const page = DIABETES_PAGES[pageId];
  const labels = DIABETES_UI[locale];
  const meta = page.meta;
  const isHub = pageId === "hub";
  const reviewedBy = meta.medicallyReviewedBy.trim();
  const hubLabel = copy(locale, DIABETES_META.hub.nav);

  return (
    <div className="border-b border-border/40">
      <JsonLd data={diabetesJsonLd(pageId, locale)} />

      <header className="relative overflow-hidden border-b border-border/45">
        <div className="pointer-events-none absolute inset-0 medical-grid opacity-35" aria-hidden="true" />
        <div className="container relative py-12 sm:py-16">
          <nav aria-label={labels.breadcrumbAria} className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
            <Link href="/" className="transition-colors hover:text-primary">
              {labels.breadcrumbHome}
            </Link>
            <span aria-hidden="true" className="text-muted-foreground/50">
              /
            </span>
            {isHub ? (
              <span className="font-medium text-foreground">{hubLabel}</span>
            ) : (
              <>
                <Link href="/diabetes" className="transition-colors hover:text-primary">
                  {hubLabel}
                </Link>
                <span aria-hidden="true" className="text-muted-foreground/50">
                  /
                </span>
                <span className="font-medium text-foreground">{copy(locale, meta.nav)}</span>
              </>
            )}
          </nav>

          <div className="mt-5 max-w-3xl">
            <span className="inline-flex items-center gap-2 rounded-full border border-primary/15 bg-primary-soft/80 px-3 py-1.5 text-[11px] font-medium text-primary">
              <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
              {labels.guideLabel}
            </span>
            <h1 className="mt-4 text-balance text-3xl font-bold tracking-[-0.04em] sm:text-4xl lg:text-[2.9rem] lg:leading-[1.12]">
              {copy(locale, meta.h1)}
            </h1>
            <p className="mt-4 max-w-2xl text-pretty text-[15px] leading-8 text-muted-foreground sm:text-base sm:leading-8">
              {copy(locale, meta.lead)}
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-[11.5px] text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <CalendarCheck2 className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                {labels.lastReviewed}: {formatReviewDate(locale, meta.lastReviewed)}
              </span>
              {reviewedBy ? (
                <span className="inline-flex items-center gap-1.5">
                  <Stethoscope className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                  {labels.medicallyReviewed}: {reviewedBy}
                </span>
              ) : null}
            </div>
          </div>
        </div>
      </header>

      <div className="container max-w-4xl py-9 sm:py-12">
        <div
          role="note"
          className="rounded-2xl border border-primary/20 bg-primary-soft/50 p-4 sm:p-5"
        >
          <div className="flex items-start gap-3">
            <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-card text-primary">
              <ShieldCheck className="h-[18px] w-[18px]" aria-hidden="true" />
            </span>
            <div className="text-[13.5px] leading-7 text-foreground/85 sm:text-[14px] sm:leading-8">
              <p className="font-semibold text-foreground">{labels.awarenessTitle}</p>
              <p>{labels.awarenessBody}</p>
            </div>
          </div>
        </div>

        {meta.heroFigure ? (
          <div className="mt-7">
            <DiabetesFigure figure={meta.heroFigure} locale={locale} eager />
          </div>
        ) : null}

        <article className="mt-9 space-y-10">
          {page.sections.map((block, index) => (
            <BlockView key={`${block.kind}-${index}`} block={block} locale={locale} index={index} />
          ))}
        </article>

        <section
          id="faq"
          aria-labelledby="faq-title"
          className="mt-10 scroll-mt-24 rounded-2xl border border-border/70 bg-card p-5 shadow-sm sm:p-7"
        >
          <div className="flex items-start gap-3.5">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
              <HelpCircle className="h-[19px] w-[19px]" aria-hidden="true" />
            </span>
            <div>
              <h2 id="faq-title" className="text-xl font-semibold tracking-tight sm:text-2xl">
                {labels.faqTitle}
              </h2>
              <p className="mt-1 text-[13.5px] leading-6 text-muted-foreground">{labels.faqIntro}</p>
            </div>
          </div>
          <div className="mt-5 divide-y divide-border/60">
            {page.faq.map((item) => (
              <details key={item.question.en} className="group py-3.5">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-[14px] font-medium leading-6 text-foreground marker:hidden [&::-webkit-details-marker]:hidden">
                  <span>{copy(locale, item.question)}</span>
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-border/80 text-muted-foreground transition-transform group-open:rotate-45">
                    +
                  </span>
                </summary>
                <p className="mt-2 pe-8 text-[13.5px] leading-7 text-muted-foreground">
                  {copy(locale, item.answer)}
                </p>
              </details>
            ))}
          </div>
        </section>

        <div className="mt-8">
          <RelatedLinks pageId={pageId} locale={locale} />
        </div>

        <section className="mt-8 overflow-hidden rounded-3xl border border-primary/20 bg-primary px-6 py-8 text-primary-foreground shadow-lift sm:px-8">
          <h2 className="text-xl font-bold tracking-tight sm:text-2xl">{labels.ctaTitle}</h2>
          <p className="mt-2 max-w-xl text-[13.5px] leading-6 text-primary-foreground/80">
            {labels.ctaDesc}
          </p>
          <div className="mt-5 flex flex-col gap-2.5 sm:flex-row">
            <Link
              href="/dashboard"
              className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-white px-4 text-[13px] font-semibold text-[#00246C] transition-colors hover:bg-white/90"
            >
              {labels.ctaPrimary}
              <ArrowLeft className="h-4 w-4 ltr:rotate-180" aria-hidden="true" />
            </Link>
            <Link
              href="/guide"
              className="inline-flex h-10 items-center justify-center rounded-xl border border-white/25 px-4 text-[13px] font-semibold text-primary-foreground transition-colors hover:bg-white/10"
            >
              {labels.ctaSecondary}
            </Link>
          </div>
        </section>

        <section aria-labelledby="sources-title" className="mt-10 border-t border-border/60 pt-6">
          <h2 id="sources-title" className="text-sm font-semibold uppercase tracking-[0.12em] text-foreground/80">
            {labels.sourcesTitle}
          </h2>
          <p className="mt-2 text-[12.5px] leading-6 text-muted-foreground">{labels.sourcesIntro}</p>
          <ol className="mt-3 space-y-2">
            {page.sources.map((source) => {
              let host = "";
              try {
                host = new URL(source.url).hostname.replace(/^www\./, "");
              } catch {
                host = "";
              }
              return (
                <li key={source.url}>
                  <a
                    href={source.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-start gap-1.5 text-[12.5px] leading-6 text-primary underline-offset-4 hover:underline"
                  >
                    <span>{copy(locale, source.name)}</span>
                    <ExternalLink className="mt-1 h-3 w-3 shrink-0" aria-hidden="true" />
                  </a>
                  {host ? (
                    <span dir="ltr" className="ms-2 inline-block align-middle text-[10.5px] text-muted-foreground/70">
                      {host}
                    </span>
                  ) : null}
                </li>
              );
            })}
          </ol>
          <p className="mt-4 text-[11px] leading-6 text-muted-foreground/80">
            {labels.lastReviewed}: {formatReviewDate(locale, meta.lastReviewed)}
          </p>
        </section>
      </div>
    </div>
  );
}
