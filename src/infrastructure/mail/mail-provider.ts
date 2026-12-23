export const MAIL_PROVIDER = Symbol('MailProvider');
export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export interface MailProvider {
  send(message: MailMessage): Promise<boolean>;
  close?(): void;
}
