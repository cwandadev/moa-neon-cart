import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";

const SLOW_MS = 8000;
const STUCK_MS = 30000;

/**
 * A loading screen over the whole page while someone is being signed in: a spinning circle, what is happening, and extra words if it takes long.
 * It covers the page, so nothing can be clicked twice. It sits just under the bot check's box (turnstile.ts), which must stay clickable.
 * After half a minute it offers to reload, so nobody is left on it for ever.
 */
export function SigningIn({ title }: { title: string }) {
  const [wait, setWait] = useState<"normal" | "slow" | "stuck">("normal");
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    panel.current?.focus();
    const slow = window.setTimeout(() => setWait("slow"), SLOW_MS);
    const stuck = window.setTimeout(() => setWait("stuck"), STUCK_MS);
    return () => {
      document.body.style.overflow = overflow;
      window.clearTimeout(slow);
      window.clearTimeout(stuck);
    };
  }, []);

  if (typeof document === "undefined") return null;
  return createPortal(
    <div
      ref={panel}
      tabIndex={-1}
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="signing-in-title"
      aria-describedby="signing-in-text"
      data-signing-in
      className="fixed inset-0 grid place-items-center bg-background/95 p-6 outline-none"
      style={{ zIndex: 2147483000 }}
    >
      <div className="flex max-w-xs flex-col items-center text-center">
        <span aria-hidden className="size-14 animate-spin rounded-full border-4 border-foreground/15 border-t-primary motion-reduce:[animation-duration:3s]" />
        <p id="signing-in-title" className="mt-6 font-display text-lg font-semibold text-foreground">
          {title}
        </p>
        <p id="signing-in-text" aria-live="polite" className="mt-2 font-body text-sm text-muted-foreground">
          {wait === "normal" ? "Please wait a moment." : "Still working. Check your internet connection."}
        </p>
        {wait === "stuck" && (
          <Button type="button" variant="glass" className="mt-5 h-11 rounded-xl" onClick={() => window.location.reload()}>
            Reload the page
          </Button>
        )}
      </div>
    </div>,
    document.body,
  );
}
