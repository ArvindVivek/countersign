"use client";
import { Moon, Sun } from "lucide-react";
import { setTheme } from "@/ui/lib/theme";

export function ThemeButton() {
  return (
    <button type="button" aria-label="Switch between light and dark" onClick={() => setTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark")}
      className="grid size-11 place-items-center rounded-md text-ink-2 hover:bg-hover hover:text-ink">
      <Moon size={18} className="dark:hidden" /><Sun size={18} className="hidden dark:block" />
    </button>
  );
}
