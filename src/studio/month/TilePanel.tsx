/**
 * The panel of a selected tile, at the right of the grid: what the client said about the post,
 * one-tap answers to "something came out wrong", a box to change the picture in words, the post's
 * words edited in place, and two buttons. Everything else the studio can do to a post stays one
 * link away ("More tools").
 */
import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { Orb } from "@/components/Orb";
import type { Approval } from "@shared/config";
import { shortDate } from "@shared/occasions";
import { isMediaPost, type Post } from "@shared/posts";
import type { PostFlag } from "@shared/qa";
import type { Task } from "@shared/types";
import { cardComments } from "../ClientChangesDialog";
import { isRtl, WRONG_CHIPS, type WrongKind } from "./request";

/** A fix under way on a post: the picture it replaces, and where it is. */
export interface FixState {
  /** The picture before the fix (what Undo brings back). */
  prev: string | null;
  phase: "asking" | "making" | "done";
  /** "Remembered for {Client}: {rule}" when the fault became a rule. */
  rule?: string;
  /** The picture came back unchanged: the change could not be made. */
  same?: boolean;
}

export interface TilePanelProps {
  post: Post;
  /** A carousel's slide count, when the tile is one. */
  slides?: number;
  /** The post's finished picture, if any; and whether a picture is being made for it now. */
  task: Task | null;
  making: boolean;
  failed: string | null;
  approval: Approval | undefined;
  /** The hard faults the review found on the picture. */
  flags: PostFlag[];
  clientName: string;
  fix: FixState | undefined;
  /** "Change the picture" words typed and not sent yet. */
  editText: string;
  onEditText: (t: string) => void;
  onWrong: (kind: WrongKind) => void;
  /** True when the change was started; false keeps the words. */
  onChange: (words: string) => Promise<boolean>;
  onUndo: () => void;
  onSave: (patch: Partial<Post>) => Promise<boolean>;
  onNewVersion: () => void;
  onDownload: () => Promise<void>;
  onMore: () => void;
  onClose: () => void;
}

