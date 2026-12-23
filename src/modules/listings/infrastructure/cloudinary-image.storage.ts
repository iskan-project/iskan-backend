import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash } from 'node:crypto';
import type { Environment } from '../../../config/environment';
import { ImageStorage, type StoredImage } from '../application/image-storage';

@Injectable()
export class CloudinaryImageStorage implements ImageStorage {
  constructor(private readonly config: ConfigService<Environment, true>) {}

  private credentials() {
    const cloud = this.config.get('CLOUDINARY_CLOUD_NAME', { infer: true });
    const key = this.config.get('CLOUDINARY_API_KEY', { infer: true });
    const secret = this.config.get('CLOUDINARY_API_SECRET', { infer: true });
    if (!cloud || !key || !secret)
      throw new ServiceUnavailableException('Image storage is not configured');
    return { cloud, key, secret };
  }

  private async send(
    operation: 'upload' | 'destroy',
    params: Record<string, string>,
    file?: Blob,
  ) {
    const { cloud, key, secret } = this.credentials();
    const fields = {
      ...params,
      timestamp: String(Math.floor(Date.now() / 1000)),
    };
    const signature = createHash('sha256')
      .update(
        Object.entries(fields)
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([name, value]) => name + '=' + value)
          .join('&') + secret,
      )
      .digest('hex');
    const body = new FormData();
    for (const [name, value] of Object.entries(fields)) body.set(name, value);
    body.set('api_key', key);
    body.set('signature', signature);
    if (file) body.set('file', file, 'property-image');

    try {
      const response = await fetch(
        `https://api.cloudinary.com/v1_1/${cloud}/image/${operation}`,
        {
          method: 'POST',
          body,
          signal: AbortSignal.timeout(20000),
          redirect: 'error',
        },
      );
      if (!response.ok) throw new Error('Image provider rejected request');
      const data: unknown = await response.json();
      if (typeof data !== 'object' || data === null)
        throw new Error('Invalid provider response');
      return data as Record<string, unknown>;
    } catch {
      // Never expose provider bodies, credentials, or signed parameters.
      throw new ServiceUnavailableException('Image storage request failed');
    }
  }

  async upload(
    buffer: Buffer,
    mime: string,
    publicId: string,
  ): Promise<StoredImage> {
    const { cloud } = this.credentials();
    const data = await this.send(
      'upload',
      {
        public_id: publicId,
        overwrite: 'false',
        allowed_formats: 'jpg,jpeg,png,webp',
        transformation: 'c_limit,w_1600,h_1600,q_auto',
      },
      new Blob([Uint8Array.from(buffer)], { type: mime }),
    );
    if (
      data.public_id !== publicId ||
      data.resource_type !== 'image' ||
      typeof data.secure_url !== 'string' ||
      typeof data.format !== 'string' ||
      !['jpg', 'jpeg', 'png', 'webp'].includes(data.format)
    )
      throw new ServiceUnavailableException('Invalid image storage response');

    let url: URL;
    try {
      url = new URL(data.secure_url);
    } catch {
      throw new ServiceUnavailableException('Invalid image storage response');
    }
    const expected = `/${cloud}/image/upload/`;
    const suffix = url.pathname.slice(expected.length);
    if (
      url.origin !== 'https://res.cloudinary.com' ||
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      !url.pathname.startsWith(expected) ||
      suffix.replace(/^v\d+\//, '') !== publicId + '.' + data.format
    )
      throw new ServiceUnavailableException('Invalid image storage response');
    // Return an optimized, browser-adaptive HTTPS delivery URL.
    url.pathname = expected + 'f_auto,q_auto/' + suffix;
    return { publicId, url: url.toString() };
  }

  async destroy(publicId: string): Promise<void> {
    const data = await this.send('destroy', {
      public_id: publicId,
      invalidate: 'true',
    });
    if (data.result !== 'ok' && data.result !== 'not found')
      throw new ServiceUnavailableException('Image storage cleanup failed');
  }
}
