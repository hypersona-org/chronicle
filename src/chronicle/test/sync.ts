import { MemoryStore, Network } from '@/test/server'
import type { JournalOptions } from '../journal'

// FIXTURE: the SDK's sync with its device copy and outbox in memory, one tab that always leads, no live stream and no
// timed checks, so a test reads the server only when it asks to.

const leaderElection = { requestLeadership: async () => true, releaseLeadership: () => undefined, isLeader: () => true, onLeadershipChange: () => () => undefined }

export function testSync(): NonNullable<JournalOptions['sync']> {
  return { store: new MemoryStore(), outbox: new MemoryStore(), leaderElection, onlineDetector: new Network(), broadcast: false, live: false, refreshEvery: 0 }
}
