import { SearchIcon } from "./icons";

/** Plain GET form: works without JavaScript. `header` is the large rounded search bar of the shop header. */
export default function SearchForm({ defaultValue = "", className = "", id, variant = "default" }: { defaultValue?: string; className?: string; id: string; variant?: "default" | "header" }) {
  const header = variant === "header";
  return (
    <form action="/search" method="get" role="search" className={className}>
      <label htmlFor={id} className="sr-only">Search products</label>
      <div className="relative">
        <input
          id={id}
          name="q"
          type="search"
          defaultValue={defaultValue}
          placeholder={header ? "Search products..." : "Search products"}
          autoComplete="off"
          maxLength={60}
          enterKeyHint="search"
          className={
            header
              ? "h-12 w-full rounded-full border border-brand-100 bg-brand-50/70 pl-14 pr-5 text-base text-ink placeholder:text-muted focus:border-brand-600 focus:bg-white focus:outline-none md:h-11 md:text-[15px]"
              : "h-11 w-full rounded-control border border-line bg-surface pl-4 pr-12 text-[15px] text-ink placeholder:text-muted focus:border-brand-600 focus:bg-white focus:outline-none"
          }
        />
        <button
          type="submit"
          aria-label="Search"
          className={header ? "absolute left-1.5 top-1.5 flex h-9 w-11 items-center justify-center rounded-full text-ink hover:text-brand-700 md:h-8" : "absolute right-1 top-1 flex h-9 w-10 items-center justify-center rounded-control text-brand-700 hover:bg-brand-50"}
        >
          <SearchIcon width={header ? 24 : 20} height={header ? 24 : 20} />
        </button>
      </div>
    </form>
  );
}
