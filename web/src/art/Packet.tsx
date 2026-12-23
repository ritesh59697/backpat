// A sealed envelope with a hand for a stamp. A ballot when it is small, a pay packet when it is big.
import { useId } from "react";
import { handPaths } from "./Hand";

const LINE = { stroke: "#2a1420", strokeWidth: 2.5, strokeLinejoin: "round", strokeLinecap: "round" } as const;

export function Packet({ open = false, size = 44 }: { open?: boolean; size?: number }) {
  const id = useId();
  return (
    <svg className="packet" width={size} height={size * 0.8} viewBox="0 0 110 88" aria-hidden>
      <defs>
        <filter id={id} x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="9" />
          <feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -7 5.450" />
          <feComposite in="SourceGraphic" operator="in" />
        </filter>
      </defs>
      <g filter={`url(#${id})`}>
        {open ? (
          <>
            <path d="M5 36L49 5Q55 1 61 5L105 36Z" fill="#5f97bf" />
            <path d="M16 30h78v30h-78z" fill="#fff3dc" />
            <path d="M28 40h30M28 48h44" {...LINE} opacity=".5" />
            <path d="M5 34L55 66L105 34V78Q105 84 99 84H11Q5 84 5 78Z" fill="#a8d0ea" />
            <path d="M8 82L44 59M102 82L66 59" {...LINE} fill="none" opacity=".45" />
          </>
        ) : (
          <>
            <rect x="5" y="10" width="100" height="74" rx="6" fill="#a8d0ea" />
            <path d="M8 82L42 50M102 82L68 50" {...LINE} fill="none" opacity=".45" />
            <path d="M5 16Q5 10 11 10H99Q105 10 105 16L60 52Q55 56 50 52Z" fill="#78add2" />
            <g transform="translate(55 50) scale(.66)" fill="#e5402a" stroke="#e5402a" strokeLinecap="round">
              {handPaths}
            </g>
          </>
        )}
      </g>
    </svg>
  );
}
