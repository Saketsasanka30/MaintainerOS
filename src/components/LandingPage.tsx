import { ArrowRight, BookOpen, GitPullRequest, ShieldCheck, SlidersHorizontal } from 'lucide-react';
import type { NavPage } from '../types.ts';

interface LandingPageProps {
  onSignIn: () => void;
  signingIn: boolean;
  authError: string | null;
  onOpenPublicPage: (page: NavPage) => void;
}

const HERO_IMAGE = '/src/assets/images/hero_maintainer_network_1798079941050.jpg';
const WORKFLOW_IMAGE = '/src/assets/images/workflow_automation_surface_1798079939424.jpg';

export function LandingPage({
  onSignIn,
  signingIn,
  authError,
  onOpenPublicPage,
}: LandingPageProps) {
  return (
    <div className="min-h-screen bg-[#090B10] text-[#E6EBF5]">
      <header className="sticky top-0 z-30 border-b border-[#1E2638] bg-[#090B10]/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-8 px-6 py-4">
          <a
            href="#top"
            className="font-display text-lg font-bold tracking-tight text-[#E6EBF5] whitespace-nowrap shrink-0"
          >
            MaintainerOS
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm text-[#93A0B8]">
            <a
              href="#features"
              className="hover:text-[#E6EBF5] transition-colors whitespace-nowrap shrink-0"
            >
              Capabilities
            </a>
            <a
              href="#architecture"
              className="hover:text-[#E6EBF5] transition-colors whitespace-nowrap shrink-0"
            >
              Architecture
            </a>
            <button
              type="button"
              onClick={() => onOpenPublicPage('privacy')}
              className="hover:text-[#E6EBF5] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Security
            </button>
            <button
              type="button"
              onClick={() => onOpenPublicPage('docs')}
              className="hover:text-[#E6EBF5] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Docs
            </button>
          </nav>

          <button
            type="button"
            onClick={onSignIn}
            disabled={signingIn}
            className="rounded-md bg-[#6366F1] px-4 py-2 text-sm font-medium text-white hover:bg-[#5558E6] transition-colors disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {signingIn ? 'Signing in...' : 'Open Workspace'}
          </button>
        </div>
      </header>

      <main id="top">
        <section className="mx-auto max-w-6xl px-6 py-16 lg:py-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center">
              <p className="text-xs text-[#22D3EE] mb-4">
                Open Source · Less Maintenance · Apache-2.0
              </p>
              <h1
                className="font-display font-bold text-[#E6EBF5] leading-[1.08]"
                style={{ fontSize: 'clamp(2.25rem, 4.2vw, 3.6rem)', textWrap: 'balance' }}
              >
                Calm operational intelligence for GitHub maintainers
              </h1>
              <p className="mt-5 max-w-xl text-base leading-relaxed text-[#93A0B8]">
                Sync real GitHub repositories into PostgreSQL, surface duplicate issues with
                explicit evidence, spot risky pull requests before review, measure repository health
                with documented formulas, and keep full human approval over every write action.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={onSignIn}
                  disabled={signingIn}
                  className="inline-flex items-center gap-2 rounded-md bg-[#6366F1] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#5558E6] transition-colors disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>{signingIn ? 'Connecting...' : 'Sign in to Workspace'}</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => onOpenPublicPage('docs')}
                  className="rounded-md border border-[#1E2638] bg-[#0F131C] px-5 py-2.5 text-sm font-medium text-[#E6EBF5] hover:border-[#2F3B54] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Read Architecture Docs
                </button>
              </div>

              {authError && (
                <p role="alert" className="mt-4 text-sm text-rose-400">
                  {authError}
                </p>
              )}
            </div>

            <div className="lg:col-span-6">
              <div className="relative h-full min-h-[280px] overflow-hidden rounded-lg border border-[#1E2638] bg-[#0F131C]">
                <img
                  src={HERO_IMAGE}
                  alt="Abstract architectural visualization of a software repository dependency network on dark obsidian slate"
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#090B10]/65 via-transparent to-transparent" />
              </div>
            </div>
          </div>

          <div className="mt-12 grid grid-cols-2 lg:grid-cols-4 border-y border-[#1E2638] py-6 gap-6">
            <div>
              <p className="font-mono text-lg font-medium text-[#E6EBF5] tabular-nums">100% Real</p>
              <p className="mt-1 text-xs text-[#93A0B8]">Synced directly from GitHub API</p>
            </div>
            <div>
              <p className="font-mono text-lg font-medium text-[#E6EBF5] tabular-nums">Zero Paid AI</p>
              <p className="mt-1 text-xs text-[#93A0B8]">Deterministic triage runs locally</p>
            </div>
            <div>
              <p className="font-mono text-lg font-medium text-[#E6EBF5] tabular-nums">PostgreSQL</p>
              <p className="mt-1 text-xs text-[#93A0B8]">Normalized relational persistence</p>
            </div>
            <div>
              <p className="font-mono text-lg font-medium text-[#E6EBF5] tabular-nums">Human Approved</p>
              <p className="mt-1 text-xs text-[#93A0B8]">No auto-closes or auto-merges</p>
            </div>
          </div>
        </section>

        <section id="features" className="mx-auto max-w-6xl px-6 py-16 border-t border-[#1E2638]">
          <div className="max-w-2xl">
            <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#E6EBF5]">
              Four focused workflows, zero noise
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-[#93A0B8]">
              Every recommendation shows the exact rule, label, or overlap percentage that produced
              it. Nothing is hidden behind opaque scores.
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 md:grid-cols-2 gap-8">
            <article className="rounded-lg border border-[#1E2638] bg-[#0F131C] p-6">
              <div className="flex items-center gap-2.5 text-[#22D3EE]">
                <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
                <h3 className="text-base font-semibold text-[#E6EBF5]">
                  01. Transparent Issue Intelligence
                </h3>
              </div>
              <p className="mt-3 text-sm leading-relaxed text-[#93A0B8]">
                Automatically categorizes issues into Bug, Security, Performance, Documentation,
                Feature request, Enhancement, Maintenance, or Question. Detects likely duplicates
                via multi-signal token overlap and flags missing reproduction steps.
              </p>
            </article>

            <article className="rounded-lg border border-[#1E2638] bg-[#0F131C] p-6">
              <div className="flex items-center gap-2.5 text-[#22D3EE]">
                <GitPullRequest className="h-4 w-4" aria-hidden="true" />
                <h3 className="text-base font-semibold text-[#E6EBF5]">
                  02. Pull Request Risk Review
                </h3>
              </div>
              <p className="mt-3 text-sm leading-relaxed text-[#93A0B8]">
                Inspects changed files, diff size, CI check runs, sensitive path edits, and test
                coverage gaps against project-defined review rules. Recommends reviewers based on
                real contributor history.
              </p>
            </article>

            <article className="rounded-lg border border-[#1E2638] bg-[#0F131C] p-6">
              <div className="flex items-center gap-2.5 text-[#22D3EE]">
                <BookOpen className="h-4 w-4" aria-hidden="true" />
                <h3 className="text-base font-semibold text-[#E6EBF5]">
                  03. Documented Repository Health
                </h3>
              </div>
              <p className="mt-3 text-sm leading-relaxed text-[#93A0B8]">
                Tracks stale issue and PR rates, resolution and merge turnaround, CI reliability,
                release cadence, and documentation completeness—explicitly marking unavailable
                historical data rather than fabricating zeroes.
              </p>
            </article>

            <article className="rounded-lg border border-[#1E2638] bg-[#0F131C] p-6">
              <div className="flex items-center gap-2.5 text-[#22D3EE]">
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                <h3 className="text-base font-semibold text-[#E6EBF5]">
                  04. Dry-Run Automations & Governance
                </h3>
              </div>
              <p className="mt-3 text-sm leading-relaxed text-[#93A0B8]">
                Configure trigger-action workflows that run safely in dry-run mode first, log every
                execution and maintainer approval in an audit trail, verify webhook signatures, and
                keep external AI providers strictly opt-in.
              </p>
            </article>
          </div>
        </section>

        <section id="architecture" className="mx-auto max-w-6xl px-6 py-16 border-t border-[#1E2638]">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
            <div className="lg:col-span-6">
              <div className="h-full min-h-[260px] overflow-hidden rounded-lg border border-[#1E2638] bg-[#0F131C]">
                <img
                  src={WORKFLOW_IMAGE}
                  alt="Isometric hardware-inspired sculpture depicting pull request triage and verification pipelines"
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              </div>
            </div>

            <div className="lg:col-span-6 flex flex-col justify-center">
              <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#E6EBF5]">
                Built for self-hosting and auditable operations
              </h2>
              <p className="mt-4 text-sm leading-relaxed text-[#93A0B8]">
                MaintainerOS separates authentication, rate-limit-aware GitHub synchronization,
                deterministic intelligence engines, webhook HMAC verification, and PostgreSQL
                storage. Import any public GitHub repository immediately or connect GitHub OAuth for
                private repositories and approved label actions.
              </p>
              <dl className="mt-6 space-y-3 text-sm">
                <div className="flex justify-between gap-4 border-b border-[#1E2638] pb-2">
                  <dt className="text-[#93A0B8]">Database</dt>
                  <dd className="font-mono text-[#E6EBF5]">PostgreSQL · Drizzle ORM</dd>
                </div>
                <div className="flex justify-between gap-4 border-b border-[#1E2638] pb-2">
                  <dt className="text-[#93A0B8]">API Surface</dt>
                  <dd className="font-mono text-[#E6EBF5]">/api/v1 · OpenAPI 3.1</dd>
                </div>
                <div className="flex justify-between gap-4 border-b border-[#1E2638] pb-2">
                  <dt className="text-[#93A0B8]">Webhook Security</dt>
                  <dd className="font-mono text-[#E6EBF5]">HMAC-SHA256 · Idempotent</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-[#93A0B8]">AI Engine</dt>
                  <dd className="font-mono text-[#E6EBF5]">Optional · Consent Gated</dd>
                </div>
              </dl>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-[#1E2638] bg-[#0F131C]/50">
        <div className="mx-auto flex max-w-6xl flex-col sm:flex-row items-center justify-between gap-4 px-6 py-6 text-xs text-[#93A0B8]">
          <span>MaintainerOS · Apache-2.0 License</span>
          <div className="flex items-center gap-6">
            <button
              type="button"
              onClick={() => onOpenPublicPage('docs')}
              className="hover:text-[#E6EBF5] transition-colors cursor-pointer"
            >
              Documentation
            </button>
            <button
              type="button"
              onClick={() => onOpenPublicPage('privacy')}
              className="hover:text-[#E6EBF5] transition-colors cursor-pointer"
            >
              Privacy & Security
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
