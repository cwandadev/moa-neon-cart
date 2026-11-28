import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useAuth } from "./auth";
import { supabase } from "./supabase";
import { rowToProduct, type ProductRow } from "./catalog";
import { lineProductFor } from "./variants";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { showWishlistToast } from "@/components/shop/wishToast";
import { money, PRODUCTS, type Category, type Product } from "./products";
import { usePersistedState } from "@/lib/persist";
import { ScrollRestorer } from "@/components/ScrollRestorer";

export type CartItem = { product: Product; qty: number };
/** Something that changed in the cart because the shop's stock or prices changed. */
export type CartIssue = { id: string; kind: "removed" | "reduced" | "price"; text: string };
export type ChatMessage = { id: string; from: "client" | "staff"; text: string; at: string };

export type AdminProduct = Product & { sku: string; cost: number };

export type ProductInput = {
  name: string;
  category: Category;
  price: number;
  oldPrice?: number | undefined;
  stock: number;
  images: string[];
  blurb: string;
  description: string;
  tags: string[];
};

export type OrderStatus =
  | "Pending Confirmation"
  | "Payment Verified"
  | "Out for Delivery"
  | "Fulfilled"
  | "Cancelled";

export const ORDER_STATUSES: OrderStatus[] = [
  "Pending Confirmation",
  "Payment Verified",
  "Out for Delivery",
  "Fulfilled",
  "Cancelled",
];

export type WhatsAppOrder = {
  id: string;
  customer: string;
  phone: string;
  location: string;
  orderType: string;
  time: string;
  items: { name: string; price: number; image: string; qty: number }[];
  total: number;
  status: OrderStatus;
  createdAt: string;
};

export type AdminMessage = { id: string; from: "client" | "staff"; body: string; at: string };
export type AdminThread = {
  id: string;
  name: string;
  status: "online" | "away";
  messages: AdminMessage[];
};

const adminNow = () =>
  new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

const P = (i: number) => PRODUCTS[i]!;

const seedOrders: WhatsAppOrder[] = [
  {
    id: "WA-4821",
    customer: "Jean Bosco",
    phone: "+250788112233",
    location: "Kigali, Kimihurura",
    orderType: "Express Delivery",
    time: "Today 14:00",
    items: [{ name: P(5).name, price: P(5).price, image: P(5).images[0]!, qty: 1 }],
    total: P(5).price,
    status: "Pending Confirmation",
    createdAt: "2026-08-12 09:14",
  },
  {
    id: "WA-4818",
    customer: "Sandrine K.",
    phone: "+250722889001",
    location: "Musanze Centre",
    orderType: "Standard Delivery",
    time: "Tomorrow 10:00",
    items: [{ name: P(20).name, price: P(20).price, image: P(20).images[0]!, qty: 2 }],
    total: P(20).price * 2,
    status: "Payment Verified",
    createdAt: "2026-08-11 17:42",
  },
  {
    id: "WA-4809",
    customer: "Eric N.",
    phone: "+250733554477",
    location: "Kigali, Nyarutarama",
    orderType: "Store Pickup",
    time: "Today 18:30",
    items: [{ name: P(11).name, price: P(11).price, image: P(11).images[0]!, qty: 1 }],
    total: P(11).price,
    status: "Out for Delivery",
    createdAt: "2026-08-11 08:05",
  },
  {
    id: "WA-4790",
    customer: "Peace M.",
    phone: "+250788990011",
    location: "Huye",
    orderType: "Express Delivery",
    time: "Yesterday 12:00",
    items: [{ name: P(14).name, price: P(14).price, image: P(14).images[0]!, qty: 1 }],
    total: P(14).price,
    status: "Fulfilled",
    createdAt: "2026-08-10 15:20",
  },
];

