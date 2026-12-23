// The hand print. It is the mark, the point counter and the thing that lands on jumpers.
export const handPaths = (
  <>
    <path
      stroke="none"
      d="M-13.500 -1C-13 -8 -8 -11 0 -11C8 -11 13 -8 13.500 -1C13.800 4 16.500 7 15.500 14C14.500 23 7 28 0 28C-9 28 -15 22.500 -15 13C-15 7 -13.900 4 -13.500 -1Z"
    />
    <path d="M-10.500 -12L-13.500 -24M-3.600 -14L-4.800 -30.500M3.800 -14L4.800 -29.500M10.800 -11.500L14 -22" strokeWidth="6.600" fill="none" />
    <path d="M15 11C19 8.500 21 5 23.500 0.500" strokeWidth="7.400" fill="none" />
  </>
);

export function Hand({ size = 24, className }: { size?: number; className?: string }) {
  return (
    <svg className={className} width={size} height={size} viewBox="-26 -36 56 68" fill="currentColor" stroke="currentColor" strokeLinecap="round" aria-hidden>
      {handPaths}
    </svg>
  );
}
