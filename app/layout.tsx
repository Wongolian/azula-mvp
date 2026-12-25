import type { Metadata } from "next";
import { DM_Sans } from "next/font/google";
import "./globals.css";
import { Footer } from "@/components/Footer";
import { Navbar } from "@/components/Navbar";
import { ThemeProvider } from "@/components/ThemeProvider";
import { ToastProvider } from "@/components/ui/ToastProvider";
import { getSession, isMockAuthEnabled } from "@/lib/session";
import { getSnmpMode } from "@/lib/snmp";

const dmSans = DM_Sans({
  subsets: ["latin"],
  variable: "--font-dm-sans",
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
      className={dmSans.variable}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="flex min-h-screen flex-col bg-(--background) font-sans text-(--foreground) antialiased selection:bg-blue-500/20 selection:text-blue-700 dark:selection:text-blue-200">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-60 focus:rounded-lg focus:bg-blue-600 focus:px-3.5 focus:py-2 focus:text-xs focus:font-semibold focus:text-white focus:shadow-lg focus:outline-none"
        >
          Skip to main content
        </a>
        <ThemeProvider>
          <ToastProvider>
            <Navbar
              user={session}
              mockAuthEnabled={mockAuthEnabled}
              snmpMode={snmpMode}
            />
            <main
              id="main-content"
              tabIndex={-1}
              className="mx-auto w-full max-w-[2400px] flex-1 px-4 py-5 focus:outline-none sm:px-6 lg:px-10 lg:py-6"
            >
              {children}
            </main>
            <Footer
              user={session}
              mockAuthEnabled={mockAuthEnabled}
              snmpMode={snmpMode}
            />
          </ToastProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
