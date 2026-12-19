import { useEffect, useId, useRef, useState } from "react";

/** A small "ⓘ label" button that opens a compact note; closes on a second
 *  click, Esc, or a click anywhere else. */
export default function InfoPopover({ label, children }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const id = useId();

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === "Escape" && setOpen(false);
    const onDown = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDown);
    };
  }, [open]);

  return (
    <span className="info-pop" ref={ref}>
      <button type="button" className="info-pop-btn" aria-expanded={open} aria-controls={id}
        onClick={() => setOpen((o) => !o)}>
        <span aria-hidden="true">ⓘ</span> {label}
      </button>
      {open && <span className="info-pop-body" id={id} role="note">{children}</span>}
    </span>
  );
}
