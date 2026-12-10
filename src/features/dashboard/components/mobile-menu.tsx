"use client";

// On phones and tablets the dashboard's pages fold into a menu behind one
// button at the top right. Wide screens always show the side rail, so none of
// this applies there.
import {
  createContext,
  use,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useFormStatus } from "react-dom";
import { cn } from "@/lib/cn";
import { Spinner } from "@/ui/button";

const PANEL_ID = "dashboard-menu";

type MenuState = {
  open: boolean;
  toggle: () => void;
  close: () => void;
  buttonRef: React.RefObject<HTMLButtonElement | null>;
};
const MenuContext = createContext<MenuState | null>(null);

function useMenu() {
  const menu = use(MenuContext);
  if (!menu) throw new Error("Menu parts must sit inside <MobileMenu>");
  return menu;
}

export function MobileMenu({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      setOpen(false);
      buttonRef.current?.focus();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <MenuContext
      value={{
        open,
        toggle: () => setOpen(!open),
        close: () => setOpen(false),
        buttonRef,
      }}
    >
      {children}
    </MenuContext>
  );
}

export function MenuButton() {
  const { open, toggle, buttonRef } = useMenu();
  return (
    <button
      ref={buttonRef}
      type="button"
      aria-expanded={open}
      aria-controls={PANEL_ID}
      onClick={toggle}
      className="inline-flex h-10 shrink-0 items-center gap-2 rounded-sm px-3 text-sm text-paper/85 hover:bg-paper/10 hover:text-paper focus-visible:outline-paper lg:hidden"
    >
      <svg
        aria-hidden
        viewBox="0 0 20 20"
        className="size-5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
      >
        {open ? (
          <path d="M5 5l10 10M15 5L5 15" />
        ) : (
          <path d="M3 6h14M3 10h14M3 14h14" />
        )}
      </svg>
      {open ? "Close" : "Menu"}
    </button>
  );
}

/** Hidden below wide screens until the button opens it. */
export function MenuPanel({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  const { open, close } = useMenu();
  return (
    <div
      id={PANEL_ID}
      // A link to the page already showing has nothing to load: just close.
      onClick={(e) => {
        if ((e.target as HTMLElement).closest("a[aria-current=page]")) close();
      }}
      className={cn(open ? "flex" : "hidden", "flex-col lg:flex", className)}
    >
      {children}
    </div>
  );
}

/** Sign out, styled for the dark rail, with a spinner while it works. */
export function RailSignOutButton() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      aria-busy={pending || undefined}
      className="mt-2 inline-flex h-9 items-center gap-2 rounded-sm text-sm text-paper/75 hover:text-paper focus-visible:outline-paper disabled:opacity-75 lg:h-8"
    >
      {pending ? <Spinner /> : null}
      {pending ? "Signing out…" : "Sign out"}
    </button>
  );
}

/**
 * Closes the menu once a different page has arrived, so the link's spinner
 * stays in view while it loads. Lives with the nav, under its Suspense.
 */
export function useCloseMenuOnNavigate(pathname: string) {
  const close = use(MenuContext)?.close;
  const shown = useRef(pathname);
  useEffect(() => {
    if (shown.current === pathname) return;
    shown.current = pathname;
    close?.();
  }, [pathname, close]);
}
