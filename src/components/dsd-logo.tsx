export function DsdLogo({ className = "h-4" }: { className?: string }) {
  return (
    <span className={`relative inline-block aspect-[295/163] w-auto shrink-0 overflow-hidden ${className}`}>
      {/* Truck is a 295×163 box inside the 348×271 file. Scale so that box fills this slot. */}
      <img
        src="/DSD%20logo.png"
        alt=""
        className="absolute h-[166.26%] w-auto max-w-none"
        style={{ left: "-9.83%", top: "-31.9%" }}
      />
    </span>
  );
}
