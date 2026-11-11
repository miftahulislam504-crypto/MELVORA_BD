import { SearchIcon } from "./icons";

/** Plain GET form: works without JavaScript. */
export default function SearchForm({ defaultValue = "", className = "", id }: { defaultValue?: string; className?: string; id: string }) {
  return (
    <form action="/search" method="get" role="search" className={className}>
      <label htmlFor={id} className="sr-only">Search products</label>
      <div className="relative">
        <input
          id={id}
          name="q"
          type="search"
          defaultValue={defaultValue}
          placeholder="Search products"
          autoComplete="off"
          maxLength={60}
          enterKeyHint="search"
          className="h-11 w-full rounded-control border border-line bg-surface pl-4 pr-12 text-[15px] text-ink placeholder:text-muted focus:border-brand-600 focus:bg-white focus:outline-none"
        />
        <button type="submit" aria-label="Search" className="absolute right-1 top-1 flex h-9 w-10 items-center justify-center rounded-control text-brand-700 hover:bg-brand-50">
          <SearchIcon />
        </button>
      </div>
    </form>
  );
}
