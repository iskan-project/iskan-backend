import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import {
  ApiOkResponse,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import { HealthService } from './health.service';

@ApiTags('Health')
@Controller('health')
export class HealthController {
  constructor(private readonly health: HealthService) {}

  @Get('live')
  @ApiOkResponse({ description: 'The API process is running.' })
  live() {
    return { status: 'ok' };
  }

  @Get('ready')
  @ApiOkResponse({ description: 'SQL audit outbox and MongoDB are reachable.' })
  @ApiServiceUnavailableResponse({
    description: 'A database or the required audit outbox is unavailable.',
  })
  async ready() {
    if (!(await this.health.isReady())) {
      throw new ServiceUnavailableException();
    }

    return { status: 'ok' };
  }
}
