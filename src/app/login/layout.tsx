import type { ReactNode } from "react";
import { Swap } from "@/components/going";

export default function LoginLayout({ children }: { children: ReactNode }) {
  return (
    <main id="main-content">
      <Swap>{children}</Swap>
    </main>
  );
}
