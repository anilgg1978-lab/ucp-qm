import express from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { ADMIN_PIN, ESTIMATED_EMPLOYEES, TOTAL_POSTERS } from '../config.ts';
import type {
  AdminSnapshot,
  DuplicateReason,
  PodiumCardData,
  PosterStanding,
  VoteRecord,
  VotingWindowState,
} from '../types.ts';

interface StoreData {
  votingClosed: boolean;
  votingStartAt: string | null;
  votingEndAt: string | null;
  votes: Record<string, VoteRecord>;
}

const DATA_DIR = process.env.VERCEL
  ? path.join(os.tmpdir(), 'quality-month-vote-data')
  : path.resolve(process.cwd(), '.data');
const STORE_FILE = path.join(DATA_DIR, 'votes-store.json');

const KV_URL = (
  process.env.KV_REST_API_URL ||
  process.env.UPSTASH_REDIS_REST_URL ||
  ''
).replace(/\/+$/, '');
const KV_TOKEN =
  process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '';
const KV_KEY = 'quality-month:poster-vote:store-v1';
const USE_REMOTE_KV = Boolean(KV_URL && KV_TOKEN);

function createEmptyStore(): StoreData {
  return {
    votingClosed: false,
    votingStartAt: null,
    votingEndAt: null,
    votes: {},
  };
}

function normalizeStore(raw: unknown): StoreData {
  if (!raw || typeof raw !== 'object') {
    return createEmptyStore();
  }
  const obj = raw as Partial<StoreData>;
  return {
    votingClosed: Boolean(obj.votingClosed),
    votingStartAt:
      typeof obj.votingStartAt === 'string' && !Number.isNaN(Date.parse(obj.votingStartAt))
        ? obj.votingStartAt
        : null,
    votingEndAt:
      typeof obj.votingEndAt === 'string' && !Number.isNaN(Date.parse(obj.votingEndAt))
        ? obj.votingEndAt
        : null,
    votes: obj.votes && typeof obj.votes === 'object' ? obj.votes : {},
  };
}

function parseStorePayload(raw: string): StoreData | null {
  try {
    let parsed: unknown = JSON.parse(raw);
    // Recover gracefully if a previous write double-encoded the JSON string
    if (typeof parsed === 'string') {
      parsed = JSON.parse(parsed);
    }
    if (!parsed || typeof parsed !== 'object') {
      return null;
    }
    return normalizeStore(parsed);
  } catch {
    return null;
  }
}

function loadStoreFromDisk(fallback?: StoreData): StoreData {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (!fs.existsSync(STORE_FILE)) {
      const initial = fallback ?? createEmptyStore();
      fs.writeFileSync(STORE_FILE, JSON.stringify(initial, null, 2), 'utf-8');
      return initial;
    }
    const raw = fs.readFileSync(STORE_FILE, 'utf-8');
    const parsed = parseStorePayload(raw);
    if (parsed) {
      return parsed;
    }
    return fallback ?? createEmptyStore();
  } catch (err) {
    console.error('Failed to read votes store from disk, preserving last known state:', err);
    return fallback ?? createEmptyStore();
  }
}

