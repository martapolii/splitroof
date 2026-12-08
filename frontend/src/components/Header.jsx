import { useEffect, useRef, useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import "./Header.css";
import LogoutButton from "./LogoutButton";
import { applyTheme, readTheme, THEMES } from "../utils/theme.js";

const ThemeToggle = ({ theme, onChange }) => (
  <div className="theme-toggle" role="group" aria-label="Color theme">
    {THEMES.map((option) => (
      <button
        key={option.id}
        type="button"
        className={theme === option.id ? "is-on" : ""}
        aria-pressed={theme === option.id}
        onClick={() => onChange(option.id)}
      >
        {option.label}
      </button>
    ))}
  </div>
);

// #187: the menu is grouped so it fits on one row.
// An item with links is a group (a button that opens a small panel).
const menu = [
  { to: "/dashboard", label: "Dashboard" },
  { to: "/expenses/new", label: "Add Expense" },
  {
    id: "balances",
    label: "Balances",
    links: [
      { to: "/balances", label: "Balances" },
      { to: "/owed", label: "Who Owes Me" },
      { to: "/what-i-owe", label: "What Do I Owe" },
      { to: "/suggested-payments", label: "Suggested Payments" },
    ],
  },
  {
    id: "settle",
    label: "Settle Up",
    links: [
      { to: "/settle", label: "Settle Up" },
      { to: "/settlement-history", label: "Settlement History" },
    ],
  },
  {
    id: "budgets",
    label: "Budgets",
    links: [
      { to: "/budgets", label: "Budgets" },
      { to: "/budget-progress", label: "Budget Progress" },
    ],
  },
  { to: "/household", label: "Household" },
  { to: "/assistant", label: "Assistant" },
];

export default function Header() {
  const [isScrolled, setIsScrolled] = useState(false);
  const [theme, setTheme] = useState(readTheme);
  const { pathname } = useLocation();
  // The menu and a group remember the page they were opened on,
  // so they close by themselves when the route changes
  const [menuOpenOn, setMenuOpenOn] = useState(null);
  const [groupOpenOn, setGroupOpenOn] = useState(null);
  const menuOpen = menuOpenOn === pathname;
  const openGroup = groupOpenOn?.path === pathname ? groupOpenOn.id : null;
  const setOpenGroup = (id) => setGroupOpenOn(id ? { id, path: pathname } : null);
  const groupWrappers = useRef({});
  const groupButtons = useRef({});
  const chooseTheme = (next) => {
    // Choosing a theme with the keyboard closes an open group too
    setGroupOpenOn(null);
    setTheme(applyTheme(next));
  };

  useEffect(() => {
    const onScroll = () => setIsScrolled(window.scrollY > 1);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    document.body.classList.toggle("menu-active", menuOpen);
    return () => document.body.classList.remove("menu-active");
  }, [menuOpen]);

  // Close the open group on Escape or a click anywhere outside that group,
  // including the rest of the menu (the theme toggle, Log Out, other links)
  useEffect(() => {
    if (!openGroup) return undefined;

    const onKeyDown = (event) => {
      if (event.key !== "Escape") return;
      setGroupOpenOn(null);
      groupButtons.current[openGroup]?.focus();
    };
    const onPointerDown = (event) => {
      const wrapper = groupWrappers.current[openGroup];
      if (!wrapper || !wrapper.contains(event.target)) {
        setGroupOpenOn(null);
      }
    };

    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("touchstart", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("touchstart", onPointerDown);
    };
  }, [openGroup]);

  const isGroupActive = (group) => group.links.some((link) => link.to === pathname);

  return (
    <header className={`header${isScrolled ? " scroll-active" : ""}`}>
      <div className="container">
        <nav className="nav-links" aria-label="Main menu">
          <NavLink to="/dashboard" className="logo">
            SplitRoof
          </NavLink>

          {menu.map((item) => {
            if (!item.links) {
              return (
                <NavLink key={item.to} to={item.to} className="desktop-only">
                  {item.label}
                </NavLink>
              );
            }

            const isOpen = openGroup === item.id;
            const panelId = `nav-group-${item.id}`;
            return (
              <div
                key={item.id}
                ref={(el) => {
                  groupWrappers.current[item.id] = el;
                }}
                className={`nav-group desktop-only${isOpen ? " is-open" : ""}`}
              >
                <button
                  type="button"
                  ref={(el) => {
                    groupButtons.current[item.id] = el;
                  }}
                  className={`nav-group-button${isGroupActive(item) ? " active" : ""}`}
                  aria-haspopup="true"
                  aria-expanded={isOpen}
                  aria-controls={panelId}
                  onClick={() => setOpenGroup(isOpen ? null : item.id)}
                >
                  {item.label}
                  <span className="nav-group-caret" aria-hidden="true" />
                </button>
                <div id={panelId} className="nav-group-panel" hidden={!isOpen}>
                  {item.links.map((link) => (
                    <NavLink key={link.to} to={link.to} end onClick={() => setOpenGroup(null)}>
                      {link.label}
                    </NavLink>
                  ))}
                </div>
              </div>
            );
          })}

          <LogoutButton className="desktop-only" />

          <ThemeToggle theme={theme} onChange={chooseTheme} />

          <button
            type="button"
            className={`icon-hamburger trigger-menu${menuOpen ? " menu-active" : ""}`}
            aria-label={menuOpen ? "Close menu" : "Open menu"}
            aria-expanded={menuOpen}
            onClick={() => setMenuOpenOn(menuOpen ? null : pathname)}
          >
            <span />
          </button>
        </nav>
      </div>

      <div className={`site-responsive-menu${menuOpen ? " menu-active" : ""}`}>
        <nav className="nav-links" aria-label="Site menu">
          {menu.map((item) =>
            item.links ? (
              <div className="menu-section" key={item.id}>
                <h2 className="menu-heading">{item.label}</h2>
                {item.links.map((link) => (
                  <div className="link-wrap" key={link.to}>
                    <NavLink to={link.to} end onClick={() => setMenuOpenOn(null)}>
                      {link.label}
                    </NavLink>
                  </div>
                ))}
              </div>
            ) : (
              <div className="link-wrap" key={item.to}>
                <NavLink to={item.to} onClick={() => setMenuOpenOn(null)}>
                  {item.label}
                </NavLink>
              </div>
            ),
          )}
          <div className="link-wrap">
            <LogoutButton />
          </div>
        </nav>
      </div>
    </header>
  );
}
