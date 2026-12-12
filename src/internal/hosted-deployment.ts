// Private connection between the Node host and hosted egress.
export type HostedEconomicalDelivery = Readonly<{
  module: string;
  document: string;
  events: "withheld" | "authorized";
  liveRecordLimit: number;
  selected(): void;
  ordinary(reason: string): void;
}>;

export const hosted_economical_delivery = new WeakMap<object, HostedEconomicalDelivery>();
