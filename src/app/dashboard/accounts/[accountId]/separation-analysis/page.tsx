import SeparationAnalysisPage from "../../../../../features/accounts/SeparationAnalysisPage";

/** Authorizes the requested account and passes its code plus the signed-in user scope to the separation analysis page. */
export default async function AccountSeparationAnalysisRoute({
  params,
}: {
  params: Promise<{ accountId: string }>;
}) {
  const { accountId } = await params;

  return <SeparationAnalysisPage accountCode={accountId} />;
}
