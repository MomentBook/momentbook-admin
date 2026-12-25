"use client";

import Link from "next/link";
import { CircleUser, LogOut } from "lucide-react";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
} from "@/components/ui/sidebar";
import { logoutAdminAction } from "@/lib/auth/logout-action";
import { ADMIN_ACCOUNT_SECURITY_PATH } from "@/lib/navigation/paths";
import { ADMIN_NAV_ITEMS, type AdminNavKey } from "./admin-nav";

type AdminSidebarProps = {
  /** The current page's item; none while the page loads. */
  active?: AdminNavKey;
  badges: Partial<Record<AdminNavKey, number | null>>;
  /** Display name only, left out while the page loads. This is a client
   * component: never pass the session, whose tokens would be serialized into
   * the page payload. */
  account?: string;
};

export function AdminSidebar({ active, badges, account }: AdminSidebarProps) {
  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" asChild tooltip="MomentBook Admin">
              <Link href="/">
                <div className="flex aspect-square size-8 shrink-0 items-center justify-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground">
                  <span className="text-sm font-bold">M</span>
                </div>
                <div className="flex flex-col gap-0.5 leading-none">
                  <span className="font-semibold">MomentBook</span>
                  <span className="text-xs text-muted-foreground">Admin</span>
                </div>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>Workspace</SidebarGroupLabel>
          <SidebarMenu>
            {ADMIN_NAV_ITEMS.map((item) => {
              const badge = badges[item.key];
              const Icon = item.icon;

              return (
                <SidebarMenuItem key={item.key}>
                  <SidebarMenuButton
                    asChild
                    isActive={active === item.key}
                    tooltip={item.label}
                  >
                    <Link href={item.href}>
                      <Icon />
                      <span>{item.label}</span>
                    </Link>
                  </SidebarMenuButton>
                  {typeof badge === "number" && badge > 0 ? (
                    <SidebarMenuBadge>{badge}</SidebarMenuBadge>
                  ) : null}
                </SidebarMenuItem>
              );
            })}
          </SidebarMenu>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter>
        <SidebarMenu>
          {account ? (
            <SidebarMenuItem>
              <SidebarMenuButton
                asChild
                isActive={active === "account"}
                tooltip="Account security"
              >
                <Link href={ADMIN_ACCOUNT_SECURITY_PATH} aria-label={`${account}, account security`}>
                  <CircleUser />
                  <span>{account}</span>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
          ) : null}
          <SidebarMenuItem>
            <form action={logoutAdminAction}>
              <SidebarMenuButton type="submit" tooltip="Sign out">
                <LogOut />
                <span>Sign out</span>
              </SidebarMenuButton>
            </form>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
