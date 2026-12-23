import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Prisma } from '../../../generated/prisma/client';
import {
  EDITABLE_STATUSES,
  MIN_IMAGES,
  MAX_IMAGES,
  detectImageMime,
} from '../domain/listing.rules';
import { ListingTransactions } from './listing-transactions';
import { ownerSelect } from '../infrastructure/listing.projections';
import { ImageStorage } from './image-storage';
import { requireActiveOwner } from './listing-validation';

export type UploadedImage = { buffer: Buffer; mimetype: string };

@Injectable()
export class ListingImagesService {
  private readonly logger = new Logger(ListingImagesService.name);

  constructor(
    private readonly repository: ListingTransactions,
    private readonly storage: ImageStorage,
  ) {}

  private async editable(
    tx: Prisma.TransactionClient,
    id: string,
    ownerId: string,
  ) {
    await requireActiveOwner(tx, ownerId);
    const listing = await this.repository.owned(tx, id, ownerId);
    if (!EDITABLE_STATUSES.some((status) => status === listing.status))
      throw new ConflictException(
        'Listing images cannot be updated in its current state',
      );
    return listing;
  }

  private async validateUpload(
    tx: Prisma.TransactionClient,
    id: string,
    ownerId: string,
  ) {
    const listing = await this.editable(tx, id, ownerId);
    const images = await tx.propertyImage.findMany({
      where: { listingId: id },
      select: { position: true },
      orderBy: { position: 'desc' },
    });
    if (images.length >= MAX_IMAGES)
      throw new ConflictException('Maximum of fifteen images reached');
    return { listing, position: (images[0]?.position ?? 0) + 1 };
  }

  private async cleanup(publicId: string) {
    try {
      await this.storage.destroy(publicId);
    } catch {
      // The catalog no longer references this asset; retain its opaque ID for operator cleanup.
      this.logger.warn('Cloudinary cleanup required for asset ' + publicId);
    }
  }

  async upload(ownerId: string, id: string, file?: UploadedImage) {
    const mime = file && detectImageMime(file.buffer);
    if (!file || !mime || mime !== file.mimetype)
      throw new BadRequestException(
        'Upload a JPG, PNG or WebP image up to 5 MB',
      );
    // Preflight ownership and limits before transferring bytes to the provider.
    await this.repository.forOwner(ownerId, (tx) =>
      this.validateUpload(tx, id, ownerId),
    );
    const publicId = 'iskan/' + randomUUID();
    try {
      const stored = await this.storage.upload(file.buffer, mime, publicId);
      return await this.repository.forOwner(ownerId, async (tx) => {
        const { listing, position } = await this.validateUpload(
          tx,
          id,
          ownerId,
        );
        const image = await tx.propertyImage.create({
          data: { ...stored, position, listingId: id },
          select: { id: true, url: true, position: true },
        });
        if (listing.status === 'PUBLISHED')
          await tx.listing.update({
            where: { id },
            data: { status: 'PENDING_REVIEW' },
          });
        return image;
      });
    } catch (error) {
      // Compensate if a successful upload could not be attached to the listing.
      // A lost DB acknowledgement could mean the row committed, so do not destroy
      // an asset that is already referenced or whose database state is unknown.
      try {
        const attached = await this.repository.findImage(publicId);
        if (!attached) await this.cleanup(publicId);
      } catch {
        this.logger.warn(
          'Cloudinary attachment state needs reconciliation for asset ' +
            publicId,
        );
      }
      throw error;
    }
  }

  async remove(ownerId: string, id: string, imageId: string) {
    const publicId = await this.repository.forOwner(ownerId, async (tx) => {
      const listing = await this.editable(tx, id, ownerId);
      const image = await tx.propertyImage.findFirst({
        where: { id: imageId, listingId: id },
      });
      if (!image) throw new NotFoundException('Image not found');
      const count = await tx.propertyImage.count({ where: { listingId: id } });
      if (
        (listing.status === 'PENDING_REVIEW' ||
          listing.status === 'PUBLISHED') &&
        count <= MIN_IMAGES
      )
        throw new ConflictException(
          'A submitted listing must retain at least five images',
        );
      await tx.propertyImage.delete({ where: { id: imageId } });
      if (listing.status === 'PUBLISHED')
        await tx.listing.update({
          where: { id },
          data: { status: 'PENDING_REVIEW' },
        });
      return image.publicId;
    });
    await this.cleanup(publicId);
  }

  async setMain(ownerId: string, id: string, imageId: string) {
    return this.repository.forOwner(ownerId, async (tx) => {
      const listing = await this.editable(tx, id, ownerId);
      const images = await tx.propertyImage.findMany({
        where: { listingId: id },
        orderBy: { position: 'asc' },
      });
      const selected = images.find((image) => image.id === imageId);
      const first = images[0];
      if (!selected || !first) throw new NotFoundException('Image not found');
      if (selected.id !== first.id) {
        // Avoid transient unique(listingId, position) collisions.
        await tx.propertyImage.update({
          where: { id: selected.id },
          data: { position: 0 },
        });
        await tx.propertyImage.update({
          where: { id: first.id },
          data: { position: selected.position },
        });
        await tx.propertyImage.update({
          where: { id: selected.id },
          data: { position: first.position },
        });
        if (listing.status === 'PUBLISHED')
          await tx.listing.update({
            where: { id },
            data: { status: 'PENDING_REVIEW' },
          });
      }
      return tx.listing.findUniqueOrThrow({
        where: { id },
        select: ownerSelect,
      });
    });
  }
}
