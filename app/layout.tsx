import type { Metadata } from "next";
import { Poppins } from "next/font/google";
import Script from "next/script";
import "./globals.css";
import { ThemeProvider } from "@/components/theme-provider";
import { Toaster } from "sonner";

const poppins = Poppins({
  variable: "--font-poppins",
  subsets: ["latin"],
  weight: ["100", "200", "300", "400", "500", "600", "700", "800", "900"],
});

// Use root domain (non-www) so Twitter card and canonical URL use https://tryleadrabbit.com
const SITE_URL = "https://tryleadrabbit.com";
const OG_IMAGE_URL = `${SITE_URL}/newpreview.png?v=3`;

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: "get customers from reddit in days not weeks",
  description:
    "Stop scrolling Reddit manually. LeadRabbit finds high-intent buyers 24/7 and alerts you instantly. Grow your MRR without hunting. Free 3-day trial.",
  icons: {
    icon: [
      { url: "/logo/favicon.ico", sizes: "any" },
      { url: "/logo/favicon.png?v=8" },
    ],
    apple: "/logo/favicon.png?v=8",
  },
  openGraph: {
    type: "website",
    url: SITE_URL,
    siteName: "LeadRabbit",
    title: "Get Customers from Reddit in Days, Not Weeks | LeadRabbit",
    description:
      "Stop scrolling Reddit manually. LeadRabbit finds high-intent buyers 24/7 and alerts you instantly. Grow your MRR without hunting. Free 3-day trial.",
    images: [
      {
        url: OG_IMAGE_URL,
        width: 1200,
        height: 630,
        alt: "LeadRabbit preview",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    site: "@Adithyank_nair",
    creator: "@Adithyank_nair",
    title: "Get Customers from Reddit in Days Not Weeks | LeadRabbit",
    description:
      "Stop scrolling Reddit manually. LeadRabbit finds high-intent buyers 24/7 and alerts you instantly. Grow your MRR without hunting. Free 3-day trial.",
    images: [OG_IMAGE_URL],
  },
};

export const viewport = {
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className={`${poppins.variable} font-sans antialiased`}>
        <Script
          src="https://www.googletagmanager.com/gtag/js?id=G-TVV2CH5SB1"
          strategy="afterInteractive"
        />
        <Script id="google-analytics" strategy="afterInteractive">
          {`
            window.dataLayer = window.dataLayer || [];
            function gtag(){dataLayer.push(arguments);}
            gtag('js', new Date());
            gtag('config', 'G-TVV2CH5SB1');
          `}
        </Script>
        <Script id="microsoft-clarity" strategy="afterInteractive">
          {`
            (function(c,l,a,r,i,t,y){
                c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};
                t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;
                y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);
            })(window, document, "clarity", "script", "vtx6mivuma");
          `}
        </Script>
        <ThemeProvider
          attribute="class"
          defaultTheme="dark"
          enableSystem={false}
          disableTransitionOnChange
        >
          {children}
          <Toaster position="top-right" richColors />
        </ThemeProvider>
      </body>
    </html>
  );
}