const seedThreads: AdminThread[] = [
  {
    id: "t1",
    name: "Jean Bosco",
    status: "online",
    messages: [
      { id: "m1", from: "client", body: "Hi, is the Vector Runner V3 available in size 44?", at: "09:12" },
      { id: "m2", from: "staff", body: "Yes, 44 is in stock. Want me to reserve a pair?", at: "09:13" },
      { id: "m3", from: "client", body: "Please do. I will order via WhatsApp now.", at: "09:14" },
    ],
  },
  {
    id: "t2",
    name: "Sandrine K.",
    status: "online",
    messages: [
      { id: "m1", from: "client", body: "Do the Flux earbuds support LDAC?", at: "17:40" },
      { id: "m2", from: "staff", body: "They do — LDAC and AAC, with adaptive ANC.", at: "17:41" },
    ],
  },
  {
    id: "t3",
    name: "Eric N.",
    status: "away",
    messages: [
      { id: "m1", from: "client", body: "Any delivery to Nyarutarama today?", at: "08:02" },
    ],
  },
];

type StoreValue = {
  wishlist: string[];
  toggleWishlist: (id: string) => void;
  isWished: (id: string) => boolean;
  cart: CartItem[];
  addToCart: (product: Product, qty?: number) => void;
  /** Checks the stock right now, then adds. Says why when it cannot. */
  addToCartChecked: (product: Product, qty?: number) => Promise<{ ok: boolean; added: number }>;
  /** Looks at the database now and fixes the cart (gone items out, quantities lowered, prices updated). Returns what changed. */
  validateCart: () => Promise<CartIssue[]>;
  cartIssues: CartIssue[];
  dismissCartIssues: () => void;
  removeFromCart: (id: string) => void;
  setQty: (id: string, qty: number) => void;
  clearCart: () => void;
  cartCount: number;
  cartTotal: number;
  cartOpen: boolean;
  setCartOpen: (v: boolean) => void;
  chatOpen: boolean;
  setChatOpen: (v: boolean) => void;
  messages: ChatMessage[];
  sendMessage: (text: string, from?: "client" | "staff") => void;
  products: AdminProduct[];
  orders: WhatsAppOrder[];
  threads: AdminThread[];
  toggleStock: (id: string) => void;
  updateStock: (id: string, stock: number) => void;
  addProduct: (input: ProductInput) => void;
  updateProduct: (id: string, input: ProductInput) => void;
  deleteProduct: (id: string) => void;
  resetProducts: () => void;
  productsReady: boolean;
  addOrder: (o: Omit<WhatsAppOrder, "id" | "status" | "createdAt">) => void;
  setOrderStatus: (id: string, s: OrderStatus) => void;
  sendStaffMessage: (threadId: string, body: string) => void;
};

const StoreContext = createContext<StoreValue | null>(null);

const PRODUCTS_KEY = "moa-products-v1";

const buildSeedProducts = (): AdminProduct[] =>
  PRODUCTS.map((p, i) => ({
    ...p,
    sku: `MOA-${p.category.slice(0, 2).toUpperCase()}-${1000 + i}`,
    cost: Math.round(p.price * 0.58),
  }));

const isStoredProduct = (x: unknown): x is AdminProduct => {
  if (typeof x !== "object" || x === null) return false;
  const p = x as Partial<Record<keyof AdminProduct, unknown>>;
  return (
    typeof p.id === "string" &&
    typeof p.name === "string" &&
    typeof p.category === "string" &&
    typeof p.sku === "string" &&
    typeof p.price === "number" &&
    typeof p.cost === "number" &&
    typeof p.stock === "number" &&
    Array.isArray(p.images) &&
    Array.isArray(p.tags) &&
    Array.isArray(p.specs) &&
    Array.isArray(p.highlights) &&
    Array.isArray(p.references)
  );
};

const now = () => new Date().toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" });

