'use client';

import { useSyncExternalStore } from 'react';
import { useRouter } from 'next/navigation';
import { AlertTriangle, ArrowLeft, Home, RotateCcw } from 'lucide-react';

const errorCopy: Record<number, { title: string; description: string }> = {
  400: { title: 'Bad request', description: 'The request could not be understood. Check the information and try again.' },
  401: { title: 'Sign in required', description: 'Your session may have expired. Sign in and try again.' },
  403: { title: 'Access denied', description: 'You do not have permission to complete this request.' },
  404: { title: 'Page or resource not found', description: 'The requested item may have been moved or no longer exists.' },
  429: { title: 'Too many requests', description: 'Please wait a moment before trying again.' },
  500: { title: 'Server error', description: 'Something went wrong on our side. Please try again shortly.' },
  502: { title: 'Service unavailable', description: 'The service could not complete your request right now.' },
  503: { title: 'Service temporarily unavailable', description: 'Please try again in a little while.' },
};

const subscribe = () => () => {};

export default function ErrorPage() {
  const router = useRouter();
  const mounted = useSyncExternalStore(subscribe, () => true, () => false);
  const value = mounted ? Number(new URLSearchParams(window.location.search).get('status')) : 400;
  const status = Number.isInteger(value) && value >= 400 && value <= 599 ? value : 400;
  const canGoBack = mounted && window.history.length > 1 && document.referrer.startsWith(window.location.origin + '/');

  const copy = errorCopy[status] ?? {
    title: status >= 500 ? 'Server error' : 'Request error',
    description: status >= 500
      ? 'Something went wrong on our side. Please try again shortly.'
      : 'The request could not be completed. Check the information and try again.',
  };

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#111310] px-6 py-12 text-[#f2eee5]">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_50%_0%,rgba(189,145,92,0.16),transparent_52%)]" />
      <section className="relative w-full max-w-xl rounded-[28px] border border-white/10 bg-white/[0.045] p-8 text-center shadow-2xl shadow-black/30 backdrop-blur-xl sm:p-12">
        <div className="mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-2xl border border-amber-200/20 bg-amber-200/[0.08] text-amber-200">
          <AlertTriangle aria-hidden="true" size={30} strokeWidth={1.7} />
        </div>
        <p className="mb-3 text-xs font-semibold uppercase tracking-[0.28em] text-amber-200/75">PulseOps · Request {status}</p>
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{copy.title}</h1>
        <p className="mx-auto mt-4 max-w-md text-sm leading-6 text-white/60">{copy.description}</p>
        <div className="mt-9 flex flex-col justify-center gap-3 sm:flex-row">
          <button
            type="button"
            onClick={() => (canGoBack ? router.back() : router.replace('/dashboard'))}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#d8b58a] px-5 py-3 text-sm font-semibold text-[#201a14] transition hover:bg-[#e5c9a5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-100"
          >
            <ArrowLeft size={16} aria-hidden="true" />
            {canGoBack ? 'Go back' : 'Back to dashboard'}
          </button>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/15 px-5 py-3 text-sm font-medium text-white/80 transition hover:bg-white/[0.07] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
          >
            <RotateCcw size={15} aria-hidden="true" /> Try again
          </button>
          <button
            type="button"
            aria-label="Go to dashboard home"
            onClick={() => router.replace('/dashboard')}
            className="inline-flex items-center justify-center rounded-xl border border-white/15 px-4 py-3 text-white/70 transition hover:bg-white/[0.07] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
          >
            <Home size={16} aria-hidden="true" />
          </button>
        </div>
        <p className="mt-8 text-xs text-white/35">If this keeps happening, try again later or contact your administrator.</p>
      </section>
    </main>
  );
}
