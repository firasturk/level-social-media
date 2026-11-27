/**
 * The Month screen's one line at the top: the Level logo, the client, the month with its steppers,
 * a quiet count, and on the right the two things done every month (Client link, Export) and one
 * small menu for everything that is rarely needed.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, ChevronDown, ChevronLeft, ChevronRight, Ellipsis } from "lucide-react";
import LevelLogo from "@/components/LevelLogo";
import { Orb } from "@/components/Orb";
import { initials } from "@shared/clients";
import { monthLabel } from "@shared/posts";
import type { Client } from "@shared/types";
import { stepMonth } from "./request";

export interface MenuItem {
  label: string;
  onPick: () => void;
  /** Why the entry cannot be used now (it is then drawn closed, with this as its title). */
  closed?: string;
  /** A small count beside the label (unread messages, things waiting). */
  count?: number;
  /** Starts a new group in the menu. */
  rule?: boolean;
  /** Shown on a phone only (the two buttons that do not fit on its top line). */
  phone?: boolean;
}

/** A button with a list under it; closes on a pick, a click outside or Esc. */
function Popover({ button, label, className = "", align = "start", children }: { button: ReactNode; label: string; className?: string; align?: "start" | "end"; children: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setOpen(false);
      }
    };
    window.addEventListener("mousedown", away);
    window.addEventListener("keydown", esc, true);
    return () => {
      window.removeEventListener("mousedown", away);
      window.removeEventListener("keydown", esc, true);
    };
  }, [open]);
  return (
    <span className={`m-pop ${className}`} ref={box}>
      <button type="button" className="m-pill" aria-haspopup="menu" aria-expanded={open} aria-label={label} title={label} onClick={() => setOpen((o) => !o)}>
        {button}
      </button>
      {open && (
        <span className={`m-pop-list ${align}`} role="menu">
          {children(() => setOpen(false))}
        </span>
      )}
    </span>
  );
}

export default function TopBar({
  clients,
  client,
  onClient,
  month,
  onMonth,
  count,
  countBusy,
  canShare,
  onShare,
  canExport,
  exportWhy,
  onExport,
  exporting,
  exportNote,
  menu,
  attention,
}: {
  clients: Client[];
  client: Client;
  onClient: (id: string) => void;
  month: string;
  onMonth: (m: string) => void;
  /** "9 posts · 7 approved · 1 comment" */
  count: string;
  /** The month is still opening: its numbers are not known yet. */
  countBusy: boolean;
  canShare: boolean;
  onShare: () => void;
  canExport: boolean;
  /** Why Export is closed, when it is. */
  exportWhy: string;
  onExport: () => void;
  exporting: boolean;
  exportNote: string;
  menu: MenuItem[];
  /** Something in the menu waits (unread messages): a small dot on its button. */
  attention: boolean;
}) {
  const picker = useRef<HTMLInputElement>(null);
  const openPicker = () => {
    const el = picker.current;
    if (!el) return;
    try {
      el.showPicker();
    } catch {
      el.focus();
    }
  };
  return (
    <header className="m-top">
      <LevelLogo className="m-logo" />
      <Popover
        label="Choose the client"
        button={
          <>
            <span className="m-pill-text">{client.name}</span>
            <ChevronDown size={14} aria-hidden />
          </>
        }
      >
        {(close) =>
          clients.map((c) => (
            <button
              key={c.id}
              type="button"
              role="menuitemradio"
              aria-checked={c.id === client.id}
              className={c.id === client.id ? "on" : ""}
              onClick={() => {
                close();
                if (c.id !== client.id) onClient(c.id);
              }}
            >
              <span className="m-avatar small" aria-hidden>
                {c.logo ? <img src={`/api/studio/clients/${c.id}/logo?v=${c.updated}`} alt="" /> : initials(c.name)}
              </span>
              <span dir="auto">{c.name}</span>
              {c.id === client.id && <Check size={14} aria-hidden />}
            </button>
          ))
        }
      </Popover>
      <span className="m-pill m-month">
        <button type="button" aria-label="The month before" title={`Go to ${monthLabel(stepMonth(month, -1))}`} onClick={() => onMonth(stepMonth(month, -1))}>
          <ChevronLeft size={14} />
        </button>
        <button type="button" className="m-month-name" title="Choose a month" onClick={openPicker}>
          {monthLabel(month)}
        </button>
        <input ref={picker} type="month" value={month} tabIndex={-1} aria-label="Month" onChange={(e) => e.target.value && onMonth(e.target.value)} />
        <button type="button" aria-label="The month after" title={`Go to ${monthLabel(stepMonth(month, 1))}`} onClick={() => onMonth(stepMonth(month, 1))}>
          <ChevronRight size={14} />
        </button>
      </span>
      <span className="m-count" aria-busy={countBusy || undefined}>
        {countBusy ? "Opening the month…" : count}
      </span>
      <span className="m-spacer" />
      <button type="button" className="m-btn m-wide" onClick={onShare} disabled={!canShare} title={canShare ? "Copy the client's approval link" : "Nothing to send yet: this month has no pictures"}>
        Client link
      </button>
      <button type="button" className="m-btn solid m-wide" data-action="export" onClick={onExport} disabled={!canExport || exporting} title={exporting ? "The export is running" : canExport ? "Save the month's posts and captions as a ZIP" : exportWhy}>
        {exporting ? (
          <>
            <Orb size={13} status={null} /> {exportNote || "Exporting…"}
          </>
        ) : (
          "Export"
        )}
      </button>
      <Popover
        label="More"
        align="end"
        className="m-more"
        button={
          <>
            <Ellipsis size={17} aria-hidden />
            {attention && <i className="m-dot" aria-hidden />}
          </>
        }
      >
        {(close) =>
          menu.map((item) => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              className={`${item.rule ? "rule" : ""} ${item.phone ? "m-phone" : ""}`}
              disabled={!!item.closed}
              title={item.closed}
              onClick={() => {
                close();
                item.onPick();
              }}
            >
              <span>{item.label}</span>
              {item.count ? <small>{item.count > 99 ? "99+" : item.count}</small> : null}
            </button>
          ))
        }
      </Popover>
    </header>
  );
}
