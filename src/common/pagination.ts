export interface PageSpec {
  page: number;
  limit: number;
}

export interface PageResult<T> extends PageSpec {
  items: T[];
  total: number;
  totalPages: number;
}

export const range = ({ page, limit }: PageSpec) => ({
  skip: (page - 1) * limit,
  take: limit,
});

export const newest = [{ createdAt: 'desc' as const }, { id: 'asc' as const }];

export function pageOf<T>(items: T[], total: number, pagination: PageSpec) {
  return {
    ...pagination,
    items,
    total,
    totalPages: Math.ceil(total / pagination.limit),
  };
}
