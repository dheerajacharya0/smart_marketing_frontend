import type React from "react"
import type { Metadata, Viewport } from "next"
import localFont from "next/font/local"
import "./globals.css"
import { ThemeProvider, paletteBootstrapScript } from "@/components/theme-provider"
import { Toaster } from "react-hot-toast"
import { GlobalErrorHandlers } from "@/components/global-error-handlers"
import { QueryProvider } from "@/components/query-provider"
import { WebVitals } from "@/components/web-vitals"
import { VercelAnalytics } from "@/components/vercel-analytics"
import { SITE_URL } from "@/lib/site"

// Inter for reading, Plus Jakarta Sans for headings — a quiet pairing that
// gives the hierarchy a voice without a second personality in body copy.
// Self-hosted (next/font/local): next/font/google fetches from Google Fonts
// at build time, which flakes on CI runners with no/blocked network egress.
const inter = localFont({
  src: "../public/fonts/inter-latin-variable.woff2",
  weight: "100 900",
  variable: "--font-inter",
  display: "swap",
})

const jakarta = localFont({
  src: "../public/fonts/plus-jakarta-sans-latin-variable.woff2",
  weight: "200 800",
  variable: "--font-jakarta",
  display: "swap",
})

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  // Fallbacks for every route without its own metadata (login, dashboard…).
  // The old v0 scaffold values ("WhatsApp Admin Dashboard") leaked into
  // browser tabs and any indexed page that didn't override them.
  title: "Converszio",
  description: "WhatsApp campaigns, automated follow-ups and a shared team inbox on the official WhatsApp Business Platform.",
  // Launching from an iPhone Home Screen opens full-screen instead of in a
  // Safari tab — and only then does iOS expose Web Push (see lib/web-push.ts).
  appleWebApp: { capable: true, title: "Converszio", statusBarStyle: "default" },
  // Proves domain ownership for Google Search Console (HTML tag method).
  verification: { google: "hY6cjWUXUtIfYr0dkFPSNZ5572sxBck600LxBjP05g4" },
}

// `cover` lets the page draw under a phone's notch and gesture bar, which is
// what makes `env(safe-area-inset-*)` non-zero — the tab bar and bottom sheets
// pad themselves with it. The theme colour here is only the first paint;
// ThemeColorSync in theme-provider keeps it matched to the active palette.
export const viewport: Viewport = {
  viewportFit: "cover",
  themeColor: "#f7fafd",
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    // The font variables must live on <html>: globals.css derives
    // --font-sans/--font-display from them at :root, and a custom property
    // defined on <body> is not visible to a :root rule — which silently
    // dropped the whole type system back to Times New Roman.
    <html
      lang="en"
      className={`${inter.variable} ${jakarta.variable}`}
      suppressHydrationWarning
    >
      <head>
        {/* Applies the stored palette before first paint — see theme-provider. */}
        <script dangerouslySetInnerHTML={{ __html: paletteBootstrapScript }} />
      </head>
      <body className="font-sans antialiased">
        <GlobalErrorHandlers />
        <WebVitals />
        <QueryProvider>
          <ThemeProvider attribute="class" defaultTheme="light" enableSystem disableTransitionOnChange>
            {children}
          </ThemeProvider>
        </QueryProvider>
        {/* On a phone these lie over the buttons at the top, and a tap held them
            there. Taps go through, except on the ones made with plain toast():
            those have buttons of their own. */}
        <Toaster
          position="top-right"
          toastOptions={{ success: { style: { pointerEvents: "none" } }, error: { style: { pointerEvents: "none" } } }}
        />
        <VercelAnalytics />
      </body>
    </html>
  )
}
