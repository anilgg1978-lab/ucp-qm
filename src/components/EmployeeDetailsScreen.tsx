import { useState, type FormEvent } from 'react';
import { AlertCircle, ArrowRight, IdCard, Loader2, ShieldCheck, User, X } from 'lucide-react';
import type { DuplicateReason, EmployeeSession, VoteRecord } from '../types';

interface EmployeeDetailsScreenProps {
  initialEmployee?: EmployeeSession | null;
  onVerified: (employee: EmployeeSession) => void;
  onAlreadyVoted: (record: VoteRecord, reason?: DuplicateReason) => void;
  onVotingClosed: () => void;
}

export function EmployeeDetailsScreen({
  initialEmployee,
  onVerified,
  onAlreadyVoted,
  onVotingClosed,
}: EmployeeDetailsScreenProps) {
  const [employeeId, setEmployeeId] = useState(initialEmployee?.employeeId ?? '');
  const [name, setName] = useState(initialEmployee?.name ?? '');
  const [touchedId, setTouchedId] = useState(false);
  const [touchedName, setTouchedName] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const normalizedId = employeeId.trim().toUpperCase();
  const trimmedName = name.trim();

  const idError =
    touchedId && normalizedId.length === 0
      ? 'Employee ID is required.'
      : touchedId && normalizedId.length < 2
        ? 'Please enter your full Employee ID.'
        : null;

  const nameError =
    touchedName && trimmedName.length === 0
      ? 'Full Name is required.'
      : touchedName && trimmedName.length < 2
        ? 'Please enter your full name.'
        : null;

  const canContinue = normalizedId.length >= 2 && trimmedName.length >= 2 && !submitting;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setTouchedId(true);
    setTouchedName(true);
    if (!canContinue) return;

    setServerError(null);
    setSubmitting(true);

    try {
      const response = await fetch('/api/votes/check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          employeeId: normalizedId,
          name: trimmedName,
        }),
      });
      const data = await response.json();

      if (!response.ok) {
        setServerError(data.error || 'Could not verify your details. Please try again.');
        setSubmitting(false);
        return;
      }

      if (data.alreadyVoted && data.vote) {
        onAlreadyVoted(data.vote as VoteRecord, data.duplicateField as DuplicateReason | undefined);
        return;
      }

      if (data.votingClosed) {
        onVotingClosed();
        return;
      }

      onVerified({
        employeeId: normalizedId,
        name: trimmedName,
      });
    } catch {
      setServerError('Network error while checking eligibility. Please try again.');
      setSubmitting(false);
    }
  }

  return (
    <div className="w-full max-w-5xl mx-auto px-4 sm:px-6 pt-6 pb-14">
      <div className="max-w-xl mb-6">
        <div className="flex items-center justify-between mb-2">
          <span className="text-[12px] font-semibold text-[#6E6E73]">
            Step 1 of 2 · Employee Details
          </span>
          <span className="text-[12px] font-semibold text-[#0071E3] tabular-nums">50%</span>
        </div>
        <div className="w-full h-1.5 bg-[#E5E5EA] rounded-full overflow-hidden">
          <div className="h-full bg-[#0071E3] rounded-full w-1/2 transition-all duration-300" />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-5 flex flex-col gap-4">
          <div>
            <h1 className="font-display font-bold text-[30px] sm:text-[34px] leading-[1.15] tracking-[-0.025em] text-[#1D1D1F] [text-wrap:balance]">
              Enter your details
            </h1>
            <p className="text-[15px] leading-[22px] text-[#6E6E73] mt-2">
              Your Employee ID ensures every team member gets exactly one vote.
            </p>
          </div>

          <div className="hidden lg:flex items-start gap-3 bg-white rounded-2xl p-4 shadow-[0_2px_12px_rgba(0,0,0,0.03)]">
            <ShieldCheck className="w-5 h-5 text-[#0071E3] shrink-0 mt-0.5" />
            <p className="text-[13px] leading-[19px] text-[#6E6E73]">
              Both Employee ID and Full Name are checked against submitted ballots so no voter
              can vote more than once.
            </p>
          </div>
        </div>

        <div className="lg:col-span-7">
          <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-5">
            <div className="bg-white rounded-2xl shadow-[0_4px_20px_rgba(0,0,0,0.04)] p-5 sm:p-7 flex flex-col gap-5">
              {/* Employee ID */}
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="employee-id"
                    className="text-[14px] font-medium text-[#1D1D1F]"
                  >
                    Employee ID
                  </label>
                  <span className="text-[12px] text-[#86868B]">Required</span>
                </div>

                <div className="relative flex items-center">
                  <IdCard className="w-5 h-5 absolute left-3.5 text-[#86868B] pointer-events-none" />
                  <input
                    id="employee-id"
                    name="employeeId"
                    type="text"
                    autoComplete="off"
                    spellCheck={false}
                    maxLength={64}
                    required
                    value={employeeId}
                    onChange={(e) => {
                      setEmployeeId(e.target.value);
                      if (serverError) setServerError(null);
                    }}
                    onBlur={() => setTouchedId(true)}
                    placeholder="e.g. EMP-1042"
                    aria-invalid={Boolean(idError)}
                    className={`w-full h-12 bg-[#F5F5F7] text-[#1D1D1F] font-mono text-[16px] rounded-xl pl-11 pr-11 outline-none transition-all placeholder:text-[#86868B] focus:bg-white focus:ring-2 ${
                      idError ? 'ring-2 ring-[#BA1A1A] bg-white' : 'focus:ring-[#0071E3]'
                    }`}
                  />
                  {employeeId.length > 0 && (
                    <button
                      type="button"
                      aria-label="Clear Employee ID"
                      onClick={() => setEmployeeId('')}
                      className="absolute right-2 w-9 h-9 rounded-full flex items-center justify-center text-[#6E6E73] hover:bg-black/[0.05] cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {idError ? (
                  <p className="text-[12px] font-medium text-[#BA1A1A] flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{idError}</span>
                  </p>
                ) : (
                  <p className="text-[12px] text-[#86868B]">
                    Saved as uppercase (e.g. {normalizedId || 'EMP-1042'})
                  </p>
                )}
              </div>

              <div className="h-px bg-black/[0.06] w-full" />

              {/* Full Name */}
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="full-name" className="text-[14px] font-medium text-[#1D1D1F]">
                    Full Name
                  </label>
                  <span className="text-[12px] text-[#86868B]">Required</span>
                </div>

                <div className="relative flex items-center">
                  <User className="w-5 h-5 absolute left-3.5 text-[#86868B] pointer-events-none" />
                  <input
                    id="full-name"
                    name="fullName"
                    type="text"
                    autoComplete="name"
                    maxLength={120}
                    required
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      if (serverError) setServerError(null);
                    }}
                    onBlur={() => setTouchedName(true)}
                    placeholder="e.g. Alex Morgan"
                    aria-invalid={Boolean(nameError)}
                    className={`w-full h-12 bg-[#F5F5F7] text-[#1D1D1F] text-[16px] rounded-xl pl-11 pr-11 outline-none transition-all placeholder:text-[#86868B] focus:bg-white focus:ring-2 ${
                      nameError ? 'ring-2 ring-[#BA1A1A] bg-white' : 'focus:ring-[#0071E3]'
                    }`}
                  />
                  {name.length > 0 && (
                    <button
                      type="button"
                      aria-label="Clear Full Name"
                      onClick={() => setName('')}
                      className="absolute right-2 w-9 h-9 rounded-full flex items-center justify-center text-[#6E6E73] hover:bg-black/[0.05] cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {nameError && (
                  <p className="text-[12px] font-medium text-[#BA1A1A] flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{nameError}</span>
                  </p>
                )}
              </div>
            </div>

            {serverError && (
              <div
                role="alert"
                className="rounded-2xl bg-[#FFDAD6] text-[#93000A] px-4 py-3 text-[13px] font-medium flex items-center gap-2"
              >
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{serverError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={!canContinue}
              className="w-full h-[54px] bg-[#0071E3] hover:bg-[#0077ED] active:bg-[#0062C4] text-white rounded-full font-display font-semibold text-[17px] flex items-center justify-center gap-2 transition-all shadow-sm active:scale-[0.98] disabled:opacity-40 disabled:pointer-events-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0071E3] focus-visible:ring-offset-2"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  <span>Checking eligibility...</span>
                </>
              ) : (
                <>
                  <span>Continue</span>
                  <ArrowRight className="w-5 h-5" />
                </>
              )}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
