import { useState, type ReactNode } from "react";
import { ChevronDown, ChevronRight, RotateCcw } from "lucide-react";

interface SectionProps {
  title: string;
  defaultOpen?: boolean;
  onReset?: () => void;
  children: ReactNode;
}

export function Section({ title, defaultOpen = false, onReset, children }: SectionProps) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <div className="panel-section">
      <div className="panel-section-header" onClick={() => setOpen((o) => !o)}>
        <div className="panel-section-title">
          {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
          <span>{title}</span>
        </div>
        {onReset && (
          <button
            type="button"
            className="icon-btn"
            title={`Đặt lại ${title}`}
            onClick={(e) => {
              e.stopPropagation();
              onReset();
            }}
          >
            <RotateCcw size={12} />
          </button>
        )}
      </div>
      {open && <div className="panel-section-body">{children}</div>}
    </div>
  );
}
