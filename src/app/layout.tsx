import type { Metadata } from "next";
import { Bricolage_Grotesque } from "next/font/google";
import { Header } from "./header";
import { Toast } from "./toast";
import "./globals.css";

const bricolage = Bricolage_Grotesque({
  variable: "--font-bricolage",
  // The ₾ sign is in latin-ext. Many fonts lack it, so check when changing this one.
  subsets: ["latin", "latin-ext"],
});

export const metadata: Metadata = {
  title: { default: "lastitem-checkout", template: "%s | lastitem-checkout" },
  description: "Browse products, manage a cart, place an order.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${bricolage.variable} antialiased`}>
      <body>
        <Header />
        <main className="mx-auto max-w-3xl px-5 pt-8 pb-16">{children}</main>
        <Toast />
      </body>
    </html>
  );
}
