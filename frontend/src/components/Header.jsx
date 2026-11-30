import { useEffect, useState } from "react";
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

const links = [
  { to: "/dashboard", label: "Dashboard" },
  { to: "/expenses/new", label: "Add Expense" },
  {
    to: "/balances",
    label: "Balances",
    children: [
      { to: "/owed", label: "Who Owes Me" },
      { to: "/what-i-owe", label: "What Do I Owe" },
      { to: "/settle", label: "Settle Up" },
    ],
  },
  { to: "/household", label: "Household" },
  { to: "/budget-progress", label: "Budget Progress" },
];

export default function Header() {
  const [isScrolled, setIsScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [theme, setTheme] = useState(readTheme);
  const { pathname } = useLocation();
  const chooseTheme = (next) => setTheme(applyTheme(next));

  useEffect(() => {
    const onScroll = () => setIsScrolled(window.scrollY > 1);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    document.body.classList.toggle("menu-active", menuOpen);
    return () => document.body.classList.remove("menu-active");
  }, [menuOpen]);

  return (
    <header className={`header${isScrolled ? " scroll-active" : ""}`}>
      <div className="container">
        <nav className="nav-links">
          <NavLink to="/dashboard" className="logo">
            SplitRoof
          </NavLink>

          {links.map((link) => (
            link.children ? (
              <div key={link.to} className="nav-dropdown desktop-only">
                <NavLink
                  to={link.to}
                  aria-haspopup="true"
                  className={({ isActive }) => (
                    isActive || link.children.some((child) => pathname === child.to) ? "active" : undefined
                  )}
                >
                  {link.label}
                </NavLink>
                <ul className="nav-dropdown-menu">
                  {link.children.map((child) => (
                    <li key={child.to}>
                      <NavLink to={child.to}>{child.label}</NavLink>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <NavLink key={link.to} to={link.to} className="desktop-only">
                {link.label}
              </NavLink>
            )
          ))}

          <LogoutButton className="desktop-only" />

          <ThemeToggle theme={theme} onChange={chooseTheme} />

          <button
            type="button"
            className={`icon-hamburger trigger-menu${menuOpen ? " menu-active" : ""}`}
            aria-label={menuOpen ? "Close menu" : "Open menu"}
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((open) => !open)}
          >
            <span />
          </button>
        </nav>
      </div>

      <div className={`site-responsive-menu${menuOpen ? " menu-active" : ""}`}>
        <nav className="nav-links">
          {links.flatMap((link) => [
            <div className="link-wrap" key={link.to}>
              <NavLink to={link.to}>{link.label}</NavLink>
            </div>,
            ...(link.children || []).map((child) => (
              <div className="link-wrap" key={child.to}>
                <NavLink to={child.to}>{child.label}</NavLink>
              </div>
            )),
          ])}
          <div className="link-wrap">
            <LogoutButton />
          </div>
        </nav>
      </div>
    </header>
  );
}