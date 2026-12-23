import type { ReactNode } from "react";
import { Swap } from "@/components/going";
import { HelpChat } from "@/components/help-chat";
import "./public.css";

export default function PublicLayout({ children }: { children: ReactNode }) {
  return (
    <>
      {/* Ask AI. It stands fixed in the bottom right corner (help-chat.css). */}
      <HelpChat />
      <main id="main-content">
        <Swap>{children}</Swap>
      </main>
    </>
  );
}
