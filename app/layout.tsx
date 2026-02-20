import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "TRADELOG — by thatinvestrader",
  description: "Your personal trading journal. Track P&L, win rate, and get AI coaching.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link
          href="https://fonts.googleapis.com/css2?family=DM+Mono:wght@300;400;500&family=Syne:wght@600;700;800&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