export default function TilePanel(p: TilePanelProps) {
  const { post, task } = p;
  const comments = cardComments(post, p.approval);
  const noPicture = !task;
  const working = p.making || p.fix?.phase === "asking" || p.fix?.phase === "making";
  /** The client's own picture or clip: it is edited with its own tools, never made again here. */
  const own = isMediaPost(post);
  const OWN = "This is the client's own picture: edit it under More tools";
  const closedWhy = own ? OWN : noPicture ? (p.making ? "Wait: this picture is being made" : "This post has no picture yet: make it first") : working ? "Wait: this picture is being changed" : "";
  const [sending, setSending] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const change = async () => {
    const words = p.editText.trim();
    if (!words || sending || closedWhy) return;
    setSending(true);
    try {
      await p.onChange(words);
    } finally {
      setSending(false);
    }
  };
  return (
    <aside className="m-panel" aria-label={`Post ${post.index}`} data-post={post.index}>
      <header className="m-panel-head">
        <div>
          <h2>
            Post {post.index}
            {post.date ? ` · ${shortDate(post.date)}` : ""}
          </h2>
          <p dir="auto" className={isRtl(post.title) ? "ar" : ""}>
            {post.title}
            {p.slides ? ` · carousel, ${p.slides} slides` : ""}
          </p>
        </div>
        <button type="button" className="m-x" onClick={p.onClose} aria-label="Close the panel" title="Close (Esc)">
          <X size={16} />
        </button>
      </header>

      {comments && (
        <section className={`m-comment ${comments.done ? "done" : ""}`}>
          <span className="m-label">{comments.done ? "Client comment · done" : "Client comment"}</span>
          {comments.items.map((c, i) => (
            <p key={i} dir="auto" className={isRtl(c.note) ? "ar" : ""}>
              {c.note}
              {c.by ? <small> · {c.by}</small> : null}
            </p>
          ))}
        </section>
      )}
      {!comments && p.approval?.status === "approved" && (
        <p className="m-approved">
          <span className="m-mark ok inline">✓</span> Approved by the client{p.approval.by ? ` · ${p.approval.by}` : ""}
        </p>
      )}
      {p.flags.length > 0 && (
        <section className="m-comment">
          <span className="m-label">The check found</span>
          {p.flags.slice(0, 3).map((f, i) => (
            <p key={i}>{f.text}</p>
          ))}
        </section>
      )}
      {p.failed && !p.making && (
        <section className="m-comment">
          <span className="m-label">Not made</span>
          <p>This picture was not made. Press New version to try again.</p>
        </section>
      )}

      <section className="m-wrong" aria-label="What's wrong?">
        <span className="m-label">What&apos;s wrong?</span>
        <div className="m-wrong-chips">
          {WRONG_CHIPS.map((c) => (
            <button key={c.kind} type="button" className="m-chip" data-kind={c.kind} disabled={!!closedWhy} title={closedWhy || `Fix it: ${c.label.toLowerCase()}. The current picture is kept.`} onClick={() => p.onWrong(c.kind)}>
              {c.label}
            </button>
          ))}
        </div>
        {p.fix && (
          <p className="m-fix" role="status">
            {p.fix.phase === "done" && p.fix.same ? (
              "The picture could not be changed. Try again, or say it in other words."
            ) : p.fix.phase === "done" ? (
              <>
                Changed.
                {p.fix.prev && (
                  <button type="button" className="m-link" onClick={p.onUndo} title="Bring the previous picture back">
                    Undo
                  </button>
                )}
              </>
            ) : (
              <>
                <Orb size={13} status={null} /> Fixing… the current picture is kept
              </>
            )}
          </p>
        )}
        {p.fix?.rule && <p className="m-remember">Remembered for {p.clientName}: {p.fix.rule}</p>}
      </section>

      <section className="m-edit">
        <label className="m-label" htmlFor={`m-change-${post.index}`}>
          Change the picture
        </label>
        <textarea
          id={`m-change-${post.index}`}
          rows={2}
          dir="auto"
          className={isRtl(p.editText) ? "ar" : ""}
          value={p.editText}
          placeholder="Bigger cup, calmer colour…"
          disabled={!!closedWhy && !p.editText}
          title={closedWhy || "Say what to change, then press Enter"}
          onChange={(e) => p.onEditText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void change();
            }
          }}
        />
        {sending && (
          <span className="m-field-state">
            <Orb size={12} status={null} /> Sending
          </span>
        )}
      </section>

      <WordsField key={`h-${post.index}`} label="Headline" value={post.headline ?? ""} placeholder="The words on the picture" onSave={(v) => p.onSave({ headline: v || undefined })} />
      <WordsField key={`c-${post.index}`} label="Caption" value={post.caption ?? ""} placeholder="The caption under the post" multiline onSave={(v) => p.onSave({ caption: v })} />
      <WordsField key={`t-${post.index}`} label="Hashtags" value={post.hashtags ?? ""} placeholder="#…" onSave={(v) => p.onSave({ hashtags: v })} />

      <div className="m-row">
        <button type="button" className="m-btn" onClick={p.onNewVersion} disabled={working || own} title={own ? OWN : working ? "Wait: this picture is being made" : noPicture ? "Make this post's picture" : "Make another version; the current picture stays under Versions"}>
          {noPicture ? "Make the picture" : "New version"}
        </button>
        <button
          type="button"
          className="m-btn"
          disabled={noPicture || downloading}
          title={noPicture ? "This post has no picture yet" : downloading ? "The picture is being saved" : "Save this picture with its words as a JPG"}
          onClick={() => {
            setDownloading(true);
            void p.onDownload().finally(() => setDownloading(false));
          }}
        >
          {downloading ? (
            <>
              <Orb size={13} status={null} /> Saving…
            </>
          ) : (
            "Download"
          )}
        </button>
      </div>
      <button type="button" className="m-link m-more-tools" onClick={p.onMore} title="The full editor: text, photo and video tools, versions">
        More tools
      </button>
    </aside>
  );
}

/** One of the post's words, edited in place: it saves when the field is left, and keeps what was typed when the save fails. */
function WordsField({ label, value, placeholder, multiline, onSave }: { label: string; value: string; placeholder: string; multiline?: boolean; onSave: (v: string) => Promise<boolean> }) {
  const [text, setText] = useState(value);
  const [state, setState] = useState<"idle" | "saving" | "saved" | "failed">("idle");
  const el = useRef<HTMLTextAreaElement | HTMLInputElement | null>(null);
  // The server's words changed (the planner rewrote them): the field follows, unless it holds unsaved words.
  useEffect(() => {
    if (state !== "failed" && document.activeElement !== el.current) setText(value);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  useEffect(() => {
    if (state !== "saved") return;
    const t = setTimeout(() => setState("idle"), 2500);
    return () => clearTimeout(t);
  }, [state]);
  const save = async () => {
    if (text === value && state !== "failed") return;
    setState("saving");
    setState((await onSave(text)) ? "saved" : "failed");
  };
  const id = `m-${label.toLowerCase()}`;
  const shared = {
    id,
    dir: "auto" as const,
    className: isRtl(text) ? "ar" : "",
    value: text,
    placeholder,
    onChange: (e: React.ChangeEvent<HTMLTextAreaElement | HTMLInputElement>) => setText(e.target.value),
    onBlur: () => void save(),
  };
  return (
    <section className={`m-field ${state}`}>
      <label className="m-label" htmlFor={id}>
        {label}
        {state === "saving" && <span className="m-field-state">Saving</span>}
        {state === "saved" && <span className="m-field-state ok">Saved</span>}
      </label>
      {multiline ? (
        <textarea {...shared} rows={3} ref={(n) => void (el.current = n)} />
      ) : (
        <input
          {...shared}
          ref={(n) => void (el.current = n)}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
          }}
        />
      )}
      {state === "failed" && <p className="m-field-fail">Not saved. Your words are kept here: click outside the box to try again.</p>}
    </section>
  );
}
