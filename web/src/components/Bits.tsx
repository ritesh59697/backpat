import { useEffect, useState } from "react";
import { Hand } from "../art/Hand";

export function Notice(props: { title: string; children: React.ReactNode; art?: React.ReactNode; actions?: React.ReactNode; error?: string | null }) {
  return (
    <div className="row notice">
      {props.art && <div className="notice-art">{props.art}</div>}
      <div className="notice-text">
        <h3>{props.title}</h3>
        <p>{props.children}</p>
        {props.error && (
          <p className="error" role="alert">
            {props.error}
          </p>
        )}
      </div>
      {props.actions && <div className="actions">{props.actions}</div>}
    </div>
  );
}

/** A hand that pats while you wait. */
export function Busy({ children, usual }: { children: React.ReactNode; usual?: number | null }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!usual) return;
    const timer = setTimeout(() => setSlow(true), usual * 2000);
    return () => clearTimeout(timer);
  }, [usual]);
  return (
    <div className="row busy">
      <Hand size={44} className="patting" />
      <div>
        <h3>{children}…</h3>
        {usual && <p className="note">{slow ? "Still working. The test network is slower than usual right now" : `Usually about ${usual} seconds`}</p>}
      </div>
    </div>
  );
}
