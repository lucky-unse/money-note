import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "오늘의 머니노트",
  description: "국장·미장·코인을 한 화면에서 보는 데일리 마켓 브리핑",
  applicationName: "오늘의 머니노트",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [{ url: "/icon.svg", type: "image/svg+xml" }],
    apple: [{ url: "/icon-192.png" }],
  },
  appleWebApp: {
    capable: true,
    title: "머니노트",
    statusBarStyle: "default",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f4efe6" },
    { media: "(prefers-color-scheme: dark)", color: "#12110e" },
  ],
};

const bootScript = `
(function () {
  try {
    var raw = localStorage.getItem("moneynote.pref.v1");
    var pref = raw ? JSON.parse(raw) : null;
    var now = Date.now();
    var kst = new Date(now + 9 * 3600 * 1000);
    var hour = kst.getUTCHours();
    var night = hour >= 22 || hour < 7;
    var fresh = pref && pref.savedAt && now - pref.savedAt < 6 * 3600 * 1000;
    var market = fresh && pref.market ? pref.market : night ? "us" : "kr";
    var theme = fresh && pref.theme ? pref.theme : night ? "dark" : "light";
    document.documentElement.dataset.market = market;
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
  } catch (e) {}
})();
`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko" suppressHydrationWarning>
      <head>
        <link
          rel="stylesheet"
          href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/static/pretendard.min.css"
        />
        <script dangerouslySetInnerHTML={{ __html: bootScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
