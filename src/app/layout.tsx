import type { Metadata, Viewport } from "next";
import { Host_Grotesk } from "next/font/google";
import { Analytics } from "@vercel/analytics/next";
import { AppProviders } from "@/components/site/app-providers";
import { OfflineBanner } from "@/components/site/offline-banner";
import { PwaRegister } from "@/components/site/pwa-register";
import { THEME_COLORS, THEME_INIT_SCRIPT } from "@/lib/color-theme";
import "mapbox-gl/dist/mapbox-gl.css";
import "./globals.css";

const sans = Host_Grotesk({
  variable: "--font-sans",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: { default: "Tripboard — trips worth taking", template: "%s · Tripboard" },
  description: "Save travel spots, plan with friends, and turn them into a route.",
  applicationName: "Tripboard",
  appleWebApp: { capable: true, title: "Tripboard", statusBarStyle: "black-translucent" },
  icons: { icon: "/tripboard-mark.svg", apple: "/tripboard-mark.svg" },
};

export const viewport: Viewport = {
  themeColor: THEME_COLORS.light,
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={sans.variable} data-scroll-behavior="smooth" suppressHydrationWarning>
      <body>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
        <AppProviders>
          <OfflineBanner />
          {children}
          <PwaRegister />
        </AppProviders>
        <Analytics />
      </body>
    </html>
  );
}
