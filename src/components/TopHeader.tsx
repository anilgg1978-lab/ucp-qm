import { ChevronLeft, Lock, User } from 'lucide-react';
import type { EmployeeSession } from '../types';

interface TopHeaderProps {
  title: string;
  onBack: () => void;
  onNavigateAdmin: () => void;
  employee?: EmployeeSession | null;
  isAdmin?: boolean;
}

export function TopHeader({
  title,
  onBack,
  onNavigateAdmin,
  employee,
  isAdmin = false,
}: TopHeaderProps) {
  const initials = employee?.name
    ? employee.name
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase() || '')
        .join('')
    : null;

  return (
    <header className="sticky top-0 w-full z-40 pt-safe bg-[#F5F5F7]/85 backdrop-blur-xl border-b border-black/[0.06]">
      <div className="max-w-5xl mx-auto h-14 px-4 sm:px-6 flex items-center justify-between gap-4">
        <div className="flex items-center gap-1.5 min-w-0">
          <button
            type="button"
            aria-label="Go back"
            onClick={onBack}
            className="w-11 h-11 flex items-center justify-center -ml-2 text-[#1D1D1F] rounded-full hover:bg-black/[0.05] active:scale-95 transition-all cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0071E3]"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>

          <span className="font-display font-semibold text-[17px] leading-[22px] tracking-[-0.01em] text-[#1D1D1F] truncate">
            {title}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {!isAdmin && (
            <button
              type="button"
              onClick={onNavigateAdmin}
              className="inline-flex items-center gap-1.5 px-3 min-h-[40px] rounded-full text-[13px] font-medium text-[#6E6E73] hover:text-[#1D1D1F] hover:bg-black/[0.04] transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0071E3]"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Admin</span>
            </button>
          )}
          {employee && (
            <div
              title={`${employee.name} (${employee.employeeId})`}
              className="w-8 h-8 rounded-full bg-[#0071E3] text-white flex items-center justify-center text-xs font-semibold tracking-tight select-none shrink-0"
            >
              {initials || <User className="w-4 h-4" />}
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
