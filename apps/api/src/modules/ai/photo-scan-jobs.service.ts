import {
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  type OnModuleDestroy,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { PhotoScanJob, PhotoScanStatus } from '@poshan/shared';
import { AiService, MAX_MEAL_PHOTO_BYTES } from './ai.service';

export const PHOTO_SCAN_JOB_TIMEOUT_MS = 180_000;
const RESULT_RETENTION_MS = 10 * 60_000;
const ACTIVE_STATUSES = new Set<PhotoScanStatus>([
  'queued',
  'finding_dishes',
  'matching_foods',
  'calculating',
]);
type ScanEntry = {
  ownerId: string;
  view: PhotoScanJob;
  image: Buffer | null;
  mediaType: 'image/jpeg' | 'image/png';
  controller: AbortController;
  timer: ReturnType<typeof setTimeout>;
  expiresAt: number;
};

@Injectable()
export class PhotoScanJobsService implements OnModuleDestroy {
  private readonly jobs = new Map<string, ScanEntry>();
  private running = false;

  constructor(private readonly ai: AiService) {}

  async create(
    ownerId: string,
    image: Buffer,
    mediaType: 'image/jpeg' | 'image/png',
  ): Promise<PhotoScanJob> {
    try {
      if (!image.length || image.length > MAX_MEAL_PHOTO_BYTES)
        throw new HttpException(
          'Choose a photo smaller than 5 MB.',
          HttpStatus.BAD_REQUEST,
        );
      await this.ai.assertPhotoScanAllowed(ownerId);
      this.prune();
      if (
        [...this.jobs.values()].some(
          (job) =>
            job.ownerId === ownerId && ACTIVE_STATUSES.has(job.view.status),
        )
      ) {
        throw new HttpException(
          'A photo scan is already running. Please wait or cancel it.',
          HttpStatus.CONFLICT,
        );
      }
      if (
        [...this.jobs.values()].filter((job) =>
          ACTIVE_STATUSES.has(job.view.status),
        ).length >= 12 ||
        this.jobs.size >= 200
      ) {
        throw new HttpException(
          'Photo recognition is busy right now. Please wait a moment and try again.',
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
      const scanId = randomUUID();
      const view: PhotoScanJob = {
        scanId,
        status: 'queued',
        result: null,
        error: null,
      };
      const entry: ScanEntry = {
        ownerId,
        view,
        image,
        mediaType,
        controller: new AbortController(),
        timer: setTimeout(
          () =>
            this.fail(
              scanId,
              'Photo recognition timed out. Try a smaller, clearer photo or use Search.',
            ),
          PHOTO_SCAN_JOB_TIMEOUT_MS,
        ),
        expiresAt: Date.now() + RESULT_RETENTION_MS,
      };
      entry.timer.unref();
      this.jobs.set(scanId, entry);
      setImmediate(() => {
        void this.drain();
      });
      return { ...view };
    } catch (error) {
      image.fill(0);
      throw error;
    }
  }

  get(ownerId: string, scanId: string): PhotoScanJob {
    this.prune();
    const entry = this.jobs.get(scanId);
    if (!entry || entry.ownerId !== ownerId)
      throw new NotFoundException('Photo scan not found.');
    return { ...entry.view };
  }

  cancel(ownerId: string, scanId: string): PhotoScanJob {
    this.get(ownerId, scanId);
    this.fail(scanId, 'Scan cancelled.');
    return this.get(ownerId, scanId);
  }

  private fail(scanId: string, message: string): void {
    const entry = this.jobs.get(scanId);
    if (!entry || !ACTIVE_STATUSES.has(entry.view.status)) return;
    entry.view = {
      ...entry.view,
      status: 'failed',
      result: null,
      error: message,
    };
    entry.controller.abort();
    this.release(entry);
  }

  private release(entry: ScanEntry): void {
    clearTimeout(entry.timer);
    entry.image?.fill(0);
    entry.image = null;
    entry.expiresAt = Date.now() + RESULT_RETENTION_MS;
  }

  private async drain(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      for (;;) {
        const entry = [...this.jobs.values()].find(
          (job) => job.view.status === 'queued',
        );
        if (!entry || !entry.image) break;
        entry.view.status = 'finding_dishes';
        let onAbort = () => {};
        const cancelled = new Promise<never>((_resolve, reject) => {
          onAbort = () => reject(new Error('Scan cancelled.'));
          entry.controller.signal.addEventListener('abort', onAbort, {
            once: true,
          });
        });
        try {
          const work = this.ai.scanMealPhoto(
            entry.ownerId,
            entry.image,
            entry.mediaType,
            {
              signal: entry.controller.signal,
              onStage: (status) => {
                if (!entry.controller.signal.aborted)
                  entry.view.status = status;
              },
            },
          );
          const result = await Promise.race([work, cancelled]);
          if (!entry.controller.signal.aborted)
            entry.view = { ...entry.view, status: 'done', result, error: null };
        } catch (error) {
          this.fail(
            entry.view.scanId,
            error instanceof Error
              ? error.message
              : 'Photo scan is unavailable right now.',
          );
        } finally {
          entry.controller.signal.removeEventListener('abort', onAbort);
          this.release(entry);
        }
      }
    } finally {
      this.running = false;
    }
  }

  private prune(): void {
    for (const [scanId, entry] of this.jobs) {
      if (
        !ACTIVE_STATUSES.has(entry.view.status) &&
        entry.expiresAt <= Date.now()
      )
        this.jobs.delete(scanId);
    }
  }

  onModuleDestroy(): void {
    for (const entry of this.jobs.values()) {
      entry.controller.abort();
      this.release(entry);
    }
    this.jobs.clear();
  }
}
