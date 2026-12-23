import {
  activeLimitError,
  detectImageMime,
  imageCountError,
  specificationError,
} from './listing.rules';

describe('Listing business rules', () => {
  it.each([0, 4, 16])('rejects %i images at submission', (count) =>
    expect(imageCountError(count)).not.toBeNull(),
  );
  it.each([5, 10, 15])('accepts %i images at submission', (count) =>
    expect(imageCountError(count)).toBeNull(),
  );
  it('allows four active listings but rejects a sixth', () => {
    expect(activeLimitError(4)).toBeNull();
    expect(activeLimitError(5)).not.toBeNull();
  });
  it('requires apartment specifications only when submitting', () => {
    expect(specificationError({ propertyType: 'APARTMENT' }, false)).toBeNull();
    expect(
      specificationError({ propertyType: 'APARTMENT' }, true),
    ).not.toBeNull();
    expect(
      specificationError(
        {
          propertyType: 'APARTMENT',
          rooms: 2,
          bathrooms: 1,
          floor: 0,
          condition: 'NEW',
        },
        true,
      ),
    ).toBeNull();
  });
  it('allows an optional house floor and disallows land building fields', () => {
    expect(
      specificationError(
        { propertyType: 'HOUSE', rooms: 3, bathrooms: 2, condition: 'USED' },
        true,
      ),
    ).toBeNull();
    expect(specificationError({ propertyType: 'LAND' }, true)).toBeNull();
    expect(
      specificationError({ propertyType: 'LAND', floor: 0 }, false),
    ).not.toBeNull();
  });
  it('checks recognized signatures and rejects fake or oversized files', () => {
    const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0]);
    expect(detectImageMime(png)).toBe('image/png');
    expect(detectImageMime(Buffer.from('not an image'))).toBeNull();
    expect(detectImageMime(Buffer.alloc(5 * 1024 * 1024 + 1))).toBeNull();
  });
});