export function StoreProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const navigate = useNavigate();
  const [wishlist, setWishlist] = useState<string[]>([]);

  // Wishlist lives in the database, one list per signed-in user.
  useEffect(() => {
    if (!userId) {
      setWishlist([]);
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const { data } = await supabase
          .from("wishlist_items")
          .select("product_id")
          .order("created_at", { ascending: false });
        if (!cancelled) setWishlist((data ?? []).map((r) => r.product_id as string));
      } catch {
        if (!cancelled) setWishlist([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [userId]);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartReady, setCartReady] = useState(false);

  // The cart survives a refresh: load it once, then keep it saved.
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem("moa-cart-v1");
      if (raw) {
        const parsed: unknown = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          const items: CartItem[] = parsed
            .filter((i) => i && typeof i === "object" && typeof i.qty === "number" && Boolean(i.product?.id))
            .slice(0, 50)
            .map((i) => ({ product: i.product, qty: Math.min(100, Math.max(1, Math.floor(i.qty))) }));
          setCart(items);
        }
      }
    } catch {
      /* unreadable saved cart: start empty */
    }
    setCartReady(true);
  }, []);

  useEffect(() => {
    if (!cartReady) return;
    try {
      window.localStorage.setItem("moa-cart-v1", JSON.stringify(cart));
    } catch {
      /* storage blocked: the cart stays in memory only */
    }
  }, [cart, cartReady]);

  const cartRef = useRef(cart);
  cartRef.current = cart;
  const [cartIssues, setCartIssues] = useState<CartIssue[]>([]);
  const validating = useRef<Promise<CartIssue[]> | null>(null);
  const adding = useRef(false);

  /**
   * Looks at the database now and fixes the cart: items that are sold out or gone are taken out, quantities are
   * lowered to what is left, and prices are updated. It returns what it changed, so the cart can say so.
   * If the shop cannot be reached, the cart is left exactly as it is.
   */
  const validateCart = useCallback((): Promise<CartIssue[]> => {
    if (validating.current) return validating.current;
    const run = (async (): Promise<CartIssue[]> => {
      const snapshot = cartRef.current;
      const ids = Array.from(new Set(snapshot.map((i) => i.product.baseId ?? i.product.id)));
      if (ids.length === 0) {
        setCartIssues([]);
        return [];
      }
      try {
        const { data, error } = await supabase
          .from("products")
          .select("*, category:categories(name), product_variants(*)")
          .in("id", ids)
          .is("archived_at", null);
        if (error || !data) return [];
        const rows = data as unknown as (ProductRow & { category: { name: string } | null })[];
        const fresh = new Map(
          rows.map((r) => [
            r.id,
            rowToProduct({ ...r, ...(r.category?.name ? { category_name: r.category.name } : {}) }),
          ]),
        );
        const refreshed = (i: CartItem): CartItem | null => {
          const p = fresh.get(i.product.baseId ?? i.product.id);
          if (!p || p.contactOnly) return null;
          if (i.product.variantId) {
            const v = p.variants?.find((x) => x.id === i.product.variantId);
            if (!v || v.stock <= 0) return null;
            return { product: lineProductFor(p, v), qty: Math.min(i.qty, v.stock) };
          }
          if ((p.variants?.length ?? 0) > 0 || p.stock <= 0) return null;
          return { product: p, qty: Math.min(i.qty, p.stock) };
        };
        const issues: CartIssue[] = [];
        for (const i of snapshot) {
          const n = refreshed(i);
          const name = i.product.name;
          const byPhone = fresh.get(i.product.baseId ?? i.product.id)?.contactOnly;
          if (!n) issues.push({ id: i.product.id, kind: "removed", text: byPhone ? `${name} can now only be bought by contacting the store, so it was taken out of your cart.` : `${name} is sold out or no longer available, so it was taken out of your cart.` });
          else if (n.qty < i.qty) issues.push({ id: i.product.id, kind: "reduced", text: `${name}: only ${n.qty} left, so the quantity was lowered.` });
          else if (n.product.price !== i.product.price) issues.push({ id: i.product.id, kind: "price", text: `${name}: the price changed from ${money(i.product.price)} to ${money(n.product.price)}.` });
        }
        setCart((prev) =>
          prev.flatMap((i) => {
            // Something added while we were checking is not in this answer: leave it for the next check.
            if (!ids.includes(i.product.baseId ?? i.product.id)) return [i];
            const n = refreshed(i);
            return n ? [n] : [];
          }),
        );
        setCartIssues(issues);
        return issues;
      } catch {
        return []; // keep the saved cart
      }
    })();
    validating.current = run;
    void run.finally(() => {
      validating.current = null;
    });
    return run;
  }, []);

  // After loading, check the saved cart against the database.
  useEffect(() => {
    if (!cartReady) return;
    void validateCart().then((issues) => {
      if (issues.some((i) => i.kind !== "price")) toast("Some items in your cart changed because of stock. Open your cart to see what.");
    });
  }, [cartReady, validateCart]);
  const [cartOpen, setCartOpen] = usePersistedState("moa:cart:open", false);
  // Every time the cart is opened, check it again: stock can change while the page stays open.
  useEffect(() => {
    if (cartOpen && cartReady) void validateCart();
  }, [cartOpen, cartReady, validateCart]);
  const [chatOpen, setChatOpen] = useState(false);
  const [products, setProducts] = useState<AdminProduct[]>(buildSeedProducts);
  const [productsLoaded, setProductsLoaded] = useState(false);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(PRODUCTS_KEY);
      if (raw) {
        const parsed: unknown = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.every(isStoredProduct)) setProducts(parsed);
      }
    } catch {
      // unreadable saved data: keep the seed products
    }
    setProductsLoaded(true);
  }, []);

  useEffect(() => {
    if (!productsLoaded) return;
    try {
      window.localStorage.setItem(PRODUCTS_KEY, JSON.stringify(products));
    } catch {
      // storage full or blocked: changes stay in memory only
    }
  }, [products, productsLoaded]);
  const [orders, setOrders] = useState<WhatsAppOrder[]>(seedOrders);
  const [threads, setThreads] = useState<AdminThread[]>(seedThreads);
  const [messages, setMessages] = useState<ChatMessage[]>([
    { id: "m1", from: "staff", text: "Hi 👋 Welcome to MOA Mart. How can we help you today?", at: "09:12" },
  ]);

  const toggleWishlist = useCallback(
    (id: string) => {
      if (!userId) {
        toast("Log in to save items to your wishlist");
        void navigate({ to: "/login" });
        return;
      }
      const has = wishlist.includes(id);
      if (has) showWishlistToast(false);
      else showWishlistToast(true, () => void navigate({ to: "/wishlist" }));
      setWishlist((prev) => (has ? prev.filter((x) => x !== id) : [...prev, id]));
      void (async () => {
        try {
          const { error } = has
            ? await supabase.from("wishlist_items").delete().eq("user_id", userId).eq("product_id", id)
            : await supabase.from("wishlist_items").insert({ user_id: userId, product_id: id });
          if (error) throw error;
        } catch {
          setWishlist((prev) => (has ? [...prev, id] : prev.filter((x) => x !== id)));
          toast.error("Could not update your wishlist. Please try again.");
        }
      })();
    },
    [userId, wishlist, navigate],
  );

  const addToCart = useCallback((product: Product, qty = 1) => {
    setCart((prev) => {
      const found = prev.find((i) => i.product.id === product.id);
      // The newest copy of the product replaces the saved one, so its stock is never older than the last add.
      if (found) return prev.map((i) => (i.product.id === product.id ? { ...i, product, qty: i.qty + qty } : i));
      return [...prev, { product, qty }];
    });
  }, []);

  /** Asks the database how many are left right now, and only adds what is really there. */
  const addToCartChecked = useCallback(
    async (product: Product, qty = 1): Promise<{ ok: boolean; added: number }> => {
      if (adding.current) return { ok: false, added: 0 }; // a second tap while the first is being checked
      adding.current = true;
      try {
        if (product.contactOnly) {
          toast.error("To buy this item, contact the store.");
          return { ok: false, added: 0 };
        }
        let available = product.stock; // if the shop cannot be reached, trust what the page knew
        try {
          const { data, error } = await supabase
            .from("products")
            .select("id, stock, archived_at, contact_only, product_variants(id, stock)")
            .eq("id", product.baseId ?? product.id)
            .maybeSingle();
          if (!error) {
            const row = data as unknown as { stock: number; archived_at: string | null; contact_only: boolean; product_variants: { id: string; stock: number }[] | null } | null;
            if (!row || row.archived_at) {
              toast.error("Sorry, this item is no longer available.");
              return { ok: false, added: 0 };
            }
            if (row.contact_only) {
              toast.error("To buy this item, contact the store.");
              return { ok: false, added: 0 };
            }
            const variants = row.product_variants ?? [];
            if (product.variantId) {
              const v = variants.find((x) => x.id === product.variantId);
              if (!v) {
                toast.error("Sorry, that option is no longer available.");
                return { ok: false, added: 0 };
              }
              available = v.stock;
            } else if (variants.length > 0) {
              toast.error("Please choose a size or colour first.");
              return { ok: false, added: 0 };
            } else {
              available = row.stock;
            }
          }
        } catch {
          /* offline: use what the page knew */
        }
        if (available <= 0) {
          toast.error("Sorry, this just sold out.");
          return { ok: false, added: 0 };
        }
        const inCart = cartRef.current.find((i) => i.product.id === product.id)?.qty ?? 0;
        const room = available - inCart;
        if (room <= 0) {
          toast.error(`You already have all ${available} that are in stock in your cart.`);
          return { ok: false, added: 0 };
        }
        const take = Math.min(qty, room);
        addToCart({ ...product, stock: available }, take);
        if (take < qty) toast(`Only ${available} in stock. We added ${take}.`);
        return { ok: true, added: take };
      } finally {
        adding.current = false;
      }
    },
    [addToCart],
  );

  const toggleStock = useCallback((id: string) => {
    setProducts((ps) =>
      ps.map((p) =>
        p.id === id ? { ...p, stock: p.stock > 0 ? 0 : 12, inStock: p.stock <= 0 } : p,
      ),
    );
  }, []);

  const updateStock = useCallback((id: string, stock: number) => {
    setProducts((ps) =>
      ps.map((p) =>
        p.id === id ? { ...p, stock: Math.max(0, stock), inStock: Math.max(0, stock) > 0 } : p,
      ),
    );
  }, []);

  const addProduct = useCallback((input: ProductInput) => {
    const id = `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    setProducts((ps) => {
      const nums = ps.map((p) => Number(p.sku.split("-").pop())).filter((n) => Number.isFinite(n));
      const next = (nums.length ? Math.max(...nums) : 1000) + 1;
      const created: AdminProduct = {
        id,
        name: input.name,
        category: input.category,
        price: input.price,
        oldPrice: input.oldPrice,
        rating: 4.5,
        reviews: 0,
        stock: input.stock,
        inStock: input.stock > 0,
        images: input.images,
        videoPreview: false,
        blurb: input.blurb,
        description: input.description,
        specs: [],
        highlights: [],
        care: "",
        shipping: "Ships within 1-3 business days.",
        references: [],
        clicks: 0,
        wishlists: 0,
        orders: 0,
        createdDaysAgo: 0,
        tags: input.tags,
        sku: `MOA-${input.category.slice(0, 2).toUpperCase()}-${next}`,
        cost: Math.round(input.price * 0.58),
      };
      return [created, ...ps];
    });
  }, []);

  const updateProduct = useCallback((id: string, input: ProductInput) => {
    setProducts((ps) =>
      ps.map((p) =>
        p.id === id
          ? { ...p, ...input, inStock: input.stock > 0, cost: Math.round(input.price * 0.58) }
          : p,
      ),
    );
  }, []);

  const deleteProduct = useCallback((id: string) => {
    setProducts((ps) => ps.filter((p) => p.id !== id));
  }, []);

  const resetProducts = useCallback(() => {
    setProducts(buildSeedProducts());
  }, []);

  const addOrder = useCallback((o: Omit<WhatsAppOrder, "id" | "status" | "createdAt">) => {
    setOrders((prev) => [
      {
        ...o,
        id: `WA-${Math.floor(4830 + Math.random() * 160)}`,
        status: "Pending Confirmation",
        createdAt: new Date().toISOString().slice(0, 16).replace("T", " "),
      },
      ...prev,
    ]);
  }, []);

  const setOrderStatus = useCallback((id: string, s: OrderStatus) => {
    setOrders((prev) => prev.map((o) => (o.id === id ? { ...o, status: s } : o)));
  }, []);

  const sendStaffMessage = useCallback((threadId: string, body: string) => {
    setThreads((ts) =>
      ts.map((t) =>
        t.id === threadId
          ? {
              ...t,
              messages: [
                ...t.messages,
                { id: `m${t.messages.length + 1}`, from: "staff" as const, body, at: adminNow() },
              ],
            }
          : t,
      ),
    );
    setTimeout(() => {
      setThreads((ts) =>
        ts.map((t) =>
          t.id === threadId
            ? {
                ...t,
                messages: [
                  ...t.messages,
                  {
                    id: `m${t.messages.length + 2}`,
                    from: "client" as const,
                    body: "Perfect, thank you! I'll confirm on WhatsApp.",
                    at: adminNow(),
                  },
                ],
              }
            : t,
        ),
      );
    }, 1600);
  }, []);

  const value = useMemo<StoreValue>(() => {
    const cartCount = cart.reduce((s, i) => s + i.qty, 0);
    return {
      wishlist,
      toggleWishlist,
      isWished: (id) => wishlist.includes(id),
      cart,
      addToCart,
      addToCartChecked,
      validateCart,
      cartIssues,
      dismissCartIssues: () => setCartIssues([]),
      removeFromCart: (id) => setCart((prev) => prev.filter((i) => i.product.id !== id)),
      setQty: (id, qty) =>
        setCart((prev) =>
          prev.flatMap((i) =>
            i.product.id === id ? (qty <= 0 ? [] : [{ ...i, qty }]) : [i],
          ),
        ),
      clearCart: () => setCart([]),
      cartCount,
      cartTotal: cart.reduce((s, i) => s + i.qty * i.product.price, 0),
      cartOpen,
      setCartOpen,
      chatOpen,
      setChatOpen,
      products,
      orders,
      threads,
      toggleStock,
      updateStock,
      addProduct,
      updateProduct,
      deleteProduct,
      resetProducts,
      productsReady: productsLoaded,
      addOrder,
      setOrderStatus,
      sendStaffMessage,
      messages,
      sendMessage: (text, from = "client") =>
        setMessages((prev) => [
          ...prev,
          { id: `m${prev.length + 1}`, from, text, at: now() },
          ...(from === "client"
            ? [
                {
                  id: `m${prev.length + 2}`,
                  from: "staff" as const,
                  text: "Thanks for reaching out! A MOA Mart agent is picking this up now.",
                  at: now(),
                },
              ]
            : []),
        ]),
    };
  }, [wishlist, toggleWishlist, cart, addToCart, addToCartChecked, validateCart, cartIssues, cartOpen, chatOpen, messages, products, orders, threads, toggleStock, updateStock, addProduct, updateProduct, deleteProduct, resetProducts, productsLoaded, addOrder, setOrderStatus, sendStaffMessage]);

  return <StoreContext.Provider value={value}><ScrollRestorer />
      {children}</StoreContext.Provider>;
}

export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error("useStore must be used inside StoreProvider");
  return ctx;
}
