import type { ReactNode } from "react";
import { requireAccountAccess } from "../../../../lib/auth/access";
import AccountAccentProvider from "../../../../features/accounts/AccountAccentProvider";
import WorkforceAssistant from "../../../../features/dashboard/WorkforceAssistant";

/** Enforces account access on the server before rendering any account-specific dashboard route. */
export default async function AccountLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ accountId: string }>;
}) {
  // Next.js provides route parameters asynchronously in this layout.
  const { accountId } = await params;
  // Apply the access check here so it covers this page and all nested routes.
  const actor = await requireAccountAccess(accountId);
  // Render the protected account content only after access is confirmed.
  return (
    <AccountAccentProvider accountId={accountId}>
      {children}
      <WorkforceAssistant
        key={`${actor.userId}:${accountId}`}
        storageScope={actor.userId}
        accountCode={accountId}
      />
    </AccountAccentProvider>
  );
}
