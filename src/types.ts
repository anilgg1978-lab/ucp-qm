export type EmployeeStep =
  | 'welcome'
  | 'employee-details'
  | 'vote'
  | 'thank-you'
  | 'already-voted';

export interface EmployeeSession {
  employeeId: string;
  name: string;
}

export type DuplicateReason = 'employeeId' | 'name' | 'both';

export type VotingWindowState = 'open' | 'not-started' | 'ended' | 'closed-manual';

export interface VotingStatus {
  votingClosed: boolean;
  votingStartAt: string | null;
  votingEndAt: string | null;
  windowState: VotingWindowState;
  canVote: boolean;
  totalPosters: number;
}

export interface VoteRecord {
  employeeId: string;
  name: string;
  posterNumber: number;
  timestamp: string;
}

export interface PosterStanding {
  posterNumber: number;
  votes: number;
  rank: number;
  isTied: boolean;
  sharePercent: number;
}

export interface PodiumCardData {
  slotIndex: 0 | 1 | 2;
  rank: 1 | 2 | 3;
  rankLabel: string;
  posterNumbers: number[];
  votes: number;
  isTied: boolean;
  sharePercent: number;
  relativePercent: number;
  deltaLabel: string | null;
  hasVotes: boolean;
}

export interface AdminSnapshot {
  totalVotes: number;
  uniqueVoters: number;
  votingClosed: boolean;
  votingStartAt: string | null;
  votingEndAt: string | null;
  windowState: VotingWindowState;
  canVote: boolean;
  totalPosters: number;
  estimatedEmployees: number;
  updatedAt: string;
  podium: PodiumCardData[];
  standings: PosterStanding[];
  voters: VoteRecord[];
}
