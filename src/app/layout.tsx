import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";
import "./brand-about.css";
import "./mobile-navigation.css";
import "./camera-scan.css";
import { BrowserMenuGuard } from "@/components/browser-menu-guard";
const brandFont = localFont({
  src: "../../assets/fonts/NotoSans-Bold.ttf",
  variable: "--font-brand",
  weight: "700",
  display: "swap",
  preload: false,
});
export const metadata: Metadata = {
  applicationName: "Pase Central",
  title: "Pase Central · Tiquetes físicos y digitales",
  description:
    "Entradas, taquilla y control de acceso para tus eventos. Todo en un mismo lugar.",
  robots: { index: false, follow: false },
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <body className={brandFont.variable}>
        <BrowserMenuGuard />
        {children}
      </body>
    </html>
  );
}
