import { ArrowRight, Check, Clock, IdCard, User } from 'lucide-react';
import type { VoteRecord } from '../types';

interface ThankYouScreenProps {
  record: VoteRecord;
  onDone: () => void;
}

export function ThankYouScreen({ record, onDone }: ThankYouScreenProps) {
  const formattedTime = new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(record.timestamp));

  return (
    <div className="flex-1 flex flex-col w-full bg-[#F5F5F7] min-h-screen pt-safe pb-safe">
      <div className="w-full max-w-lg mx-auto px-5 py-12 flex-1 flex flex-col justify-center">
        <div className="flex flex-col items-center text-center">
          <div className="w-16 h-16 rounded-full bg-[#0071E3] text-white flex items-center justify-center shadow-md shadow-[#0071E3]/20 mb-5">
            <Check className="w-8 h-8 stroke-[2.5]" />
          </div>

          <h1 className="font-display font-bold text-[32px] sm:text-[36px] leading-[1.12] tracking-[-0.025em] text-[#1D1D1F] [text-wrap:balance]">
            Thank you for voting!
          </h1>

          <p className="text-[15px] leading-[22px] text-[#6E6E73] mt-2 max-w-sm">
            Your Quality Month ballot has been recorded and locked.
          </p>

          {/* Confirmation Card */}
          <div className="w-full mt-8 bg-white rounded-2xl p-6 sm:p-7 shadow-[0_4px_24px_rgba(0,0,0,0.04)] text-left">
            <div className="pb-5 border-b border-black/[0.06] text-center">
              <span className="text-[12px] font-semibold text-[#86868B] uppercase tracking-wider">
                Your Vote
              </span>
              <div className="font-display font-bold text-[44px] leading-[48px] text-[#0071E3] tracking-tight tabular-nums mt-1">
                Poster #{record.posterNumber}
              </div>
            </div>

            <div className="pt-5 space-y-3 text-[14px]">
              <div className="flex items-center justify-between gap-3">
                <span className="text-[#6E6E73] flex items-center gap-2">
                  <IdCard className="w-4 h-4 text-[#86868B]" />
                  Employee ID
                </span>
                <span className="font-mono font-semibold text-[#1D1D1F]">
                  {record.employeeId}
                </span>
              </div>

              <div className="flex items-center justify-between gap-3">
                <span className="text-[#6E6E73] flex items-center gap-2">
                  <User className="w-4 h-4 text-[#86868B]" />
                  Full Name
                </span>
                <span className="font-medium text-[#1D1D1F] truncate">{record.name}</span>
              </div>

              <div className="flex items-center justify-between gap-3">
                <span className="text-[#6E6E73] flex items-center gap-2">
                  <Clock className="w-4 h-4 text-[#86868B]" />
                  Submitted
                </span>
                <span className="font-medium text-[#1D1D1F] tabular-nums">{formattedTime}</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onDone}
            className="w-full mt-6 h-[52px] rounded-full bg-[#0071E3] hover:bg-[#0077ED] active:bg-[#0062C4] text-white font-display font-semibold text-[17px] flex items-center justify-center gap-2 shadow-sm active:scale-[0.98] transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0071E3] focus-visible:ring-offset-2"
          >
            <span>Done</span>
            <ArrowRight className="w-5 h-5" />
          </button>
        </div>
      </div>
    </div>
  );
}
