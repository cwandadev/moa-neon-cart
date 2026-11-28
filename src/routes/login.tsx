import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AuthLayout, Field, PasswordInput, SocialButtons, inputClass } from "@/components/auth/AuthLayout";
import { SigningIn } from "@/components/auth/SigningIn";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/lib/auth";

export const Route = createFileRoute("/login")({
  head: () => ({ meta: [{ title: "Log In — MOA Mart" }] }),
  component: Login,
});

function Login() {
  const { user, ready, logIn, socialLogin } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (ready && user) navigate({ to: "/" });
  }, [ready, user, navigate]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setError("");
    setBusy(true);
    try {
      const r = await logIn(email, password);
      if (r.ok) return; // the loading screen stays until the next page opens
      setError(r.error);
    } catch {
      setError("Something went wrong. Please try again.");
    }
    setBusy(false);
  };

  return (
    <AuthLayout
      heading="Welcome Back"
      text="Log in to pick up where you left off."
      steps={["Log in to your account", "Browse the shop"]}
    >
      <h1 className="text-center font-display text-2xl font-semibold tracking-tight">Log In</h1>
      <p className="mb-5 mt-1.5 text-center font-body text-sm text-muted-foreground">
        Enter your email and password to continue.
      </p>
      <SocialButtons onSocial={socialLogin} />
      <form onSubmit={submit} className="space-y-3">
        <Field label="Email">
          <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="eg. alice@gmail.com" className={inputClass} autoComplete="email" />
        </Field>
        <Field label="Password">
          <PasswordInput value={password} onChange={setPassword} placeholder="Enter your password" />
        </Field>
        <div className="flex justify-end">
          <Link
            to="/forgot-password"
            className="font-body text-xs text-muted-foreground hover:text-foreground"
          >
            Forgot password?
          </Link>
        </div>
        {error && <p className="font-body text-sm text-destructive">{error}</p>}
        <Button type="submit" disabled={busy} className="h-10 w-full rounded-xl bg-foreground text-background shadow-none hover:bg-foreground/90">Log In</Button>
      </form>
      <p className="mt-6 text-center font-body text-sm text-muted-foreground">
        Don't have an account?{" "}
        <Link to="/register" className="font-medium text-foreground hover:text-primary">Sign up</Link>
      </p>
      {busy && <SigningIn title="Signing you in…" />}
    </AuthLayout>
  );
}
