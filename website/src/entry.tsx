import { StrictMode, type ComponentType } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/inter";
import "@fontsource-variable/jetbrains-mono";
import "./styles.css";
import "./pages.css";
import { Layout, type PageId } from "./site";

/** Mounts one page. `root` is the relative path from that page's folder to the site root. */
export function mount(current: PageId, root: string, Page: ComponentType) {
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <Layout current={current} root={root}>
        <Page />
      </Layout>
    </StrictMode>,
  );
}
