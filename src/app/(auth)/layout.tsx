import { ThemeSwitch } from "@/components/theme-toggle";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative flex min-h-dvh items-center justify-center overflow-hidden bg-slate-deep px-4 py-12">
      <div className="absolute top-4 right-4 z-20">
        <ThemeSwitch onChrome />
      </div>
      <div
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_92%_68%_at_50%_-12%,rgba(87,195,238,0.26),transparent_58%)]"
        aria-hidden
      />
      <div
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_58%_46%_at_50%_112%,rgba(87,195,238,0.14),transparent_62%)]"
        aria-hidden
      />
      <div className="relative z-10 flex w-full -translate-y-[10vh] justify-center">{children}</div>
    </div>
  );
}