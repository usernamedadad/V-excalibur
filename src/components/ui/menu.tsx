"use client";

import { Menu as Primitive } from "@base-ui/react/menu";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

export const Menu = Primitive.Root;
export const MenuTrigger = Primitive.Trigger;
export const MenuSeparator = Primitive.Separator;
export const MenuRadioGroup = Primitive.RadioGroup;

export function MenuRadioItem({ className, children, ...props }: Primitive.RadioItem.Props) {
  return <Primitive.RadioItem className={cn("studio-menu-item relative flex cursor-default items-center gap-2.5 py-2 pl-8 pr-3 text-sm outline-none data-disabled:opacity-40", className)} {...props}>
    <Primitive.RadioItemIndicator className="absolute left-2.5"><Check className="size-3" /></Primitive.RadioItemIndicator>
    {children}
  </Primitive.RadioItem>;
}

export function MenuContent({ className, side = 'bottom', align = 'end', ...props }: Primitive.Popup.Props & {
  side?: 'top' | 'bottom'; align?: 'start' | 'center' | 'end';
}) {
  return <Primitive.Portal>
    <Primitive.Positioner align={align} side={side} sideOffset={8} positionMethod="fixed" className="z-[70] outline-none">
      <Primitive.Popup data-slot="menu-popup" className={cn("studio-menu min-w-48 p-1.5 outline-none", className)} {...props} />
    </Primitive.Positioner>
  </Primitive.Portal>;
}

export function MenuItem({ className, ...props }: Primitive.Item.Props) {
  return <Primitive.Item className={cn("studio-menu-item flex cursor-default items-center gap-2.5 px-3 py-2 text-sm outline-none data-disabled:opacity-40", className)} {...props} />;
}

export function MenuCheckboxItem({ className, children, ...props }: Primitive.CheckboxItem.Props) {
  return <Primitive.CheckboxItem className={cn("studio-menu-item flex cursor-default items-center gap-2.5 px-3 py-2 text-xs outline-none data-disabled:opacity-40", className)} {...props}>
    <span className="grid size-4 shrink-0 place-items-center rounded border border-current/20">
      <Primitive.CheckboxItemIndicator><Check className="size-3" /></Primitive.CheckboxItemIndicator>
    </span>
    {children}
  </Primitive.CheckboxItem>;
}
