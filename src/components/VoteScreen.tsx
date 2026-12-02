import { useState, type FormEvent } from 'react';
import { AlertCircle, Check, Loader2, Vote, X } from 'lucide-react';
import { TOTAL_POSTERS } from '../config';
import type { DuplicateReason, EmployeeSession, VoteRecord } from '../types';

interface VoteScreenProps {
  employee: EmployeeSession;
  onVoteSubmitted: (record: VoteRecord) => void;
  onAlreadyVoted: (record: VoteRecord, reason?: DuplicateReason) => void;
  onVotingClosed: () => void;
}

interface ValidationResult {
  isValid: boolean;
  posterNumber: number | null;
  error: string | null;
}

function validatePosterInput(raw: string): ValidationResult {
  const trimmed = raw.trim();

  if (trimmed === '') {
    return {
      isValid: false,
      posterNumber: null,
      error: `Please enter a poster number between 1 and ${TOTAL_POSTERS}.`,
    };
  }

  // Explicitly detect decimals
  if (/^-?\d*[.,]\d*$/.test(trimmed)) {
    return {
      isValid: false,
      posterNumber: null,
      error: 'Please enter a whole number (decimals are not allowed).',
    };
  }

  // Explicitly detect negative numbers
  if (/^-\d+$/.test(trimmed)) {
    return {
      isValid: false,
      posterNumber: null,
      error: 'Poster number cannot be negative.',
    };
  }

  // Must be strictly digits
  if (!/^\d+$/.test(trimmed)) {
    return {
      isValid: false,
      posterNumber: null,
      error: `Please enter a whole number between 1 and ${TOTAL_POSTERS}.`,
    };
  }

  const num = Number(trimmed);
  if (num === 0) {
    return {
      isValid: false,
      posterNumber: null,
      error: `Poster number cannot be 0. Enter a number from 1 to ${TOTAL_POSTERS}.`,
    };
  }

  if (num < 1 || num > TOTAL_POSTERS) {
    return {
      isValid: false,
      posterNumber: null,
      error: `Poster number must be between 1 and ${TOTAL_POSTERS}.`,
    };
  }

  return {
    isValid: true,
    posterNumber: num,
    error: null,
  };
}

