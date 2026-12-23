import { NotFoundException } from '@nestjs/common';
import type { LocationsRepository } from './locations.repository';
import { LocationsService } from './locations.service';

describe('LocationsService.listAreas', () => {
  const repository = {
    listGovernorates: jest.fn(),
    findAreasByGovernorate: jest.fn<
      ReturnType<LocationsRepository['findAreasByGovernorate']>,
      [string]
    >(),
  };
  const service = new LocationsService(repository);

  it('returns an empty list for a governorate with no areas', async () => {
    repository.findAreasByGovernorate.mockResolvedValueOnce([]);
    await expect(service.listAreas('gaza')).resolves.toEqual([]);
    expect(repository.findAreasByGovernorate).toHaveBeenCalledWith('gaza');
  });

  it('rejects an unknown governorate', async () => {
    repository.findAreasByGovernorate.mockResolvedValueOnce(null);
    await expect(service.listAreas('unknown')).rejects.toThrow(
      NotFoundException,
    );
  });
});
