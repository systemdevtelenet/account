import TrafficLightsPage from "../../../../../features/accounts/TrafficLightsPage";

/** Renders the Traffic Lights view inside the account layout's access control. */
export default async function AccountTrafficLightsRoute({
  params,
}: {
  params: Promise<{ accountId: string }>;
}) {
  const { accountId } = await params;
  return <TrafficLightsPage key={accountId} accountCode={accountId} />;
}
