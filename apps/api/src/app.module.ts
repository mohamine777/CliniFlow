import { CareStaffController,CarePatientController,CarePublicController } from './clinics/care.controller.js';
import { ReminderService } from './clinics/reminder.service.js';
import {LiveController,PersonalQueueController} from './clinics/live.controller.js';
import {OperationsController,ActivationController,TicketsController} from './clinics/operations.controller.js';
import { Module } from '@nestjs/common';
import { DbService } from './db/db.service.js';
import { AuthService, SessionGuard } from './auth/auth.service.js';
import { AuthController } from './auth/auth.controller.js';
import { HealthController } from './health/health.controller.js';
import { DirectoryService } from './directory/directory.service.js';
import { DirectoryController } from './directory/directory.controller.js';
import { BookingsService } from './bookings/bookings.service.js';
import { BookingsController } from './bookings/bookings.controller.js';
import { ClinicsService } from './clinics/clinics.service.js';
import { ClinicsController } from './clinics/clinics.controller.js';

@Module({
  controllers: [
    CareStaffController,CarePatientController,CarePublicController,
LiveController,PersonalQueueController,
    OperationsController, ActivationController,TicketsController,
    HealthController,
    AuthController,
    DirectoryController,
    BookingsController,
    ClinicsController,
  ],
  providers: [
    ReminderService,
    DbService,
    AuthService,
    SessionGuard,
    DirectoryService,
    BookingsService,
    ClinicsService,
  ],
  exports: [DbService, AuthService],
})
export class AppModule {}
