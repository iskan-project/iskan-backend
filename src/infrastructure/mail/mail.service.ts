import { Inject, Injectable, type OnApplicationShutdown } from '@nestjs/common';
import {
  MAIL_PROVIDER,
  type MailMessage,
  type MailProvider,
} from './mail-provider';

@Injectable()
export class MailService implements OnApplicationShutdown {
  constructor(@Inject(MAIL_PROVIDER) private readonly provider: MailProvider) {}
  send(message: MailMessage): Promise<boolean> {
    return this.provider.send(message);
  }

  onApplicationShutdown(): void {
    this.provider.close?.();
  }
}
