import type { Metadata } from "next";
import { LoginCard, type LoginPageProps } from "../login-card";

export const metadata: Metadata = { title: "Staff log in | SunwayFinder" };

export default async function StaffLoginPage({ searchParams }: LoginPageProps) {
  return LoginCard({ area: "staff", searchParams });
}
