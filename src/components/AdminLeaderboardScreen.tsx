import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Award,
  CheckCircle2,
  Copy,
  Download,
  Loader2,
  Lock,
  LogOut,
  Medal,
  RefreshCw,
  Search,
  Trophy,
  Users,
  Vote,
} from 'lucide-react';
import { TOTAL_POSTERS } from '../config';
import type { AdminSnapshot } from '../types';

interface AdminLeaderboardScreenProps {
  onVotingStatusChanged?: (votingClosed: boolean) => void;
}

export function AdminLeaderboardScreen({
  onVotingStatusChanged,
}: AdminLeaderboardScreenProps) {
  const [adminPin, setAdminPin] = useState<string | null>(null);
  const [pinInput, setPinInput] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [snapshot, setSnapshot] = useState<AdminSnapshot | null>(null);
  const [loadingData, setLoadingData] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [togglingVoting, setTogglingVoting] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [streamConnected, setStreamConnected] = useState(false);

  const [filterMode, setFilterMode] = useState<'all' | 'voted'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  function showToast(msg: string) {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((cur) => (cur === msg ? null : cur));
    }, 2600);
  }

  async function handleUnlock(e: FormEvent) {
    e.preventDefault();
    const trimmed = pinInput.trim();
    if (!trimmed || authLoading) return;

    setAuthLoading(true);
    setAuthError(null);

    try {
      const response = await fetch('/api/admin/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: trimmed }),
      });
      const data = await response.json();

      if (!response.ok || !data.authenticated) {
        setAuthError(data.error || 'Incorrect PIN. Please try again.');
        setAuthLoading(false);
        return;
      }

      setAdminPin(trimmed);
      setPinInput('');
      setAuthLoading(false);
    } catch {
      setAuthError('Unable to reach server. Please try again.');
      setAuthLoading(false);
    }
  }

  const fetchSnapshot = useCallback(
    async (isManual = false) => {
      if (!adminPin) return;
      if (isManual) setRefreshing(true);
      else setLoadingData(true);
      setConnectionError(null);

      try {
        const res = await fetch('/api/admin/snapshot', {
          headers: { 'x-admin-pin': adminPin },
        });
        if (res.status === 401) {
          setAdminPin(null);
          return;
        }
        if (!res.ok) {
          throw new Error('Failed to load leaderboard data.');
        }
        const data = (await res.json()) as AdminSnapshot;
        setSnapshot(data);
        onVotingStatusChanged?.(data.votingClosed);
        if (isManual) showToast('Leaderboard refreshed');
      } catch {
        setConnectionError('Could not load live standings. Check connection and retry.');
      } finally {
        setLoadingData(false);
        setRefreshing(false);
      }
    },
    [adminPin, onVotingStatusChanged],
  );

  // Connect live SSE stream once unlocked
  useEffect(() => {
    if (!adminPin) return;

    let closed = false;
    setLoadingData(true);
    setConnectionError(null);

    const source = new EventSource(
      `/api/admin/stream?pin=${encodeURIComponent(adminPin)}`,
    );

    source.onopen = () => {
      if (closed) return;
      setStreamConnected(true);
      setConnectionError(null);
    };

    source.onmessage = (event) => {
      if (closed) return;
      try {
        const data = JSON.parse(event.data) as AdminSnapshot;
        setSnapshot(data);
        setLoadingData(false);
        setStreamConnected(true);
        onVotingStatusChanged?.(data.votingClosed);
      } catch {
        // Ignore malformed frame
      }
    };

    source.onerror = () => {
      if (closed) return;
      setStreamConnected(false);
      // Fallback fetch if initial snapshot hasn't arrived yet
      fetchSnapshot(false);
    };

    return () => {
      closed = true;
      source.close();
      setStreamConnected(false);
    };
  }, [adminPin, fetchSnapshot, onVotingStatusChanged]);

  // Fallback polling when SSE stream is disconnected (e.g. serverless timeouts)
  useEffect(() => {
    if (!adminPin || streamConnected) return;
    const timer = setInterval(() => {
      fetchSnapshot(false);
    }, 5000);
    return () => clearInterval(timer);
  }, [adminPin, streamConnected, fetchSnapshot]);

  async function handleToggleCloseVoting() {
    if (!adminPin || !snapshot || togglingVoting) return;
    const nextClosed = !snapshot.votingClosed;
    setTogglingVoting(true);

    try {
      const res = await fetch('/api/admin/voting-status', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-pin': adminPin,
        },
        body: JSON.stringify({ votingClosed: nextClosed }),
      });
      if (!res.ok) {
        throw new Error('Unable to update voting state.');
      }
      const data = (await res.json()) as { votingClosed: boolean };
      setSnapshot((prev) => (prev ? { ...prev, votingClosed: data.votingClosed } : prev));
      onVotingStatusChanged?.(data.votingClosed);
      showToast(data.votingClosed ? 'Voting is now closed' : 'Voting is now open');
    } catch {
      showToast('Failed to update voting status');
    } finally {
      setTogglingVoting(false);
    }
  }

  async function handleExportCsv() {
    if (!adminPin || exporting) return;
    setExporting(true);

    try {
      const res = await fetch('/api/admin/export-csv', {
        headers: { 'x-admin-pin': adminPin },
      });
      if (!res.ok) {
        throw new Error('Export failed');
      }
      const csvText = await res.text();
      const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'quality-month-poster-vote-export.csv';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      showToast('Exported poster tally & raw voter CSV');
    } catch {
      showToast('Could not export CSV');
    } finally {
      setExporting(false);
    }
  }

  async function handleCopyTop3() {
    if (!snapshot) return;
    const lines = [
      'Quality Month Poster Vote — Top 3 Highest-Voted Posters',
      ...snapshot.podium.map((slot) => {
        if (!slot.hasVotes) {
          return `Top ${slot.rank} (${slot.rankLabel}): No votes yet`;
        }
        const postersText = slot.posterNumbers.map((n) => `Poster #${n}`).join(', ');
        const tieText = slot.isTied ? ' [TIE]' : '';
        return `Top ${slot.rank} (${slot.rankLabel})${tieText}: ${postersText} — ${slot.votes} ${slot.votes === 1 ? 'vote' : 'votes'} (${slot.sharePercent}%)`;
      }),
      `Total Votes Cast: ${snapshot.totalVotes}`,
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      showToast('Top 1, 2 & 3 results copied');
    } catch {
      showToast('Unable to copy to clipboard');
    }
  }

  // PIN Gate Screen on /admin
  if (!adminPin) {
    return (
      <div className="w-full max-w-md mx-auto px-4 sm:px-6 py-12 sm:py-20">
        <div className="bg-white rounded-2xl p-6 sm:p-8 shadow-[0_4px_24px_rgba(0,0,0,0.05)]">
          <div className="w-12 h-12 rounded-2xl bg-[#0071E3]/10 text-[#0071E3] flex items-center justify-center mb-5">
            <Lock className="w-6 h-6" />
          </div>

          <h1 className="font-display font-bold text-[26px] leading-[32px] tracking-[-0.02em] text-[#1D1D1F]">
            Admin Leaderboard
          </h1>
          <p className="text-[14px] leading-[20px] text-[#6E6E73] mt-1.5">
            Enter the organizer PIN to view live standings, manage voting status, and export
            ballot data.
          </p>

          <form onSubmit={handleUnlock} className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="admin-pin-field"
                className="block text-[13px] font-medium text-[#1D1D1F] mb-1.5"
              >
                Admin PIN
              </label>
              <input
                id="admin-pin-field"
                type="password"
                inputMode="numeric"
                autoComplete="off"
                autoFocus
                placeholder="Enter PIN"
                value={pinInput}
                onChange={(e) => {
                  setPinInput(e.target.value);
                  if (authError) setAuthError(null);
                }}
                className="w-full h-12 rounded-xl bg-[#F5F5F7] px-4 text-[18px] font-mono tracking-[0.2em] text-[#1D1D1F] placeholder:tracking-normal placeholder:font-sans placeholder:text-[15px] placeholder:text-[#86868B] outline-none focus:bg-white focus:ring-2 focus:ring-[#0071E3] transition-all"
              />
            </div>

            {authError && (
              <div
                role="alert"
                className="rounded-xl bg-[#FFDAD6] text-[#93000A] px-3.5 py-2.5 text-[13px] font-medium flex items-center gap-2"
              >
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{authError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={!pinInput.trim() || authLoading}
              className="w-full h-[50px] rounded-full bg-[#0071E3] hover:bg-[#0077ED] active:bg-[#0062C4] text-white font-display font-semibold text-[16px] flex items-center justify-center gap-2 transition-all disabled:opacity-40 cursor-pointer"
            >
              {authLoading ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  <span>Verifying...</span>
                </>
              ) : (
                <span>Unlock Leaderboard</span>
              )}
            </button>
          </form>
        </div>
      </div>
    );
  }

  // Initial Loading State
  if (loadingData && !snapshot) {
    return (
      <div className="w-full max-w-5xl mx-auto px-4 sm:px-6 py-20 flex flex-col items-center justify-center gap-3">
        <Loader2 className="w-7 h-7 text-[#0071E3] animate-spin" />
        <p className="text-[15px] text-[#6E6E73]">Connecting to live leaderboard...</p>
      </div>
    );
  }

  if (connectionError && !snapshot) {
    return (
      <div className="w-full max-w-md mx-auto px-4 sm:px-6 py-16 text-center">
        <div className="bg-white rounded-2xl p-7 shadow-sm">
          <AlertCircle className="w-8 h-8 text-[#BA1A1A] mx-auto mb-3" />
          <h2 className="font-display font-semibold text-[20px] text-[#1D1D1F]">
            Unable to load leaderboard
          </h2>
          <p className="text-[14px] text-[#6E6E73] mt-1.5">{connectionError}</p>
          <button
            type="button"
            onClick={() => fetchSnapshot(false)}
            className="mt-5 h-[44px] px-6 rounded-full bg-[#0071E3] hover:bg-[#0077ED] text-white font-display font-semibold text-[14px] cursor-pointer"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  if (!snapshot) return null;

  const trimmedQuery = searchQuery.trim();
  const displayedStandings = snapshot.standings.filter((row) => {
    if (filterMode === 'voted' && row.votes === 0) return false;
    if (trimmedQuery && !String(row.posterNumber).includes(trimmedQuery.replace('#', ''))) {
      return false;
    }
    return true;
  });

  const participationPercent =
    snapshot.estimatedEmployees > 0
      ? Math.min(100, Number(((snapshot.uniqueVoters / snapshot.estimatedEmployees) * 100).toFixed(1)))
      : 0;

  return (
    <div className="w-full max-w-5xl mx-auto px-4 sm:px-6 pt-5 pb-16">
      {/* Toast Notification */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-16 left-4 right-4 z-50 flex justify-center pointer-events-none"
        >
          <div className="bg-[#1D1D1F] text-white px-4 py-2.5 rounded-full shadow-lg flex items-center gap-2 text-[13px] font-medium">
            <CheckCircle2 className="w-4 h-4 text-[#0071E3]" />
            <span>{toastMessage}</span>
          </div>
        </div>
      )}

      {/* Top Page Title & Controls Bar */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 mb-6">
        <div>
          <div className="flex items-center gap-2 text-[12px] font-medium text-[#6E6E73]">
            <span>{streamConnected ? 'Live updates active' : 'Reconnecting live feed'}</span>
            <span aria-hidden="true">·</span>
            <span>
              Updated{' '}
              {new Intl.DateTimeFormat('en-US', {
                hour: 'numeric',
                minute: '2-digit',
                second: '2-digit',
              }).format(new Date(snapshot.updatedAt))}
            </span>
          </div>
          <h1 className="font-display font-bold text-[28px] sm:text-[32px] leading-[1.15] tracking-[-0.025em] text-[#1D1D1F] mt-1">
            Live Leaderboard
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => fetchSnapshot(true)}
            disabled={refreshing}
            className="inline-flex items-center justify-center gap-1.5 h-[44px] px-4 rounded-xl bg-white hover:bg-[#EFEFF4] text-[#1D1D1F] text-[14px] font-semibold shadow-xs transition-colors cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={exporting}
            className="inline-flex items-center justify-center gap-1.5 h-[44px] px-4 rounded-xl bg-[#0071E3] hover:bg-[#0077ED] text-white text-[14px] font-semibold shadow-xs transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
          >
            {exporting ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Download className="w-4 h-4" />
            )}
            <span>Export CSV</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setAdminPin(null);
              setSnapshot(null);
            }}
            className="inline-flex items-center justify-center gap-1.5 h-[44px] px-3.5 rounded-xl bg-white hover:bg-[#EFEFF4] text-[#6E6E73] hover:text-[#1D1D1F] text-[13px] font-semibold shadow-xs transition-colors cursor-pointer whitespace-nowrap"
          >
            <LogOut className="w-4 h-4" />
            <span>Lock</span>
          </button>
        </div>
      </div>

      {/* Close Voting Toggle + Summary Metrics Row */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-8">
        {/* Total Votes Cast */}
        <div className="bg-white rounded-2xl p-5 shadow-[0_2px_16px_rgba(0,0,0,0.04)] flex flex-col justify-between">
          <div className="flex items-center justify-between text-[#6E6E73]">
            <span className="text-[13px] font-medium">Total Votes Cast</span>
            <Vote className="w-4 h-4 text-[#0071E3]" />
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="font-display font-bold text-[36px] leading-none tracking-tight text-[#1D1D1F] tabular-nums">
              {snapshot.totalVotes.toLocaleString()}
            </span>
            <span className="text-[13px] text-[#86868B]">
              across {snapshot.totalPosters} posters
            </span>
          </div>
        </div>

        {/* Employees Voted */}
        <div className="bg-white rounded-2xl p-5 shadow-[0_2px_16px_rgba(0,0,0,0.04)] flex flex-col justify-between">
          <div className="flex items-center justify-between text-[#6E6E73]">
            <span className="text-[13px] font-medium">Employees Who Voted</span>
            <Users className="w-4 h-4 text-[#0071E3]" />
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="font-display font-bold text-[36px] leading-none tracking-tight text-[#1D1D1F] tabular-nums">
              {snapshot.uniqueVoters.toLocaleString()}
            </span>
            <span className="text-[13px] text-[#86868B] tabular-nums">
              / ~{snapshot.estimatedEmployees} ({participationPercent}%)
            </span>
          </div>
        </div>

        {/* Close Voting Toggle Card */}
        <div className="bg-white rounded-2xl p-5 shadow-[0_2px_16px_rgba(0,0,0,0.04)] flex items-center justify-between gap-4">
          <div className="min-w-0">
            <span className="block text-[14px] font-display font-semibold text-[#1D1D1F]">
              Close voting
            </span>
            <span className="block text-[13px] text-[#6E6E73] mt-0.5">
              {snapshot.votingClosed
                ? 'New votes are blocked'
                : 'Employees can submit votes'}
            </span>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={snapshot.votingClosed}
            aria-label="Close voting"
            disabled={togglingVoting}
            onClick={handleToggleCloseVoting}
            className={`relative inline-flex h-8 w-14 shrink-0 items-center rounded-full transition-colors duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0071E3] focus-visible:ring-offset-2 disabled:opacity-50 ${
              snapshot.votingClosed ? 'bg-[#0071E3]' : 'bg-[#D1D1D6]'
            }`}
          >
            <span
              className={`inline-block h-6 w-6 transform rounded-full bg-white shadow-sm transition-transform duration-200 ${
                snapshot.votingClosed ? 'translate-x-7' : 'translate-x-1'
              }`}
            />
          </button>
        </div>
      </div>

      {/* Top 1, 2 & 3 Highest-Voted Posters */}
      <section aria-labelledby="podium-heading" className="mb-9">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-3.5 px-1">
          <div>
            <h2
              id="podium-heading"
              className="font-display font-semibold text-[20px] text-[#1D1D1F]"
            >
              Top 1, 2 &amp; 3 — Highest Voted Posters
            </h2>
            <p className="text-[13px] text-[#6E6E73]">
              Live ranking of the 3 highest vote-getters across all {snapshot.totalPosters}{' '}
              posters
            </p>
          </div>

          <button
            type="button"
            onClick={handleCopyTop3}
            disabled={snapshot.totalVotes === 0}
            className="inline-flex items-center justify-center gap-1.5 h-[40px] px-3.5 rounded-xl bg-white hover:bg-[#EFEFF4] text-[#1D1D1F] text-[13px] font-semibold shadow-xs transition-colors cursor-pointer whitespace-nowrap disabled:opacity-40 disabled:pointer-events-none self-start sm:self-auto"
          >
            <Copy className="w-3.5 h-3.5 text-[#0071E3]" />
            <span>Copy Top 3 Results</span>
          </button>
        </div>

        {/* One-line Highest Vote Executive Summary Strip */}
        {snapshot.podium[0]?.hasVotes && (
          <div className="bg-white rounded-2xl px-5 py-3.5 mb-4 shadow-[0_2px_12px_rgba(0,0,0,0.03)] border border-[#0071E3]/15 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[14px]">
              <span className="font-display font-semibold text-[#0071E3]">
                Highest Vote Leader
              </span>
              <span className="text-[#1D1D1F] font-semibold tabular-nums">
                {snapshot.podium[0].posterNumbers.map((n) => `Poster #${n}`).join(', ')}
              </span>
              <span aria-hidden="true" className="text-[#C7C7CC]">
                ·
              </span>
              <span className="font-mono font-semibold text-[#1D1D1F] tabular-nums">
                {snapshot.podium[0].votes.toLocaleString()}{' '}
                {snapshot.podium[0].votes === 1 ? 'vote' : 'votes'}
              </span>
              {snapshot.podium[0].isTied && (
                <span className="font-mono font-bold text-[12px] text-[#0071E3]">TIE</span>
              )}
            </div>
            {snapshot.podium[0].deltaLabel && (
              <span className="text-[13px] font-medium text-[#6E6E73] tabular-nums">
                {snapshot.podium[0].deltaLabel}
              </span>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {snapshot.podium.map((slot) => {
            const isFirst = slot.rank === 1;
            const Icon = slot.slotIndex === 0 ? Trophy : slot.slotIndex === 1 ? Medal : Award;
            const tierSubtitle =
              slot.rank === 1
                ? 'Highest Votes'
                : slot.rank === 2
                  ? '2nd Highest'
                  : '3rd Highest';

            return (
              <div
                key={slot.slotIndex}
                className={`bg-white rounded-2xl p-6 flex flex-col justify-between transition-all ${
                  isFirst && slot.hasVotes
                    ? 'shadow-[0_6px_28px_rgba(0,113,227,0.10)] ring-1 ring-[#0071E3]/25'
                    : 'shadow-[0_4px_20px_rgba(0,0,0,0.04)]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                        isFirst && slot.hasVotes
                          ? 'bg-[#0071E3] text-white'
                          : 'bg-[#F5F5F7] text-[#1D1D1F]'
                      }`}
                    >
                      <Icon className="w-5 h-5" />
                    </div>
                    <div>
                      <span className="block font-display font-semibold text-[16px] leading-tight text-[#1D1D1F]">
                        Top {slot.rank} · {slot.rankLabel}
                      </span>
                      <span className="block text-[12px] text-[#6E6E73] mt-0.5">
                        {tierSubtitle}
                      </span>
                    </div>
                  </div>

                  {slot.isTied && (
                    <span className="font-mono font-bold text-[12px] tracking-[0.06em] text-[#0071E3] pt-0.5">
                      TIE
                    </span>
                  )}
                </div>

                <div className="my-5">
                  {slot.hasVotes ? (
                    <>
                      <p className="font-display font-bold text-[32px] leading-[1.12] tracking-[-0.025em] text-[#1D1D1F] tabular-nums">
                        {slot.posterNumbers.length === 1
                          ? `Poster #${slot.posterNumbers[0]}`
                          : `Posters ${slot.posterNumbers.map((n) => `#${n}`).join(', ')}`}
                      </p>
                      <p className="text-[13px] text-[#6E6E73] mt-1.5 tabular-nums">
                        {slot.deltaLabel || `${slot.sharePercent}% of total votes`}
                      </p>
                    </>
                  ) : (
                    <>
                      <p className="font-display font-bold text-[32px] leading-[1.1] text-[#C7C7CC]">
                        —
                      </p>
                      <p className="text-[13px] text-[#86868B] mt-1.5">Awaiting votes</p>
                    </>
                  )}
                </div>

                <div className="pt-4 border-t border-black/[0.06]">
                  <div className="flex items-baseline justify-between mb-2">
                    <span className="text-[13px] font-medium text-[#6E6E73] tabular-nums">
                      {slot.hasVotes ? `${slot.sharePercent}% of all votes` : 'Vote count'}
                    </span>
                    <span className="font-display font-bold text-[22px] text-[#1D1D1F] tabular-nums">
                      {slot.votes.toLocaleString()}{' '}
                      <span className="text-[13px] font-medium text-[#6E6E73]">
                        {slot.votes === 1 ? 'vote' : 'votes'}
                      </span>
                    </span>
                  </div>
                  <div className="w-full h-2 bg-[#F5F5F7] rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        isFirst ? 'bg-[#0071E3]' : 'bg-[#0071E3]/65'
                      }`}
                      style={{ width: `${Math.min(100, slot.relativePercent)}%` }}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Complete 1-150 Standings Table */}
      <section aria-labelledby="all-posters-heading">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4 px-1">
          <div>
            <h2
              id="all-posters-heading"
              className="font-display font-semibold text-[20px] text-[#1D1D1F]"
            >
              All Posters (1–{TOTAL_POSTERS})
            </h2>
            <p className="text-[13px] text-[#6E6E73]">
              Sorted high to low by vote count · Posters with no votes show 0
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {/* Segmented Filter Control */}
            <div className="inline-flex items-center gap-1 p-1 bg-[#E8E8ED] rounded-xl">
              <button
                type="button"
                onClick={() => setFilterMode('all')}
                className={`px-3 py-1.5 text-[12px] font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                  filterMode === 'all'
                    ? 'bg-white text-[#1D1D1F] shadow-xs'
                    : 'text-[#6E6E73] hover:text-[#1D1D1F]'
                }`}
              >
                All 1–{TOTAL_POSTERS}
              </button>
              <button
                type="button"
                onClick={() => setFilterMode('voted')}
                className={`px-3 py-1.5 text-[12px] font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                  filterMode === 'voted'
                    ? 'bg-white text-[#1D1D1F] shadow-xs'
                    : 'text-[#6E6E73] hover:text-[#1D1D1F]'
                }`}
              >
                With Votes ({snapshot.standings.filter((s) => s.votes > 0).length})
              </button>
            </div>

            <div className="relative">
              <Search className="w-4 h-4 text-[#86868B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                inputMode="numeric"
                placeholder="Find poster #"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="h-9 w-40 bg-white rounded-xl pl-9 pr-3 text-[13px] text-[#1D1D1F] placeholder:text-[#86868B] shadow-xs outline-none focus:ring-2 focus:ring-[#0071E3]"
              />
            </div>
          </div>
        </div>

        <div className="bg-white rounded-2xl shadow-[0_4px_20px_rgba(0,0,0,0.04)] overflow-hidden">
          <div className="overflow-x-auto max-h-[540px] overflow-y-auto">
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 bg-[#F9F9FB] border-b border-black/[0.06] z-10">
                <tr className="text-[12px] font-semibold text-[#6E6E73]">
                  <th className="py-3.5 pl-5 pr-3 w-24">Rank</th>
                  <th className="py-3.5 px-3">Poster</th>
                  <th className="py-3.5 px-3 text-right">Votes</th>
                  <th className="py-3.5 pl-3 pr-5 text-right w-28">Share</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/[0.05] text-[14px]">
                {displayedStandings.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-10 text-center text-[#6E6E73]">
                      No posters match your filter.
                    </td>
                  </tr>
                ) : (
                  displayedStandings.map((row) => (
                    <tr
                      key={row.posterNumber}
                      className="hover:bg-[#F5F5F7]/70 transition-colors"
                    >
                      <td className="py-3 pl-5 pr-3 font-mono text-[13px] text-[#6E6E73] tabular-nums whitespace-nowrap">
                        {row.votes > 0 ? `#${row.rank}` : '—'}
                        {row.isTied && (
                          <span className="ml-2 font-mono font-bold text-[11px] text-[#0071E3]">
                            TIE
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 font-medium text-[#1D1D1F] tabular-nums">
                        Poster #{row.posterNumber}
                      </td>
                      <td className="py-3 px-3 text-right font-display font-semibold text-[15px] text-[#1D1D1F] tabular-nums">
                        {row.votes}
                      </td>
                      <td className="py-3 pl-3 pr-5 text-right font-mono text-[13px] text-[#86868B] tabular-nums">
                        {row.sharePercent.toFixed(1)}%
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
}
