import { Suspense } from "react";
import Link from "next/link";
import { Loader2, ArrowLeft } from "lucide-react";
import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import { LoginForm } from "./LoginForm";

function LoginFallback() {
  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
    </div>
  );
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams?: { [key: string]: string | string[] | undefined };
}) {
  // If the user is already logged in (for example, they just paid while logged in),
  // skip the login form entirely and send them straight to their dashboard (or redirect target).
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (user) {
    const rawRedirect = searchParams?.redirectTo;
    const redirectTo =
      typeof rawRedirect === "string" && rawRedirect.trim()
        ? rawRedirect
        : "/dashboard";
    redirect(redirectTo);
  }

  return (
    <>
      <Link
        href="/"
        className="fixed left-4 top-4 z-10 inline-flex items-center gap-2 rounded-md border border-border/60 bg-background/80 px-3 py-2 text-sm font-medium text-foreground no-underline transition-colors hover:bg-muted hover:text-foreground"
        aria-label="Back to home"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to home
      </Link>
      <Suspense fallback={<LoginFallback />}>
        <LoginForm />
      </Suspense>
    </>
  );
}
