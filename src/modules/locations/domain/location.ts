export interface Governorate {
  id: string;
  nameAr: string;
  nameEn: string;
}

export interface Area {
  id: string;
  governorateId: string;
  nameAr: string;
  nameEn: string;
}
