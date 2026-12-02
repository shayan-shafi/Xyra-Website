"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, ImagePlus, X } from "lucide-react";
import { parseGallery, serializeGallery, type GalleryImage } from "@/lib/growthEmailTemplates";
import { Button, InfoTip, Notice, buttonClass, cx } from "../../_ui";
import { inputCls } from "./ui";

// Composer inputs: a textarea that grows, and the single / multi image fields.
// Uploads go to a PUBLIC bucket, so a picked or dropped file is never sent
// until you confirm it (file name + size shown); pasting a URL needs no upload.

const UPLOAD_URL = "/admin/growth/email/upload-image";
const ACCEPT = "image/png,image/jpeg,image/webp,image/gif";
const IMAGE_RULES = "PNG, JPG, WEBP or GIF up to 5 MB. Emails can only show images at a public https:// URL, never a file on your computer.";

/** A textarea that grows with what you write, so a long update stays readable. */
export function AutoTextarea({
  id,
  value,
  onChange,
  placeholder,
  minRows = 3,
  className,
  disabled,
}: {
  id?: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  minRows?: number;
  className?: string;
  disabled?: boolean;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight + 2}px`;
  }, [value]);
  return (
    <textarea
      id={id}
      ref={ref}
      rows={minRows}
      disabled={disabled}
      className={cx(inputCls, "resize-none overflow-hidden leading-relaxed", className)}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
    />
  );
}

function fmtBytes(n: number): string {
  return n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;
}

/** Drop zone + file picker that stages a file and asks before uploading it publicly. */
function Uploader({ ready, onUploaded, multi }: { ready: boolean; onUploaded: (url: string) => void; multi?: boolean }) {
  const [pending, setPending] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [drag, setDrag] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (pending) cancelRef.current?.focus();
  }, [pending]);

  const upload = useCallback(async () => {
    if (!pending) return;
    setErr(null);
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", pending);
      const res = await fetch(UPLOAD_URL, { method: "POST", body: fd });
      const json = await res.json();
      if (res.ok && json.url) {
        onUploaded(json.url);
        setPending(null);
      } else setErr(json.error ?? `Upload failed (${res.status})`);
    } catch (e) {
      setErr(String(e));
    } finally {
      setUploading(false);
    }
  }, [pending, onUploaded]);

  if (!ready) {
    return (
      <Notice tone="warn" more={<>Create a public Supabase Storage bucket named <code className="font-mono">email-assets</code> (see <code className="font-mono">supabase/setup.sql §10</code>).</>}>
        Image upload isn&apos;t set up: paste a public https:// image URL instead
      </Notice>
    );
  }

  return (
    <div>
      {pending ? (
        <div
          role="group"
          aria-label="Confirm upload"
          onKeyDown={(e) => {
            if (e.key === "Escape") setPending(null);
          }}
          className="flex flex-wrap items-center gap-2 rounded-md border border-ui-line-strong bg-ui-sunken px-2.5 py-1.5"
        >
          <span className="min-w-0 flex-1 truncate text-[13px] text-ui-fg">
            Upload <span className="font-medium">{pending.name}</span> <span className="text-ui-muted">({fmtBytes(pending.size)})</span> to public storage?
          </span>
          <Button variant="primary" size="sm" onClick={upload} disabled={uploading}>
            {uploading ? "Uploading…" : "Upload"}
          </Button>
          <button ref={cancelRef} type="button" className={buttonClass("ghost", "sm")} onClick={() => setPending(null)} disabled={uploading}>
            Cancel
          </button>
        </div>
      ) : (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDrag(true);
          }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDrag(false);
            const f = e.dataTransfer.files?.[0];
            if (f) setPending(f);
          }}
          className={cx(
            "flex flex-wrap items-center gap-2 rounded-md border border-dashed px-3 py-2.5 transition-colors",
            drag ? "border-ui-accent bg-ui-accent/5" : "border-ui-line-strong",
          )}
        >
          <ImagePlus size={16} className="text-ui-muted" aria-hidden="true" />
          <span className="text-[13px] text-ui-fg-2">Drop an image{multi ? " (one at a time)" : ""} or</span>
          <button type="button" className={buttonClass("secondary", "sm")} onClick={() => inputRef.current?.click()}>
            Choose file
          </button>
          <input
            ref={inputRef}
            type="file"
            accept={ACCEPT}
            className="sr-only"
            tabIndex={-1}
            aria-hidden="true"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) setPending(f);
              if (inputRef.current) inputRef.current.value = "";
            }}
          />
          <InfoTip label="Image rules">{IMAGE_RULES}</InfoTip>
        </div>
      )}
      {err && <p className="mt-1 text-[12px] text-ui-bad" role="alert">{err}</p>}
    </div>
  );
}

/** One image: upload or paste a URL; thumbnail preview. */
export function ImageField({ id, value, onChange, ready }: { id?: string; value: string; onChange: (url: string) => void; ready: boolean }) {
  return (
    <div className="flex flex-col gap-2">
      <Uploader ready={ready} onUploaded={onChange} />
      <div className="flex items-center gap-2">
        <input id={id} className={inputCls} value={value} onChange={(e) => onChange(e.target.value)} placeholder="https://… public image URL" />
        {value && (
          <Button size="sm" variant="ghost" onClick={() => onChange("")} aria-label="Remove image">
            <X size={14} aria-hidden="true" />
          </Button>
        )}
      </div>
      {value && /^https?:\/\//.test(value) && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={value} alt="Chosen image preview" className="max-h-28 w-fit rounded-md border border-ui-line" />
      )}
    </div>
  );
}

/**
 * Ordered list of images, each with optional alt text + caption, reorderable.
 * Serialises to one JSON string in the template values, so it persists through
 * saved drafts with no schema change.
 */
export function ImageGalleryField({ id, value, onChange, ready }: { id?: string; value: string; onChange: (v: string) => void; ready: boolean }) {
  const images = useMemo(() => parseGallery(value), [value]);
  const [manualUrl, setManualUrl] = useState("");
  const [err, setErr] = useState<string | null>(null);

  // Always re-parse from the latest `value` so concurrent edits never clobber.
  const commit = useCallback((next: GalleryImage[]) => onChange(serializeGallery(next)), [onChange]);
  const append = useCallback((img: GalleryImage) => onChange(serializeGallery([...parseGallery(value), img])), [onChange, value]);
  const move = (i: number, dir: -1 | 1) => {
    const arr = parseGallery(value);
    const j = i + dir;
    if (j < 0 || j >= arr.length) return;
    [arr[i], arr[j]] = [arr[j], arr[i]];
    commit(arr);
  };
  const removeAt = (i: number) => {
    const arr = parseGallery(value);
    arr.splice(i, 1);
    commit(arr);
  };
  const patch = (i: number, p: Partial<GalleryImage>) => {
    const arr = parseGallery(value);
    if (!arr[i]) return;
    arr[i] = { ...arr[i], ...p };
    commit(arr);
  };
  const addManual = () => {
    const u = manualUrl.trim();
    if (!/^https?:\/\//i.test(u)) {
      setErr("Enter a public image URL starting with https://");
      return;
    }
    setErr(null);
    append({ url: u, alt: "", caption: "" });
    setManualUrl("");
  };

  return (
    <div className="flex flex-col gap-2">
      <Uploader ready={ready} multi onUploaded={(url) => append({ url, alt: "", caption: "" })} />
      <div className="flex gap-2">
        <input
          id={id}
          className={inputCls}
          value={manualUrl}
          onChange={(e) => setManualUrl(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              addManual();
            }
          }}
          placeholder="https://… public image URL"
        />
        <Button size="md" onClick={addManual}>
          Add
        </Button>
      </div>
      {err && <p className="text-[12px] text-ui-bad" role="alert">{err}</p>}

      {images.length > 0 && (
        <ul className="flex flex-col gap-2" aria-label="Images in this email">
          {images.map((img, i) => (
            <li key={`${img.url}-${i}`} className="flex gap-2.5 rounded-md border border-ui-line p-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={img.url} alt={img.alt || `Image ${i + 1}`} className="h-14 w-14 shrink-0 rounded border border-ui-line object-cover" />
              <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                <input className={inputCls} value={img.alt} onChange={(e) => patch(i, { alt: e.target.value })} placeholder="Alt text (optional)" aria-label={`Alt text for image ${i + 1}`} />
                <input className={inputCls} value={img.caption} onChange={(e) => patch(i, { caption: e.target.value })} placeholder="Caption (optional)" aria-label={`Caption for image ${i + 1}`} />
              </div>
              <div className="flex shrink-0 flex-col items-center gap-0.5">
                <button type="button" onClick={() => move(i, -1)} disabled={i === 0} className={buttonClass("ghost", "sm", "px-1.5")} aria-label={`Move image ${i + 1} up`}>
                  <ArrowUp size={14} aria-hidden="true" />
                </button>
                <button type="button" onClick={() => move(i, 1)} disabled={i === images.length - 1} className={buttonClass("ghost", "sm", "px-1.5")} aria-label={`Move image ${i + 1} down`}>
                  <ArrowDown size={14} aria-hidden="true" />
                </button>
                <button type="button" onClick={() => removeAt(i)} className={buttonClass("ghost", "sm", "px-1.5 text-ui-bad")} aria-label={`Remove image ${i + 1}`}>
                  <X size={14} aria-hidden="true" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {images.length >= 2 && <p className="text-[12px] text-ui-muted">Two sit side by side (stacked on phones); three or more stack.</p>}
    </div>
  );
}
