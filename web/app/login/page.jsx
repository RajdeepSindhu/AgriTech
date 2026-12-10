import Link from "next/link";
import { Suspense } from "react";
import AuthForm from "@/components/AuthForm";
import { Section } from "@/components/ui";
import { getCurrentUser } from "@/lib/auth";

export const metadata = {
  title: "Sign in · Krishi Intelligence",
};

async function LoginBody() {
  const user = await getCurrentUser();
  if (user) {
    return (
      <div className="card auth-panel">
        <p style={{ marginTop: 0 }}>
          You are already signed in as <b>{user.name}</b> ({user.email}).
        </p>
        <Link className="btn primary" href="/" style={{ display: "inline-block", textDecoration: "none" }}>
          Back to Home
        </Link>
      </div>
    );
  }
  return <AuthForm mode="login" />;
}

export default function LoginPage() {
  return (
    <Section title="Sign in" lede="Sign in with your local AgriTech account. All market tools remain open without an account.">
      <Suspense fallback={<div className="card auth-panel">Checking session…</div>}>
        <LoginBody />
      </Suspense>
    </Section>
  );
}
