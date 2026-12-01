import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { ADMIN_PIN, ESTIMATED_EMPLOYEES, TOTAL_POSTERS } from './src/config.ts';
import type {
  AdminSnapshot,
  PodiumCardData,
  PosterStanding,
  VoteRecord,
} from './src/types.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = path.resolve(__dirname, '.data');
const STORE_FILE = path.join(DATA_DIR, 'votes-store.json');

interface StoreData {
  votingClosed: boolean;
  votes: Record<string, VoteRecord>;
}

function loadStore(): StoreData {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (!fs.existsSync(STORE_FILE)) {
      const initial: StoreData = { votingClosed: false, votes: {} };
      fs.writeFileSync(STORE_FILE, JSON.stringify(initial, null, 2), 'utf-8');
      return initial;
    }
    const raw = fs.readFileSync(STORE_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as StoreData;
    if (typeof parsed.votingClosed !== 'boolean' || !parsed.votes || typeof parsed.votes !== 'object') {
      throw new Error('Malformed store file');
    }
    return parsed;
  } catch {
    const fallback: StoreData = { votingClosed: false, votes: {} };
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      fs.writeFileSync(STORE_FILE, JSON.stringify(fallback, null, 2), 'utf-8');
    } catch {
      // Ignore write failures in fallback
    }
    return fallback;
  }
}

function saveStore(data: StoreData): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(STORE_FILE, JSON.stringify(data, null, 2), 'utf-8');
  } catch (err) {
    console.error('Failed to persist votes store:', err);
  }
}

const store: StoreData = loadStore();
const sseClients = new Set<express.Response>();

function normalizeEmployeeId(raw: string): string {
  return raw.trim().toUpperCase();
}

function ordinalLabel(rank: number): string {
  if (rank === 1) return '1st';
  if (rank === 2) return '2nd';
  if (rank === 3) return '3rd';
  return `${rank}th`;
}

