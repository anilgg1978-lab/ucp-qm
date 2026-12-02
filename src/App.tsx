import { useCallback, useEffect, useState } from 'react';
import { TopHeader } from './components/TopHeader';
import { WelcomeScreen } from './components/WelcomeScreen';
import { EmployeeDetailsScreen } from './components/EmployeeDetailsScreen';
import { VoteScreen } from './components/VoteScreen';
import { ThankYouScreen } from './components/ThankYouScreen';
import { AlreadyVotedScreen } from './components/AlreadyVotedScreen';
import { AdminLeaderboardScreen } from './components/AdminLeaderboardScreen';
import { TOTAL_POSTERS } from './config';
import type {
  DuplicateReason,
  EmployeeSession,
  EmployeeStep,
  VoteRecord,
  VotingStatus,
} from './types';

function isAdminPath(pathname: string): boolean {
  return pathname === '/admin' || pathname.startsWith('/admin/');
}

const DEFAULT_STATUS: VotingStatus = {
  votingClosed: false,
  votingStartAt: null,
  votingEndAt: null,
  windowState: 'open',
  canVote: true,
  totalPosters: TOTAL_POSTERS,
};

export default function App() {
  const [routeIsAdmin, setRouteIsAdmin] = useState<boolean>(() =>
    isAdminPath(window.location.pathname),
  );
  const [step, setStep] = useState<EmployeeStep>('welcome');
  const [employee, setEmployee] = useState<EmployeeSession | null>(null);
  const [voteRecord, setVoteRecord] = useState<VoteRecord | null>(null);
  const [duplicateReason, setDuplicateReason] = useState<DuplicateReason>('both');
  const [votingStatus, setVotingStatus] = useState<VotingStatus>(DEFAULT_STATUS);
  const [loadingStatus, setLoadingStatus] = useState<boolean>(true);

  const navigate = useCallback((path: '/' | '/admin') => {
    if (window.location.pathname !== path) {
      window.history.pushState({}, '', path);
    }
    setRouteIsAdmin(isAdminPath(path));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setRouteIsAdmin(isAdminPath(window.location.pathname));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const refreshVotingStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/status');
      if (res.ok) {
        const data = (await res.json()) as VotingStatus;
        setVotingStatus(data);
      }
    } catch {
      // Keep last known status if offline
    } finally {
      setLoadingStatus(false);
    }
  }, []);

  useEffect(() => {
    refreshVotingStatus();
  }, [refreshVotingStatus]);

  // Periodically refresh voting window status on welcome screen so start/end times apply automatically
  useEffect(() => {
    if (routeIsAdmin || step !== 'welcome') return;
    const timer = setInterval(() => {
      refreshVotingStatus();
    }, 15000);
    return () => clearInterval(timer);
  }, [routeIsAdmin, step, refreshVotingStatus]);

  function handleBack() {
    if (routeIsAdmin) {
      navigate('/');
      refreshVotingStatus();
      return;
    }

    if (step === 'employee-details') {
      setStep('welcome');
    } else if (step === 'vote') {
      setStep('employee-details');
    } else if (step === 'already-voted') {
      setStep('employee-details');
    } else {
      setStep('welcome');
    }
  }

  function handleResetToWelcome() {
    setEmployee(null);
    setVoteRecord(null);
    setStep('welcome');
    refreshVotingStatus();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function handleVotingClosedDuringFlow() {
    setEmployee(null);
    setStep('welcome');
    refreshVotingStatus();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  const showHeader =
    routeIsAdmin ||
    step === 'employee-details' ||
    step === 'vote' ||
    step === 'already-voted';

  const headerTitle = routeIsAdmin ? 'Admin Portal' : 'Quality Month Poster Vote';

  return (
    <div className="min-h-screen flex flex-col bg-[#F5F5F7] text-[#1D1D1F]">
      {showHeader && (
        <TopHeader
          title={headerTitle}
          onBack={handleBack}
          onNavigateAdmin={() => navigate('/admin')}
          employee={routeIsAdmin ? null : employee}
          isAdmin={routeIsAdmin}
        />
      )}

      <main className="flex-1 flex flex-col w-full">
        {routeIsAdmin ? (
          <AdminLeaderboardScreen
            onVotingStatusChanged={(next) => setVotingStatus(next)}
          />
        ) : (
          <>
            {step === 'welcome' && (
              <WelcomeScreen
                votingStatus={votingStatus}
                loadingStatus={loadingStatus}
                onStartVoting={() => setStep('employee-details')}
                onNavigateAdmin={() => navigate('/admin')}
              />
            )}

            {step === 'employee-details' && (
              <EmployeeDetailsScreen
                initialEmployee={employee}
                onVerified={(emp) => {
                  setEmployee(emp);
                  setStep('vote');
                }}
                onAlreadyVoted={(record, reason) => {
                  setVoteRecord(record);
                  setDuplicateReason(reason ?? 'both');
                  setStep('already-voted');
                }}
                onVotingClosed={handleVotingClosedDuringFlow}
              />
            )}

            {step === 'vote' && employee && (
              <VoteScreen
                employee={employee}
                onVoteSubmitted={(record) => {
                  setVoteRecord(record);
                  setStep('thank-you');
                }}
                onAlreadyVoted={(record, reason) => {
                  setVoteRecord(record);
                  setDuplicateReason(reason ?? 'both');
                  setStep('already-voted');
                }}
                onVotingClosed={handleVotingClosedDuringFlow}
              />
            )}

            {step === 'thank-you' && voteRecord && (
              <ThankYouScreen record={voteRecord} onDone={handleResetToWelcome} />
            )}

            {step === 'already-voted' && voteRecord && (
              <AlreadyVotedScreen
                record={voteRecord}
                duplicateReason={duplicateReason}
                onBackToWelcome={handleResetToWelcome}
              />
            )}
          </>
        )}
      </main>
    </div>
  );
}
