import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import { currentUser } from '../infrastructure/prisma-sessions.repository';
import {
  ImageStorage,
  type StoredImage,
} from '../../listings/application/image-storage';
import { detectImageMime } from '../../listings/domain/listing.rules';

@Injectable()
export class ProfileService {
  private readonly logger = new Logger(ProfileService.name);
  constructor(
    private readonly db: PrismaService,
    private readonly storage: ImageStorage,
  ) {}

  rename(id: string, fullName: string) {
    return this.db.user.update({
      where: { id },
      data: { fullName },
      select: currentUser,
    });
  }

  async upload(id: string, file?: { buffer: Buffer; mimetype: string }) {
    const mime = file && detectImageMime(file.buffer);
    if (!file || !mime || mime !== file.mimetype)
      throw new BadRequestException(
        'Expected a JPG, PNG or WebP image up to 5 MB',
      );
    const publicId = 'iskan/avatars/' + randomUUID();
    try {
      const image = await this.storage.upload(file.buffer, mime, publicId);
      return await this.replace(id, image);
    } catch (error) {
      // A lost commit acknowledgement must not remove the active image.
      const linked = await this.db.user
        .findFirst({
          where: { id, avatarPublicId: publicId },
          select: { id: true },
        })
        .catch(() => true);
      if (!linked) await this.cleanup(publicId);
      throw error;
    }
  }

  async replace(id: string, image?: StoredImage) {
    const { profile, previous } = await this.db.$transaction(async (tx) => {
      const [row] = await tx.$queryRaw<
        { avatarPublicId: string | null }[]
      >`SELECT avatarPublicId FROM \`User\` WHERE id = ${id} FOR UPDATE`;
      const profile = await tx.user.update({
        where: { id },
        data: {
          avatarUrl: image?.url ?? null,
          avatarPublicId: image?.publicId ?? null,
        },
        select: currentUser,
      });
      return { profile, previous: row.avatarPublicId };
    });
    if (previous) await this.cleanup(previous);
    return profile;
  }
  private async cleanup(publicId: string) {
    try {
      await this.storage.destroy(publicId);
    } catch {
      this.logger.warn('Avatar cleanup required for ' + publicId);
    }
  }
}
