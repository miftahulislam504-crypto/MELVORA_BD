import type { Metadata } from "next";
import AuthForm from "@/components/AuthForm";
import { safeNextPath } from "@/lib/auth-redirect";
import { noIndex } from "@/lib/seo";

export const metadata: Metadata = { title: "Sign in", robots: noIndex };

export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { next } = await searchParams;
  return <AuthForm next={safeNextPath(Array.isArray(next) ? next[0] : next)} />;
}
