import { Test, TestingModule } from '@nestjs/testing';
import { AppController } from './app.controller';
import { AppService } from './app.service';

describe('AppController', () => {
  let appController: AppController;

  beforeEach(async () => {
    const app: TestingModule = await Test.createTestingModule({
      controllers: [AppController],
      providers: [AppService],
    }).compile();

    appController = app.get<AppController>(AppController);
  });

  describe('root', () => {
    it('should mention Poshan API', () => {
      expect(appController.getHello()).toContain('Poshan');
    });
  });

  describe('health', () => {
    it('should return ok health payload', () => {
      expect(appController.getHealth()).toEqual({
        status: 'ok',
        version: '0.0.1',
        app: 'Poshan',
      });
    });
  });
});
