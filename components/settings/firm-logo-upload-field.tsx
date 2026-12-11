"use client"

import { useEffect, useRef, useState } from "react"
import { Image as ImageIcon, Loader2, Trash2, Upload } from "lucide-react"
import {
  FIRM_LOGO_ALLOWED_MIMES,
  FIRM_LOGO_CHANGED_EVENT,
  FIRM_LOGO_REMOVE_COPY,
  checkFirmLogoFile,
  isAllowedFirmLogoUrl,
  isFirmLogoUploadClientEnabled,
} from "@/lib/firm-logo"

export interface FirmLogoUploadFieldProps {
  variant?: "legacy" | "studio" | "details"
}

function notifyFirmLogoChanged() {
  try {
    if (typeof window !== "undefined" && typeof window.dispatchEvent === "function") {
      window.dispatchEvent(new Event(FIRM_LOGO_CHANGED_EVENT))
    }
  } catch {
    // Non-DOM test environment.
  }
}

/**
 * Shared profile firm-logo upload/preview/replace/remove control (Card 4C).
 * Mounted only when `NEXT_PUBLIC_STUDIO_FIRM_LOGO_UPLOAD_ENABLED === "true"`.
 * Accepts PNG or JPEG up to 2 MiB; never renders a placeholder logo when absent.
 */
export function FirmLogoUploadField({ variant = "legacy" }: FirmLogoUploadFieldProps) {
  const enabled = isFirmLogoUploadClientEnabled()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [firmLogoUrl, setFirmLogoUrl] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState<"upload" | "remove" | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => {
    if (!enabled) return
    let active = true
    const controller = new AbortController()
    setLoading(true)
    fetch("/api/profile/firm-logo", { cache: "no-store", signal: controller.signal })
      .then(async (res) => {
        if (!active) return
        if (!res.ok) {
          setFirmLogoUrl(null)
          return
        }
        const data = await res.json().catch(() => ({}))
        const url =
          typeof data?.firmLogoUrl === "string" && isAllowedFirmLogoUrl(data.firmLogoUrl)
            ? data.firmLogoUrl
            : null
        setFirmLogoUrl(url)
      })
      .catch(() => {
        if (active) setFirmLogoUrl(null)
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
      controller.abort()
    }
  }, [enabled])

  if (!enabled) return null

  async function handleFileSelected(file?: File) {
    if (!file || busy) return
    setError(null)
    setNotice(null)

    const precheck = checkFirmLogoFile(file)
    if (!precheck.ok) {
      setError(precheck.error)
      return
    }

    setBusy("upload")
    try {
      const formData = new FormData()
      formData.append("file", file)
      const res = await fetch("/api/profile/firm-logo", {
        method: "POST",
        body: formData,
      })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) {
        setError(
          typeof body?.error === "string" && body.error.trim()
            ? body.error
            : "Your firm logo could not be uploaded. Try again."
        )
        return
      }
      const nextUrl =
        typeof body?.firmLogoUrl === "string" && isAllowedFirmLogoUrl(body.firmLogoUrl)
          ? body.firmLogoUrl
          : null
      if (!nextUrl) {
        setError("The uploaded logo URL could not be verified. Please try again.")
        return
      }
      setFirmLogoUrl(nextUrl)
      setNotice("Firm logo saved. New decks will use this logo by default.")
      notifyFirmLogoChanged()
    } catch {
      setError("Network error while uploading your firm logo. Please try again.")
    } finally {
      setBusy(null)
    }
  }

  async function handleRemove() {
    if (busy || !firmLogoUrl) return
    setError(null)
    setNotice(null)
    setBusy("remove")
    try {
      const res = await fetch("/api/profile/firm-logo", { method: "DELETE" })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) {
        setError(
          typeof body?.error === "string" && body.error.trim()
            ? body.error
            : "Your firm logo could not be removed. Try again."
        )
        return
      }
      setFirmLogoUrl(null)
      setNotice(FIRM_LOGO_REMOVE_COPY)
      notifyFirmLogoChanged()
    } catch {
      setError("Network error while removing your firm logo. Please try again.")
    } finally {
      setBusy(null)
    }
  }

  const isBusy = busy !== null

  return (
    <div
      data-studio-firm-logo-field="true"
      data-studio-firm-logo-variant={variant}
      className={variant === "details" ? "sp-field" : "space-y-3"}
      aria-busy={isBusy}
    >
      <div className="space-y-1">
        <span className="text-sm font-medium flex items-center gap-2">
          <ImageIcon className="h-4 w-4" aria-hidden="true" />
          Firm logo
        </span>
        <p className="text-xs text-muted-foreground">
          Default logo for new decks. PNG or JPEG only · up to 2 MB.
        </p>
      </div>

      {loading ? (
        <p className="text-xs text-muted-foreground" role="status">
          Loading firm logo…
        </p>
      ) : firmLogoUrl ? (
        <div
          data-studio-firm-logo-preview="true"
          className="flex items-center gap-4 rounded-md border p-3"
        >
          <div className="flex h-12 w-24 items-center justify-center overflow-hidden rounded border bg-white p-1">
            <img
              src={firmLogoUrl}
              alt="Firm logo preview"
              className="max-h-full max-w-full object-contain"
              referrerPolicy="no-referrer"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center gap-2">
              <button
                type="button"
                data-studio-firm-logo-upload="true"
                onClick={() => fileInputRef.current?.click()}
                disabled={isBusy}
                className="inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium disabled:opacity-50"
              >
                {busy === "upload" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {busy === "upload" ? "Uploading…" : "Replace logo"}
              </button>
              <button
                type="button"
                data-studio-firm-logo-remove="true"
                onClick={() => void handleRemove()}
                disabled={isBusy}
                className="inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium text-red-600 disabled:opacity-50"
              >
                {busy === "remove" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {busy === "remove" ? "Removing…" : "Remove logo"}
              </button>
            </div>
            <small data-studio-firm-logo-remove-note="true" className="text-xs text-muted-foreground">
              {FIRM_LOGO_REMOVE_COPY}
            </small>
          </div>
        </div>
      ) : (
        <div className="flex items-center gap-3">
          <button
            type="button"
            data-studio-firm-logo-upload="true"
            onClick={() => fileInputRef.current?.click()}
            disabled={isBusy}
            className="inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium disabled:opacity-50"
          >
            {busy === "upload" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {busy === "upload" ? "Uploading…" : "Upload firm logo"}
          </button>
          <span className="text-xs text-muted-foreground">No firm logo set.</span>
        </div>
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept={FIRM_LOGO_ALLOWED_MIMES.join(",")}
        className="hidden"
        aria-label="Upload firm logo"
        disabled={isBusy}
        onChange={(event) => {
          void handleFileSelected(event.target.files?.[0])
          event.target.value = ""
        }}
      />

      {error && (
        <p data-studio-firm-logo-error="true" role="alert" className="text-xs text-red-600">
          {error}
        </p>
      )}
      {notice && (
        <p data-studio-firm-logo-status="true" role="status" className="text-xs text-muted-foreground">
          {notice}
        </p>
      )}
    </div>
  )
}
