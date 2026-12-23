import { ConfigService } from '@nestjs/config';
import { createHash } from 'node:crypto';
import type { Environment } from '../../../config/environment';
import { CloudinaryImageStorage } from './cloudinary-image.storage';

describe(CloudinaryImageStorage.name, () => {
  const id = 'iskan/fixture';
  const storage = new CloudinaryImageStorage(
    new ConfigService<Environment, true>({
      CLOUDINARY_CLOUD_NAME: 'fixture',
      CLOUDINARY_API_KEY: '12345',
      CLOUDINARY_API_SECRET: 'test-secret',
    }),
  );
  afterEach(() => jest.restoreAllMocks());

  it('sends a signed HTTPS image upload and returns an optimized HTTPS URL', async () => {
    const fetcher = jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          public_id: id,
          resource_type: 'image',
          format: 'png',
          secure_url:
            'https://res.cloudinary.com/fixture/image/upload/v123/iskan/fixture.png',
        }),
        { status: 200 },
      ),
    );
    const result = await storage.upload(
      Buffer.from('fixture'),
      'image/png',
      id,
    );
    expect(result).toEqual({
      publicId: id,
      url: 'https://res.cloudinary.com/fixture/image/upload/f_auto,q_auto/v123/iskan/fixture.png',
    });
    const [url, options] = fetcher.mock.calls[0];
    expect(url).toBe('https://api.cloudinary.com/v1_1/fixture/image/upload');
    expect(options?.redirect).toBe('error');
    const body = options?.body;
    if (!(body instanceof FormData))
      throw new Error('Expected multipart request');
    expect(body.get('api_key')).toBe('12345');
    const fields = Object.fromEntries(
      [...body.entries()].filter(
        ([key]) => !['file', 'api_key', 'signature'].includes(key),
      ),
    );
    const expected = createHash('sha256')
      .update(
        Object.entries(fields)
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([key, value]) => {
            if (typeof value !== 'string')
              throw new Error('Unexpected signed field type');
            return key + '=' + value;
          })
          .join('&') + 'test-secret',
      )
      .digest('hex');
    expect(body.get('signature')).toBe(expected);
    expect(body.has('api_secret')).toBe(false);
  });

  it('rejects unsuccessful or unexpected provider responses', async () => {
    const fetcher = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response('private provider details', { status: 401 }),
      );
    await expect(
      storage.upload(Buffer.from('fixture'), 'image/png', id),
    ).rejects.toThrow('Image storage request failed');
    fetcher.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          public_id: id,
          resource_type: 'image',
          format: 'png',
          secure_url: 'https://example.com/file.png',
        }),
      ),
    );
    await expect(
      storage.upload(Buffer.from('fixture'), 'image/png', id),
    ).rejects.toThrow('Invalid image storage response');
  });

  it('requests deletion with CDN invalidation', async () => {
    const fetcher = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response('{"result":"ok"}'));
    await expect(storage.destroy(id)).resolves.toBeUndefined();
    const [url, options] = fetcher.mock.calls[0];
    expect(url).toBe('https://api.cloudinary.com/v1_1/fixture/image/destroy');
    const body = options?.body;
    if (!(body instanceof FormData))
      throw new Error('Expected multipart request');
    expect(body.get('public_id')).toBe(id);
    expect(body.get('invalidate')).toBe('true');
  });

  it('returns unavailable without configured credentials', async () => {
    const unconfigured = new CloudinaryImageStorage(
      new ConfigService<Environment, true>({}),
    );
    const fetcher = jest.spyOn(globalThis, 'fetch');
    await expect(
      unconfigured.upload(Buffer.from('fixture'), 'image/png', id),
    ).rejects.toThrow('Image storage is not configured');
    expect(fetcher).not.toHaveBeenCalled();
  });
});
