import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Award,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Loader2,
  Lock,
  LogOut,
  Medal,
  Play,
  RefreshCw,
  Search,
  Square,
  Trash2,
  Trophy,
  Users,
  Vote,
  X,
} from 'lucide-react';
import { TOTAL_POSTERS } from '../config';
import type { AdminSnapshot, VotingStatus } from '../types';

interface AdminLeaderboardScreenProps {
  onVotingStatusChanged?: (status: VotingStatus) => void;
}

function toDatetimeLocalValue(iso: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function formatReadableDateTime(iso: string | null): string {
  if (!iso) return 'Not set';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Not set';
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}

function toVotingStatus(snap: AdminSnapshot): VotingStatus {
  return {
    votingClosed: snap.votingClosed,
    votingStartAt: snap.votingStartAt,
    votingEndAt: snap.votingEndAt,
    windowState: snap.windowState,
    canVote: snap.canVote,
    totalPosters: snap.totalPosters,
  };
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

  // Voting schedule (timing) form state
  const [startInput, setStartInput] = useState('');
  const [endInput, setEndInput] = useState('');
  const scheduleInitializedRef = useRef(false);
  const [savingSchedule, setSavingSchedule] = useState(false);
  const [scheduleError, setScheduleError] = useState<string | null>(null);

  // Individual vote management state
  const [voterSearchQuery, setVoterSearchQuery] = useState('');
  const [confirmDeleteVoteId, setConfirmDeleteVoteId] = useState<string | null>(null);
  const [deletingVoteId, setDeletingVoteId] = useState<string | null>(null);

  // Delete all data modal state
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [clearScheduleOnDelete, setClearScheduleOnDelete] = useState(false);
  const [deletingAll, setDeletingAll] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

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

  const handleLockAdmin = useCallback(() => {
    // Locking admin only clears local UI session — saved votes & active voting remain untouched on server
    setAdminPin(null);
    setSnapshot(null);
    scheduleInitializedRef.current = false;
    setConfirmDeleteVoteId(null);
    setVoterSearchQuery('');
  }, []);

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
          handleLockAdmin();
          return;
        }
        if (!res.ok) {
          throw new Error('Failed to load leaderboard data.');
        }
        const data = (await res.json()) as AdminSnapshot;
        setSnapshot(data);
        if (!scheduleInitializedRef.current) {
          setStartInput(toDatetimeLocalValue(data.votingStartAt));
          setEndInput(toDatetimeLocalValue(data.votingEndAt));
          scheduleInitializedRef.current = true;
        }
        onVotingStatusChanged?.(toVotingStatus(data));
        if (isManual) showToast('Leaderboard refreshed');
      } catch {
        setConnectionError('Could not load live standings. Check connection and retry.');
      } finally {
        setLoadingData(false);
        setRefreshing(false);
      }
    },
    [adminPin, handleLockAdmin, onVotingStatusChanged],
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
        if (!scheduleInitializedRef.current) {
          setStartInput(toDatetimeLocalValue(data.votingStartAt));
          setEndInput(toDatetimeLocalValue(data.votingEndAt));
          scheduleInitializedRef.current = true;
        }
        onVotingStatusChanged?.(toVotingStatus(data));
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

  async function handleSetVotingActive(shouldBeActive: boolean) {
    if (!adminPin || !snapshot || togglingVoting) return;
    setTogglingVoting(true);

    try {
      const res = await fetch('/api/admin/voting-status', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-pin': adminPin,
        },
        body: JSON.stringify({
          votingClosed: !shouldBeActive,
          clearBlockingSchedule: shouldBeActive,
        }),
      });
      if (res.status === 401) {
        handleLockAdmin();
        return;
      }
      if (!res.ok) {
        throw new Error('Unable to update voting state.');
      }
      const data = (await res.json()) as AdminSnapshot;
      setSnapshot(data);
      setStartInput(toDatetimeLocalValue(data.votingStartAt));
      setEndInput(toDatetimeLocalValue(data.votingEndAt));
      onVotingStatusChanged?.(toVotingStatus(data));
      showToast(
        shouldBeActive
          ? 'Voting started — votes stay saved even after locking admin'
          : 'Voting stopped — new votes are paused',
      );
    } catch {
      showToast('Failed to update voting status');
    } finally {
      setTogglingVoting(false);
    }
  }

  async function handleDeleteIndividualVote(employeeId: string) {
    if (!adminPin || deletingVoteId) return;
    setDeletingVoteId(employeeId);

    try {
      const res = await fetch(`/api/admin/votes/${encodeURIComponent(employeeId)}`, {
        method: 'DELETE',
        headers: {
          'x-admin-pin': adminPin,
        },
      });
      if (res.status === 401) {
        handleLockAdmin();
        return;
      }
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || 'Could not delete vote');
        return;
      }
      if (data.snapshot) {
        const nextSnap = data.snapshot as AdminSnapshot;
        setSnapshot(nextSnap);
        onVotingStatusChanged?.(toVotingStatus(nextSnap));
      }
      setConfirmDeleteVoteId(null);
      showToast(`Deleted vote for ${employeeId}`);
    } catch {
      showToast('Network error while deleting vote');
    } finally {
      setDeletingVoteId(null);
    }
  }

  async function handleSaveSchedule(e: FormEvent) {
    e.preventDefault();
    if (!adminPin || savingSchedule) return;
    setScheduleError(null);

    const startIso = startInput ? new Date(startInput).toISOString() : null;
    const endIso = endInput ? new Date(endInput).toISOString() : null;

    if (startIso && endIso && Date.parse(endIso) <= Date.parse(startIso)) {
      setScheduleError('End time must be after the start time.');
      return;
    }

    setSavingSchedule(true);
    try {
      const res = await fetch('/api/admin/schedule', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-pin': adminPin,
        },
        body: JSON.stringify({
          votingStartAt: startIso,
          votingEndAt: endIso,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setScheduleError(data.error || 'Could not save voting timing.');
        setSavingSchedule(false);
        return;
      }
      const updated = data as AdminSnapshot;
      setSnapshot(updated);
      setStartInput(toDatetimeLocalValue(updated.votingStartAt));
      setEndInput(toDatetimeLocalValue(updated.votingEndAt));
      onVotingStatusChanged?.(toVotingStatus(updated));
      showToast('Voting schedule saved');
    } catch {
      setScheduleError('Network error while saving schedule.');
    } finally {
      setSavingSchedule(false);
    }
  }

  async function handleClearSchedule() {
    if (!adminPin || savingSchedule) return;
    setScheduleError(null);
    setSavingSchedule(true);

    try {
      const res = await fetch('/api/admin/schedule', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-pin': adminPin,
        },
        body: JSON.stringify({ votingStartAt: null, votingEndAt: null }),
      });
      if (!res.ok) {
        throw new Error('Failed to clear schedule');
      }
      const updated = (await res.json()) as AdminSnapshot;
      setSnapshot(updated);
      setStartInput('');
      setEndInput('');
      onVotingStatusChanged?.(toVotingStatus(updated));
      showToast('Voting schedule cleared');
    } catch {
      setScheduleError('Unable to clear schedule. Please try again.');
    } finally {
      setSavingSchedule(false);
    }
  }

  async function handleConfirmDeleteAll() {
    if (!adminPin || deletingAll || deleteConfirmText.trim().toUpperCase() !== 'DELETE') return;
    setDeletingAll(true);
    setDeleteError(null);

    try {
      const res = await fetch('/api/admin/data', {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-pin': adminPin,
        },
        body: JSON.stringify({ clearSchedule: clearScheduleOnDelete }),
      });
      const data = await res.json();
      if (!res.ok) {
        setDeleteError(data.error || 'Failed to delete data.');
        setDeletingAll(false);
        return;
      }
      if (data.snapshot) {
        const nextSnap = data.snapshot as AdminSnapshot;
        setSnapshot(nextSnap);
        onVotingStatusChanged?.(toVotingStatus(nextSnap));
        if (clearScheduleOnDelete) {
          setStartInput('');
          setEndInput('');
        }
      }
      setDeleteModalOpen(false);
      setDeleteConfirmText('');
      setClearScheduleOnDelete(false);
      showToast(`Deleted ${data.deletedCount ?? 0} saved votes`);
    } catch {
      setDeleteError('Network error while deleting data. Please try again.');
    } finally {
      setDeletingAll(false);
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

  const normalizedVoterQuery = voterSearchQuery.trim().toLowerCase();
  const displayedVoters = snapshot.voters.filter((voter) => {
    if (!normalizedVoterQuery) return true;
    const cleanNumQuery = normalizedVoterQuery.replace('#', '');
    return (
      voter.employeeId.toLowerCase().includes(normalizedVoterQuery) ||
      voter.name.toLowerCase().includes(normalizedVoterQuery) ||
      String(voter.posterNumber).includes(cleanNumQuery)
    );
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
            onClick={handleLockAdmin}
            className="inline-flex items-center justify-center gap-1.5 h-[44px] px-3.5 rounded-xl bg-white hover:bg-[#EFEFF4] text-[#6E6E73] hover:text-[#1D1D1F] text-[13px] font-semibold shadow-xs transition-colors cursor-pointer whitespace-nowrap"
          >
            <LogOut className="w-4 h-4" />
            <span>Lock</span>
          </button>
        </div>
      </div>

      {/* Voting Control + Summary Metrics Row */}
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

        {/* Start / Stop Voting Control Card */}
        <div className="bg-white rounded-2xl p-5 shadow-[0_2px_16px_rgba(0,0,0,0.04)] flex flex-col justify-between gap-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <span className="block text-[14px] font-display font-semibold text-[#1D1D1F]">
                {snapshot.canVote ? 'Voting Active' : 'Voting Stopped'}
              </span>
              <span className="block text-[12px] leading-[17px] text-[#6E6E73] mt-0.5">
                {snapshot.canVote
                  ? 'All submitted votes stay saved even after you lock admin.'
                  : snapshot.windowState === 'ended'
                    ? 'Scheduled window ended. Start again to reopen.'
                    : snapshot.windowState === 'not-started'
                      ? 'Scheduled for later. Start now to open early.'
                      : 'New votes are blocked until you start voting.'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {snapshot.canVote ? (
              <button
                type="button"
                disabled={togglingVoting}
                onClick={() => handleSetVotingActive(false)}
                className="w-full h-[40px] px-4 rounded-xl bg-[#F5F5F7] hover:bg-[#FFDAD6]/70 text-[#1D1D1F] hover:text-[#93000A] text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
              >
                {togglingVoting ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Square className="w-3.5 h-3.5 fill-current" />
                )}
                <span>Stop Voting</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={togglingVoting}
                onClick={() => handleSetVotingActive(true)}
                className="w-full h-[40px] px-4 rounded-xl bg-[#0071E3] hover:bg-[#0077ED] text-white text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
              >
                {togglingVoting ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Play className="w-3.5 h-3.5 fill-current" />
                )}
                <span>Start Voting</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Voting Timing Schedule Card */}
      <section
        aria-labelledby="timing-heading"
        className="bg-white rounded-2xl p-5 sm:p-6 shadow-[0_2px_16px_rgba(0,0,0,0.04)] mb-8"
      >
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#F5F5F7] text-[#0071E3] flex items-center justify-center shrink-0">
              <Clock className="w-5 h-5" />
            </div>
            <div>
              <h2
                id="timing-heading"
                className="font-display font-semibold text-[17px] text-[#1D1D1F]"
              >
                Voting Schedule &amp; Timing
              </h2>
              <p className="text-[13px] text-[#6E6E73]">
                Votes are accepted and saved automatically within the configured window
              </p>
            </div>
          </div>

          <span className="text-[12px] font-semibold text-[#0071E3] sm:text-right">
            {snapshot.windowState === 'open'
              ? 'Window Open'
              : snapshot.windowState === 'not-started'
                ? 'Scheduled · Not Started'
                : snapshot.windowState === 'ended'
                  ? 'Window Ended'
                  : 'Manually Closed'}
          </span>
        </div>

        <form onSubmit={handleSaveSchedule} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="voting-start-time"
                className="block text-[13px] font-medium text-[#1D1D1F] mb-1.5"
              >
                Start Date &amp; Time
              </label>
              <input
                id="voting-start-time"
                type="datetime-local"
                value={startInput}
                onChange={(e) => {
                  setStartInput(e.target.value);
                  if (scheduleError) setScheduleError(null);
                }}
                className="w-full h-11 rounded-xl bg-[#F5F5F7] px-3.5 text-[14px] text-[#1D1D1F] outline-none focus:bg-white focus:ring-2 focus:ring-[#0071E3] transition-all tabular-nums"
              />
            </div>

            <div>
              <label
                htmlFor="voting-end-time"
                className="block text-[13px] font-medium text-[#1D1D1F] mb-1.5"
              >
                End Date &amp; Time
              </label>
              <input
                id="voting-end-time"
                type="datetime-local"
                value={endInput}
                onChange={(e) => {
                  setEndInput(e.target.value);
                  if (scheduleError) setScheduleError(null);
                }}
                className="w-full h-11 rounded-xl bg-[#F5F5F7] px-3.5 text-[14px] text-[#1D1D1F] outline-none focus:bg-white focus:ring-2 focus:ring-[#0071E3] transition-all tabular-nums"
              />
            </div>
          </div>

          {scheduleError && (
            <div
              role="alert"
              className="rounded-xl bg-[#FFDAD6] text-[#93000A] px-3.5 py-2.5 text-[13px] font-medium flex items-center gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{scheduleError}</span>
            </div>
          )}

          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-1">
            <p className="text-[12px] text-[#6E6E73] tabular-nums">
              Saved window:{' '}
              <span className="font-medium text-[#1D1D1F]">
                {snapshot.votingStartAt || snapshot.votingEndAt
                  ? `${formatReadableDateTime(snapshot.votingStartAt)} → ${formatReadableDateTime(snapshot.votingEndAt)}`
                  : 'Always open (no time limit set)'}
              </span>
            </p>

            <div className="flex items-center gap-2 shrink-0">
              {(snapshot.votingStartAt || snapshot.votingEndAt || startInput || endInput) && (
                <button
                  type="button"
                  disabled={savingSchedule}
                  onClick={handleClearSchedule}
                  className="h-[40px] px-4 rounded-xl bg-[#F5F5F7] hover:bg-[#E8E8ED] text-[#1D1D1F] text-[13px] font-semibold transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                >
                  Clear Timing
                </button>
              )}
              <button
                type="submit"
                disabled={savingSchedule}
                className="h-[40px] px-5 rounded-xl bg-[#0071E3] hover:bg-[#0077ED] text-white text-[13px] font-semibold transition-colors cursor-pointer disabled:opacity-50 inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                {savingSchedule && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Save Timing</span>
              </button>
            </div>
          </div>
        </form>
      </section>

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

      {/* Individual Votes Management — Delete Single Vote */}
      <section aria-labelledby="individual-votes-heading" className="mt-9">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4 px-1">
          <div>
            <h2
              id="individual-votes-heading"
              className="font-display font-semibold text-[20px] text-[#1D1D1F]"
            >
              Individual Votes ({snapshot.voters.length.toLocaleString()})
            </h2>
            <p className="text-[13px] text-[#6E6E73]">
              Remove an individual trial or duplicate ballot so that employee can vote again
            </p>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-[#86868B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              placeholder="Search ID, name, or #"
              value={voterSearchQuery}
              onChange={(e) => setVoterSearchQuery(e.target.value)}
              className="h-9 w-56 bg-white rounded-xl pl-9 pr-3 text-[13px] text-[#1D1D1F] placeholder:text-[#86868B] shadow-xs outline-none focus:ring-2 focus:ring-[#0071E3]"
            />
          </div>
        </div>

        <div className="bg-white rounded-2xl shadow-[0_4px_20px_rgba(0,0,0,0.04)] overflow-hidden">
          <div className="overflow-x-auto max-h-[440px] overflow-y-auto">
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 bg-[#F9F9FB] border-b border-black/[0.06] z-10">
                <tr className="text-[12px] font-semibold text-[#6E6E73]">
                  <th className="py-3.5 pl-5 pr-3">Employee ID</th>
                  <th className="py-3.5 px-3">Full Name</th>
                  <th className="py-3.5 px-3 text-right">Poster</th>
                  <th className="py-3.5 px-3">Submitted</th>
                  <th className="py-3.5 pl-3 pr-5 text-right w-40">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/[0.05] text-[14px]">
                {displayedVoters.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-[#6E6E73]">
                      {snapshot.voters.length === 0
                        ? 'No votes have been recorded yet.'
                        : 'No submitted votes match your search.'}
                    </td>
                  </tr>
                ) : (
                  displayedVoters.map((voter) => {
                    const isConfirming = confirmDeleteVoteId === voter.employeeId;
                    const isDeleting = deletingVoteId === voter.employeeId;
                    return (
                      <tr
                        key={voter.employeeId}
                        className="hover:bg-[#F5F5F7]/70 transition-colors"
                      >
                        <td className="py-3 pl-5 pr-3 font-mono text-[13px] font-semibold text-[#1D1D1F] whitespace-nowrap">
                          {voter.employeeId}
                        </td>
                        <td className="py-3 px-3 font-medium text-[#1D1D1F]">
                          {voter.name}
                        </td>
                        <td className="py-3 px-3 text-right font-display font-semibold text-[15px] text-[#0071E3] tabular-nums whitespace-nowrap">
                          #{voter.posterNumber}
                        </td>
                        <td className="py-3 px-3 text-[13px] text-[#6E6E73] tabular-nums whitespace-nowrap">
                          {formatReadableDateTime(voter.timestamp)}
                        </td>
                        <td className="py-3 pl-3 pr-5 text-right whitespace-nowrap">
                          {isConfirming ? (
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                disabled={isDeleting}
                                onClick={() => setConfirmDeleteVoteId(null)}
                                className="h-8 px-2.5 rounded-lg bg-[#F5F5F7] hover:bg-[#E8E8ED] text-[#1D1D1F] text-[12px] font-semibold transition-colors cursor-pointer disabled:opacity-50"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                disabled={isDeleting}
                                onClick={() => handleDeleteIndividualVote(voter.employeeId)}
                                className="h-8 px-2.5 rounded-lg bg-[#BA1A1A] hover:bg-[#93000A] text-white text-[12px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50"
                              >
                                {isDeleting ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <span>Confirm</span>
                                )}
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={Boolean(deletingVoteId)}
                              onClick={() => setConfirmDeleteVoteId(voter.employeeId)}
                              className="inline-flex items-center gap-1 h-8 px-3 rounded-lg bg-[#FFDAD6]/55 hover:bg-[#FFDAD6] text-[#93000A] text-[12px] font-semibold transition-colors cursor-pointer disabled:opacity-40"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Delete</span>
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Admin Data Management — Delete All Data & Restart Voting */}
      <section
        aria-labelledby="data-management-heading"
        className="mt-9 bg-white rounded-2xl p-5 sm:p-6 shadow-[0_2px_16px_rgba(0,0,0,0.04)] border border-[#BA1A1A]/15 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4"
      >
        <div>
          <h2
            id="data-management-heading"
            className="font-display font-semibold text-[17px] text-[#1D1D1F]"
          >
            Reset &amp; Restart Complete Voting
          </h2>
          <p className="text-[13px] text-[#6E6E73] mt-0.5">
            Permanently erase all {snapshot.totalVotes.toLocaleString()} recorded votes to restart
            after a trial run. Export CSV first if you need a backup.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setDeleteConfirmText('');
            setDeleteError(null);
            setClearScheduleOnDelete(false);
            setDeleteModalOpen(true);
          }}
          className="inline-flex items-center justify-center gap-2 h-[44px] px-4 rounded-xl bg-[#FFDAD6]/70 hover:bg-[#FFDAD6] text-[#93000A] text-[14px] font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <Trash2 className="w-4 h-4" />
          <span>Delete All Data</span>
        </button>
      </section>

      {/* Delete All Data Confirmation Dialog */}
      {deleteModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-md"
        >
          <div className="w-full max-w-md bg-white rounded-2xl p-6 shadow-[0_24px_54px_rgba(0,0,0,0.22)]">
            <div className="flex items-start justify-between gap-3 mb-3">
              <div className="w-11 h-11 rounded-xl bg-[#FFDAD6] text-[#BA1A1A] flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <button
                type="button"
                aria-label="Close dialog"
                onClick={() => setDeleteModalOpen(false)}
                className="w-9 h-9 rounded-full bg-[#F5F5F7] text-[#6E6E73] hover:text-[#1D1D1F] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <h3
              id="delete-modal-title"
              className="font-display font-semibold text-[20px] text-[#1D1D1F]"
            >
              Delete all voting data?
            </h3>
            <p className="text-[14px] leading-[20px] text-[#6E6E73] mt-1.5">
              This will permanently remove all{' '}
              <strong className="text-[#1D1D1F]">
                {snapshot.totalVotes.toLocaleString()} saved{' '}
                {snapshot.totalVotes === 1 ? 'vote' : 'votes'}
              </strong>{' '}
              and reset every poster count to 0. This action cannot be undone.
            </p>

            <label className="mt-4 flex items-center gap-2.5 text-[13px] text-[#1D1D1F] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={clearScheduleOnDelete}
                onChange={(e) => setClearScheduleOnDelete(e.target.checked)}
                className="w-4 h-4 rounded accent-[#0071E3]"
              />
              <span>Also clear voting schedule timing &amp; reopen voting</span>
            </label>

            <div className="mt-4">
              <label
                htmlFor="delete-confirm-input"
                className="block text-[12px] font-semibold text-[#6E6E73] mb-1.5"
              >
                Type <span className="font-mono text-[#1D1D1F]">DELETE</span> to confirm
              </label>
              <input
                id="delete-confirm-input"
                type="text"
                autoComplete="off"
                placeholder="DELETE"
                value={deleteConfirmText}
                onChange={(e) => setDeleteConfirmText(e.target.value)}
                className="w-full h-11 rounded-xl bg-[#F5F5F7] px-3.5 font-mono text-[15px] text-[#1D1D1F] outline-none focus:bg-white focus:ring-2 focus:ring-[#BA1A1A]"
              />
            </div>

            {deleteError && (
              <div
                role="alert"
                className="mt-3 rounded-xl bg-[#FFDAD6] text-[#93000A] px-3.5 py-2 text-[13px] font-medium"
              >
                {deleteError}
              </div>
            )}

            <div className="mt-6 flex flex-col sm:flex-row gap-2.5">
              <button
                type="button"
                disabled={deletingAll}
                onClick={() => setDeleteModalOpen(false)}
                className="flex-1 h-[46px] rounded-full bg-[#F5F5F7] hover:bg-[#E8E8ED] text-[#1D1D1F] font-display font-semibold text-[15px] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingAll || deleteConfirmText.trim().toUpperCase() !== 'DELETE'}
                onClick={handleConfirmDeleteAll}
                className="flex-1 h-[46px] rounded-full bg-[#BA1A1A] hover:bg-[#93000A] text-white font-display font-semibold text-[15px] inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-40 disabled:pointer-events-none cursor-pointer"
              >
                {deletingAll ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Deleting...</span>
                  </>
                ) : (
                  <span>Delete All Data</span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
