import { IconMoon, IconSun } from "@tabler/icons-react";
import { useTheme } from "next-themes";
import { Button } from "@/components/ui/button";

export function ThemeToggle({ label = "Đổi giao diện sáng, tối" }: { label?: string }) {
  const { resolvedTheme, setTheme } = useTheme();
  return <Button size="icon" variant="ghost" aria-label={label} title={label} onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}><IconSun className="hidden size-5 dark:block" /><IconMoon className="size-5 dark:hidden" /></Button>;
}
