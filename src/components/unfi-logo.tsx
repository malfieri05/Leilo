export function UnfiLogo({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <span className={`relative inline-block shrink-0 overflow-hidden ${className}`}>
      {/* Source is 16:9 with the mark in the center ~38% of the width. 188% fills the box the way KeHE.png does. */}
      <img
        src="/UNFI-U.png"
        alt=""
        className="absolute left-1/2 top-1/2 h-auto w-[188%] max-w-none -translate-x-1/2 -translate-y-1/2"
      />
    </span>
  );
}
