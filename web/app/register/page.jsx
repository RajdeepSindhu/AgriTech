import Link from "next/link";
import { Suspense } from "react";
import AuthForm from "@/components/AuthForm";
import { Section } from "@/components/ui";
import { getCurrentUser } from "@/lib/auth";

export const metadata = {
  title: "Register · Krishi Intelligence",
};

async function RegisterBody() {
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
  return <AuthForm mode="register" />;
}

export default function RegisterPage() {
  return (
    <Section
      title="Create account"
      lede="Accounts are stored locally in a separate SQLite database (Dataset/agritech_auth.db)."
    >
      <Suspense fallback={<div className="card auth-panel">Checking session…</div>}>
        <RegisterBody />
      </Suspense>
    </Section>
  );
}
