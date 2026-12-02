import { ArrowRight, Award, Clock, Hash, Lock, ShieldCheck, Vote } from 'lucide-react';
import { TOTAL_POSTERS } from '../config';
import type { VotingStatus } from '../types';

interface WelcomeScreenProps {
  votingStatus: VotingStatus;
  loadingStatus: boolean;
  onStartVoting: () => void;
  onNavigateAdmin: () => void;
}

function formatDateTime(iso: string | null): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}

export function WelcomeScreen({
  votingStatus,
  loadingStatus,
  onStartVoting,
  onNavigateAdmin,
}: WelcomeScreenProps) {
  const { windowState, canVote, votingStartAt, votingEndAt } = votingStatus;
  const startLabel = formatDateTime(votingStartAt);
  const endLabel = formatDateTime(votingEndAt);
  const hasSchedule = Boolean(startLabel || endLabel);

  let statusTitle: string | null = null;
  let statusDescription: string | null = null;
  let ctaLabel = 'Start Voting';

  if (loadingStatus) {
    ctaLabel = 'Checking voting status...';
  } else if (windowState === 'closed-manual') {
    statusTitle = 'Voting is currently closed';
    statusDescription =
      'The organizer has paused or closed the ballot window. All submitted votes remain saved.';
    ctaLabel = 'Voting Closed';
  } else if (windowState === 'not-started') {
    statusTitle = 'Voting has not started yet';
    statusDescription = startLabel
      ? `Ballots will open on ${startLabel}${endLabel ? ` and close on ${endLabel}` : ''}.`
      : 'Please return when the scheduled voting window begins.';
    ctaLabel = 'Voting Opens Soon';
  } else if (windowState === 'ended') {
    statusTitle = 'Voting window has ended';
    statusDescription = endLabel
      ? `Voting closed on ${endLabel}. Thank you to everyone who voted.`
      : 'The scheduled voting window has ended. Thank you for participating.';
    ctaLabel = 'Voting Ended';
  }

  return (
    <div className="flex-1 flex flex-col w-full bg-[#F5F5F7] min-h-screen pt-safe pb-safe">
      <div className="flex-1 w-full max-w-5xl mx-auto px-5 sm:px-8 py-10 lg:py-16 flex flex-col justify-between">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center my-auto">
          {/* Left Column: Hero Typography & Primary CTA */}
          <div className="lg:col-span-6 flex flex-col items-center lg:items-start text-center lg:text-left">
            <p className="text-[13px] font-semibold tracking-[0.02em] text-[#0071E3] mb-4">
              Quality Month Poster Vote
            </p>

            <h1 className="font-display font-bold text-[34px] sm:text-[44px] lg:text-[50px] leading-[1.08] tracking-[-0.03em] text-[#1D1D1F] max-w-lg [text-wrap:balance]">
              Vote for your favourite quality poster.
            </h1>

            <p className="mt-4 text-[17px] leading-[26px] text-[#6E6E73] max-w-md">
              Browse the numbered exhibition posters (1–{TOTAL_POSTERS}), then enter the number of
              your top choice. One vote per employee.
            </p>

            {/* Scheduled Window Info (when open & schedule configured) */}
            {canVote && hasSchedule && !loadingStatus && (
              <div className="mt-5 w-full max-w-md rounded-2xl bg-white px-4 py-3.5 shadow-[0_2px_12px_rgba(0,0,0,0.03)] border border-black/[0.06] flex items-start gap-3 text-left">
                <Clock className="w-4 h-4 text-[#0071E3] mt-0.5 shrink-0" />
                <div className="text-[13px] leading-[18px]">
                  <p className="font-semibold text-[#1D1D1F]">Voting Window Active</p>
                  <p className="text-[#6E6E73] mt-0.5 tabular-nums">
                    {startLabel && endLabel
                      ? `${startLabel} – ${endLabel}`
                      : startLabel
                        ? `Opened ${startLabel}`
                        : `Closes ${endLabel}`}
                  </p>
                </div>
              </div>
            )}

            {/* Blocked / Closed Notice */}
            {statusTitle && !loadingStatus && (
              <div
                role="status"
                className="mt-6 w-full max-w-md rounded-2xl bg-white p-4 shadow-[0_2px_12px_rgba(0,0,0,0.04)] border border-black/[0.06] text-left"
              >
                <p className="text-[14px] font-semibold text-[#1D1D1F]">{statusTitle}</p>
                <p className="text-[13px] text-[#6E6E73] mt-0.5">{statusDescription}</p>
              </div>
            )}

            <div className="w-full max-w-sm mt-8 flex flex-col items-center lg:items-start">
              <button
                type="button"
                disabled={!canVote || loadingStatus}
                onClick={onStartVoting}
                className="group w-full h-[54px] rounded-full bg-[#0071E3] hover:bg-[#0077ED] active:bg-[#0062C4] text-white font-display font-semibold text-[17px] flex items-center justify-center gap-2 shadow-sm hover:shadow-md active:scale-[0.98] transition-all duration-200 disabled:opacity-40 disabled:pointer-events-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0071E3] focus-visible:ring-offset-2"
              >
                <span className="whitespace-nowrap">{ctaLabel}</span>
                {!loadingStatus && canVote && (
                  <ArrowRight className="w-5 h-5 transition-transform duration-200 group-hover:translate-x-0.5" />
                )}
              </button>

              <p className="mt-3 text-[12px] text-[#86868B]">
                Employee ID &amp; Full Name required · Votes cannot be changed
              </p>
            </div>
          </div>

          {/* Right Column: Clean Apple-Style Overview Card (Zero Poster Images) */}
          <div className="lg:col-span-6 w-full max-w-md mx-auto lg:max-w-none flex flex-col gap-4">
            <div className="bg-white rounded-2xl p-7 sm:p-8 shadow-[0_4px_24px_rgba(0,0,0,0.04)] flex flex-col items-center text-center">
              <div className="relative flex items-center justify-center w-24 h-24 mb-4">
                <svg className="w-full h-full text-[#E8E8ED]" fill="none" viewBox="0 0 100 100">
                  <circle
                    cx="50"
                    cy="50"
                    r="46"
                    stroke="currentColor"
                    strokeDasharray="4 6"
                    strokeWidth="3.5"
                  />
                  <circle cx="50" cy="50" r="35" stroke="currentColor" strokeWidth="2" />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="font-display font-bold text-[34px] text-[#0071E3] leading-none tracking-tight tabular-nums">
                    {TOTAL_POSTERS}
                  </span>
                  <span className="text-[11px] font-semibold text-[#86868B] mt-1">Posters</span>
                </div>
              </div>

              <h2 className="font-display font-semibold text-[19px] text-[#1D1D1F]">
                Simple, Number-Only Ballot
              </h2>
              <p className="text-[15px] leading-[22px] text-[#6E6E73] mt-1.5 max-w-xs">
                Find your favourite poster on display and type its number (1–{TOTAL_POSTERS}).
                Top 3 posters win.
              </p>

              <div className="w-full grid grid-cols-3 gap-3 mt-7 pt-6 border-t border-black/[0.06]">
                <div className="flex flex-col items-center text-center">
                  <Vote className="w-5 h-5 text-[#0071E3] mb-1.5" />
                  <span className="text-[14px] font-semibold text-[#1D1D1F] tabular-nums">
                    1 Vote
                  </span>
                  <span className="text-[12px] text-[#86868B]">Per employee</span>
                </div>

                <div className="flex flex-col items-center text-center">
                  <Award className="w-5 h-5 text-[#0071E3] mb-1.5" />
                  <span className="text-[14px] font-semibold text-[#1D1D1F] tabular-nums">
                    Top 3
                  </span>
                  <span className="text-[12px] text-[#86868B]">1st, 2nd &amp; 3rd</span>
                </div>

                <div className="flex flex-col items-center text-center">
                  <ShieldCheck className="w-5 h-5 text-[#0071E3] mb-1.5" />
                  <span className="text-[14px] font-semibold text-[#1D1D1F]">Verified</span>
                  <span className="text-[12px] text-[#86868B]">ID &amp; Name</span>
                </div>
              </div>
            </div>

            <div className="bg-white rounded-2xl p-5 shadow-[0_2px_12px_rgba(0,0,0,0.03)] flex items-center gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-[#F5F5F7] flex items-center justify-center text-[#0071E3] shrink-0">
                <Hash className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-[14px] font-semibold text-[#1D1D1F]">How to vote</p>
                <p className="text-[13px] text-[#6E6E73]">
                  Enter your Employee ID &amp; Full Name, then type the poster number (1–
                  {TOTAL_POSTERS}).
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Discreet Admin Route Link */}
        <div className="mt-10 pt-4 flex justify-center">
          <button
            type="button"
            onClick={onNavigateAdmin}
            className="inline-flex items-center gap-1.5 px-4 min-h-[44px] rounded-full text-[#86868B] hover:text-[#1D1D1F] hover:bg-white/80 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0071E3]"
          >
            <Lock className="w-4 h-4" />
            <span className="text-[13px] font-medium whitespace-nowrap">
              Admin Leaderboard (/admin)
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
