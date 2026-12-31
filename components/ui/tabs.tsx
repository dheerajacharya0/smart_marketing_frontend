"use client"

import * as React from "react"
import * as TabsPrimitive from "@radix-ui/react-tabs"

import { wheelSideways } from "@/components/scroll-row"
import { cn } from "@/lib/utils"

const Tabs = TabsPrimitive.Root

const TabsList = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.List>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.List>
>(({ className, ...props }, ref) => {
  const strip = React.useCallback(
    (el: React.ElementRef<typeof TabsPrimitive.List> | null) => {
      const give = (value: typeof el) => {
        if (typeof ref === "function") ref(value)
        else if (ref) ref.current = value
      }
      give(el)
      const stop = wheelSideways(el)
      return () => {
        stop?.()
        give(null)
      }
    },
    [ref],
  )
  return (
    <TabsPrimitive.List
      ref={strip}
      className={cn(
        // Triggers are whitespace-nowrap, so a long set (the campaign recipient
        // filters run to seven) overflowed the card on a phone with no way to
        // reach the tabs past the edge. Scroll the strip instead of widening it.
        // No scrollbars: in a strip this low, one bar takes the room that brings on the other.
        // A mouse wheel moves it instead. "safe": too long, it starts at the first tab, not the middle.
        "inline-flex h-10 max-w-full items-center overflow-x-auto overflow-y-hidden rounded-md bg-muted p-1 text-muted-foreground [justify-content:safe_center] [scrollbar-width:none]",
        className,
      )}
      {...props}
    />
  )
})
TabsList.displayName = TabsPrimitive.List.displayName

const TabsTrigger = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.Trigger>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.Trigger>
>(({ className, ...props }, ref) => (
  <TabsPrimitive.Trigger
    ref={ref}
    className={cn(
      "inline-flex items-center justify-center whitespace-nowrap rounded-sm px-3 py-1.5 text-sm font-medium ring-offset-background transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-sm",
      className,
    )}
    {...props}
  />
))
TabsTrigger.displayName = TabsPrimitive.Trigger.displayName

const TabsContent = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.Content>
>(({ className, ...props }, ref) => (
  <TabsPrimitive.Content
    ref={ref}
    className={cn(
      "mt-2 ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
      className,
    )}
    {...props}
  />
))
TabsContent.displayName = TabsPrimitive.Content.displayName

export { Tabs, TabsList, TabsTrigger, TabsContent }
