import Link from "next/link";
import { CartCount } from "./cart-count";

const linkStyle =
  "py-1 text-lg font-medium underline-offset-4 hover:underline focus-visible:outline-white";

export function Header() {
  return (
    <header>
      <div className="bg-cloth text-white">
        <nav className="mx-auto flex max-w-3xl justify-between px-5 pt-4 pb-3">
          <Link href="/" className={linkStyle}>
            Catalog
          </Link>
          <Link href="/cart" className={linkStyle}>
            Cart <CartCount />
          </Link>
        </nav>
      </div>
      <div className="cloth-hem" />
    </header>
  );
}
