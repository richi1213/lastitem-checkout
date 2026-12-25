import { CatalogLink } from "./catalog-link";

export default function NotFound() {
  return (
    <>
      <h1 className="text-4xl font-semibold tracking-tight">Page not found</h1>
      <div className="mt-8 text-lg">
        <p>Check that the link is complete.</p>
        <CatalogLink />
      </div>
    </>
  );
}
