/**
 * The month as the client's Instagram grid: three columns of 4:5 tiles in feed order. A tile is
 * its finished picture with its words and logo drawn on (the same drawing as the Feed view and the
 * export), or, until the picture exists, the post's title and headline as text. An empty month is
 * nine dashed tiles. One small number per tile and at most one mark.
 */
import { useEffect, useState } from "react";
import type { Approval } from "@shared/config";
import type { CardEntry } from "@shared/carousel";
import type { OverlaySpec } from "@shared/overlay";
import type { Post } from "@shared/posts";
import type { Task } from "@shared/types";
import { inFlight, taskForPost } from "@shared/counts";
import { facesOf } from "@/lib/overlay";
import OverlayPreview from "../OverlayPreview";
import { isRtl } from "./request";

export interface GridTilesProps {
  /** The tiles in feed order (a carousel is one tile, its first slide). */
  entries: CardEntry<Post>[];
  tasks: Task[];
  approvals: Record<string, Approval>;
  /** How many hard faults the review found on a finished picture. */
  faults: (t: Task) => number;
  overlay: OverlaySpec;
  logoSrc: string | null;
  outputThumb: (t: Task) => string;
  selected: number | null;
  onSelect: (index: number) => void;
  /** The month is being planned: the empty tiles breathe one after another. */
  planning: boolean;
  /** Why tiles cannot be dragged now; null when they can. */
  dragBlocked: string | null;
  onDrop: (from: number, onto: number) => void;
}

const EMPTY_TILES = 9;

export default function GridTiles(p: GridTilesProps) {
  const [dragging, setDragging] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  if (!p.entries.length)
    return (
      <div className={`m-grid ${p.planning ? "planning" : ""}`} data-state="empty" aria-label="The month's grid, empty">
        {Array.from({ length: EMPTY_TILES }, (_, i) => (
          <span key={i} className="m-tile empty" style={{ "--i": i } as React.CSSProperties} />
        ))}
      </div>
    );
  return (
    <div className="m-grid" data-state="posts" aria-label="The month's grid">
      {p.entries.map(({ post, slides }, i) => {
        const done = p.tasks.find((t) => t.post === post.index && t.output) ?? null;
        const any = taskForPost(p.tasks, post.index);
        const making = !!any && inFlight(any);
        const failed = !!any && !making && !any.output;
        const approval = p.approvals[String(post.index)];
        const fix = approval?.status === "changes" || (!!done && p.faults(done) > 0) || failed;
        const ok = !fix && approval?.status === "approved";
        const canDrag = !p.dragBlocked && !slides;
        const why = fix ? (approval?.status === "changes" ? "The client asked for a change" : failed ? "This picture was not made: open it and press New version" : "The check found something to fix") : ok ? "The client approved it" : "";
        return (
          <button
            type="button"
            key={post.index}
            className={`m-tile ${done ? "made" : "text"} ${making ? "making" : ""} ${p.selected === post.index ? "sel" : ""} ${over === post.index && dragging !== null && dragging !== post.index ? "drop" : ""}`}
            data-post={post.index}
            style={{ "--i": i } as React.CSSProperties}
            aria-pressed={p.selected === post.index}
            title={`Post ${post.index}: ${post.title}${why ? `. ${why}` : ""}. ${canDrag ? "Drag it onto another tile to move it in the feed." : (slides ? "A carousel keeps its place in the feed." : p.dragBlocked) ?? ""}`}
            onClick={() => p.onSelect(post.index)}
            draggable={canDrag}
            onDragStart={(e) => {
              setDragging(post.index);
              e.dataTransfer.effectAllowed = "move";
              e.dataTransfer.setData("text/plain", String(post.index));
            }}
            onDragEnd={() => {
              setDragging(null);
              setOver(null);
            }}
            onDragOver={(e) => {
              if (dragging === null || dragging === post.index || !canDrag) return;
              e.preventDefault();
              setOver(post.index);
            }}
            onDragLeave={() => setOver((o) => (o === post.index ? null : o))}
            onDrop={(e) => {
              e.preventDefault();
              const from = dragging ?? Number(e.dataTransfer.getData("text/plain"));
              setDragging(null);
              setOver(null);
              if (canDrag && from && from !== post.index) p.onDrop(from, post.index);
            }}
          >
            <span className="m-tile-words">
              <b dir="auto" className={isRtl(post.title) ? "ar" : ""}>
                {post.title}
              </b>
              {post.headline ? (
                <span dir="auto" className={isRtl(post.headline) ? "ar" : ""}>
                  {post.headline}
                </span>
              ) : null}
              {making && !done ? <small>Making</small> : null}
            </span>
            {done ? <TilePicture key={done.output} task={done} post={post} overlay={p.overlay} logoSrc={p.logoSrc} src={p.outputThumb(done)} /> : null}
            <span className="m-tile-n">{post.index}</span>
            {fix ? (
              <span className="m-mark fix" aria-label={why}>
                !
              </span>
            ) : ok ? (
              <span className="m-mark ok" aria-label={why}>
                ✓
              </span>
            ) : null}
            {slides ? <span className="m-tile-slides">1/{slides.length}</span> : null}
          </button>
        );
      })}
    </div>
  );
}

/** A tile's picture: it stays clear until it is drawn, then fades in over the tile's words. */
function TilePicture({ task, post, overlay, logoSrc, src }: { task: Task; post: Post; overlay: OverlaySpec; logoSrc: string | null; src: string }) {
  const [shown, setShown] = useState(false);
  const withWords = post.overlay !== false && !!(post.headline || logoSrc);
  // A picture whose words could not be drawn still shows (the plain picture) after a moment.
  useEffect(() => {
    const t = setTimeout(() => setShown(true), 4000);
    return () => clearTimeout(t);
  }, []);
  return (
    <span className={`m-tile-pic ${shown ? "in" : ""}`}>
      {withWords ? (
        <OverlayPreview src={src} spec={overlay} text={{ headline: post.headline, subline: post.subline }} logoSrc={logoSrc} patch={post.ov} faces={facesOf(task.qa)} width={420} alt={post.title} onSize={() => setShown(true)} />
      ) : (
        <img src={src} alt={post.title} onLoad={() => setShown(true)} />
      )}
    </span>
  );
}
