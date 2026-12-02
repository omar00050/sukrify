import { CalendarDays, ExternalLink, FileText } from "lucide-react";
import type { LegalCopy } from "@/content/legal";

export function LegalDocument({ copy }: { copy: LegalCopy }) {
  return (
    <>
      <section className="relative overflow-hidden border-b border-border/50">
        <div className="pointer-events-none absolute inset-0 medical-grid opacity-30" aria-hidden="true" />
        <div className="container relative max-w-5xl py-12 sm:py-16">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">
            {copy.eyebrow}
          </p>
          <h1 className="mt-3 max-w-3xl text-balance text-3xl font-bold tracking-[-0.04em] sm:text-4xl">
            {copy.title}
          </h1>
          <p className="mt-4 max-w-2xl text-pretty text-sm leading-7 text-muted-foreground sm:text-[15px]">
            {copy.intro}
          </p>
          <div className="mt-5 inline-flex items-center gap-2 rounded-full border border-border/70 bg-card/80 px-3 py-1.5 text-[11px] text-muted-foreground">
            <CalendarDays className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            <span>
              {copy.effectiveLabel}: <span className="font-medium text-foreground">{copy.effectiveDate}</span>
            </span>
          </div>
        </div>
      </section>

      <div className="container max-w-5xl py-10 sm:py-14">
        <div className="grid items-start gap-8 lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-12">
          <nav
            aria-label={copy.tocLabel}
            className="rounded-2xl border border-border/70 bg-card/70 p-4 shadow-sm lg:sticky lg:top-24"
          >
            <p className="flex items-center gap-2 text-xs font-semibold text-foreground">
              <FileText className="h-4 w-4 text-primary" aria-hidden="true" />
              {copy.tocLabel}
            </p>
            <ol className="mt-3 space-y-1.5">
              {copy.sections.map((section, index) => (
                <li key={section.id}>
                  <a
                    href={`#${section.id}`}
                    className="group flex gap-2 rounded-lg px-2 py-1.5 text-[11px] leading-5 text-muted-foreground transition-colors hover:bg-primary-soft/60 hover:text-primary"
                  >
                    <span className="numeric mt-0.5 w-4 shrink-0 text-[10px] text-muted-foreground/60 group-hover:text-primary">
                      {index + 1}.
                    </span>
                    <span>{section.title}</span>
                  </a>
                </li>
              ))}
            </ol>
          </nav>

          <article className="min-w-0 max-w-3xl">
            <div className="space-y-10">
              {copy.sections.map((section) => (
                <section key={section.id} id={section.id} className="scroll-mt-24">
                  <h2 className="text-lg font-semibold tracking-tight sm:text-xl">
                    {section.title}
                  </h2>
                  {section.body?.length ? (
                    <div className="mt-3 space-y-3">
                      {section.body.map((paragraph) => (
                        <p
                          key={paragraph.slice(0, 36)}
                          className="text-[13.5px] leading-7 text-muted-foreground sm:text-sm sm:leading-8"
                        >
                          {paragraph}
                        </p>
                      ))}
                    </div>
                  ) : null}
                  {section.items?.length ? (
                    <ul className="mt-3 space-y-2.5">
                      {section.items.map((item) => (
                        <li
                          key={item.slice(0, 36)}
                          className="flex items-start gap-2.5 text-[13.5px] leading-7 text-muted-foreground sm:text-sm sm:leading-8"
                        >
                          <span
                            className="mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full bg-primary"
                            aria-hidden="true"
                          />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </section>
              ))}
            </div>

            <section className="mt-12 rounded-2xl border border-primary/15 bg-primary-soft/40 p-5 sm:p-6">
              <h2 className="text-base font-semibold">{copy.contactLabel}</h2>
              <p className="mt-2 text-[13px] leading-6 text-muted-foreground">
                {copy.contactBody}
              </p>
              <a
                href="https://www.devxor.team"
                target="_blank"
                rel="noopener noreferrer"
                className="mt-3 inline-flex items-center gap-1.5 text-[13px] font-medium text-primary underline-offset-4 hover:underline"
              >
                {copy.contactLinkLabel}
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            </section>
          </article>
        </div>
      </div>
    </>
  );
}
