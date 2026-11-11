import Link from "next/link";

interface EmptyStateProps {
  title: string;
  text?: string;
  action?: { href: string; label: string };
}

export default function EmptyState({ title, text, action }: EmptyStateProps) {
  return (
    <div className="rounded-card border border-dashed border-line bg-surface px-6 py-12 text-center">
      <h2 className="text-lg font-bold text-ink">{title}</h2>
      {text && <p className="mx-auto mt-2 max-w-md text-sm text-muted">{text}</p>}
      {action && (
        <Link href={action.href} className="btn btn-primary mt-6">
          {action.label}
        </Link>
      )}
    </div>
  );
}
