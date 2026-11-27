"use client";

// Main navigation. A client component only so it can read the current path and mark the
// active link with aria-current (styled as an underline in globals.css).

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/", label: "Home" },
  { href: "/dashboard", label: "Dashboard" },
  { href: "/forecast", label: "Price forecast" },
  { href: "/suggest", label: "Crop suggestions" },
  { href: "/ask", label: "Ask the data" },
];

export default function Nav() {
  const pathname = usePathname();
  return (
    <nav className="nav" aria-label="Sections">
      {LINKS.map((l) => (
        <Link key={l.href} href={l.href} aria-current={pathname === l.href ? "page" : undefined}>
          {l.label}
        </Link>
      ))}
    </nav>
  );
}
