import { clerkClient } from '@clerk/nextjs/server';

/**
 * Resolves Clerk display names for expense owners.
 *
 * Names are cosmetic: if Clerk is unreachable the dashboard still renders, with
 * the member column falling back to a dash.
 * @param userIds Owner ids taken from the tenant-scoped rows.
 * @returns A map of user id to display name.
 */
export const resolveMemberNames = async (userIds: string[]) => {
  const unique = [...new Set(userIds)];
  const names = new Map<string, string>();

  if (unique.length === 0) {
    return names;
  }

  try {
    const client = await clerkClient();
    const { data } = await client.users.getUserList({
      userId: unique,
      limit: unique.length,
    });

    for (const user of data) {
      const name = user.fullName || user.username || user.primaryEmailAddress?.emailAddress;

      if (name) {
        names.set(user.id, name);
      }
    }
  } catch {
    // Cosmetic only: never fail a dashboard render because of a Clerk hiccup.
  }

  return names;
};
