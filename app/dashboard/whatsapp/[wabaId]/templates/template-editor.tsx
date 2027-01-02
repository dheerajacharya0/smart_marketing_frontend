"use client"

import { useState, type ReactNode } from "react"
import { Loader2, Plus, X } from "lucide-react"
import { toast } from "react-hot-toast"
import { DetailHeader, DetailPane, DetailSection } from "@/components/detail-pane"
import { DraftNote } from "@/components/draft-note"
import { Explain } from "@/components/explain"
import { TemplateBubble } from "@/components/templates/template-bubble"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { useFormDraft, useKeepForm } from "@/hooks/use-form-draft"
import { getErrorMessage } from "@/lib/errors"
import { templateDraftId } from "@/lib/form-drafts"
import { templateKey } from "@/lib/template-status"
import { exampleValues, extractTokens, isPositional, type TemplateButton, type TemplateComponent } from "@/lib/whatsapp-template"
import { ApiError, createWhatsappTemplate, updateWhatsappTemplate, type WhatsappTemplate } from "@/services/api"
import { useTemplates, type TemplateDraft } from "./templates-context"

interface TemplateForm {
  name: string
  category: string
  language: string
  header: string | null
  headerExample: string
  body: string
  bodyExamples: Record<string, string>
  footer: string | null
  buttons: ButtonDraft[]
}

type ButtonDraft = {
  type: "QUICK_REPLY" | "URL" | "PHONE_NUMBER"
  text: string
  url?: string
  urlExample?: string
  phoneNumber?: string
}

function formOf(draft: TemplateDraft | undefined): TemplateForm {
  const part = (type: string) => draft?.components?.find((c) => c.type === type)
  const header = part("HEADER")
  const footer = part("FOOTER")
  return {
    name: draft?.name ?? "",
    category: draft?.category || "UTILITY",
    language: draft?.language || "en_US",
    header: header ? (header.text ?? "") : null,
    headerExample: header?.example?.header_text?.[0] ?? "",
    body: part("BODY")?.text ?? "",
    bodyExamples: exampleValues(part("BODY")),
    footer: footer ? (footer.text ?? "") : null,
    buttons: (part("BUTTONS")?.buttons ?? []).map((b) => ({
      type: b.type as ButtonDraft["type"],
      text: b.text || "",
      url: b.url || "",
      urlExample: b.example?.[0] || "",
      phoneNumber: b.phone_number || "",
    })),
  }
}

interface EditorProps {
  /** The template being changed. Its name and language are fixed at Meta. */
  editing?: WhatsappTemplate
  /** A text to begin with: a common one, or the AI's. */
  draft?: TemplateDraft
  /** Which handing over of `draft` this is. */
  draftNo?: number
  back: string
  backLabel: string
  /** Above the form: ways to start, or where this leads. */
  intro?: ReactNode
  /** It went to Meta. */
  onDone: (name: string, language: string) => void
}

export function TemplateEditor(props: EditorProps) {
  const { wabaId } = useTemplates()
  const [discarded, setDiscarded] = useState(0)
  return (
    <Editor
      key={`${wabaId} ${discarded}`}
      {...props}
      {...(discarded > 0 && { draft: undefined, draftNo: undefined })}
      onDiscarded={() => setDiscarded((n) => n + 1)}
    />
  )
}

/**
 * Writes a template, or changes one: the message as it will look on top, its
 * parts below. Keeps its own copy, so a list refreshed behind it never touches
 * what is being typed, and saves it in this browser until it is submitted.
 */
