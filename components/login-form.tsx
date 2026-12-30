"use client"

import type React from "react"
import { getErrorMessage, getErrorStatus } from "@/lib/errors"

import { useState } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { AlertCircle, Loader2, MailCheck } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Checkbox } from "@/components/ui/checkbox"
import { PasswordInput } from "@/components/auth/password-input"
import { useEarlyInput } from "@/hooks/use-early-input"
import { cn } from "@/lib/utils"
import { loginWithEmail, resendVerification } from "@/services/api"

export default function LoginForm({ initialEmail }: { initialEmail?: string } = {}) {
  const router = useRouter()
  const [email, setEmail] = useState(initialEmail ?? "")
  const [password, setPassword] = useState("")
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState("")
  // Login answers 403 only for an address that has not been verified yet.
  const [unverified, setUnverified] = useState(false)
  const [resendState, setResendState] = useState<"idle" | "sending" | "sent">("idle")

  // Pressed before React is ready, the browser would reload the page and wipe
  // the form, so the button waits (looking normal) until then.
  const [ready, setReady] = useState(false)
  const formRef = useEarlyInput<HTMLFormElement>((el) => {
    setEmail(el.querySelector<HTMLInputElement>("#email")?.value ?? "")
    setPassword(el.querySelector<HTMLInputElement>("#password")?.value ?? "")
    setReady(true)
  })

  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setError("")
    setUnverified(false)
    setResendState("idle")

    if (!email || !password) {
      setError("Email and password are required")
      return
    }

    setIsLoading(true)

    try {
      await loginWithEmail(email, password)
      router.push("/dashboard")
    } catch (err) {
      setError(err instanceof Error ? getErrorMessage(err) : "Login failed")
      setUnverified(getErrorStatus(err) === 403)
    } finally {
      setIsLoading(false)
    }
  }

  const handleResend = async () => {
    setResendState("sending")
    try {
      await resendVerification(email)
      setResendState("sent")
    } catch {
      setResendState("idle")
    }
  }

  return (
    <form ref={formRef} onSubmit={handleEmailLogin} className="space-y-5">
      {error && (
        <div className="flex items-start gap-2.5 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
          <AlertCircle className="mt-0.5 h-4 w-4 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {unverified &&
        (resendState === "sent" ? (
          <p className="flex items-center gap-1.5 text-sm text-primary">
            <MailCheck className="h-4 w-4" /> A fresh verification email is on its way to {email}.
          </p>
        ) : (
          <Button
            type="button"
            variant="outline"
            className="w-full"
            onClick={handleResend}
            disabled={resendState === "sending"}
          >
            {resendState === "sending" ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Sending…
              </>
            ) : (
              "Resend verification email"
            )}
          </Button>
        ))}

      <div className="space-y-2">
        <Label htmlFor="email">Work email</Label>
        <Input
          id="email"
          type="email"
          autoComplete="email"
          placeholder="you@company.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <Label htmlFor="password">Password</Label>
          <Link
            href="/forgot-password"
            className="text-xs font-medium text-primary hover:underline underline-offset-2"
          >
            Forgot password?
          </Link>
        </div>
        <PasswordInput
          id="password"
          autoComplete="current-password"
          placeholder="Enter your password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
        />
      </div>

      <div className="flex items-center gap-2">
        <Checkbox id="remember" defaultChecked />
        <Label htmlFor="remember" className="text-sm font-normal text-muted-foreground">
          Keep me signed in for 7 days
        </Label>
      </div>

      <Button
        type="submit"
        className={cn("h-11 w-full text-[15px]", !ready && "disabled:opacity-100")}
        disabled={isLoading || !ready}
      >
        {isLoading ? (
          <>
            <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Signing in…
          </>
        ) : (
          "Sign in"
        )}
      </Button>
    </form>
  )
}
