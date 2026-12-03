import { NextResponse, type NextRequest } from "next/server";

const LOCALE_HEADER = "x-sukrify-locale";

export function proxy(request: NextRequest) {
  const lang = request.nextUrl.searchParams.get("lang");
  if (lang !== "ar" && lang !== "en") return NextResponse.next();

  const headers = new Headers(request.headers);
  headers.set(LOCALE_HEADER, lang);

  const response = NextResponse.next({ request: { headers } });
  response.cookies.set("sukrify_locale", lang, {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
  });
  return response;
}

export const config = {
  matcher: [
    "/((?!api|_next/static|_next/image|favicon.ico|favicon-16.png|favicon-32.png|apple-touch-icon.png|icons|fonts|tesseract|traineddata|sw.js|manifest.webmanifest|offline.html|og).*)",
  ],
};
