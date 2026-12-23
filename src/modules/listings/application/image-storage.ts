export interface StoredImage {
  publicId: string;
  url: string;
}

export abstract class ImageStorage {
  abstract upload(
    buffer: Buffer,
    mime: string,
    publicId: string,
  ): Promise<StoredImage>;
  abstract destroy(publicId: string): Promise<void>;
}
