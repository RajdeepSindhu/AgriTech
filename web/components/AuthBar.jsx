"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

export default function AuthBar({ user }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function signOut() {
    if (busy) return;
    setBusy(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  if (!user) {
    return (
      <span className="auth-bar">
        <Link href="/login">Sign in</Link>
        <Link href="/register">Register</Link>
      </span>
    );
  }

  return (
    <span className="auth-bar">
      <span title={user.email}>Signed in: {user.name}</span>
      <button type="button" className="auth-signout" onClick={signOut} disabled={busy}>
        {busy ? "Signing out…" : "Sign out"}
      </button>
    </span>
  );
}
