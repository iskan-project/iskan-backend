import { Injectable, NotFoundException } from '@nestjs/common';
import { LocationsRepository } from './locations.repository';

@Injectable()
export class LocationsService {
  constructor(private readonly repository: LocationsRepository) {}

  listGovernorates() {
    return this.repository.listGovernorates();
  }

  async listAreas(governorateId: string) {
    const areas = await this.repository.findAreasByGovernorate(governorateId);

    if (areas === null) {
      throw new NotFoundException('Governorate not found');
    }

    return areas;
  }
}
