import { Header } from "@/components/shared/Header";
import { Footer } from "@/components/shared/Footer";
import { PublicAuthProvider } from "@/components/PublicAuthProvider";
import { PublicBodyClass } from "./PublicBodyClass";
import { isFreeMode } from "@/lib/billing-mode";

export default function PublicLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const freeMode = isFreeMode();

  return (
    <>
      <PublicBodyClass />
      <PublicAuthProvider>
        <div
          className="public-page-gradient-bg flex min-h-screen flex-col"
          style={{
            background:
              "linear-gradient(to bottom, var(--public-gradient-start) 0, var(--public-gradient-start) 70vh, #000000 100%)",
          }}
        >
          <Header hidePricing={freeMode} freeMode={freeMode} />
          <main className="flex-1">{children}</main>
          <Footer />
        </div>
      </PublicAuthProvider>
    </>
  );
}
