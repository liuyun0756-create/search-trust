import "../globals.css";
import type { ReactNode } from "react";

// A separate root also forces a full navigation from the signed-in app.
// No account, marketing, or tracking providers can outlive that boundary.
export default function ShareLayout({ children }: { children: ReactNode }) {
  return <html lang="en"><body className="antialiased"><main>{children}</main></body></html>;
}