function saveStoreToDisk(data: StoreData): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmpFile = `${STORE_FILE}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(data, null, 2), 'utf-8');
    fs.renameSync(tmpFile, STORE_FILE);
  } catch (err) {
    console.error('Failed to persist votes store to disk:', err);
  }
}

let cachedStore: StoreData = loadStoreFromDisk();

let storeLockQueue: Promise<void> = Promise.resolve();
function withStoreLock<T>(operation: () => Promise<T>): Promise<T> {
  const run = storeLockQueue.then(operation, operation);
  storeLockQueue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

async function readStore(): Promise<StoreData> {
  if (USE_REMOTE_KV) {
    try {
      const res = await fetch(KV_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${KV_TOKEN}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(['GET', KV_KEY]),
      });
      if (res.ok) {
        const payload = (await res.json()) as { result?: string | null };
        if (typeof payload.result === 'string' && payload.result.length > 0) {
          const parsed = parseStorePayload(payload.result);
          if (parsed) {
            cachedStore = parsed;
            saveStoreToDisk(cachedStore);
            return cachedStore;
          }
        }
        return cachedStore;
      }
      console.error(`Remote KV read returned HTTP ${res.status}`);
    } catch (err) {
      console.error('Remote KV read failed, falling back to local store:', err);
    }
  }

  cachedStore = loadStoreFromDisk(cachedStore);
  return cachedStore;
}

async function writeStore(data: StoreData): Promise<void> {
  cachedStore = data;
  saveStoreToDisk(data);

  if (USE_REMOTE_KV) {
    try {
      const res = await fetch(KV_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${KV_TOKEN}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(['SET', KV_KEY, JSON.stringify(data)]),
      });
      if (!res.ok) {
        console.error(`Remote KV write returned HTTP ${res.status}`);
      }
    } catch (err) {
      console.error('Remote KV write failed:', err);
    }
  }
}

const sseClients = new Set<express.Response>();

function normalizeEmployeeId(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ').toUpperCase();
}

function normalizeName(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ').toLowerCase();
}

function computeWindowState(data: StoreData): {
  windowState: VotingWindowState;
  canVote: boolean;
  blockMessage: string | null;
} {
  if (data.votingClosed) {
    return {
      windowState: 'closed-manual',
      canVote: false,
      blockMessage: 'Voting is currently closed by the organizer.',
    };
  }

  const now = Date.now();
  if (data.votingStartAt) {
    const startMs = Date.parse(data.votingStartAt);
    if (!Number.isNaN(startMs) && now < startMs) {
      return {
        windowState: 'not-started',
        canVote: false,
        blockMessage: 'Voting has not started yet. Please return during the scheduled voting window.',
      };
    }
  }

  if (data.votingEndAt) {
    const endMs = Date.parse(data.votingEndAt);
    if (!Number.isNaN(endMs) && now > endMs) {
      return {
        windowState: 'ended',
        canVote: false,
        blockMessage: 'The scheduled voting window has ended. No new ballots can be submitted.',
      };
    }
  }

  return {
    windowState: 'open',
    canVote: true,
    blockMessage: null,
  };
}

function findDuplicateVote(
  data: StoreData,
  normalizedId: string,
  normalizedName: string,
): { vote: VoteRecord; duplicateField: DuplicateReason; message: string } | null {
  const byId = normalizedId ? data.votes[normalizedId] : undefined;
  const byName = normalizedName
    ? Object.values(data.votes).find((v) => normalizeName(v.name) === normalizedName)
    : undefined;

  if (byId && byName) {
    return {
      vote: byId,
      duplicateField: 'both',
      message: 'A vote has already been submitted with this Employee ID and Full Name.',
    };
  }
  if (byId) {
    return {
      vote: byId,
      duplicateField: 'employeeId',
      message: 'This Employee ID has already been used to vote.',
    };
  }
  if (byName) {
    return {
      vote: byName,
      duplicateField: 'name',
      message: 'A vote has already been submitted under this Full Name.',
    };
  }
  return null;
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
  const { windowState, canVote } = computeWindowState(data);

  const counts = new Map<number, number>();
  for (let p = 1; p <= TOTAL_POSTERS; p++) {
    counts.set(p, 0);
  }
  for (const vote of voters) {
    if (vote.posterNumber >= 1 && vote.posterNumber <= TOTAL_POSTERS) {
      counts.set(vote.posterNumber, (counts.get(vote.posterNumber) || 0) + 1);
    }
  }

  const sortedEntries = Array.from(counts.entries())
    .map(([posterNumber, votes]) => ({ posterNumber, votes }))
    .sort((a, b) => b.votes - a.votes || a.posterNumber - b.posterNumber);

  const voteFrequency = new Map<number, number>();
  for (const item of sortedEntries) {
    if (item.votes > 0) {
      voteFrequency.set(item.votes, (voteFrequency.get(item.votes) || 0) + 1);
    }
  }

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
    votingStartAt: data.votingStartAt,
    votingEndAt: data.votingEndAt,
    windowState,
    canVote,
    totalPosters: TOTAL_POSTERS,
    estimatedEmployees: ESTIMATED_EMPLOYEES,
    updatedAt: new Date().toISOString(),
    podium,
    standings,
    voters,
  };
}

function broadcastSnapshot(data: StoreData): void {
  if (sseClients.size === 0) return;
  const payload = `data: ${JSON.stringify(buildSnapshot(data))}\n\n`;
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

export function createApiApp(): express.Express {
  const app = express();
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/status', async (_req, res) => {
    const store = await readStore();
    const { windowState, canVote } = computeWindowState(store);
    res.json({
      votingClosed: store.votingClosed,
      votingStartAt: store.votingStartAt,
      votingEndAt: store.votingEndAt,
      windowState,
      canVote,
      totalPosters: TOTAL_POSTERS,
    });
  });

  app.post('/api/votes/check', async (req, res) => {
    const store = await readStore();
    const { employeeId, name } = req.body as { employeeId?: string; name?: string };
    const normalizedId = typeof employeeId === 'string' ? normalizeEmployeeId(employeeId) : '';
    const trimmedName = typeof name === 'string' ? name.trim().replace(/\s+/g, ' ') : '';

    if (!normalizedId || normalizedId.length > 64) {
      res.status(400).json({ error: 'Please enter a valid Employee ID.' });
      return;
    }
    if (!trimmedName || trimmedName.length < 2 || trimmedName.length > 120) {
      res.status(400).json({ error: 'Please enter your Full Name.' });
      return;
    }

    const { windowState, canVote, blockMessage } = computeWindowState(store);
    const duplicate = findDuplicateVote(store, normalizedId, normalizeName(trimmedName));
    if (duplicate) {
      res.json({
        alreadyVoted: true,
        duplicateField: duplicate.duplicateField,
        vote: duplicate.vote,
        message: duplicate.message,
        votingClosed: !canVote,
        windowState,
        canVote,
      });
      return;
    }

    res.json({
      alreadyVoted: false,
      votingClosed: !canVote,
      windowState,
      canVote,
      blockMessage,
    });
  });

  app.get('/api/votes/check/:employeeId', async (req, res) => {
    const store = await readStore();
    const normalizedId = normalizeEmployeeId(req.params.employeeId || '');
    const queryName = typeof req.query.name === 'string' ? normalizeName(req.query.name) : '';
    if (!normalizedId || normalizedId.length > 64) {
      res.status(400).json({ error: 'Please enter a valid Employee ID.' });
      return;
    }

    const { windowState, canVote } = computeWindowState(store);
    const duplicate = findDuplicateVote(store, normalizedId, queryName);
    if (duplicate) {
      res.json({
        alreadyVoted: true,
        duplicateField: duplicate.duplicateField,
        vote: duplicate.vote,
        message: duplicate.message,
        votingClosed: !canVote,
        windowState,
        canVote,
      });
      return;
    }

    res.json({
      alreadyVoted: false,
      votingClosed: !canVote,
      windowState,
      canVote,
    });
  });

  app.post('/api/votes', async (req, res) => {
    const { employeeId, name, posterNumber } = req.body as {
      employeeId?: string;
      name?: string;
      posterNumber?: unknown;
    };

    const normalizedId = typeof employeeId === 'string' ? normalizeEmployeeId(employeeId) : '';
    const trimmedName = typeof name === 'string' ? name.trim().replace(/\s+/g, ' ') : '';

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

    await withStoreLock(async () => {
      const store = await readStore();
      const { windowState, canVote, blockMessage } = computeWindowState(store);
      if (!canVote) {
        res.status(403).json({
          votingClosed: true,
          windowState,
          error: blockMessage || 'Voting is currently closed.',
        });
        return;
      }

      const duplicate = findDuplicateVote(store, normalizedId, normalizeName(trimmedName));
      if (duplicate) {
        res.status(409).json({
          alreadyVoted: true,
          duplicateField: duplicate.duplicateField,
          vote: duplicate.vote,
          error: duplicate.message,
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
      await writeStore(store);
      broadcastSnapshot(store);

      res.status(201).json({ vote: record });
    });
  });

  app.post('/api/admin/auth', (req, res) => {
    const { pin } = req.body as { pin?: string };
    if (isValidAdminPin(pin)) {
      res.json({ authenticated: true });
      return;
    }
    res.status(401).json({ error: 'Incorrect admin PIN. Please try again.' });
  });

  app.get('/api/admin/snapshot', async (req, res) => {
    if (!isValidAdminPin(req.headers['x-admin-pin'])) {
      res.status(401).json({ error: 'Admin authorization required.' });
      return;
    }
    const store = await readStore();
    res.json(buildSnapshot(store));
  });

  app.get('/api/admin/stream', async (req, res) => {
    const pin = typeof req.query.pin === 'string' ? req.query.pin : '';
    if (!isValidAdminPin(pin)) {
      res.status(401).json({ error: 'Admin authorization required.' });
      return;
    }

    const store = await readStore();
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

  app.post('/api/admin/voting-status', async (req, res) => {
    if (!isValidAdminPin(req.headers['x-admin-pin'])) {
      res.status(401).json({ error: 'Admin authorization required.' });
      return;
    }

    const { votingClosed, clearBlockingSchedule } = req.body as {
      votingClosed?: unknown;
      clearBlockingSchedule?: unknown;
    };
    if (typeof votingClosed !== 'boolean') {
      res.status(400).json({ error: 'votingClosed boolean is required.' });
      return;
    }

    await withStoreLock(async () => {
      const store = await readStore();
      store.votingClosed = votingClosed;

      // If admin explicitly clicks Start Voting while a past end-time or future start-time blocks voting,
      // clear only the blocking timestamp so voting starts immediately without erasing any saved votes.
      if (!votingClosed && clearBlockingSchedule) {
        const now = Date.now();
        if (store.votingStartAt && Date.parse(store.votingStartAt) > now) {
          store.votingStartAt = null;
        }
        if (store.votingEndAt && Date.parse(store.votingEndAt) < now) {
          store.votingEndAt = null;
        }
      }

      await writeStore(store);
      broadcastSnapshot(store);

      res.json(buildSnapshot(store));
    });
  });

  app.post('/api/admin/schedule', async (req, res) => {
    if (!isValidAdminPin(req.headers['x-admin-pin'])) {
      res.status(401).json({ error: 'Admin authorization required.' });
      return;
    }

    const { votingStartAt, votingEndAt } = req.body as {
      votingStartAt?: string | null;
      votingEndAt?: string | null;
    };

    let parsedStart: string | null = null;
    let parsedEnd: string | null = null;

    if (votingStartAt !== null && votingStartAt !== undefined && votingStartAt !== '') {
      const ms = Date.parse(String(votingStartAt));
      if (Number.isNaN(ms)) {
        res.status(400).json({ error: 'Invalid start date and time.' });
        return;
      }
      parsedStart = new Date(ms).toISOString();
    }

    if (votingEndAt !== null && votingEndAt !== undefined && votingEndAt !== '') {
      const ms = Date.parse(String(votingEndAt));
      if (Number.isNaN(ms)) {
        res.status(400).json({ error: 'Invalid end date and time.' });
        return;
      }
      parsedEnd = new Date(ms).toISOString();
    }

    if (parsedStart && parsedEnd && Date.parse(parsedEnd) <= Date.parse(parsedStart)) {
      res.status(400).json({ error: 'End time must be after the start time.' });
      return;
    }

    await withStoreLock(async () => {
      const store = await readStore();
      store.votingStartAt = parsedStart;
      store.votingEndAt = parsedEnd;
      await writeStore(store);
      broadcastSnapshot(store);

      res.json(buildSnapshot(store));
    });
  });

  app.delete('/api/admin/votes/:employeeId', async (req, res) => {
    if (!isValidAdminPin(req.headers['x-admin-pin'])) {
      res.status(401).json({ error: 'Admin authorization required.' });
      return;
    }

    const rawId = req.params.employeeId || '';
    const normalizedId = normalizeEmployeeId(rawId);
    if (!normalizedId || normalizedId.length > 64) {
      res.status(400).json({ error: 'Invalid Employee ID.' });
      return;
    }

    await withStoreLock(async () => {
      const store = await readStore();
      if (!store.votes[normalizedId]) {
        res.status(404).json({ error: 'Vote record not found.' });
        return;
      }

      delete store.votes[normalizedId];
      await writeStore(store);
      broadcastSnapshot(store);

      res.json({
        ok: true,
        deletedEmployeeId: normalizedId,
        snapshot: buildSnapshot(store),
      });
    });
  });

  app.delete('/api/admin/data', async (req, res) => {
    if (!isValidAdminPin(req.headers['x-admin-pin'])) {
      res.status(401).json({ error: 'Admin authorization required.' });
      return;
    }

    const clearSchedule = Boolean(
      (req.body && req.body.clearSchedule) || req.query.clearSchedule === 'true',
    );

    await withStoreLock(async () => {
      const store = await readStore();
      const deletedCount = Object.keys(store.votes).length;

      store.votes = {};
      if (clearSchedule) {
        store.votingStartAt = null;
        store.votingEndAt = null;
        store.votingClosed = false;
      }

      await writeStore(store);
      broadcastSnapshot(store);

      res.json({
        ok: true,
        deletedCount,
        snapshot: buildSnapshot(store),
      });
    });
  });

  app.get('/api/admin/export-csv', async (req, res) => {
    if (!isValidAdminPin(req.headers['x-admin-pin'])) {
      res.status(401).json({ error: 'Admin authorization required.' });
      return;
    }

    const store = await readStore();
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

  return app;
}
