// A teammate seen from behind. Five looks, one per seat. Hand prints land on the jumper.
import { memo } from "react";
import { handPaths } from "./Hand";

const INK = "#2a1420";
const HAND = "#e5402a";
const BACK = "M6 330C4 250 8 192 40 172C62 159 88 156 96 142L144 142C152 156 178 159 200 172C232 192 236 250 234 330Z";

type Look = { jumper: string; skin: string; knit: React.ReactNode; collar: React.ReactNode; head: React.ReactNode };

const Ears = ({ skin }: { skin: string }) => (
  <>
    <ellipse cx="74" cy="80" rx="8" ry="12" fill={skin} />
    <ellipse cx="166" cy="80" rx="8" ry="12" fill={skin} />
    <path d="M71 76q4 4 1 9M169 76q-4 4 -1 9" stroke={INK} strokeWidth="1.600" fill="none" opacity=".5" />
  </>
);

const Rib = ({ color, line = INK }: { color: string; line?: string }) => (
  <>
    <path d="M92 146C106 162 134 162 148 146L153 157C136 176 104 176 87 157Z" fill={color} />
    <path d="M98 155l-3 9M108 160l-2 9M120 162v9M132 160l2 9M142 155l3 9" stroke={line} strokeWidth="2" opacity=".5" />
  </>
);

const zigzag = (y: number) => `M0 ${y}` + "l8 -9l8 9".repeat(15);
const twist = (x: number) =>
  Array.from({ length: 9 }, (_, i) => {
    const y = 152 + i * 22;
    return `M${x - 7} ${y}c0 9 14 13 14 22M${x + 7} ${y}c0 9 -14 13 -14 22`;
  }).join("");

const looks: Look[] = [
  {
    jumper: "#a8d0ea",
    skin: "#8f5233",
    knit: (
      <>
        <path d="M0 140H240V197H0Z" fill="#fff3dc" />
        <path d={zigzag(180)} fill="none" stroke="#1d5c8f" strokeWidth="4" />
        {Array.from({ length: 15 }, (_, i) => (
          <rect key={i} x={i * 16 + 5} y={184} width="6" height="6" transform={`rotate(45 ${i * 16 + 8} 187)`} fill="#1d5c8f" />
        ))}
        <path d="M0 198H240" stroke="#1d5c8f" strokeWidth="4" />
      </>
    ),
    collar: <Rib color="#1d5c8f" line="#fff3dc" />,
    head: (
      <>
        <Ears skin="#8f5233" />
        <path d="M120 24C88 24 72 46 73 76C74 105 92 122 120 122C148 122 166 105 167 76C168 46 152 24 120 24Z" fill={INK} />
        <circle cx="120" cy="18" r="23" fill={INK} />
        <path d="M104 14c6-12 26-12 32 0M106 24c8 8 20 8 28 0" stroke="#7a4d60" strokeWidth="2.500" fill="none" />
        <path d="M98 37c14 7 30 7 44 0" stroke={HAND} strokeWidth="6" fill="none" />
        <path d="M88 102c4-22 14-42 26-56M152 102c-4-22-14-42-26-56M120 115V48" stroke="#7a4d60" strokeWidth="2.500" fill="none" />
      </>
    ),
  },
  {
    jumper: "#fff1d6",
    skin: "#b9774a",
    knit: (
      <>
        <path d={[28, 78, 120, 162, 212].map(twist).join("")} fill="none" stroke={INK} strokeWidth="2.200" opacity=".36" />
        <path d="M53 140V330M57 140V330M97 140V330M143 140V330M183 140V330M187 140V330" stroke={INK} strokeWidth="1.600" opacity=".24" />
      </>
    ),
    collar: <Rib color="#efd9ae" />,
    head: (
      <>
        <Ears skin="#b9774a" />
        <path d="M120 26C90 26 74 48 75 80C76 107 94 126 120 126C146 126 164 107 165 80C166 48 150 26 120 26Z" fill="#b9774a" />
        <path d="M120 16C84 14 68 42 72 74C74 84 78 92 82 98C92 92 106 104 120 104C134 104 148 92 158 98C162 92 166 84 168 74C172 42 156 14 120 16Z" fill={INK} />
        <path d="M94 36c7-8 16-11 26-10M88 54c9-13 22-17 34-15M116 66c10-2 18 2 22 9" stroke="#7a4d60" strokeWidth="2.500" fill="none" strokeLinecap="round" />
      </>
    ),
  },
  {
    jumper: "#a9d9b8",
    skin: "#e8b48c",
    knit: <path d="M0 160H240V170H0ZM0 182H240V192H0ZM0 204H240V214H0Z" fill="#1e6b54" />,
    collar: <Rib color="#1e6b54" line="#a9d9b8" />,
    head: (
      <>
        <Ears skin="#e8b48c" />
        <path d="M120 20C88 20 72 44 73 74C74 104 92 126 120 126C148 126 166 104 167 74C168 44 152 20 120 20Z" fill="#b4572b" />
        <path d="M108 104c-10 14-10 26-4 38c-8 10-6 22 2 30c-6 12 0 26 14 34c14-8 20-22 14-34c8-8 10-20 2-30c6-12 6-24-4-38Z" fill="#b4572b" />
        <path d="M108 114c6 14 18 14 26 26M132 114c-4 10-14 14-26 26M104 143c8 14 22 14 32 28M136 143c-8 12-20 16-30 30M110 178c6 8 14 10 20 18" stroke="#6e2d16" strokeWidth="2.600" fill="none" />
        <path d="M112 205h16v9h-16z" fill={INK} />
        <path d="M91 92c2-22 13-42 27-54M149 92c-2-22-13-42-27-54" stroke="#6e2d16" strokeWidth="2.500" fill="none" />
      </>
    ),
  },
  {
    jumper: "#ffb9ac",
    skin: "#d79a6e",
    knit: null,
    collar: (
      <>
        <path d="M70 158C76 138 96 132 120 132C144 132 164 138 170 158C176 186 150 206 120 206C90 206 64 186 70 158Z" fill="#f29c8d" />
        <path d="M84 160C90 146 104 142 120 142C136 142 150 146 156 160C152 172 138 178 120 178C102 178 88 172 84 160Z" fill={INK} opacity=".28" />
        <path d="M120 178V205" stroke={INK} strokeWidth="2" opacity=".4" />
        <path d="M98 100L142 100L144 152C130 160 110 160 96 152Z" fill="#d79a6e" />
      </>
    ),
    head: (
      <>
        <Ears skin="#d79a6e" />
        <path d="M72 92C68 42 86 18 120 18C154 18 172 42 168 92C150 104 90 104 72 92Z" fill="#fff3dc" />
        <path d="M92 84c-4-26 4-44 18-56M148 84c4-26-4-44-18-56M120 88V28" stroke={INK} strokeWidth="2" opacity=".3" fill="none" />
        <path d="M70 82C90 96 150 96 170 82L170 102C150 116 90 116 70 102Z" fill={HAND} />
        <path d="M84 91v14M96 95v14M108 97v14M120 98v14M132 97v14M144 95v14M156 91v14" stroke={INK} strokeWidth="2" opacity=".45" />
        <circle cx="120" cy="16" r="13" fill={HAND} />
      </>
    ),
  },
  {
    jumper: "#cfc6dc",
    skin: "#6f3f28",
    knit: (
      <>
        <path d="M0 140H240V178C200 196 160 204 120 204C80 204 40 196 0 178Z" fill="#fff3dc" />
        <path d="M0 178C40 196 80 204 120 204C160 204 200 196 240 178" fill="none" stroke="#5a4472" strokeWidth="6" />
      </>
    ),
    collar: <Rib color="#5a4472" line="#fff3dc" />,
    head: (
      <>
        <path d="M120 12C96 8 78 18 72 34C56 42 52 64 60 80C54 98 66 116 84 118C94 128 108 126 120 124C132 126 146 128 156 118C174 116 186 98 180 80C188 64 184 42 168 34C162 18 144 8 120 12Z" fill={INK} />
        <path d="M84 44q8-9 17-2M108 30q8-9 17-2M134 42q8-9 17-2M74 72q8-9 17-2M100 62q8-9 17-2M126 66q8-9 17-2M150 74q7-8 14-2M84 98q8-9 17-2M112 92q8-9 17-2M138 98q8-9 17-2" stroke="#7a4d60" strokeWidth="2.500" fill="none" strokeLinecap="round" />
      </>
    ),
  },
];

