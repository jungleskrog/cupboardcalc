// Syncing the event log through a cloud file. Provider-neutral: a store downloads the file
// with a revision and uploads only if nobody wrote it since (adapted from Tsundoku Tracker).
import { mergeEvents, containsAll, toArchive, readArchive } from "./events.js";

export class Conflict extends Error {}
export class SignedOut extends Error {}

/**
 * One round: read the cloud copy, add anything new to this device, and write back only if the
 * cloud copy lacks something. A clash (another device wrote in between) starts again, up to 3 times.
 *   store  — { download() → { archive, rev } | null, upload(archive, rev) → { rev } (throws Conflict) }
 *   local  — async () → this device's events
 *   accept — async (newEvents) → store events that came from the cloud
 * Returns { pulled: number of events received, pushed: boolean, rev }.
 */
export async function syncOnce({ store, local, accept, now = () => Date.now() }) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const remote = await store.download();
    const mine = await local();
    let pulled = 0;
    let merged = mine;
    if (remote) {
      const theirs = readArchive(remote.archive).events;
      const have = new Set(mine.map(e => e.id));
      const fresh = theirs.filter(e => !have.has(e.id));
      if (fresh.length) { await accept(fresh); pulled = fresh.length; }
      merged = mergeEvents(mine, theirs);
      if (containsAll(theirs, merged)) return { pulled, pushed: false, rev: remote.rev };
    }
    try {
      const { rev } = await store.upload(toArchive(merged, now()), remote ? remote.rev : null);
      return { pulled, pushed: true, rev };
    } catch (e) {
      if (!(e instanceof Conflict) || attempt === 2) throw e;
    }
  }
}
