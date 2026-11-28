import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { SITE } from "@/lib/site";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";

type Contact = { store: string; phone: string };

/**
 * Shown instead of the buy buttons on a contact-to-buy product: which store to call, and its number.
 * If that store is closed or has lost its number (or cannot be looked up), the main MOA Mart number is shown.
 */
export function ContactStore({ productId, wished, onWish }: { productId: string; wished: boolean; onWish: () => void }) {
  const [contact, setContact] = useState<Contact | null>(null);

  useEffect(() => {
    let live = true;
    const main: Contact = { store: SITE.name, phone: SITE.phoneDisplay };
    setContact(null);
    void (async () => {
      try {
        const { data, error } = await supabase.rpc("product_contact", { p_product: productId });
        const found = data as Contact | null;
        if (live) setContact(!error && found?.phone ? found : main);
      } catch {
        if (live) setContact(main);
      }
    })();
    return () => {
      live = false;
    };
  }, [productId]);

  return (
    <div className="mt-5 rounded-2xl border border-border bg-card p-4 md:mt-6">
      <h2 className="font-display text-base font-semibold">Contact the store owner to buy this</h2>
      <p className="mt-1 font-body text-sm text-muted-foreground">
        {contact ? `This item is not sold online. Call ${contact.store} on ${contact.phone}.` : "Getting the store's number…"}
      </p>
      <div className="mt-4 flex gap-3">
        {contact ? (
          <Button asChild variant="neon" size="lg" className="h-11 flex-1 rounded-xl text-base md:h-12">
            <a href={`tel:${contact.phone.replace(/[^\d+]/g, "")}`}>
              <i aria-hidden className="bx bx-phone text-xl" /> Call the store
            </a>
          </Button>
        ) : (
          <Button variant="neon" size="lg" className="h-11 flex-1 rounded-xl text-base md:h-12" disabled>
            Call the store
          </Button>
        )}
        <button
          type="button"
          aria-label={wished ? "Remove from wishlist" : "Add to wishlist"}
          onClick={onWish}
          className={cn(
            "hidden size-12 shrink-0 place-items-center rounded-xl border border-border transition-colors md:grid",
            wished ? "text-accent" : "text-muted-foreground hover:text-foreground",
          )}
        >
          <i className={cn("text-2xl", wished ? "bx bxs-heart" : "bx bx-heart")} />
        </button>
      </div>
    </div>
  );
}
