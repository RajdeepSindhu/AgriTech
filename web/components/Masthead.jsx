// Site header on every page: title, meta row (tagline, theme switch, status bar) and navigation.
// The header itself is static; only the status bar reads the database, inside <Suspense>, so the
// rest of the header can be prerendered and appears instantly.
import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { mapDistricts } from "@/lib/home";
import { one } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import AuthBar from "./AuthBar";
import Nav from "./Nav";
import StatusBar from "./StatusBar";
import ThemeSwitch from "./ThemeSwitch";

export default function Masthead() {
  return (
    <header className="masthead">
      <h1>
        <Link href="/" style={{ color: "inherit", textDecoration: "none" }}>
          KRISHI Intelligence
        </Link>
      </h1>
      <div className="sub">AgriTech Mandi-to-Market Supply Chain Optimizer</div>
      <div className="meta">
        <span>AgriTech • Supply chain intelligence</span>
        <ThemeSwitch />
        <Suspense fallback={<span>Data edition • 2026</span>}>
          <Status />
        </Suspense>
        <Suspense fallback={<span className="auth-bar">Account</span>}>
          <SessionBar />
        </Suspense>
      </div>
      <Nav />
    </header>
  );
}

async function SessionBar() {
  const user = await getCurrentUser();
  return <AuthBar user={user} />;
}

// Server part of the status bar: fetches the data end date and per-district weather, then hands
// them to the client StatusBar, which picks the visitor's saved district from localStorage.
// connection() marks this as per-request, so it reflects the latest pipeline run.
async function Status() {
  await connection();
  const end = one("SELECT MAX(date_str) AS end FROM fact_arrivals")?.end;
  if (!end) return <span>Data edition • 2026</span>;
  const districts = mapDistricts().map(({ district, state, weatherDate, tempC, rainMm }) => ({
    district,
    state,
    weatherDate,
    tempC,
    rainMm,
  }));
  return <StatusBar districts={districts} dataEnd={end} />;
}
