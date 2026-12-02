import { getRequestConfig } from "next-intl/server";
import { cookies, headers } from "next/headers";
import { isAppLocale } from "@/lib/dates";

export default getRequestConfig(async () => {
  const [cookieStore, requestHeaders] = await Promise.all([cookies(), headers()]);
  const requestedLocale = requestHeaders.get("x-sokra-locale");
  const cookieLocale = cookieStore.get("sokra_locale")?.value;
  const locale = isAppLocale(requestedLocale)
    ? requestedLocale
    : isAppLocale(cookieLocale)
      ? cookieLocale
      : "ar";
  return {
    locale,
    timeZone: "UTC",
    messages: (await import(`./messages/${locale}.json`)).default,
  };
});
