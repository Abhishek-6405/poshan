import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  UnsupportedMediaTypeException,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { PhotoNoticeAckSchema } from '@poshan/shared';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import {
  CurrentUser,
  type AuthRequestUser,
} from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { AiService, MAX_MEAL_PHOTO_BYTES } from './ai.service';
import { PhotoScanJobsService } from './photo-scan-jobs.service';

const MealPhotoInterceptor = FileInterceptor('photo', {
  limits: { fileSize: MAX_MEAL_PHOTO_BYTES, files: 1 },
  fileFilter: (_request, file, callback) => {
    if (file.mimetype === 'image/jpeg' || file.mimetype === 'image/png') {
      callback(null, true);
      return;
    }
    callback(
      new UnsupportedMediaTypeException('Choose a JPEG or PNG photo.'),
      false,
    );
  },
});

@Controller('ai')
@UseGuards(JwtAuthGuard)
export class AiController {
  constructor(
    private readonly ai: AiService,
    private readonly jobs: PhotoScanJobsService,
  ) {}

  @Get('photo-status')
  photoStatus(@CurrentUser() user: AuthRequestUser) {
    return this.ai.photoStatus(user.userId);
  }

  @Post('photo-notice')
  acceptPhotoNotice(
    @CurrentUser() user: AuthRequestUser,
    @Body(new ZodValidationPipe(PhotoNoticeAckSchema)) body: unknown,
  ) {
    return this.ai.acceptPhotoNotice(user.userId, body);
  }

  @Post('meal-photo')
  @HttpCode(202)
  @Throttle({ default: { limit: 6, ttl: 60_000 } })
  @UseInterceptors(MealPhotoInterceptor)
  scanMealPhoto(
    @CurrentUser() user: AuthRequestUser,
    @UploadedFile() file?: { buffer: Buffer; mimetype: string },
  ) {
    if (!file) throw new BadRequestException('Choose a meal photo to scan.');
    return this.jobs.create(
      user.userId,
      file.buffer,
      file.mimetype as 'image/jpeg' | 'image/png',
    );
  }

  @Get('scan/:scanId')
  scanStatus(
    @CurrentUser() user: AuthRequestUser,
    @Param('scanId', new ParseUUIDPipe()) scanId: string,
  ) {
    return this.jobs.get(user.userId, scanId);
  }

  @Delete('scan/:scanId')
  cancelScan(
    @CurrentUser() user: AuthRequestUser,
    @Param('scanId', new ParseUUIDPipe()) scanId: string,
  ) {
    return this.jobs.cancel(user.userId, scanId);
  }
}