function Editor({
  editing,
  draft,
  draftNo,
  back,
  backLabel,
  intro,
  onDone,
  onDiscarded,
}: EditorProps & { onDiscarded: () => void }) {
  const { accountId, wabaId, askForAccess } = useTemplates()
  const base = formOf(editing)
  const kept = useFormDraft(templateDraftId(wabaId, editing && templateKey(editing)), base, draftNo ? String(draftNo) : "")
  const [start] = useState(() => {
    const given = kept.saved ?? (draft ? formOf(draft) : base)
    // Fixed at Meta, whatever the text came with.
    return editing ? { ...given, name: base.name, language: base.language } : given
  })
  const [submitting, setSubmitting] = useState(false)

  const [templateName, setTemplateName] = useState(start.name)
  const [templateCategory, setTemplateCategory] = useState(start.category)
  const [templateLanguage, setTemplateLanguage] = useState(start.language)

  const [headerEnabled, setHeaderEnabled] = useState(start.header !== null)
  const [headerText, setHeaderText] = useState(start.header ?? "")
  const [headerExample, setHeaderExample] = useState(start.headerExample)

  const [templateBody, setTemplateBody] = useState(start.body)
  const [bodyExamples, setBodyExamples] = useState(start.bodyExamples)

  const [footerEnabled, setFooterEnabled] = useState(start.footer !== null)
  const [footerText, setFooterText] = useState(start.footer ?? "")

  const [buttons, setButtons] = useState<ButtonDraft[]>(start.buttons)

  const form: TemplateForm = {
    name: templateName,
    category: templateCategory,
    language: templateLanguage,
    header: headerEnabled ? headerText : null,
    headerExample,
    body: templateBody,
    bodyExamples,
    footer: footerEnabled ? footerText : null,
    buttons,
  }
  useKeepForm(kept, form)

  const headerTokens = headerEnabled ? extractTokens(headerText) : []
  const bodyTokens = extractTokens(templateBody)
  const bodyTokensOrdered = isPositional(bodyTokens)
    ? [...bodyTokens].sort((a, b) => Number(a) - Number(b))
    : bodyTokens

  const addButton = () => {
    if (buttons.length >= 3) {
      toast.error("Max 3 buttons per template")
      return
    }
    setButtons([...buttons, { type: "QUICK_REPLY", text: "" }])
  }

  const updateButton = (index: number, patch: Partial<ButtonDraft>) => {
    setButtons(buttons.map((b, i) => (i === index ? { ...b, ...patch } : b)))
  }

  const removeButton = (index: number) => {
    setButtons(buttons.filter((_, i) => i !== index))
  }

  // Builds the Meta components[] + parameter_format payload, or throws with a user-facing message
  const buildComponents = (): { components: TemplateComponent[]; parameter_format?: "POSITIONAL" | "NAMED" } => {
    if (templateCategory === "AUTHENTICATION") {
      throw new Error(
        "Authentication templates use a fixed structure Meta generates itself. This form doesn't build them. Create OTP templates in Meta Business Manager instead."
      )
    }

    const components: TemplateComponent[] = []

    if (headerEnabled) {
      if (!headerText) throw new Error("Header text is required when the header is enabled")
      if (headerTokens.length > 1) throw new Error("Header supports only one variable")
      const headerComponent: TemplateComponent = { type: "HEADER", format: "TEXT", text: headerText }
      if (headerTokens.length === 1) {
        // Meta's header only supports a single POSITIONAL variable, and it must be {{1}}.
        if (headerTokens[0] !== "1") throw new Error("Header variable must be {{1}}. Meta doesn't support named or other-numbered header variables")
        if (!headerExample) throw new Error("Provide an example value for the header variable")
        headerComponent.example = { header_text: [headerExample] }
      }
      components.push(headerComponent)
    }

    if (!templateBody) throw new Error("Body text is required")
    const bodyComponent: TemplateComponent = { type: "BODY", text: templateBody }
    // Meta only accepts parameter_format for NAMED params — POSITIONAL is the
    // implicit default and sending it explicitly gets the create rejected.
    let parameterFormat: "POSITIONAL" | "NAMED" | undefined
    if (bodyTokens.length > 0) {
      const named = !isPositional(bodyTokens)
      if (named) parameterFormat = "NAMED"
      if (!named && bodyTokensOrdered.some((tok, i) => Number(tok) !== i + 1)) {
        throw new Error("Positional variables must run sequentially from {{1}} with no gaps (e.g. {{1}}, {{2}}, {{3}})")
      }
      if (bodyTokensOrdered.some((tok) => !bodyExamples[tok])) {
        throw new Error("Provide example values for all body variables")
      }
      bodyComponent.example = named
        ? { body_text_named_params: bodyTokensOrdered.map((tok) => ({ param_name: tok, example: bodyExamples[tok] })) }
        : { body_text: [bodyTokensOrdered.map((tok) => bodyExamples[tok])] }
    }
    components.push(bodyComponent)

    if (footerEnabled) {
      if (!footerText) throw new Error("Footer text is required when the footer is enabled")
      components.push({ type: "FOOTER", text: footerText })
    }

    if (buttons.length > 0) {
      const builtButtons = buttons.map((b) => {
        if (!b.text) throw new Error("All buttons need button text")
        if (b.type === "QUICK_REPLY") return { type: "QUICK_REPLY", text: b.text }
        if (b.type === "URL") {
          if (!b.url) throw new Error("URL buttons need a URL")
          const btn: TemplateButton = { type: "URL", text: b.text, url: b.url }
          if (extractTokens(b.url).length > 0) {
            if (!b.urlExample) throw new Error("Provide an example URL for the dynamic button URL")
            btn.example = [b.urlExample]
          }
          return btn
        }
        if (!b.phoneNumber) throw new Error("Phone number buttons need a phone number")
        return { type: "PHONE_NUMBER", text: b.text, phone_number: b.phoneNumber }
      })
      components.push({ type: "BUTTONS", buttons: builtButtons })
    }

    return { components, parameter_format: parameterFormat }
  }

  const submit = async () => {
    if (!templateName) {
      toast.error("Template name is required")
      return
    }
    let payload: ReturnType<typeof buildComponents>
    try {
      payload = buildComponents()
    } catch (err) {
      toast.error(getErrorMessage(err))
      return
    }
    const parts = {
      category: templateCategory,
      components: payload.components,
      ...(payload.parameter_format ? { parameter_format: payload.parameter_format } : {}),
    }

    setSubmitting(true)
    try {
      if (editing) {
        await updateWhatsappTemplate(editing.id ?? "", { accountId, ...parts })
        toast.success("Template updated and resubmitted for review")
      } else {
        await createWhatsappTemplate({ accountId, wabaId, template: { name: templateName, language: templateLanguage, ...parts } })
        toast.success("Template submitted for review")
      }
      kept.forget(form)
      onDone(templateName, templateLanguage)
    } catch (err) {
      // Only now: once it is saved, the button stays off until the next page is there.
      setSubmitting(false)
      if (err instanceof ApiError && err.metaCode === 100) askForAccess(() => void submit())
      else toast.error(getErrorMessage(err) || "Failed to save template")
    }
  }

  return (
    <DetailPane
      header={
        <DetailHeader
          back={back}
          backLabel={backLabel}
          title={editing ? `Edit ${editing.name}` : "New template"}
          line="Meta reviews it, usually in minutes"
          actions={
            <Button className="h-11 shrink-0 sm:h-10" onClick={() => void submit()} disabled={submitting}>
              {submitting && <Loader2 className="animate-spin" />}
              {submitting ? "Submitting…" : editing ? "Save changes" : "Submit"}
            </Button>
          }
        />
      }
    >
      {kept.saved && (
        <DraftNote
          outdated={!!editing && kept.outdated}
          onDiscard={() => {
            kept.discard()
            onDiscarded()
          }}
        />
      )}
      {intro}
      {/* As the customer gets it, with the examples in place. */}
      <section aria-label="Preview" className="chat-thread-ground px-4 py-5 sm:px-6">
        <div className="mx-auto flex max-w-3xl justify-end pr-2">
          <TemplateBubble
            components={[
              ...(headerEnabled ? [{ type: "HEADER", format: "TEXT", text: headerText, ...mediaOf((draft ?? editing)?.components?.find((c) => c.type === "HEADER"), headerText) }] : []),
              { type: "BODY", text: templateBody },
              ...(footerEnabled ? [{ type: "FOOTER", text: footerText }] : []),
              ...(buttons.length > 0 ? [{ type: "BUTTONS", buttons: buttons.map((b) => ({ type: b.type, text: b.text || "Button" })) }] : []),
            ]}
            headerValues={headerTokens[0] ? { [headerTokens[0]]: headerExample } : {}}
            bodyValues={bodyExamples}
            missing="Your message shows here as you write it."
          />
        </div>
      </section>

      <DetailSection title="What it is">
        <div className="space-y-5">
        <div className="grid gap-2">
          <Label htmlFor="template-name">Name</Label>
          <Input
            id="template-name"
            value={templateName}
            disabled={!!editing}
            onChange={(e) =>
              setTemplateName(
                e.target.value
                  .toLowerCase()
                  .replace(/\s+/g, "_")
                  .replace(/[^a-z0-9_]/g, "")
              )
            }
            placeholder="order_confirmation"
          />
          <p className="text-xs text-muted-foreground">Lowercase letters, numbers, and underscores only.</p>
        </div>
          <div className="grid items-start gap-5 sm:grid-cols-2">
          <div className="grid gap-2">
            <Label htmlFor="template-category">
              Category
              <Explain term="template-category" />
            </Label>
            <Select value={templateCategory} onValueChange={setTemplateCategory}>
              <SelectTrigger id="template-category">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="UTILITY">Utility</SelectItem>
                <SelectItem value="MARKETING">Marketing</SelectItem>
                <SelectItem value="AUTHENTICATION">Authentication</SelectItem>
              </SelectContent>
            </Select>
            {templateCategory === "AUTHENTICATION" && (
              <p className="text-xs text-destructive">
                Not supported here. Meta generates authentication (OTP) templates from a fixed structure. Create these in Meta Business Manager instead.
              </p>
            )}
          </div>
          <div className="grid gap-2">
            <Label htmlFor="template-language">Language</Label>
            <Input
              id="template-language"
              value={templateLanguage}
              disabled={!!editing}
              onChange={(e) => setTemplateLanguage(e.target.value)}
              placeholder="en_US"
            />
          </div>
          </div>
        </div>
      </DetailSection>

      <DetailSection title="Message">
        <div className="space-y-5">
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <Checkbox
              id="header-enabled"
              checked={headerEnabled}
              onCheckedChange={(v) => setHeaderEnabled(!!v)}
            />
            <Label htmlFor="header-enabled">Add header</Label>
          </div>
          {headerEnabled && (
            <>
              <Input
                value={headerText}
                onChange={(e) => setHeaderText(e.target.value)}
                placeholder="Header text (optional {{1}} variable)"
              />
              {headerTokens.length === 1 && (
                <Input
                  value={headerExample}
                  onChange={(e) => setHeaderExample(e.target.value)}
                  placeholder={`Example value for header {{${headerTokens[0]}}}`}
                />
              )}
            </>
          )}
        </div>
        <div className="grid gap-2">
          <Label htmlFor="template-body">Body</Label>
          <Textarea
            id="template-body"
            value={templateBody}
            onChange={(e) => setTemplateBody(e.target.value)}
            placeholder="Hi {{1}}, your order is confirmed."
          />
          {bodyTokensOrdered.length > 0 && (
            <div className="space-y-2 pt-1">
              <p className="text-xs text-muted-foreground">
                Example values (required by Meta for review):
              </p>
              {bodyTokensOrdered.map((tok) => (
                <Input
                  key={tok}
                  value={bodyExamples[tok] || ""}
                  onChange={(e) => setBodyExamples({ ...bodyExamples, [tok]: e.target.value })}
                  placeholder={`Example for {{${tok}}}`}
                />
              ))}
            </div>
          )}
        </div>
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <Checkbox
              id="footer-enabled"
              checked={footerEnabled}
              onCheckedChange={(v) => setFooterEnabled(!!v)}
            />
            <Label htmlFor="footer-enabled">Add footer</Label>
          </div>
          {footerEnabled && (
            <Input
              value={footerText}
              onChange={(e) => setFooterText(e.target.value)}
              placeholder="Footer text (static, no variables)"
            />
          )}
        </div>
        </div>
      </DetailSection>

      <DetailSection
        title={`Buttons (${buttons.length}/3)`}
        aside={
          <Button variant="outline" className="h-11 shrink-0 sm:h-10" onClick={addButton} disabled={buttons.length >= 3}>
            <Plus /> Add button
          </Button>
        }
      >
        {buttons.length === 0 ? (
          <p className="text-sm text-muted-foreground">None. A button can send a quick reply, open a page or start a call.</p>
        ) : (
          <div className="space-y-3">
          {buttons.map((b, i) => (
            <div key={i} className="space-y-2 rounded-md border p-3">
              <div className="flex items-center gap-2">
                <Select
                  value={b.type}
                  onValueChange={(v) => updateButton(i, { type: v as ButtonDraft["type"] })}
                >
                  <SelectTrigger className="w-32 sm:w-40" aria-label={`What button ${i + 1} does`}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="QUICK_REPLY">Quick Reply</SelectItem>
                    <SelectItem value="URL">URL</SelectItem>
                    <SelectItem value="PHONE_NUMBER">Phone Number</SelectItem>
                  </SelectContent>
                </Select>
                <Input
                  value={b.text}
                  onChange={(e) => updateButton(i, { text: e.target.value })}
                  placeholder="Button text"
                  aria-label={`Text on button ${i + 1}`}
                  className="min-w-0 flex-1"
                />
                <Button variant="ghost" size="icon" className="shrink-0" aria-label={`Remove button ${i + 1}`} onClick={() => removeButton(i)}>
                  <X className="h-4 w-4" />
                </Button>
              </div>
              {b.type === "URL" && (
                <>
                  <Input
                    value={b.url || ""}
                    onChange={(e) => updateButton(i, { url: e.target.value })}
                    placeholder="https://example.com/{{1}} (optional variable)"
                  />
                  {extractTokens(b.url || "").length > 0 && (
                    <Input
                      value={b.urlExample || ""}
                      onChange={(e) => updateButton(i, { urlExample: e.target.value })}
                      placeholder="Example full URL"
                    />
                  )}
                </>
              )}
              {b.type === "PHONE_NUMBER" && (
                <Input
                  value={b.phoneNumber || ""}
                  onChange={(e) => updateButton(i, { phoneNumber: e.target.value })}
                  placeholder="+15556613879"
                />
              )}
            </div>
          ))}
          </div>
        )}
      </DetailSection>
    </DetailPane>
  )
}

/** A photo, video or file header keeps showing as one until words replace it. */
function mediaOf(header: TemplateComponent | undefined, text: string) {
  return header?.format && header.format !== "TEXT" && !text ? { format: header.format } : {}
}