/** Where prints land, in order. x, y, turn. */
const spots = [
  [146, 226, 10],
  [92, 222, -14],
  [118, 262, -4],
  [180, 206, 28],
  [62, 200, -30],
  [168, 268, 18],
  [70, 266, -22],
  [206, 246, 32],
  [34, 238, -32],
  [120, 304, 6],
  [172, 314, -8],
  [70, 312, 14],
] as const;

export const MOST_PRINTS = spots.length;

export const Person = memo(function Person({ look, prints = 0 }: { look: number; prints?: number }) {
  const l = looks[look % looks.length]!;
  const id = `look${look}`;
  return (
    <svg className="person" viewBox="0 -8 240 338" aria-hidden>
      <defs>
        <clipPath id={`${id}back`}>
          <path d={BACK} />
        </clipPath>
        <filter id={`${id}ink`} x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency=".8" numOctaves="2" seed={look + 3} />
          <feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -7 5.350" />
          <feComposite in="SourceGraphic" operator="in" />
        </filter>
      </defs>
      <g filter={`url(#${id}ink)`}>
        <path d="M98 104L142 104L146 158C130 170 110 170 94 158Z" fill={l.skin} />
        <path d="M97 122C110 134 130 134 143 122L143 133C130 143 110 143 97 133Z" fill={INK} opacity=".22" />
        <path d={BACK} fill={l.jumper} />
        <g clipPath={`url(#${id}back)`}>
          {l.knit}
          <path d="M46 330C44 280 46 240 54 214M194 330C196 280 194 240 186 214" fill="none" stroke={INK} strokeWidth="2.500" opacity=".5" strokeLinecap="round" />
        </g>
        {l.collar}
        {l.head}
      </g>
      <g clipPath={`url(#${id}back)`} filter={`url(#${id}ink)`} fill={HAND} stroke={HAND} strokeLinecap="round">
        {/* keeps the filter area the size of the whole drawing */}
        <rect x="0" y="-8" width="240" height="338" fill="none" stroke="none" />
        {spots.slice(0, prints).map(([x, y, turn], i) => (
          <g key={i} transform={`translate(${x} ${y}) rotate(${turn}) scale(.74)`}>
            <g className="print" style={{ "--i": i } as React.CSSProperties}>
              {handPaths}
            </g>
          </g>
        ))}
      </g>
    </svg>
  );
});
