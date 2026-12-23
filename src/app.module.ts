import { FavoritesModule } from './modules/favorites/favorites.module';
import { InquiriesModule } from './modules/inquiries/inquiries.module';
import { ViewingsModule } from './modules/viewings/viewings.module';
import { ReportsModule } from './modules/reports/reports.module';
import { AccountsModule } from './modules/accounts/accounts.module';
import { DashboardModule } from './modules/dashboard/dashboard.module';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { validateEnvironment } from './config/environment';
import { HealthModule } from './modules/health/health.module';
import { AuthModule } from './modules/auth/auth.module';
import { LocationsModule } from './modules/locations/locations.module';
import { ListingsModule } from './modules/listings/listings.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnvironment }),
    HealthModule,
    AuthModule,
    LocationsModule,
    ListingsModule,
    FavoritesModule,
    InquiriesModule,
    ViewingsModule,
    ReportsModule,
    AccountsModule,
    DashboardModule,
  ],
})
export class AppModule {}
