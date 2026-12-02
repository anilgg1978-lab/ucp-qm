import { Calendar, CheckCircle2, ShieldCheck } from 'lucide-react';
import type { DuplicateReason, VoteRecord } from '../types';

interface AlreadyVotedScreenProps {
  record: VoteRecord;
  duplicateReason?: DuplicateReason;
  onBackToWelcome: () => void;
}

export function AlreadyVotedScreen({
  record,
  duplicateReason = 'both',
  onBackToWelcome,
}: AlreadyVotedScreenProps) {
  const submittedDate = new Intl.DateTimeFormat('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(record.timestamp));

  const reasonCopy =
    duplicateReason === 'name'
      ? 'This Full Name has already been used to vote. Repeated names cannot submit another ballot.'
      : duplicateReason === 'employeeId'
        ? 'This Employee ID has already been used to vote. Repeated Employee IDs cannot submit another ballot.'
        : 'This Employee ID and Full Name have already been used to vote. Each employee may submit only one ballot.';

  return (
    <div className="w-full max-w-xl mx-auto px-4 sm:px-6 pt-8 pb-16">
      <div className="flex flex-col items-center text-center">
        <div className="w-16 h-16 rounded-full bg-[#0071E3]/10 text-[#0071E3] flex items-center justify-center mb-4">
          <ShieldCheck className="w-8 h-8" />
        </div>

        <h1 className="font-display font-bold text-[28px] sm:text-[32px] leading-[1.15] tracking-[-0.025em] text-[#1D1D1F] [text-wrap:balance]">
          You have already voted
        </h1>

        <p className="text-[15px] leading-[22px] text-[#6E6E73] mt-2 max-w-md">
          {reasonCopy} A vote is already recorded for{' '}
          <span className="font-semibold text-[#1D1D1F]">{record.name}</span> (
          <span className="font-mono text-[13px] text-[#1D1D1F]">{record.employeeId}</span>).
        </p>

        {/* Recorded Ballot Card */}
        <div className="w-full mt-7 bg-white rounded-2xl p-6 shadow-[0_4px_20px_rgba(0,0,0,0.04)] text-left space-y-4">
          <div className="flex items-center justify-between pb-4 border-b border-black/[0.06]">
            <div>
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#86868B]">
                Recorded Vote
              </span>
              <p className="font-display font-bold text-[28px] text-[#0071E3] tabular-nums leading-tight mt-0.5">
                Poster #{record.posterNumber}
              </p>
            </div>
            <CheckCircle2 className="w-6 h-6 text-[#0071E3] shrink-0" />
          </div>

          <div className="flex items-center justify-between text-[14px]">
            <span className="text-[#6E6E73] flex items-center gap-2">
              <Calendar className="w-4 h-4 text-[#86868B]" />
              Submitted
            </span>
            <span className="font-medium text-[#1D1D1F] tabular-nums">{submittedDate}</span>
          </div>
        </div>

        <button
          type="button"
          onClick={onBackToWelcome}
          className="w-full mt-6 h-[52px] rounded-full bg-[#0071E3] hover:bg-[#0077ED] active:bg-[#0062C4] text-white font-display font-semibold text-[16px] transition-all active:scale-[0.98] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0071E3] focus-visible:ring-offset-2"
        >
          Back to Welcome
        </button>
      </div>
    </div>
  );
}
