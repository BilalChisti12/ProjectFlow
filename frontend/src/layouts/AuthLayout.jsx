import { ThemeToggle } from '../components/ThemeToggle.jsx';

export function AuthLayout({ title, subtitle, children }) {
  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center bg-rail px-4 py-12">
      <div className="absolute top-4 right-4 sm:top-6 sm:right-6">
        <ThemeToggle />
      </div>

      <main className="mx-auto flex w-full max-w-[420px] flex-col items-center">
        <div className="mb-8 w-full text-center">
          <h1 className="font-royal text-[clamp(2.75rem,6vw,3.75rem)] font-bold leading-[1.06] tracking-[0.015em] text-ink">
            {title}
          </h1>
          {subtitle && (
            <p className="mx-auto mt-3 max-w-[36ch] text-[14px] leading-relaxed text-ink-2">
              {subtitle}
            </p>
          )}
        </div>

        <div className="w-full rounded-xl border border-line bg-surface p-6 shadow-[0_12px_32px_-12px_rgba(24,24,22,0.08)] dark:shadow-[0_16px_40px_-12px_rgba(0,0,0,0.45)] sm:p-7">
          {children}
        </div>
      </main>
    </div>
  );
}
