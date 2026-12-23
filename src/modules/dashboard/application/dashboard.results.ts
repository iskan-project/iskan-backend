type Counts = Record<string, number>;

export interface OwnerCounts {
  listings: Counts;
  active: number;
  remaining: number;
  inquiries: Counts;
  viewings: Counts;
}

export interface SystemCounts {
  listings: Counts;
  reports: Counts;
  users: Counts;
  pendingListings: number;
  pendingReports: number;
}
