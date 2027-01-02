"use client"

import { useId, useState, type FormEvent } from "react"
import { ArrowRight } from "lucide-react"
import { useEarlyInput } from "@/hooks/use-early-input"
import { useOpening } from "@/components/landing/signup-link"
import { cn } from "@/lib/utils"
import { TRIAL_DAYS } from "@/lib/landing-faq"

/** Signup URL with the address prefilled; the login page reads `mode` and `email`. */
export function signupHref(email?: string): string {
  const params = new URLSearchParams({ mode: "signup" })
  const trimmed = email?.trim()
  if (trimmed) params.set("email", trimmed)
  return `/login?${params.toString()}`
}

/**
 * Landing-page signup start: the visitor types their email here and finishes
 * creating the account on /login with it filled in. Nothing is sent from this
 * form; an empty email still goes through to a blank signup form. The action,
 * hidden field and input name let the browser do the same by itself when the
 * button is pressed before React is ready.
 */
export function SignupStart({ cta = "Get started", className }: { cta?: string; className?: string }) {
  const id = useId()
  const [email, setEmail] = useState("")
  const [opening, startOpening] = useOpening()

  const emailRef = useEarlyInput<HTMLInputElement>((el) => setEmail(el.value))

  function submit(event: FormEvent) {
    event.preventDefault()
    startOpening()
    window.location.assign(signupHref(email))
  }

  return (
    <form action="/login" onSubmit={submit} className={cn("w-full", className)} noValidate>
      <input type="hidden" name="mode" value="signup" />
      <div className="flex flex-col gap-3 sm:flex-row">
        <label htmlFor={`${id}-email`} className="sr-only">
          Email address
        </label>
        <input
          ref={emailRef}
          id={`${id}-email`}
          name="email"
          type="email"
          autoComplete="email"
          inputMode="email"
          placeholder="you@company.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="h-12 w-full min-w-0 rounded-xl border border-lp-line-strong sm:flex-1 bg-lp-input px-4 text-base text-lp-fg shadow-sm outline-none transition placeholder:text-lp-subtle focus-visible:border-lp-accent-line focus-visible:ring-4 focus-visible:ring-blue-500/15"
        />
        <button
          type="submit"
          className="group inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-lp-btn px-6 text-[0.95rem] font-semibold text-white transition hover:bg-lp-btn-hover active:scale-[0.98] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-500/30"
        >
          {opening ? "Opening…" : cta}
          {!opening && <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />}
        </button>
      </div>
      <p className="mt-1 flex flex-wrap items-center gap-x-1.5 text-sm text-lp-subtle">
        <span className="mt-2 font-medium text-lp-text sm:mt-0">{TRIAL_DAYS}-day free trial, no card needed.</span>
        <span>
          Already have an account?{" "}
          <a href="/login" className="inline-flex min-h-11 items-center px-1 font-medium text-lp-accent underline-offset-4 hover:underline">
            Log in
          </a>
        </span>
      </p>
    </form>
  )
}
