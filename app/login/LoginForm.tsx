"use client";

import { useState } from "react";
import { createClient } from "@/utils/supabase/client";
import { signInWithPassword, signUpWithPassword } from "./actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { useSearchParams } from "next/navigation";

type OAuthProvider = "google";

export function LoginForm() {
  const [isSignUp, setIsSignUp] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [oauthProviderInProgress, setOauthProviderInProgress] =
    useState<OAuthProvider | null>(null);
  const searchParams = useSearchParams();
  const redirectTo = searchParams.get("redirectTo") || "/dashboard";
  const mode = searchParams.get("mode");
  const fromCheckout = searchParams.get("from") === "checkout";

  async function handleOAuthSignIn(provider: OAuthProvider) {
    setOauthProviderInProgress(provider);
    try {
      const supabase = createClient();
      const params = new URLSearchParams();
      if (redirectTo) {
        params.set("next", redirectTo);
      }
      if (mode) {
        params.set("mode", mode);
      }

      const { error } = await supabase.auth.signInWithOAuth({
        provider,
        options: {
          redirectTo: `${window.location.origin}/auth/callback?${params.toString()}`,
        },
      });

      if (error) {
        toast.error(error.message);
        setOauthProviderInProgress(null);
      }
      // Note: User will be redirected to provider, so we don't reset loading on success
    } catch (error) {
      toast.error("An unexpected error occurred");
      setOauthProviderInProgress(null);
    }
  }

  async function handleEmailSubmit(formData: FormData) {
    setIsLoading(true);
    try {
      // Attach redirect and mode so the server action can
      // decide where to send the user after login.
      formData.set("redirectTo", redirectTo);
      if (mode) {
        formData.set("mode", mode);
      }

      const result = isSignUp
        ? await signUpWithPassword(formData)
        : await signInWithPassword(formData);

      if (result?.error) {
        toast.error(result.error);
        setIsLoading(false);
      }
      // On success, the server action will redirect
    } catch (error) {
      toast.error("An unexpected error occurred");
      setIsLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <Card className="w-full max-w-md">
        <CardHeader className="space-y-1">
          <CardTitle className="text-2xl font-bold">
            {isSignUp ? "Create Account" : "Sign In"}
          </CardTitle>
          <CardDescription>
            {isSignUp
              ? "Enter your email to create a new account"
              : "Enter your email to sign in to your account"}
          </CardDescription>
          {fromCheckout && (
            <p className="text-sm text-muted-foreground pt-1">
              Payment received. Sign in to access your account.
            </p>
          )}
        </CardHeader>
        <CardContent className="space-y-4">
          {/* OAuth Buttons */}
          <Button
            type="button"
            variant="outline"
            className="w-full"
            onClick={() => handleOAuthSignIn("google")}
            disabled={oauthProviderInProgress !== null || isLoading}
          >
            {oauthProviderInProgress === "google" ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Redirecting...
              </>
            ) : (
              <>
                <svg
                  className="mr-2 h-4 w-4"
                  viewBox="0 0 24 24"
                  fill="currentColor"
                >
                  <path
                    d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                    fill="#4285F4"
                  />
                  <path
                    d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                    fill="#34A853"
                  />
                  <path
                    d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                    fill="#FBBC05"
                  />
                  <path
                    d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                    fill="#EA4335"
                  />
                </svg>
                Sign in with Google
              </>
            )}
          </Button>

          <div className="relative">
            <div className="absolute inset-0 flex items-center">
              <span className="w-full border-t" />
            </div>
            <div className="relative flex justify-center text-xs uppercase">
              <span className="bg-background px-2 text-muted-foreground">
                Or continue with email
              </span>
            </div>
          </div>

          {/* Email/Password Form */}
          <form action={handleEmailSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                name="email"
                type="email"
                placeholder="you@example.com"
                required
                disabled={isLoading || oauthProviderInProgress !== null}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                name="password"
                type="password"
                placeholder="••••••••"
                required
                minLength={6}
                disabled={isLoading || oauthProviderInProgress !== null}
              />
            </div>
            <div className="flex flex-col gap-2">
              <Button
                type="submit"
                className="w-full"
                disabled={isLoading || oauthProviderInProgress !== null}
              >
                {isLoading ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    {isSignUp ? "Creating..." : "Signing in..."}
                  </>
                ) : isSignUp ? (
                  "Sign Up"
                ) : (
                  "Sign In"
                )}
              </Button>
              <Button
                type="button"
                variant="ghost"
                className="w-full"
                onClick={() => setIsSignUp(!isSignUp)}
                disabled={isLoading || oauthProviderInProgress !== null}
              >
                {isSignUp
                  ? "Already have an account? Sign in"
                  : "Don't have an account? Sign up"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