function buildSnapshot(data: StoreData): AdminSnapshot {
  const voters = Object.values(data.votes).sort(
    (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime(),
  );
  const totalVotes = voters.length;
  const uniqueVoters = voters.length;

  // Tally votes for every poster from 1 to TOTAL_POSTERS (0 if no votes)
  const counts = new Map<number, number>();
  for (let p = 1; p <= TOTAL_POSTERS; p++) {
    counts.set(p, 0);
  }
  for (const vote of voters) {
    if (vote.posterNumber >= 1 && vote.posterNumber <= TOTAL_POSTERS) {
      counts.set(vote.posterNumber, (counts.get(vote.posterNumber) || 0) + 1);
    }
  }

  // Sort high-to-low by vote count, then ascending by poster number
  const sortedEntries = Array.from(counts.entries())
    .map(([posterNumber, votes]) => ({ posterNumber, votes }))
    .sort((a, b) => b.votes - a.votes || a.posterNumber - b.posterNumber);

  // Count frequency of each positive vote total to detect ties
  const voteFrequency = new Map<number, number>();
  for (const item of sortedEntries) {
    if (item.votes > 0) {
      voteFrequency.set(item.votes, (voteFrequency.get(item.votes) || 0) + 1);
    }
  }

  // Standard competition ranking (1, 1, 3, ...)
  let currentRank = 0;
  let lastVotes = -1;
  const standings: PosterStanding[] = sortedEntries.map((item, index) => {
    if (item.votes !== lastVotes) {
      currentRank = index + 1;
      lastVotes = item.votes;
    }
    const isTied = item.votes > 0 && (voteFrequency.get(item.votes) || 0) > 1;
    const sharePercent =
      totalVotes > 0 ? Number(((item.votes / totalVotes) * 100).toFixed(1)) : 0;

    return {
      posterNumber: item.posterNumber,
      votes: item.votes,
      rank: currentRank,
      isTied,
      sharePercent,
    };
  });

  // Group voted posters by distinct highest vote counts for Top 1, Top 2, and Top 3
  const distinctTiers: Array<{ votes: number; posterNumbers: number[] }> = [];
  for (const s of standings) {
    if (s.votes <= 0) continue;
    const lastTier = distinctTiers[distinctTiers.length - 1];
    if (lastTier && lastTier.votes === s.votes) {
      lastTier.posterNumbers.push(s.posterNumber);
    } else {
      distinctTiers.push({ votes: s.votes, posterNumbers: [s.posterNumber] });
    }
  }

  const topVotes = distinctTiers[0]?.votes || 0;
  const secondVotes = distinctTiers[1]?.votes || 0;

  const podium: PodiumCardData[] = ([0, 1, 2] as const).map((slotIndex) => {
    const place = (slotIndex + 1) as 1 | 2 | 3;
    const tier = distinctTiers[slotIndex];

    if (!tier) {
      return {
        slotIndex,
        rank: place,
        rankLabel: ordinalLabel(place),
        posterNumbers: [],
        votes: 0,
        isTied: false,
        sharePercent: 0,
        relativePercent: 0,
        deltaLabel: null,
        hasVotes: false,
      };
    }

    const sharePercent =
      totalVotes > 0 ? Number(((tier.votes / totalVotes) * 100).toFixed(1)) : 0;
    const relativePercent =
      topVotes > 0 ? Math.round((tier.votes / topVotes) * 100) : 0;

    let deltaLabel: string | null = null;
    if (place === 1) {
      if (secondVotes > 0) {
        const lead = tier.votes - secondVotes;
        deltaLabel = `+${lead} ${lead === 1 ? 'vote' : 'votes'} ahead of Top 2`;
      } else {
        deltaLabel = 'Highest votes overall';
      }
    } else {
      const behind = topVotes - tier.votes;
      deltaLabel = `${behind} ${behind === 1 ? 'vote' : 'votes'} behind Top 1`;
    }

    return {
      slotIndex,
      rank: place,
      rankLabel: ordinalLabel(place),
      posterNumbers: tier.posterNumbers,
      votes: tier.votes,
      isTied: tier.posterNumbers.length > 1,
      sharePercent,
      relativePercent,
      deltaLabel,
      hasVotes: true,
    };
  });

  return {
    totalVotes,
    uniqueVoters,
    votingClosed: data.votingClosed,
    totalPosters: TOTAL_POSTERS,
    estimatedEmployees: ESTIMATED_EMPLOYEES,
    updatedAt: new Date().toISOString(),
    podium,
    standings,
    voters,
  };
}

function broadcastSnapshot(): void {
  if (sseClients.size === 0) return;
  const payload = `data: ${JSON.stringify(buildSnapshot(store))}\n\n`;
  for (const client of sseClients) {
    try {
      client.write(payload);
    } catch {
      sseClients.delete(client);
    }
  }
}

function isValidAdminPin(pin: unknown): boolean {
  return typeof pin === 'string' && pin.trim() === ADMIN_PIN;
}

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

async function startServer() {
  const app = express();
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // Public voting status
  app.get('/api/status', (_req, res) => {
    res.json({
      votingClosed: store.votingClosed,
      totalPosters: TOTAL_POSTERS,
    });
  });

  // Check if an Employee ID has already voted (read-only)
  app.get('/api/votes/check/:employeeId', (req, res) => {
    const normalizedId = normalizeEmployeeId(req.params.employeeId || '');
    if (!normalizedId || normalizedId.length > 64) {
      res.status(400).json({ error: 'Please enter a valid Employee ID.' });
      return;
    }

    const existing = store.votes[normalizedId];
    if (existing) {
      res.json({
        alreadyVoted: true,
        vote: existing,
        votingClosed: store.votingClosed,
      });
      return;
    }

    res.json({
      alreadyVoted: false,
      votingClosed: store.votingClosed,
    });
  });

  // Create a vote (create-only, immutable; Employee ID is the unique key)
  app.post('/api/votes', (req, res) => {
    if (store.votingClosed) {
      res.status(403).json({
        votingClosed: true,
        error: 'Voting is currently closed. No new ballots can be submitted.',
      });
      return;
    }

    const { employeeId, name, posterNumber } = req.body as {
      employeeId?: string;
      name?: string;
      posterNumber?: unknown;
    };

    const normalizedId = typeof employeeId === 'string' ? normalizeEmployeeId(employeeId) : '';
    const trimmedName = typeof name === 'string' ? name.trim() : '';

    if (!normalizedId || normalizedId.length > 64) {
      res.status(400).json({ error: 'Employee ID is required.' });
      return;
    }
    if (!trimmedName || trimmedName.length < 2 || trimmedName.length > 120) {
      res.status(400).json({ error: 'Full Name is required (at least 2 characters).' });
      return;
    }

    const parsedNum = Number(posterNumber);
    if (
      typeof posterNumber === 'boolean' ||
      !Number.isInteger(parsedNum) ||
      parsedNum < 1 ||
      parsedNum > TOTAL_POSTERS
    ) {
      res.status(400).json({
        error: `Poster number must be a whole number between 1 and ${TOTAL_POSTERS}.`,
      });
      return;
    }

    // Enforce one vote per employee (immutable document keyed by Employee ID)
    const existing = store.votes[normalizedId];
    if (existing) {
      res.status(409).json({
        alreadyVoted: true,
        vote: existing,
        error: 'You have already voted.',
      });
      return;
    }

    const record: VoteRecord = {
      employeeId: normalizedId,
      name: trimmedName,
      posterNumber: parsedNum,
      timestamp: new Date().toISOString(),
    };

    store.votes[normalizedId] = record;
    saveStore(store);
    broadcastSnapshot();

    res.status(201).json({ vote: record });
  });

  // Admin PIN verification
  app.post('/api/admin/auth', (req, res) => {
    const { pin } = req.body as { pin?: string };
    if (isValidAdminPin(pin)) {
      res.json({ authenticated: true });
      return;
    }
    res.status(401).json({ error: 'Incorrect admin PIN. Please try again.' });
  });

  // Admin snapshot fetch
  app.get('/api/admin/snapshot', (req, res) => {
    if (!isValidAdminPin(req.headers['x-admin-pin'])) {
      res.status(401).json({ error: 'Admin authorization required.' });
      return;
    }
    res.json(buildSnapshot(store));
  });

  // Admin real-time SSE stream
  app.get('/api/admin/stream', (req, res) => {
    const pin = typeof req.query.pin === 'string' ? req.query.pin : '';
    if (!isValidAdminPin(pin)) {
      res.status(401).json({ error: 'Admin authorization required.' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    sseClients.add(res);
    res.write(`data: ${JSON.stringify(buildSnapshot(store))}\n\n`);

    const heartbeat = setInterval(() => {
      try {
        res.write(': heartbeat\n\n');
      } catch {
        clearInterval(heartbeat);
        sseClients.delete(res);
      }
    }, 25000);

    req.on('close', () => {
      clearInterval(heartbeat);
      sseClients.delete(res);
    });
  });

  // Admin toggle voting open/closed
  app.post('/api/admin/voting-status', (req, res) => {
    if (!isValidAdminPin(req.headers['x-admin-pin'])) {
      res.status(401).json({ error: 'Admin authorization required.' });
      return;
    }

    const { votingClosed } = req.body as { votingClosed?: unknown };
    if (typeof votingClosed !== 'boolean') {
      res.status(400).json({ error: 'votingClosed boolean is required.' });
      return;
    }

    store.votingClosed = votingClosed;
    saveStore(store);
    broadcastSnapshot();

    res.json({ votingClosed: store.votingClosed });
  });

  // Admin CSV export: Poster tally (1-150) + Raw voter list
  app.get('/api/admin/export-csv', (req, res) => {
    if (!isValidAdminPin(req.headers['x-admin-pin'])) {
      res.status(401).json({ error: 'Admin authorization required.' });
      return;
    }

    const snapshot = buildSnapshot(store);
    const lines: string[] = [];

    lines.push('POSTER VOTE TALLY (1-' + TOTAL_POSTERS + ')');
    lines.push('Rank,Poster Number,Votes,Status,Share (%)');
    for (const row of snapshot.standings) {
      lines.push(
        [
          row.votes > 0 ? row.rank : '-',
          row.posterNumber,
          row.votes,
          row.isTied ? 'TIE' : '',
          `${row.sharePercent}%`,
        ]
          .map(escapeCsvCell)
          .join(','),
      );
    }

    lines.push('');
    lines.push('RAW VOTER LIST');
    lines.push('Employee ID,Full Name,Poster Number,Timestamp');
    for (const voter of snapshot.voters) {
      lines.push(
        [voter.employeeId, voter.name, voter.posterNumber, voter.timestamp]
          .map(escapeCsvCell)
          .join(','),
      );
    }

    const csv = lines.join('\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="quality-month-poster-vote-export.csv"',
    );
    res.send(csv);
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Quality Month Poster Vote server listening on http://localhost:${PORT}`);
  });
}

startServer();
