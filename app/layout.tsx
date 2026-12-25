import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { Navbar } from "@/components/Navbar";
import { ThemeProvider } from "@/components/ThemeProvider";
import { ToastProvider } from "@/components/ui/ToastProvider";
import { getSession, isMockAuthEnabled } from "@/lib/session";
import { getSnmpMode } from "@/lib/snmp";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Azula PDU Control",
  description: "SNMPv3 PDU & Outlet Power Management",
};

export const dynamic = "force-dynamic";

const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem('azula-theme');var d=t==='dark'||(t!=='light'&&window.matchMedia('(prefers-color-scheme: dark)').matches);if(d){document.documentElement.classList.add('dark');}else{document.documentElement.classList.remove('dark');}}catch(e){document.documentElement.classList.add('dark');}})();`;

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const [session, mockAuthEnabled] = await Promise.all([
    getSession(),
    Promise.resolve(isMockAuthEnabled()),
  ]);
  const snmpMode = getSnmpMode();

  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${inter.variable} ${jetbrainsMono.variable}`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-screen bg-[var(--background)] font-sans text-[var(--foreground)] antialiased selection:bg-blue-500/20 selection:text-blue-700 dark:selection:text-blue-200">
        <ThemeProvider>
          <ToastProvider>
            <Navbar
              user={session}
              mockAuthEnabled={mockAuthEnabled}
              snmpMode={snmpMode}
            />
            <main className="mx-auto w-full max-w-[2400px] px-4 py-5 sm:px-6 lg:px-10 lg:py-6">
              {children}
            </main>
          </ToastProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
