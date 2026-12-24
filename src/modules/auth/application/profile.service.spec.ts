import type { PrismaService } from '../../../infrastructure/database/prisma.service';
import { ProfileService } from './profile.service';

describe('Avatar persistence', () => {
  const file = {
    mimetype: 'image/png',
    buffer: Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jFv0AAAAASUVORK5CYII=',
      'base64',
    ),
  };

  it.each([false, true])(
    'cleans up after a database error only if the new image is unlinked (linked=%s)',
    async (linked) => {
      const failure = new Error('Database connection lost');
      const db = {
        $transaction: jest.fn().mockRejectedValue(failure),
        user: {
          findFirst: jest
            .fn()
            .mockResolvedValue(linked ? { id: 'user' } : null),
        },
      };
      const storage = {
        upload: jest.fn(
          async (_file: Buffer, _mime: string, publicId: string) => ({
            publicId,
            url: 'https://example.com/photo.png',
          }),
        ),
        destroy: jest.fn(),
      };
      const profile = new ProfileService(
        db as unknown as PrismaService,
        storage,
      );
      await expect(profile.upload('user', file)).rejects.toBe(failure);
      const publicId = storage.upload.mock.calls[0][2];
      expect(db.user.findFirst).toHaveBeenCalledWith({
        where: { id: 'user', avatarPublicId: publicId },
        select: { id: true },
      });
      if (linked) expect(storage.destroy).not.toHaveBeenCalled();
      else expect(storage.destroy).toHaveBeenCalledWith(publicId);
    },
  );
});
