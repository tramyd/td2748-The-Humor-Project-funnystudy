import Link from "next/link";

export function HomeTabs({ current }: { current: "studies" | "information" }) {
  const tabs = [
    { href: "/", id: "studies", label: "Active studies" },
    {
      href: "/study-information",
      id: "information",
      label: "Study information & FAQ",
    },
  ] as const;

  return (
    <nav
      aria-label="Home sections"
      className="mx-auto mb-6 flex w-full max-w-3xl gap-2 overflow-x-auto border-b border-[var(--panel-border)] px-1"
    >
      {tabs.map((tab) => {
        const selected = tab.id === current;
        return (
          <Link
            key={tab.id}
            href={tab.href}
            aria-current={selected ? "page" : undefined}
            className={`shrink-0 border-b-2 px-4 py-3 text-xs font-semibold uppercase tracking-[0.18em] transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--accent-strong)] ${
              selected
                ? "border-[var(--accent)] text-[var(--foreground)]"
                : "border-transparent text-[var(--soft)] hover:text-[var(--foreground)]"
            }`}
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
