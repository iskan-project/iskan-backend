export const ACTIVE_STATUSES = ['PENDING_REVIEW', 'PUBLISHED'] as const;
export const EDITABLE_STATUSES = [
  'DRAFT',
  'REJECTED',
  ...ACTIVE_STATUSES,
] as const;
export const MAX_ACTIVE = 5;
export const MIN_IMAGES = 5;
export const MAX_IMAGES = 15;
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

type Specifications = {
  propertyType: 'APARTMENT' | 'HOUSE' | 'LAND';
  rooms?: number | null;
  bathrooms?: number | null;
  floor?: number | null;
  condition?: string | null;
};

export function specificationError(
  data: Specifications,
  complete: boolean,
): string | null {
  const present = (value: unknown) => value !== undefined && value !== null;

  if (data.propertyType === 'LAND') {
    if ([data.rooms, data.bathrooms, data.floor, data.condition].some(present))
      return 'Land must not include building specifications';
    return null;
  }

  if (
    complete &&
    (!present(data.rooms) ||
      !present(data.bathrooms) ||
      !present(data.condition) ||
      (data.propertyType === 'APARTMENT' && !present(data.floor)))
  ) {
    return 'Required building specifications are missing';
  }
  return null;
}

export function imageCountError(count: number): string | null {
  return count < MIN_IMAGES || count > MAX_IMAGES
    ? 'A submitted listing must have 5 to 15 images'
    : null;
}

export function activeLimitError(count: number): string | null {
  return count >= MAX_ACTIVE ? 'Maximum of five active listings reached' : null;
}

export function detectImageMime(buffer: Buffer): string | null {
  if (buffer.length > MAX_IMAGE_BYTES || buffer.length < 12) return null;
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff)
    return 'image/jpeg';
  if (
    buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  )
    return 'image/png';
  if (
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  )
    return 'image/webp';
  return null;
}
