/** Hub's shell: one navigation for everything, each page assembled from the products as you. */
import { useEffect, useState } from "react";
import { ErrorPanel, Loading, Shell, focusMain, readThemePreference, setThemePreference, type ThemePreference } from "@stack-ui/react";
import { useHub } from "./hub";
import { Home } from "./pages/home";
import { Work } from "./pages/work";
import { Applications, Ask, ConnectionsPage, Governance, Knowledge, Settings } from "./pages/more";

export const PAGES = [
  { id: "home", path: "/", label: "Home", render: () => <Home /> },
  { id: "ask", path: "/ask", label: "Ask", render: () => <Ask /> },
  { id: "work", path: "/work", label: "Work", render: () => <Work /> },
  { id: "applications", path: "/applications", label: "Applications", render: () => <Applications /> },
  { id: "connections", path: "/connections", label: "Connections", render: () => <ConnectionsPage /> },
  { id: "knowledge", path: "/knowledge", label: "Knowledge", render: () => <Knowledge /> },
  { id: "governance", path: "/governance", label: "Governance", render: () => <Governance /> },
  { id: "settings", path: "/settings", label: "Settings", render: () => <Settings /> },
] as const;

function usePath(): [string, (href: string) => void] {
  const [path, setPath] = useState(() => location.pathname);
  useEffect(() => {
    const onPop = () => setPath(location.pathname);
    addEventListener("popstate", onPop);
    return () => removeEventListener("popstate", onPop);
  }, []);
  return [path, (href) => {
    if (href === location.pathname) return;
    history.pushState(null, "", href);
    setPath(href);
    focusMain();
  }];
}

export function App() {
  const hub = useHub();
  const [path, navigate] = usePath();
  const [theme, setTheme] = useState<ThemePreference>(() => readThemePreference());
  const [menuOpen, setMenuOpen] = useState(false);
  const page = PAGES.find((p) => p.path === path);
  return (
    <Shell
      product={{ name: "Boundry Hub", homeHref: "/" }}
      family={false}
      otherProducts={[]}
      navigation={PAGES.map((p) => ({ id: p.id, label: p.label, href: p.path, current: p.path === path }))}
      onNavigate={(href) => (setMenuOpen(false), navigate(href))}
      narrowNavigation="menu"
      navigationOpen={menuOpen}
      onNavigationToggle={setMenuOpen}
      menuLabel="Hub menu"
      theme={{ preference: theme, onChange: (p) => setTheme(setThemePreference(p)) }}
      mainAttrs={{ "data-hub-page": page?.id ?? "not-found" }}
    >
      {hub.configError ? (
        <ErrorPanel title="Hub couldn't load its configuration" message={hub.configError} />
      ) : !hub.config ? (
        <Loading what="Starting Hub" />
      ) : page ? (
        page.render()
      ) : (
        <ErrorPanel title="Page not found" message="There is no such page in Hub." />
      )}
    </Shell>
  );
}
