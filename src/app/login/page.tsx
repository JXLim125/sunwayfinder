import type { Metadata } from "next";
import { LoginCard, type LoginPageProps } from "./login-card";

export const metadata: Metadata = { title: "Log in | SunwayFinder" };

export default async function LoginPage({ searchParams }: LoginPageProps) {
  return LoginCard({ area: "member", searchParams });
}
