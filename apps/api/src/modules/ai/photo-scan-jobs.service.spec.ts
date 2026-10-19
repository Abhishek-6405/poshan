import type { PhotoScanResponse } from '@poshan/shared';
import { AiService } from './ai.service';
import {
  PhotoScanJobsService,
  PHOTO_SCAN_JOB_TIMEOUT_MS,
} from './photo-scan-jobs.service';

describe('In-memory meal photo jobs', () => {
  const result: PhotoScanResponse = {
    items: [],
    targets: null,
    tip: null,
    scansRemaining: 19,
  };
  const ai = {
    assertPhotoScanAllowed: jest.fn().mockResolvedValue(undefined),
    scanMealPhoto: jest.fn(),
  };
  let jobs: PhotoScanJobsService;

  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    ai.assertPhotoScanAllowed.mockResolvedValue(undefined);
    ai.scanMealPhoto.mockResolvedValue(result);
    jobs = new PhotoScanJobsService(ai as unknown as AiService);
  });

  afterEach(() => {
    jobs.onModuleDestroy();
    jest.useRealTimers();
  });

  it('returns queued immediately, then exposes real phases and results only to its owner', async () => {
    let advance!: (value: PhotoScanResponse) => void;
    let report!: (status: 'matching_foods' | 'calculating') => void;
    ai.scanMealPhoto.mockImplementation(
      (
        _owner: string,
        _image: Buffer,
        _type: string,
        options: { onStage: typeof report },
      ) => {
        report = options.onStage;
        return new Promise<PhotoScanResponse>((resolve) => {
          advance = resolve;
        });
      },
    );
    const photo = Buffer.from('private-photo');
    const created = await jobs.create('owner', photo, 'image/jpeg');
    expect(created.status).toBe('queued');
    expect(ai.scanMealPhoto).not.toHaveBeenCalled();
    expect(() => jobs.get('someone-else', created.scanId)).toThrow(
      'Photo scan not found',
    );
    expect(() => jobs.cancel('someone-else', created.scanId)).toThrow(
      'Photo scan not found',
    );
    await jest.advanceTimersByTimeAsync(0);
    expect(jobs.get('owner', created.scanId).status).toBe('finding_dishes');
    report('matching_foods');
    expect(jobs.get('owner', created.scanId).status).toBe('matching_foods');
    report('calculating');
    expect(jobs.get('owner', created.scanId).status).toBe('calculating');
    advance(result);
    await jest.advanceTimersByTimeAsync(0);
    expect(jobs.get('owner', created.scanId)).toMatchObject({
      status: 'done',
      result,
    });
    expect(photo.every((byte) => byte === 0)).toBe(true);
    const entries = (
      jobs as unknown as { jobs: Map<string, { image: Buffer | null }> }
    ).jobs;
    expect(entries.get(created.scanId)?.image).toBeNull();
    expect(JSON.stringify(jobs.get('owner', created.scanId))).not.toContain(
      'private-photo',
    );
  });

  it('fails a job and clears its photo if recognition rejects', async () => {
    ai.scanMealPhoto.mockRejectedValue(
      new Error('Photo scan is offline right now.'),
    );
    const photo = Buffer.from('private-photo');
    const created = await jobs.create('owner', photo, 'image/png');
    await jest.advanceTimersByTimeAsync(0);
    expect(jobs.get('owner', created.scanId)).toMatchObject({
      status: 'failed',
      result: null,
      error: 'Photo scan is offline right now.',
    });
    expect(photo.every((byte) => byte === 0)).toBe(true);
  });

  it('times out after 180 seconds, aborts processing and ignores a late result', async () => {
    let complete!: (value: PhotoScanResponse) => void;
    ai.scanMealPhoto.mockImplementation(
      () =>
        new Promise<PhotoScanResponse>((resolve) => {
          complete = resolve;
        }),
    );
    const photo = Buffer.from('private-photo');
    const created = await jobs.create('owner', photo, 'image/jpeg');
    await jest.advanceTimersByTimeAsync(PHOTO_SCAN_JOB_TIMEOUT_MS);
    expect(jobs.get('owner', created.scanId)).toMatchObject({
      status: 'failed',
      result: null,
    });
    expect(jobs.get('owner', created.scanId).error).toContain('timed out');
    expect(photo.every((byte) => byte === 0)).toBe(true);
    const calls = ai.scanMealPhoto.mock.calls as unknown as [
      string,
      Buffer,
      string,
      { signal: AbortSignal },
    ][];
    const options = calls[0][3];
    expect(options.signal.aborted).toBe(true);
    complete(result);
    await jest.advanceTimersByTimeAsync(0);
    expect(jobs.get('owner', created.scanId).status).toBe('failed');
  });

  it('cancels a queued photo without invoking recognition and permits retry', async () => {
    const photo = Buffer.from('private-photo');
    const created = await jobs.create('owner', photo, 'image/jpeg');
    expect(jobs.cancel('owner', created.scanId).status).toBe('failed');
    expect(photo.every((byte) => byte === 0)).toBe(true);
    const retry = await jobs.create(
      'owner',
      Buffer.from('new-photo'),
      'image/jpeg',
    );
    expect(retry.status).toBe('queued');
  });

  it('checks consent and quota before storing a photo and clears rejected uploads', async () => {
    ai.assertPhotoScanAllowed.mockRejectedValue(new Error('Quota reached'));
    const photo = Buffer.from('private-photo');
    await expect(jobs.create('owner', photo, 'image/jpeg')).rejects.toThrow(
      'Quota reached',
    );
    expect(photo.every((byte) => byte === 0)).toBe(true);
    expect(ai.scanMealPhoto).not.toHaveBeenCalled();
  });

  it('limits each user to one active scan and expires result metadata', async () => {
    const first = await jobs.create(
      'owner',
      Buffer.from('photo'),
      'image/jpeg',
    );
    await expect(
      jobs.create('owner', Buffer.from('second'), 'image/jpeg'),
    ).rejects.toMatchObject({ status: 409 });
    await jest.advanceTimersByTimeAsync(0);
    await jest.advanceTimersByTimeAsync(10 * 60_000 + 1);
    expect(() => jobs.get('owner', first.scanId)).toThrow(
      'Photo scan not found',
    );
  });
});
