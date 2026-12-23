import type { ReactNode } from "react";
import { Swap } from "@/components/going";
import { HelpChat } from "@/components/help-chat";

export default function MemberLayout({ children }: { children: ReactNode }) {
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
