import Link from "next/link";

export function CatalogLink() {
  return (
    <Link
      href="/"
      className="mt-4 inline-block font-medium text-cloth underline underline-offset-4 hover:text-ink"
    >
      Browse the catalog
    </Link>
  );
}