export function VoteScreen({
  employee,
  onVoteSubmitted,
  onAlreadyVoted,
  onVotingClosed,
}: VoteScreenProps) {
  const [rawInput, setRawInput] = useState('');
  const [touched, setTouched] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const validation = validatePosterInput(rawInput);
  const showInlineError = (touched || rawInput.length > 0) && !validation.isValid;

  function handleOpenConfirm(e: FormEvent) {
    e.preventDefault();
    setTouched(true);
    if (!validation.isValid) return;
    setSubmitError(null);
    setConfirmOpen(true);
  }

  async function handleConfirmVote() {
    if (!validation.isValid || validation.posterNumber === null || submitting) return;

    setSubmitting(true);
    setSubmitError(null);

    try {
      const response = await fetch('/api/votes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          employeeId: employee.employeeId,
          name: employee.name,
          posterNumber: validation.posterNumber,
        }),
      });
      const data = await response.json();

      if (response.status === 409 && data.alreadyVoted && data.vote) {
        setConfirmOpen(false);
        onAlreadyVoted(data.vote as VoteRecord, data.duplicateField as DuplicateReason | undefined);
        return;
      }

      if (response.status === 403 && data.votingClosed) {
        setConfirmOpen(false);
        onVotingClosed();
        return;
      }

      if (!response.ok) {
        setSubmitError(data.error || 'Could not record your vote. Please try again.');
        setSubmitting(false);
        return;
      }

      if (data.vote) {
        setConfirmOpen(false);
        onVoteSubmitted(data.vote as VoteRecord);
      }
    } catch {
      setSubmitError('Network error while saving your vote. Please try again.');
      setSubmitting(false);
    }
  }

  return (
    <div className="w-full max-w-2xl mx-auto px-4 sm:px-6 pt-6 pb-16">
      {/* Progress Bar */}
      <div className="mb-8">
        <div className="flex items-center justify-between mb-2">
          <span className="text-[12px] font-semibold text-[#6E6E73]">
            Step 2 of 2 · Cast Your Vote
          </span>
          <span className="text-[12px] font-semibold text-[#0071E3] tabular-nums">100%</span>
        </div>
        <div className="w-full h-1.5 bg-[#E5E5EA] rounded-full overflow-hidden">
          <div className="h-full bg-[#0071E3] rounded-full w-full transition-all duration-300" />
        </div>
      </div>

      {/* Main Ballot Card */}
      <form
        onSubmit={handleOpenConfirm}
        noValidate
        className="bg-white rounded-2xl p-6 sm:p-10 shadow-[0_4px_24px_rgba(0,0,0,0.04)] flex flex-col items-center text-center"
      >
        <p className="text-[13px] font-medium text-[#6E6E73]">
          Voting as <span className="font-semibold text-[#1D1D1F]">{employee.name}</span> ·{' '}
          <span className="font-mono text-[#1D1D1F]">{employee.employeeId}</span>
        </p>

        <h1 className="font-display font-bold text-[30px] sm:text-[36px] leading-[1.12] tracking-[-0.025em] text-[#1D1D1F] mt-3 [text-wrap:balance]">
          Enter your favourite poster number
        </h1>

        <p className="text-[15px] leading-[22px] text-[#6E6E73] mt-2 max-w-md">
          Type the whole number printed on the poster you wish to vote for (1 to{' '}
          {TOTAL_POSTERS}).
        </p>

        {/* Single Large Numeric Input */}
        <div className="w-full max-w-xs mt-8">
          <label
            htmlFor="poster-number-input"
            className="block text-[13px] font-semibold text-[#6E6E73] mb-3"
          >
            Poster number (1-{TOTAL_POSTERS})
          </label>

          <div className="relative flex items-center">
            <input
              id="poster-number-input"
              name="posterNumber"
              type="text"
              inputMode="numeric"
              autoComplete="off"
              autoFocus
              placeholder={`1 – ${TOTAL_POSTERS}`}
              value={rawInput}
              onChange={(e) => {
                setRawInput(e.target.value);
                if (!touched) setTouched(true);
              }}
              onBlur={() => setTouched(true)}
              aria-invalid={showInlineError}
              aria-describedby="poster-input-feedback"
              className={`w-full h-24 text-center bg-[#F5F5F7] font-display font-bold text-[44px] leading-none tracking-[-0.03em] tabular-nums text-[#1D1D1F] placeholder:text-[#C7C7CC] placeholder:text-[28px] placeholder:font-medium rounded-2xl px-12 outline-none transition-all caret-[#0071E3] focus:bg-white focus:ring-2 ${
                showInlineError
                  ? 'ring-2 ring-[#BA1A1A] bg-white'
                  : validation.isValid
                    ? 'ring-2 ring-[#0071E3] bg-white'
                    : 'focus:ring-[#0071E3]'
              }`}
            />

            {rawInput.length > 0 && (
              <button
                type="button"
                aria-label="Clear poster number"
                onClick={() => {
                  setRawInput('');
                  setTouched(true);
                }}
                className="absolute right-3 w-9 h-9 rounded-full bg-black/[0.06] hover:bg-black/[0.1] text-[#6E6E73] flex items-center justify-center transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Inline Validation Area */}
          <div id="poster-input-feedback" className="min-h-[44px] mt-3 flex items-center justify-center">
            {showInlineError && validation.error ? (
              <div
                role="alert"
                className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#BA1A1A] bg-[#FFDAD6]/60 px-3.5 py-2 rounded-xl"
              >
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{validation.error}</span>
              </div>
            ) : validation.isValid && validation.posterNumber !== null ? (
              <div className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#0071E3]">
                <Check className="w-4 h-4" />
                <span>Poster #{validation.posterNumber} selected</span>
              </div>
            ) : (
              <p className="text-[13px] text-[#86868B]">
                Whole numbers only, from 1 to {TOTAL_POSTERS}
              </p>
            )}
          </div>
        </div>

        {/* Submit Vote CTA */}
        <div className="w-full max-w-xs mt-5">
          <button
            type="submit"
            disabled={!validation.isValid}
            className="w-full h-[54px] rounded-full bg-[#0071E3] hover:bg-[#0077ED] active:bg-[#0062C4] text-white font-display font-semibold text-[17px] flex items-center justify-center gap-2 shadow-sm active:scale-[0.98] transition-all disabled:opacity-40 disabled:pointer-events-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0071E3] focus-visible:ring-offset-2"
          >
            <span>Submit Vote</span>
            <Vote className="w-5 h-5" />
          </button>
        </div>
      </form>

      {/* Confirmation Dialog */}
      {confirmOpen && validation.posterNumber !== null && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-dialog-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-md"
        >
          <div className="w-full max-w-[380px] bg-white rounded-2xl p-6 sm:p-7 shadow-[0_24px_54px_rgba(0,0,0,0.2)] flex flex-col items-center text-center">
            <div className="w-12 h-12 rounded-full bg-[#0071E3]/10 text-[#0071E3] flex items-center justify-center mb-4">
              <Vote className="w-6 h-6" />
            </div>

            <h2
              id="confirm-dialog-title"
              className="font-display font-semibold text-[22px] leading-[28px] tracking-[-0.015em] text-[#1D1D1F] [text-wrap:balance]"
            >
              You are voting for Poster #{validation.posterNumber}.
            </h2>

            <p className="text-[15px] leading-[22px] text-[#6E6E73] mt-2">
              You cannot change your vote.
            </p>

            <div className="w-full bg-[#F5F5F7] rounded-xl p-4 text-left mt-5 space-y-1.5 text-[13px]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#6E6E73]">Employee ID</span>
                <span className="font-mono font-semibold text-[#1D1D1F]">
                  {employee.employeeId}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#6E6E73]">Full Name</span>
                <span className="font-semibold text-[#1D1D1F] truncate">{employee.name}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#6E6E73]">Selection</span>
                <span className="font-display font-bold text-[#0071E3] tabular-nums">
                  Poster #{validation.posterNumber}
                </span>
              </div>
            </div>

            {submitError && (
              <div
                role="alert"
                className="w-full rounded-xl bg-[#FFDAD6] text-[#93000A] px-3.5 py-2.5 text-[13px] font-medium mt-4"
              >
                {submitError}
              </div>
            )}

            <div className="w-full flex flex-col gap-2.5 mt-6">
              <button
                type="button"
                disabled={submitting}
                onClick={handleConfirmVote}
                className="w-full h-[50px] rounded-full bg-[#0071E3] hover:bg-[#0077ED] active:bg-[#0062C4] text-white font-display font-semibold text-[16px] flex items-center justify-center gap-2 transition-all active:scale-[0.98] disabled:opacity-60 cursor-pointer"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin" />
                    <span>Saving vote...</span>
                  </>
                ) : (
                  <span>Confirm Vote</span>
                )}
              </button>

              <button
                type="button"
                disabled={submitting}
                onClick={() => setConfirmOpen(false)}
                className="w-full h-[48px] rounded-full bg-[#F5F5F7] hover:bg-[#E8E8ED] text-[#1D1D1F] font-display font-semibold text-[16px] transition-colors cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
