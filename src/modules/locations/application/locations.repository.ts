import type { Area, Governorate } from '../domain/location';

export abstract class LocationsRepository {
  abstract listGovernorates(): Promise<Governorate[]>;
  abstract findAreasByGovernorate(
    governorateId: string,
  ): Promise<Area[] | null>;
}
