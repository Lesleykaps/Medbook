"use client";

import * as Menu from "@radix-ui/react-dropdown-menu";
import {
  ChevronDown,
  ClipboardList,
  Stethoscope,
  UserRound,
} from "lucide-react";
import { useTransition } from "react";
import Link from "next/link";
import { switchView } from "@/app/booking-actions";

export function PatientMenu({ name }: { name: string }) {
  const [pending, startTransition] = useTransition();
  function changeRole(role: "doctor" | "admin") {
    const form = new FormData();
    form.set("view", role);
    startTransition(() => switchView(form));
  }
  return (
    <Menu.Root>
      <Menu.Trigger className="care-account" disabled={pending}>
        <UserRound size={17} aria-hidden="true" />
        <span>Demo workspace</span>
        <ChevronDown size={14} aria-hidden="true" />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content
          align="end"
          sideOffset={8}
          collisionPadding={12}
          className="care-account-popup"
        >
          <Menu.Label>
            <strong>{name}</strong>
            <span>Fictional patient workspace</span>
          </Menu.Label>
          <Menu.Separator className="care-menu-rule" />
          <Menu.Item onSelect={() => changeRole("doctor")}>
            <Stethoscope size={16} /> Doctor schedule
          </Menu.Item>
          <Menu.Item onSelect={() => changeRole("admin")}>
            <ClipboardList size={16} /> Admin appointments
          </Menu.Item>
          <Menu.Separator className="care-menu-rule" />
          <Menu.Item asChild><Link href="/access">Sign in to clinic</Link></Menu.Item>
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}
