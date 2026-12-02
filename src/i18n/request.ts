import { getRequestConfig } from "next-intl/server";
import { cookies } from "next/headers";
import { isAppLocale } from "@/lib/dates";

export default getRequestConfig(async () => {
  const cookieStore = await cookies();
  const cookieLocale = cookieStore.get("sokra_locale")?.value;
  const locale = isAppLocale(cookieLocale) ? cookieLocale : "ar";
  return {
    locale,
    timeZone: "UTC",
    messages: (await import(`./messages/${locale}.json`)).default,
  };
});
