/** Counts are per current employee-to-account assignment; one employee may belong to multiple accounts. */
export type TrafficLightStatusCounts = {
  okay: number;
  shaky: number;
  accountRemoved: number;
  terminated: number;
  resigned: number;
  none: number;
};

export type TrafficLightsAccountOverview = {
  accountId: number;
  accountCode: string;
  accountName: string;
  assignedEmployees: number;
  checkedIn: number;
  statusCounts: TrafficLightStatusCounts;
};

export type TrafficLightsTrendPoint = {
  friday: string;
  checkedIn: number;
  statusCounts: TrafficLightStatusCounts;
};

export type TrafficLightsOverview = {
  asOfDate: string;
  currentFriday: string;
  totals: {
    assignedEmployees: number;
    checkedIn: number;
    statusCounts: TrafficLightStatusCounts;
  };
  accounts: TrafficLightsAccountOverview[];
  weeklyTrend: TrafficLightsTrendPoint[];
};
