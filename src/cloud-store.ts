import { BlobPreconditionFailedError, get, put } from '@vercel/blob';
import { courseId, empty, type Workspace } from './model';
import { dashboardSnapshot, type DashboardSnapshot } from './snapshot';

const pathname = 'newton/dashboard-v1.json';

export function isCloud() {
  return process.env.DATA_MODE === 'cloud' ||
    (process.env.VERCEL === '1' && process.env.DEPLOY_SNAPSHOT_MODE !== 'true');
}

export async function readCloudSnapshot() {
  const result = await get(pathname, { access: 'private', useCache: false });
  if (!result) return null;
  if (result.statusCode !== 200) throw new Error('Unexpected storage response.');
  return {
    etag: result.blob.etag,
    snapshot: dashboardSnapshot.parse(await new Response(result.stream).json()),
  };
}

export function cloudWorkspace(snapshot: DashboardSnapshot | undefined, admin: boolean): Workspace {
  const course = snapshot?.review.courses.find(course => course.id === courseId);
  return {
    local: false,
    cloud: true,
    admin,
    data: { ...empty(), updatedAt: snapshot?.review.checkedAt ?? '' },
    history: [],
    settings: { scheduleMinutes: 0, weights: {} },
    jobs: [],
    sourceConfigured: false,
    backgroundSync: false,
    connection: snapshot
      ? { state: 'connected', markFeed: 'unavailable', course }
      : { state: 'not_connected', detail: 'Waiting for the first verified Newton School standings import.' },
    tracked: snapshot?.review,
  };
}

export async function writeCloudSnapshot(snapshot: DashboardSnapshot) {
  if (!snapshot.review.courses.some(course => course.id === courseId) ||
    !snapshot.boards.some(board => board.status === 'complete')) {
    return 'The snapshot must contain the configured Newton School course and verified leaderboards.';
  }
  const current = await readCloudSnapshot();
  if (current) {
    if (Date.parse(snapshot.review.checkedAt) < Date.parse(current.snapshot.review.checkedAt)) {
      return 'The current dashboard has a more recent review.';
    }
    const complete = new Map(snapshot.boards.filter(board => board.status === 'complete').map(board => [board.id, board]));
    if (current.snapshot.boards.some(board => board.status === 'complete' &&
      (!complete.has(board.id) || Date.parse(complete.get(board.id)!.checkedAt) < Date.parse(board.checkedAt)))) {
      return 'The snapshot would remove or replace newer verified leaderboards.';
    }
  }
  try {
    await put(pathname, JSON.stringify(snapshot), {
      access: 'private',
      addRandomSuffix: false,
      allowOverwrite: Boolean(current),
      ifMatch: current?.etag,
      contentType: 'application/json',
    });
  } catch (error) {
    if (error instanceof BlobPreconditionFailedError) return 'The dashboard changed during this import. Please retry.';
    throw error;
  }
  return null;
}
