/**
 * The request box: one message box at the bottom centre of the Month screen. Words in Arabic or
 * English, three things that can be attached (a reference grid, pictures, video), and Enter sends.
 */
import { useEffect, useRef } from "react";
import { ArrowUp, Plus, X } from "lucide-react";
import { Orb } from "@/components/Orb";
import { isRtl, type PickedGrid } from "./request";

export default function RequestBox({
  text,
  onText,
  placeholder,
  grid,
  gridThumb,
  onPickGrid,
  onDropGrid,
  onPictures,
  onVideo,
  onSend,
  busy,
  closed,
  answer,
  onDismissAnswer,
  focusKey,
}: {
  text: string;
  onText: (t: string) => void;
  placeholder: string;
  /** The reference grid attached to the request. */
  grid: PickedGrid | null;
  gridThumb: string | null;
  onPickGrid: () => void;
  onDropGrid: () => void;
  onPictures: () => void;
  onVideo: () => void;
  onSend: () => void;
  /** A request is being read or planned. */
  busy: boolean;
  /** Why nothing can be sent now; null when it can. */
  closed: string | null;
  /** The planner's short answer to the last request, shown above the box. */
  answer: string | null;
  onDismissAnswer: () => void;
  /** Changes when the box should take the focus (a suggestion was tapped). */
  focusKey: number;
}) {
  const area = useRef<HTMLTextAreaElement>(null);
  // The box grows with its words, up to four lines.
  useEffect(() => {
    const el = area.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 96)}px`;
  }, [text]);
  useEffect(() => {
    if (focusKey) area.current?.focus();
  }, [focusKey]);
  // The planner's answer is a short line: it leaves by itself after a while.
  useEffect(() => {
    if (!answer) return;
    const t = setTimeout(onDismissAnswer, 14000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [answer]);
  const ready = !!text.trim() || !!grid;
  const why = closed ?? (busy ? "Wait: the last request is still being read" : ready ? "Send (Enter)" : "Write what the month needs first");
  return (
    <div className="m-ask-wrap">
      {answer && (
        <p className="m-answer" role="status">
          <span dir="auto" className={isRtl(answer) ? "ar" : ""}>
            {answer}
          </span>
          <button type="button" aria-label="Hide the answer" title="Hide the answer" onClick={onDismissAnswer}>
            <X size={13} />
          </button>
        </p>
      )}
      <form
        className="m-ask"
        onSubmit={(e) => {
          e.preventDefault();
          if (ready && !busy && !closed) onSend();
        }}
      >
        <textarea
          ref={area}
          rows={1}
          dir="auto"
          className={isRtl(text) ? "ar" : ""}
          value={text}
          placeholder={placeholder}
          aria-label="Your request"
          onChange={(e) => onText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              if (ready && !busy && !closed) onSend();
            }
          }}
        />
        <div className="m-ask-row">
        <span className="m-ask-chips">
          {grid ? (
            <span className="m-chip on" title={`The month follows this grid: ${grid.title}`}>
              {gridThumb && <img src={gridThumb} alt="" />}
              <span className="m-chip-text">{grid.title || "Reference grid"}</span>
              <button type="button" aria-label="Take the reference grid off" title="Take the reference grid off" onClick={onDropGrid}>
                <X size={12} />
              </button>
            </span>
          ) : (
            <button type="button" className="m-chip" onClick={onPickGrid} title="Pick a grid for the month to follow">
              <Plus size={12} aria-hidden /> Reference grid
            </button>
          )}
          <button type="button" className="m-chip" onClick={onPictures} title="Add your own pictures to the month">
            <Plus size={12} aria-hidden /> Pictures
          </button>
          <button type="button" className="m-chip" onClick={onVideo} title="Add clips or pictures for a video">
            <Plus size={12} aria-hidden /> Video
          </button>
        </span>
        <button type="submit" className="m-send" disabled={!ready || busy || !!closed} title={why} aria-label="Send">
          {busy ? <Orb size={16} status={null} /> : <ArrowUp size={18} />}
        </button>
        </div>
      </form>
    </div>
  );
}
